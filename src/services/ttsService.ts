import { execFile } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

export interface TtsSynthesizeResult {
  audioId: string;
  filePath: string;
  audioUrl: string;
  provider: 'vieneu-v3turbo' | 'edge-tts' | 'google-tts';
}

function chunkTextForGoogleTts(text: string, maxLen = 175): string[] {
  const sentences = text
    .split(/(?<=[.!?,;:])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const chunks: string[] = [];
  let current = '';

  const pushChunk = (piece: string) => {
    if (piece.length <= maxLen) {
      chunks.push(piece);
      return;
    }
    const words = piece.split(/\s+/);
    let buf = '';
    for (const w of words) {
      if (!buf) {
        buf = w;
      } else if ((buf + ' ' + w).length <= maxLen) {
        buf += ' ' + w;
      } else {
        chunks.push(buf);
        buf = w;
      }
    }
    if (buf) chunks.push(buf);
  };

  for (const s of sentences) {
    if (!current) {
      current = s;
    } else if ((current + ' ' + s).length <= maxLen) {
      current += ' ' + s;
    } else {
      pushChunk(current);
      current = s;
    }
  }
  if (current) pushChunk(current);
  return chunks;
}

export class TtsService {
  private readonly cacheDir: string;
  private readonly vieneuUrl: string;
  private readonly vieneuVoice: string;
  private readonly inFlight = new Map<string, Promise<TtsSynthesizeResult | null>>();

  constructor(cacheDir: string) {
    this.cacheDir = cacheDir;
    this.vieneuUrl = (process.env.VIENEU_TTS_URL || '').trim().replace(/\/+$/, '');
    this.vieneuVoice = (process.env.VIENEU_VOICE || 'Ngọc Linh').trim();
    fs.mkdirSync(this.cacheDir, { recursive: true });
  }

  public getAudioFilePath(audioIdOrFile: string): string | null {
    const cleanId = audioIdOrFile.replace(/\.(mp3|wav)$/i, '');
    if (!/^[a-f0-9]{16,64}$/i.test(cleanId)) return null;
    const wavPath = path.join(this.cacheDir, `${cleanId}.wav`);
    if (audioIdOrFile.toLowerCase().endsWith('.wav') && fs.existsSync(wavPath)) {
      return wavPath;
    }
    const mp3Path = path.join(this.cacheDir, `${cleanId}.mp3`);
    if (fs.existsSync(mp3Path)) return mp3Path;
    if (fs.existsSync(wavPath)) return wavPath;
    return null;
  }

  public async getVieNeuStatus(): Promise<{
    configured: boolean;
    ready: boolean;
    loading: boolean;
    voices: Array<{ label: string; id: string }>;
  }> {
    if (!this.vieneuUrl) {
      return { configured: false, ready: false, loading: false, voices: [] };
    }
    try {
      const res = await fetch(`${this.vieneuUrl}/health`, {
        signal: AbortSignal.timeout(2000),
      });
      if (!res.ok) {
        return { configured: true, ready: false, loading: false, voices: [] };
      }
      const data = (await res.json()) as {
        ok?: boolean;
        loading?: boolean;
        voices?: Array<{ label: string; id: string }>;
      };
      return {
        configured: true,
        ready: Boolean(data.ok),
        loading: Boolean(data.loading),
        voices: Array.isArray(data.voices) ? data.voices : [],
      };
    } catch {
      return { configured: true, ready: false, loading: false, voices: [] };
    }
  }

  /**
   * Tầng 1: VieNeu-TTS v3turbo (local ONNX server hoặc remote VIENEU_TTS_URL)
   */
  private async tryVieNeuTts(
    text: string,
    voice: string,
  ): Promise<{ buffer: Buffer; ext: 'wav' | 'mp3' } | null> {
    if (!this.vieneuUrl) return null;
    try {
      const voiceName = voice.startsWith('vieneu:')
        ? voice.slice(7)
        : /NamMinh|male|nam/i.test(voice)
          ? 'Thiện Minh'
          : this.vieneuVoice;
      const res = await fetch(`${this.vieneuUrl}/tts`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text,
          voice: voiceName,
          mode: 'v3turbo',
          format: 'wav',
        }),
        signal: AbortSignal.timeout(180_000),
      });
      if (!res.ok) {
        throw new Error(`VieNeu HTTP ${res.status}`);
      }
      const ctype = (res.headers.get('content-type') || '').toLowerCase();
      if (ctype.includes('audio')) {
        const buf = Buffer.from(await res.arrayBuffer());
        if (buf.length >= 256) {
          const ext: 'wav' | 'mp3' = ctype.includes('wav') ? 'wav' : 'mp3';
          return { buffer: buf, ext };
        }
      }
      return null;
    } catch (err) {
      console.warn('[TtsService] VieNeu-TTS v3turbo chưa sẵn sàng -> chuyển dự phòng:', err instanceof Error ? err.message : err);
      return null;
    }
  }

  /**
   * Tầng 2: Official Python edge-tts CLI (vi-VN-HoaiMyNeural / vi-VN-NamMinhNeural)
   */
  private async tryPythonEdgeTts(
    text: string,
    voice: string,
    _rate: string,
    outPath: string,
  ): Promise<boolean> {
    const cleanVoice = voice.startsWith('edge:') ? voice.slice(5) : voice;
    const edgeVoice = cleanVoice.startsWith('vi-VN-')
      ? cleanVoice
      : /nam|male|minh|tuyen|tuyên|vinh|vĩnh|son|sơn|binh|bình|tuan|tuấn|hung|hùng|đức|duc|đăng|dang|trí|tri|adam/i.test(cleanVoice)
        ? 'vi-VN-NamMinhNeural'
        : 'vi-VN-HoaiMyNeural';
    // Chia đoạn ~150 ký tự chạy song song để edge-tts (Nam/Nữ Neural) hoàn tất chỉ trong ~8-12s thay vì timeout!
    const chunks = chunkTextForGoogleTts(text, 155);
    const tmpFiles: string[] = [];
    try {
      const partBuffers = await Promise.all(
        chunks.map(async (chunk, idx) => {
          const tmpPath = `${outPath}.part${idx}.mp3`;
          tmpFiles.push(tmpPath);
          await execFileAsync(
            'edge-tts',
            [`--voice=${edgeVoice}`, '--rate=+0%', '--text', chunk, '--write-media', tmpPath],
            { timeout: 28_000 },
          );
          if (!fs.existsSync(tmpPath) || fs.statSync(tmpPath).size < 128) {
            throw new Error(`edge-tts part ${idx} rỗng`);
          }
          return fs.readFileSync(tmpPath);
        }),
      );
      const merged = Buffer.concat(partBuffers);
      if (merged.length < 256) return false;
      fs.writeFileSync(outPath, merged);
      return true;
    } catch (err) {
      console.warn('[TtsService] edge-tts lỗi -> chuyển dự phòng:', err instanceof Error ? err.message : err);
      return false;
    } finally {
      for (const tf of tmpFiles) {
        try {
          if (fs.existsSync(tf)) fs.unlinkSync(tf);
        } catch {}
      }
    }
  }

  /**
   * Tầng 3: Google Vietnamese TTS MP3 (dự phòng khẩn cấp)
   */
  private async tryGoogleTts(text: string): Promise<Buffer | null> {
    const pieces = chunkTextForGoogleTts(text, 175);
    const buffers: Buffer[] = [];
    try {
      for (const piece of pieces) {
        const url = `https://translate.google.com/translate_tts?ie=UTF-8&q=${encodeURIComponent(piece)}&tl=vi&client=tw-ob`;
        const res = await fetch(url, {
          headers: {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
          },
          signal: AbortSignal.timeout(8000),
        });
        if (!res.ok) throw new Error(`Google TTS HTTP ${res.status}`);
        const arr = new Uint8Array(await res.arrayBuffer());
        if (arr.length > 0) buffers.push(Buffer.from(arr));
      }
      const merged = Buffer.concat(buffers);
      return merged.length >= 256 ? merged : null;
    } catch (err) {
      console.warn('[TtsService] Google TTS thất bại:', err instanceof Error ? err.message : err);
      return null;
    }
  }

  private normalizeTextForSpeech(text: string): string {
    return text
      .replace(/https?:\/\/(www\.)?tuvicuatoi\.com/gi, 'Tử Vi Của Tôi chấm com')
      .replace(/\btuvicuatoi\.com\b/gi, 'Tử Vi Của Tôi chấm com')
      .replace(/\bpalm_tuvi\b/gi, 'Tử Vi Của Tôi')
      .replace(/_/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  public async synthesize(
    text: string,
    voice = 'vi-VN-HoaiMyNeural',
    rate = '+15%',
  ): Promise<TtsSynthesizeResult | null> {
    const cleanText = this.normalizeTextForSpeech(text);
    if (!cleanText) return null;

    const preferVieNeu = voice.startsWith('vieneu:');
    const engineTag = preferVieNeu ? 'vn' : 'ed';

    const hash = crypto
      .createHash('sha256')
      .update(`v4|${engineTag}|${voice}|${cleanText}`)
      .digest('hex')
      .slice(0, 24);

    const wavPath = path.join(this.cacheDir, `${hash}.wav`);
    const mp3Path = path.join(this.cacheDir, `${hash}.mp3`);

    if (preferVieNeu && fs.existsSync(wavPath) && fs.statSync(wavPath).size > 256) {
      return {
        audioId: hash,
        filePath: wavPath,
        audioUrl: `/api/tts/${hash}.wav`,
        provider: 'vieneu-v3turbo',
      };
    }
    if (!preferVieNeu && fs.existsSync(mp3Path) && fs.statSync(mp3Path).size > 256) {
      return {
        audioId: hash,
        filePath: mp3Path,
        audioUrl: `/api/tts/${hash}.mp3`,
        provider: 'edge-tts',
      };
    }
    if (!preferVieNeu && fs.existsSync(wavPath) && fs.statSync(wavPath).size > 256) {
      return {
        audioId: hash,
        filePath: wavPath,
        audioUrl: `/api/tts/${hash}.wav`,
        provider: 'vieneu-v3turbo',
      };
    }

    const existingJob = this.inFlight.get(hash);
    if (existingJob) {
      return existingJob;
    }

    const job = (async (): Promise<TtsSynthesizeResult | null> => {
      if (preferVieNeu) {
        // Ưu tiên VieNeu-TTS v3turbo
        const vieneuRes = await this.tryVieNeuTts(cleanText, voice);
        if (vieneuRes) {
          const outPath = vieneuRes.ext === 'wav' ? wavPath : mp3Path;
          fs.writeFileSync(outPath, vieneuRes.buffer);
          return {
            audioId: hash,
            filePath: outPath,
            audioUrl: `/api/tts/${hash}.${vieneuRes.ext}`,
            provider: 'vieneu-v3turbo',
          };
        }
        // Fallback sang edge-tts nếu VieNeu chưa tải xong
        const edgeOk = await this.tryPythonEdgeTts(cleanText, voice, rate, mp3Path);
        if (edgeOk) {
          return {
            audioId: hash,
            filePath: mp3Path,
            audioUrl: `/api/tts/${hash}.mp3`,
            provider: 'edge-tts',
          };
        }
      } else {
        // Ưu tiên edge-tts (vi-VN-HoaiMyNeural / vi-VN-NamMinhNeural)
        const edgeOk = await this.tryPythonEdgeTts(cleanText, voice, rate, mp3Path);
        if (edgeOk) {
          return {
            audioId: hash,
            filePath: mp3Path,
            audioUrl: `/api/tts/${hash}.mp3`,
            provider: 'edge-tts',
          };
        }
        // Fallback sang VieNeu-TTS v3turbo nếu edge-tts bị lỗi mạng
        const vieneuRes = await this.tryVieNeuTts(cleanText, voice);
        if (vieneuRes) {
          const outPath = vieneuRes.ext === 'wav' ? wavPath : mp3Path;
          fs.writeFileSync(outPath, vieneuRes.buffer);
          return {
            audioId: hash,
            filePath: outPath,
            audioUrl: `/api/tts/${hash}.${vieneuRes.ext}`,
            provider: 'vieneu-v3turbo',
          };
        }
      }

      // Dự phòng cuối cùng: Google TTS (dùng hash riêng để KHÔNG bao giờ ghi đè cache giọng Nam!)
      const googleBuffer = await this.tryGoogleTts(cleanText);
      if (googleBuffer) {
        const gHash = crypto.createHash('sha256').update(`google|${cleanText}`).digest('hex').slice(0, 24);
        const gPath = path.join(this.cacheDir, `${gHash}.mp3`);
        fs.writeFileSync(gPath, googleBuffer);
        return {
          audioId: gHash,
          filePath: gPath,
          audioUrl: `/api/tts/${gHash}.mp3`,
          provider: 'google-tts',
        };
      }

      return null;
    })();

    this.inFlight.set(hash, job);
    try {
      return await job;
    } finally {
      this.inFlight.delete(hash);
    }
  }
}
