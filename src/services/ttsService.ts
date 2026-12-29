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

  constructor(cacheDir: string) {
    this.cacheDir = cacheDir;
    this.vieneuUrl = (process.env.VIENEU_TTS_URL || '').trim().replace(/\/+$/, '');
    this.vieneuVoice = (process.env.VIENEU_VOICE || 'Ngọc Linh').trim();
    fs.mkdirSync(this.cacheDir, { recursive: true });
  }

  public getAudioFilePath(audioId: string): string | null {
    if (!/^[a-f0-9]{16,64}$/i.test(audioId)) return null;
    const target = path.join(this.cacheDir, `${audioId}.mp3`);
    return fs.existsSync(target) ? target : null;
  }

  /**
   * Tầng 1: VieNeu-TTS v3turbo (nếu cấu hình VIENEU_TTS_URL trỏ tới server VieNeu / RunPod / HF Space)
   */
  private async tryVieNeuTts(text: string, voice: string): Promise<Buffer | null> {
    if (!this.vieneuUrl) return null;
    try {
      const voiceName = voice.startsWith('vieneu:')
        ? voice.slice(7)
        : /NamMinh|male/i.test(voice)
          ? 'Thiện Minh'
          : this.vieneuVoice;
      const res = await fetch(`${this.vieneuUrl}/tts`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text,
          voice: voiceName,
          mode: 'v3turbo',
          format: 'mp3',
        }),
        signal: AbortSignal.timeout(20_000),
      });
      if (!res.ok) {
        throw new Error(`VieNeu HTTP ${res.status}`);
      }
      const ctype = res.headers.get('content-type') || '';
      if (ctype.includes('audio')) {
        const buf = Buffer.from(await res.arrayBuffer());
        return buf.length >= 256 ? buf : null;
      }
      return null;
    } catch (err) {
      console.warn('[TtsService] VieNeu-TTS v3turbo chưa sẵn sàng -> chuyển sang edge-tts:', err instanceof Error ? err.message : err);
      return null;
    }
  }

  /**
   * Tầng 2: Official Python edge-tts CLI (vi-VN-HoaiMyNeural / vi-VN-NamMinhNeural)
   */
  private async tryPythonEdgeTts(
    text: string,
    voice: string,
    rate: string,
    outPath: string,
  ): Promise<boolean> {
    const edgeVoice = voice.startsWith('vi-VN-') ? voice : 'vi-VN-HoaiMyNeural';
    // Xuất MP3 chuẩn 1.0x để trình duyệt/OBS điều chỉnh tốc độ realtime mượt mà từ Dashboard
    try {
      await execFileAsync(
        'edge-tts',
        [`--voice=${edgeVoice}`, '--rate=+0%', '--text', text, '--write-media', outPath],
        { timeout: 25_000 },
      );
      return fs.existsSync(outPath) && fs.statSync(outPath).size > 256;
    } catch (err) {
      console.warn('[TtsService] edge-tts fallback -> Google TTS:', err instanceof Error ? err.message : err);
      return false;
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

  public async synthesize(
    text: string,
    voice = 'vi-VN-HoaiMyNeural',
    rate = '+15%',
  ): Promise<TtsSynthesizeResult | null> {
    const cleanText = text.trim();
    if (!cleanText) return null;

    const hash = crypto
      .createHash('sha256')
      .update(`v2|${this.vieneuUrl ? 'vn' : 'ed'}|${voice}|${rate}|${cleanText}`)
      .digest('hex')
      .slice(0, 24);

    const filePath = path.join(this.cacheDir, `${hash}.mp3`);
    if (fs.existsSync(filePath) && fs.statSync(filePath).size > 256) {
      return {
        audioId: hash,
        filePath,
        audioUrl: `/api/tts/${hash}.mp3`,
        provider: this.vieneuUrl ? 'vieneu-v3turbo' : 'edge-tts',
      };
    }

    // 1. VieNeu-TTS v3turbo
    const vieneuBuf = await this.tryVieNeuTts(cleanText, voice);
    if (vieneuBuf) {
      fs.writeFileSync(filePath, vieneuBuf);
      return {
        audioId: hash,
        filePath,
        audioUrl: `/api/tts/${hash}.mp3`,
        provider: 'vieneu-v3turbo',
      };
    }

    // 2. Python edge-tts (vi-VN-HoaiMyNeural / vi-VN-NamMinhNeural)
    const edgeOk = await this.tryPythonEdgeTts(cleanText, voice, rate, filePath);
    if (edgeOk) {
      return {
        audioId: hash,
        filePath,
        audioUrl: `/api/tts/${hash}.mp3`,
        provider: 'edge-tts',
      };
    }

    // 3. Google TTS fallback
    const googleBuffer = await this.tryGoogleTts(cleanText);
    if (googleBuffer) {
      fs.writeFileSync(filePath, googleBuffer);
      return {
        audioId: hash,
        filePath,
        audioUrl: `/api/tts/${hash}.mp3`,
        provider: 'google-tts',
      };
    }

    return null;
  }
}
