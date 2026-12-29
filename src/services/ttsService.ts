import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { MsEdgeTTS, OUTPUT_FORMAT } from 'msedge-tts';

export interface TtsSynthesizeResult {
  audioId: string;
  filePath: string;
  audioUrl: string;
  provider: 'edge-tts' | 'google-tts';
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

  constructor(cacheDir: string) {
    this.cacheDir = cacheDir;
    fs.mkdirSync(this.cacheDir, { recursive: true });
  }

  public getAudioFilePath(audioId: string): string | null {
    if (!/^[a-f0-9]{16,64}$/i.test(audioId)) return null;
    const target = path.join(this.cacheDir, `${audioId}.mp3`);
    return fs.existsSync(target) ? target : null;
  }

  private async tryEdgeTts(text: string, voice: string, rate: string): Promise<Buffer | null> {
    const tts = new MsEdgeTTS({
      connectionTimeoutMs: 6000,
      synthesisTimeoutMs: 15_000,
    });
    try {
      await tts.setMetadata(voice, OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3);
      const { audioStream } = tts.toStream(text, { rate });
      const chunks: Buffer[] = [];
      await new Promise<void>((resolve, reject) => {
        audioStream.on('data', (chunk: Buffer) => chunks.push(Buffer.from(chunk)));
        audioStream.on('end', () => resolve());
        audioStream.on('error', (err: Error) => reject(err));
      });
      const buf = Buffer.concat(chunks);
      return buf.length >= 256 ? buf : null;
    } catch (err) {
      console.warn('[TtsService] Edge TTS fallback -> Google TTS:', err instanceof Error ? err.message : err);
      return null;
    } finally {
      try {
        tts.close();
      } catch {
        // ignore
      }
    }
  }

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
        if (!res.ok) {
          throw new Error(`Google TTS HTTP ${res.status}`);
        }
        const arr = new Uint8Array(await res.arrayBuffer());
        if (arr.length > 0) {
          buffers.push(Buffer.from(arr));
        }
      }
      const merged = Buffer.concat(buffers);
      return merged.length >= 256 ? merged : null;
    } catch (err) {
      console.warn('[TtsService] Google TTS thất bại, sẽ fallback trình duyệt:', err instanceof Error ? err.message : err);
      return null;
    }
  }

  public async synthesize(
    text: string,
    voice = 'vi-VN-HoaiMyNeural',
    rate = '+0%',
  ): Promise<TtsSynthesizeResult | null> {
    const cleanText = text.trim();
    if (!cleanText) return null;

    const hash = crypto
      .createHash('sha256')
      .update(`${voice}|${rate}|${cleanText}`)
      .digest('hex')
      .slice(0, 24);

    const filePath = path.join(this.cacheDir, `${hash}.mp3`);
    if (fs.existsSync(filePath) && fs.statSync(filePath).size > 256) {
      return {
        audioId: hash,
        filePath,
        audioUrl: `/api/tts/${hash}.mp3`,
        provider: 'edge-tts',
      };
    }

    const useEdgeFirst = process.env.TTS_PROVIDER === 'edge';
    if (useEdgeFirst) {
      const edgeBuffer = await Promise.race([
        this.tryEdgeTts(cleanText, voice, rate),
        new Promise<null>((resolve) => setTimeout(() => resolve(null), 8000)),
      ]);
      if (edgeBuffer) {
        fs.writeFileSync(filePath, edgeBuffer);
        return {
          audioId: hash,
          filePath,
          audioUrl: `/api/tts/${hash}.mp3`,
          provider: 'edge-tts',
        };
      }
    }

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
