import 'dotenv/config';
import fs from 'node:fs';
import http from 'node:http';
import { execFile } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import cors from 'cors';
import express from 'express';
import { Server as SocketIOServer } from 'socket.io';
import { parseLiveComment } from './parser/birthParser.js';
import { ReadingOrchestrator } from './services/readingOrchestrator.js';
import { TikTokService } from './services/tiktokService.js';
import { TtsService } from './services/ttsService.js';
import { TuViClient } from './services/tuviClient.js';
import { LedgerStore } from './store/ledgerStore.js';
import type { RuntimeConfig } from './types.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const PUBLIC_DIR = path.join(ROOT_DIR, 'public');
const DATA_DIR = path.join(ROOT_DIR, 'data');
const HOST_VIDEOS_DIR = path.join(DATA_DIR, 'host_videos');
fs.mkdirSync(HOST_VIDEOS_DIR, { recursive: true });

function getHostVideoManifest() {
  const result: Record<'male' | 'female', { talk: string | null; idle: string | null }> = {
    male: { talk: null, idle: null },
    female: { talk: null, idle: null },
  };
  for (const gender of ['male', 'female'] as const) {
    for (const kind of ['talk', 'idle'] as const) {
      for (const ext of ['mp4', 'webm']) {
        const fname = `host_${gender}_${kind}.${ext}`;
        const fpath = path.join(HOST_VIDEOS_DIR, fname);
        if (fs.existsSync(fpath)) {
          const stat = fs.statSync(fpath);
          if (stat.size > 1024) {
            result[gender][kind] = `/api/host-video/file/${fname}?v=${Math.floor(stat.mtimeMs)}`;
            break;
          }
        }
      }
    }
  }
  return result;
}

const PORT = Number(process.env.PORT || 3456);

const initialConfig: RuntimeConfig = {
  tiktokUsername: (process.env.TIKTOK_USERNAME || '').trim(),
  tuviApiBaseUrl: (process.env.TUVI_API_BASE_URL || 'http://127.0.0.1:1702').trim(),
  minCoinsPerReading: Math.max(0, Number(process.env.MIN_COINS_PER_READING ?? 0)),
  pendingCommentTtlMinutes: Math.max(1, Number(process.env.PENDING_COMMENT_TTL_MINUTES ?? 30)),
  ttsVoice: (process.env.TTS_VOICE || 'vieneu:Thiền Tâm Đức').trim(),
  ttsRate: (process.env.TTS_RATE || '+30%').trim(),
  autoPlay: true,
  idleReminderSeconds: Math.max(0, Number(process.env.IDLE_REMINDER_SECONDS ?? 10)),
  fxLevel: (process.env.FX_LEVEL === 'off' || process.env.FX_LEVEL === 'normal' ? process.env.FX_LEVEL : 'vivid'),
  hostAvatar: 'auto',
  overlayTheme: 'jade',
  autoThemeMinutes: 0,
  autoThemeOnReading: true,
  bgmEnabled: true,
  bgmVolume: 35,
};

const store = new LedgerStore(path.join(DATA_DIR, 'tiktok_tuvi.sqlite'));
const tuviClient = new TuViClient({
  baseUrl: initialConfig.tuviApiBaseUrl,
  internalSecret: process.env.TUVI_INTERNAL_SECRET,
  internalEngineSecret: process.env.TUVI_INTERNAL_ENGINE_SECRET,
});
const ttsService = new TtsService(path.join(DATA_DIR, 'tts_cache'));
const tiktokService = new TikTokService(process.env.EULERSTREAM_API_KEY);
const orchestrator = new ReadingOrchestrator({
  store,
  tuviClient,
  ttsService,
  config: initialConfig,
});

const app = express();
app.use(cors());
app.use(express.json({ limit: '1mb' }));
app.use(express.static(PUBLIC_DIR));

const server = http.createServer(app);
const io = new SocketIOServer(server, {
  cors: { origin: '*' },
});

// Wire TikTok events -> Orchestrator & Overlay FX
tiktokService.on('chat', (chat) => orchestrator.handleChat(chat));
tiktokService.on('gift', (gift) => orchestrator.handleGift(gift));
tiktokService.on('like', (like) => io.emit('viewer:like', like));
tiktokService.on('join', (join) => io.emit('viewer:join', join));
tiktokService.on('status', (status) => io.emit('tiktok:status', status));

// Old preview tabs also play audio from snapshots. Never broadcast a playable URL.
function previewSnapshot() {
  const snapshot = orchestrator.getSnapshot();
  return {
    ...snapshot,
    currentReading: snapshot.currentReading && { ...snapshot.currentReading, audioUrl: null },
    tiktok: tiktokService.getStatus(),
  };
}
let speakerId: string | undefined;
let speakerIsObs = false;
let speakerVisible = true;
let legacySpeaker = false;
orchestrator.on('stateChanged', () => io.emit('state:snapshot', previewSnapshot()));
orchestrator.on('feed', (event) => io.emit('feed:event', event));
orchestrator.on('giftAlert', (alert) => io.emit('gift:alert', alert));
orchestrator.on('reading:start', (payload) => {
  io.emit('reading:preview', { scriptTitle: payload.scriptTitle, ttsProvider: payload.ttsProvider });
  // Mọi tab đều hiển thị lá số / quẻ Kinh Dịch mới tức thì; chỉ 1 loa duy nhất phát âm thanh
  io.emit('reading:visual', { ...payload, audioUrl: null });
  if (speakerId) io.to(speakerId).emit(legacySpeaker ? 'reading:start' : 'obs:play', payload);
});
orchestrator.on('reading:stop', () => io.emit('reading:stop'));

io.on('connection', (socket) => {
  socket.emit('state:snapshot', previewSnapshot());
  // One-time migration for an OBS browser already on air during a server upgrade.
  if (process.env.TUVI_MIGRATE_OBS === '1' && process.platform === 'win32') {
    const detectObs = (port?: number) => {
    if (port && socket.request.socket.remoteAddress === '127.0.0.1') {
      execFile('powershell.exe', ['-NoProfile', '-Command',
        `Get-NetTCPConnection -LocalPort ${port} -RemotePort ${PORT} -State Established -ErrorAction SilentlyContinue | ForEach-Object { (Get-Process -Id $_.OwningProcess).ProcessName }`
      ], {windowsHide:true, timeout:15000}, (_, output) => {
        if (socket.connected && !speakerId && output.trim() === 'obs-browser-page') {
          speakerId = socket.id;
          speakerIsObs = true;
          speakerVisible = true;
          legacySpeaker = true;
        }
      });
    }
    };
    detectObs(socket.request.socket.remotePort);
    socket.conn.once('upgrade', transport => {
      if (transport.name === 'websocket') detectObs(transport.req?.socket.remotePort);
    });
  }
  socket.on('obs:ready', (meta?: { isObs?: boolean; visible?: boolean; force?: boolean; replayCurrent?: boolean }) => {
    const isObs = meta?.isObs !== false;
    const visible = meta?.visible !== false;
    const force = meta?.force === true;
    const canTakeOver =
      !speakerId ||
      speakerId === socket.id ||
      (isObs && !speakerIsObs) ||
      (!speakerIsObs && (force || visible));

    if (canTakeOver) {
      if (speakerId && speakerId !== socket.id) {
        io.to(speakerId).emit('obs:selected', false);
      }
      speakerId = socket.id;
      speakerIsObs = isObs;
      speakerVisible = isObs ? true : visible;
      legacySpeaker = false;
      console.log(`[AudioSpeaker] Đã chọn loa duy nhất: ${socket.id} (OBS=${isObs}, visible=${speakerVisible})`);
    }
    const selected = speakerId === socket.id;
    socket.emit('obs:selected', selected);
    if (selected && meta?.replayCurrent) {
      const current = orchestrator.getSnapshot().currentReading;
      if (current && current.audioUrl) {
        socket.emit('obs:play', current);
      }
    }
  });
  socket.on('obs:visibility', (meta?: { visible?: boolean }) => {
    if (speakerId === socket.id && !speakerIsObs) {
      speakerVisible = Boolean(meta?.visible);
    }
  });
  socket.on('disconnect', () => {
    if (speakerId === socket.id) {
      speakerId = undefined;
      speakerIsObs = false;
      speakerVisible = false;
      io.emit('obs:request');
    }
  });

  socket.on('reading:finished', (data: { queueId?: string } | undefined) => {
    if (socket.id === speakerId) orchestrator.notifyPlaybackFinished(data?.queueId);
  });
});

// Pages
app.get('/', (_req, res) => {
  res.redirect('/dashboard');
});
app.get('/dashboard', (_req, res) => {
  res.sendFile(path.join(PUBLIC_DIR, 'dashboard.html'));
});
app.get('/overlay', (_req, res) => {
  res.sendFile(path.join(PUBLIC_DIR, 'overlay.html'));
});

// Audio endpoint for OBS Browser Source (.mp3 hoặc .wav 48kHz từ VieNeu-TTS v3turbo)
app.get('/api/tts/:audioFile', (req, res) => {
  const audioFile = String(req.params.audioFile || '');
  const filePath = ttsService.getAudioFilePath(audioFile);
  if (!filePath) {
    res.status(404).json({ success: false, error: 'Không tìm thấy file âm thanh TTS' });
    return;
  }
  const isWav = filePath.toLowerCase().endsWith('.wav');
  res.setHeader('Content-Type', isWav ? 'audio/wav' : 'audio/mpeg');
  res.setHeader('Cache-Control', 'public, max-age=86400');
  res.sendFile(filePath);
});

// Status & Health
app.get('/api/status', async (_req, res) => {
  const [tuviHealth, vieneuStatus] = await Promise.all([
    tuviClient.healthCheck(),
    ttsService.getVieNeuStatus(),
  ]);
  res.json({
    success: true,
    tuviHealth,
    obsAudioConnected: Boolean(speakerId),
    obsAudioLegacy: Boolean(speakerId && legacySpeaker),
    vieneu: vieneuStatus,
    tiktok: tiktokService.getStatus(),
    ...orchestrator.getSnapshot(),
  });
});

// TikTok connect / disconnect
app.post('/api/tiktok/connect', async (req, res) => {
  const username = String(req.body?.username || '').trim();
  if (!username) {
    res.status(400).json({ success: false, error: 'Thiếu username TikTok' });
    return;
  }
  orchestrator.updateConfig({ tiktokUsername: username.replace(/^@/, '') });
  try {
    const status = await tiktokService.connect(username);
    res.json({ success: true, status });
  } catch (err) {
    res.status(502).json({
      success: false,
      error: err instanceof Error ? err.message : 'Không kết nối được TikTok Live',
      status: tiktokService.getStatus(),
    });
  }
});

app.post('/api/tiktok/disconnect', async (_req, res) => {
  await tiktokService.disconnect();
  res.json({ success: true, status: tiktokService.getStatus() });
});

// Runtime Config (đồng bộ realtime cả tốc độ & giọng đọc khi bấm Lưu cấu hình)
app.post('/api/config', async (req, res) => {
  const body = req.body || {};
  const prevConfig = orchestrator.getConfig();
  const updated = orchestrator.updateConfig({
    ...(body.tuviApiBaseUrl !== undefined ? { tuviApiBaseUrl: String(body.tuviApiBaseUrl) } : {}),
    ...(body.minCoinsPerReading !== undefined ? { minCoinsPerReading: Number(body.minCoinsPerReading) } : {}),
    ...(body.pendingCommentTtlMinutes !== undefined ? { pendingCommentTtlMinutes: Number(body.pendingCommentTtlMinutes) } : {}),
    ...(body.ttsVoice !== undefined ? { ttsVoice: String(body.ttsVoice) } : {}),
    ...(body.ttsRate !== undefined ? { ttsRate: String(body.ttsRate) } : {}),
    ...(body.autoPlay !== undefined ? { autoPlay: Boolean(body.autoPlay) } : {}),
    ...(body.idleReminderSeconds !== undefined ? { idleReminderSeconds: Math.max(0, Math.min(120, Number(body.idleReminderSeconds))) } : {}),
    ...(body.fxLevel === 'off' || body.fxLevel === 'normal' || body.fxLevel === 'vivid' ? { fxLevel: body.fxLevel } : {}),
  });

  if (body.idleReminderSeconds !== undefined || body.fxLevel !== undefined) {
    io.emit('overlay:fx', {
      idleReminderSeconds: updated.idleReminderSeconds,
      fxLevel: updated.fxLevel,
    });
  }

  if (body.ttsRate !== undefined && updated.ttsRate !== prevConfig.ttsRate) {
    const m = String(updated.ttsRate).match(/([+-]?\d+)\s*%/);
    const playbackRate = m ? Math.min(1.75, Math.max(0.75, 1 + Number(m[1]) / 100)) : 1.2;
    io.emit('playback:rate', { playbackRate, ttsRate: updated.ttsRate });
  }

  if (body.ttsVoice !== undefined && updated.ttsVoice !== prevConfig.ttsVoice) {
    io.emit('voice:changed', { ttsVoice: updated.ttsVoice });
    void orchestrator.switchVoiceRealtime(updated.ttsVoice);
  }

  const tuviHealth = await tuviClient.healthCheck();
  res.json({ success: true, config: updated, tuviHealth });
});

// Mock Simulator (test tặng xu & comment không cần lên Live thật)
app.post('/api/simulate/gift', (req, res) => {
  const uniqueId = String(req.body?.uniqueId || 'khach_test').trim();
  const nickname = String(req.body?.nickname || uniqueId).trim();
  const giftName = String(req.body?.giftName || 'Hoa Hồng').trim();
  const coins = Math.max(1, Number(req.body?.coins || 1));
  const repeatCount = Math.max(1, Number(req.body?.repeatCount || 1));

  orchestrator.handleGift({
    uniqueId,
    nickname,
    avatarUrl: '',
    giftName,
    repeatCount,
    coins,
  });

  res.json({ success: true });
});

app.post('/api/simulate/chat', (req, res) => {
  const uniqueId = String(req.body?.uniqueId || 'khach_test').trim();
  const nickname = String(req.body?.nickname || uniqueId).trim();
  const comment = String(req.body?.comment || '').trim();
  if (!comment) {
    res.status(400).json({ success: false, error: 'Thiếu nội dung comment' });
    return;
  }

  orchestrator.handleChat({
    uniqueId,
    nickname,
    avatarUrl: '',
    comment,
  }, { allowDuplicate: true });

  res.json({ success: true });
});

// Host bấm lập lá số / gieo quẻ thủ công
app.post('/api/queue/manual', (req, res) => {
  const nickname = String(req.body?.nickname || 'Khách mời').trim();
  const comment = String(req.body?.comment || '').trim();
  const parsed = parseLiveComment(comment);
  if (!parsed.matched || !parsed.data) {
    res.status(400).json({
      success: false,
      error: parsed.hint || 'Sai định dạng! Tử Vi: 15/08/1995 14h nam · Kinh Dịch: quẻ công việc tháng này',
    });
    return;
  }
  const item = orchestrator.enqueueManual({
    uniqueId: String(req.body?.uniqueId || 'host_manual'),
    nickname,
    request: parsed.data,
  });
  res.json({ success: true, item });
});

// Playback Controls
app.post('/api/playback/skip', (_req, res) => {
  orchestrator.skipCurrent();
  res.json({ success: true });
});

app.post('/api/playback/replay', (_req, res) => {
  orchestrator.replayCurrent();
  res.json({ success: true });
});

app.post('/api/playback/rate', (req, res) => {
  const raw = Number(req.body?.playbackRate);
  if (!Number.isFinite(raw)) {
    res.status(400).json({ success: false, error: 'playbackRate không hợp lệ' });
    return;
  }
  const playbackRate = Math.min(1.75, Math.max(0.75, Math.round(raw * 100) / 100));
  const pct = Math.round((playbackRate - 1) * 100);
  const ttsRate = `${pct >= 0 ? '+' : ''}${pct}%`;
  orchestrator.updateConfig({ ttsRate });
  io.emit('playback:rate', { playbackRate, ttsRate });
  res.json({ success: true, playbackRate, ttsRate });
});

app.post('/api/playback/voice', async (req, res) => {
  const ttsVoice = String(req.body?.ttsVoice || '').trim();
  if (!ttsVoice) {
    res.status(400).json({ success: false, error: 'Thiếu ttsVoice' });
    return;
  }
  io.emit('voice:changed', { ttsVoice });
  const updated = await orchestrator.switchVoiceRealtime(ttsVoice);
  res.json({ success: true, ttsVoice, currentReading: updated });
});

// Tạo audio động theo đúng giọng đọc hiện tại (Nam/Nữ) cho lá số mẫu & lời nhắc khi rảnh
app.post('/api/tts/speak', async (req, res) => {
  const text = String(req.body?.text || '').trim();
  if (!text) {
    res.status(400).json({ success: false, error: 'Thiếu text' });
    return;
  }
  const cfg = orchestrator.getConfig();
  const voice = String(req.body?.ttsVoice || cfg.ttsVoice || 'vi-VN-HoaiMyNeural').trim();
  const result = await ttsService.synthesize(text, voice, cfg.ttsRate);
  if (!result) {
    res.status(503).json({ success: false, error: 'Chưa tạo được giọng đọc' });
    return;
  }
  res.json({ success: true, audioUrl: result.audioUrl, provider: result.provider, voice });
});

// === API Video MC Người Thật (Upload file hoặc dán link MP4/WebM từ mạng để nhép miệng khi MC nói) ===
app.get('/api/host-video/list', (_req, res) => {
  res.json({ success: true, videos: getHostVideoManifest() });
});

app.get('/api/host-video/file/:fileName', (req, res) => {
  const fname = path.basename(String(req.params.fileName || ''));
  if (!/^host_(male|female)_(talk|idle)\.(mp4|webm)$/.test(fname)) {
    res.status(400).json({ error: 'Tên file không hợp lệ' });
    return;
  }
  const fpath = path.join(HOST_VIDEOS_DIR, fname);
  if (!fs.existsSync(fpath)) {
    res.status(404).json({ error: 'Không tìm thấy video MC' });
    return;
  }
  res.setHeader('Cache-Control', 'no-cache');
  res.sendFile(fpath);
});

app.post(
  '/api/host-video/upload/:gender/:kind',
  express.raw({ type: ['video/*', 'application/octet-stream'], limit: '60mb' }),
  (req, res) => {
    const gender = req.params.gender === 'male' ? 'male' : req.params.gender === 'female' ? 'female' : null;
    const kind = req.params.kind === 'talk' ? 'talk' : req.params.kind === 'idle' ? 'idle' : null;
    if (!gender || !kind) {
      res.status(400).json({ success: false, error: 'Tham số gender/kind không hợp lệ' });
      return;
    }
    const buf = Buffer.isBuffer(req.body) ? req.body : null;
    if (!buf || buf.length < 1024) {
      res.status(400).json({ success: false, error: 'File video rỗng hoặc không hợp lệ' });
      return;
    }
    const ctype = String(req.headers['content-type'] || '').toLowerCase();
    const ext = ctype.includes('webm') ? 'webm' : 'mp4';
    // Xóa file cũ khác đuôi nếu có
    for (const oldExt of ['mp4', 'webm']) {
      const oldPath = path.join(HOST_VIDEOS_DIR, `host_${gender}_${kind}.${oldExt}`);
      if (fs.existsSync(oldPath)) fs.unlinkSync(oldPath);
    }
    const outPath = path.join(HOST_VIDEOS_DIR, `host_${gender}_${kind}.${ext}`);
    fs.writeFileSync(outPath, buf);
    const videos = getHostVideoManifest();
    io.emit('host:video:updated', videos);
    res.json({ success: true, videos, size: buf.length });
  },
);

app.post('/api/host-video/from-url', async (req, res) => {
  const gender = req.body?.gender === 'male' ? 'male' : req.body?.gender === 'female' ? 'female' : null;
  const kind = req.body?.kind === 'talk' ? 'talk' : req.body?.kind === 'idle' ? 'idle' : null;
  const rawUrl = String(req.body?.url || '').trim();
  if (!gender || !kind || !/^https?:\/\//i.test(rawUrl)) {
    res.status(400).json({ success: false, error: 'URL video không hợp lệ (cần http:// hoặc https://)' });
    return;
  }
  try {
    const resp = await fetch(rawUrl, {
      headers: { 'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36' },
      signal: AbortSignal.timeout(45_000),
    });
    if (!resp.ok) {
      res.status(400).json({ success: false, error: `Không tải được video (HTTP ${resp.status})` });
      return;
    }
    const ctype = (resp.headers.get('content-type') || '').toLowerCase();
    const buf = Buffer.from(await resp.arrayBuffer());
    if (buf.length < 4096 || buf.length > 60 * 1024 * 1024) {
      res.status(400).json({ success: false, error: 'Kích thước video không hợp lệ (cần 4KB – 60MB)' });
      return;
    }
    const ext = ctype.includes('webm') || rawUrl.toLowerCase().includes('.webm') ? 'webm' : 'mp4';
    for (const oldExt of ['mp4', 'webm']) {
      const oldPath = path.join(HOST_VIDEOS_DIR, `host_${gender}_${kind}.${oldExt}`);
      if (fs.existsSync(oldPath)) fs.unlinkSync(oldPath);
    }
    const outPath = path.join(HOST_VIDEOS_DIR, `host_${gender}_${kind}.${ext}`);
    fs.writeFileSync(outPath, buf);
    const videos = getHostVideoManifest();
    io.emit('host:video:updated', videos);
    res.json({ success: true, videos, size: buf.length });
  } catch (err) {
    res.status(500).json({ success: false, error: err instanceof Error ? err.message : 'Lỗi tải video' });
  }
});

app.delete('/api/host-video/:gender/:kind', (req, res) => {
  const gender = req.params.gender === 'male' ? 'male' : req.params.gender === 'female' ? 'female' : null;
  const kind = req.params.kind === 'talk' ? 'talk' : req.params.kind === 'idle' ? 'idle' : null;
  if (!gender || !kind) {
    res.status(400).json({ success: false, error: 'Tham số không hợp lệ' });
    return;
  }
  for (const ext of ['mp4', 'webm']) {
    const fpath = path.join(HOST_VIDEOS_DIR, `host_${gender}_${kind}.${ext}`);
    if (fs.existsSync(fpath)) fs.unlinkSync(fpath);
  }
  const videos = getHostVideoManifest();
  io.emit('host:video:updated', videos);
  res.json({ success: true, videos });
});

// Điều khiển hiệu ứng chống tĩnh & auto nói khi rảnh realtime
app.post('/api/overlay/fx', (req, res) => {
  const body = req.body || {};
  const patch: Partial<RuntimeConfig> = {};
  if (body.idleReminderSeconds !== undefined) {
    const sec = Number(body.idleReminderSeconds);
    if (Number.isFinite(sec)) {
      patch.idleReminderSeconds = Math.max(0, Math.min(120, Math.round(sec)));
    }
  }
  if (body.fxLevel === 'off' || body.fxLevel === 'normal' || body.fxLevel === 'vivid') {
    patch.fxLevel = body.fxLevel;
  }
  if (body.hostAvatar === 'auto' || body.hostAvatar === 'female' || body.hostAvatar === 'male' || body.hostAvatar === 'off') {
    patch.hostAvatar = body.hostAvatar;
  }
  const validThemes = ['jade', 'crimson', 'pine', 'night', 'peach', 'temple'] as const;
  if (typeof body.overlayTheme === 'string' && (validThemes as readonly string[]).includes(body.overlayTheme)) {
    patch.overlayTheme = body.overlayTheme as RuntimeConfig['overlayTheme'];
  }
  if (body.autoThemeMinutes !== undefined) {
    const mins = Number(body.autoThemeMinutes);
    if (Number.isFinite(mins)) {
      patch.autoThemeMinutes = Math.max(0, Math.min(60, Math.round(mins)));
    }
  }
  if (body.autoThemeOnReading !== undefined) {
    patch.autoThemeOnReading = Boolean(body.autoThemeOnReading);
  }
  if (body.bgmEnabled !== undefined) {
    patch.bgmEnabled = Boolean(body.bgmEnabled);
  }
  if (body.bgmVolume !== undefined) {
    const vol = Number(body.bgmVolume);
    if (Number.isFinite(vol)) {
      patch.bgmVolume = Math.max(0, Math.min(100, Math.round(vol)));
    }
  }
  const updated = Object.keys(patch).length > 0 ? orchestrator.updateConfig(patch) : orchestrator.getConfig();
  const action = typeof body.action === 'string' ? body.action : undefined;
  io.emit('overlay:fx', {
    idleReminderSeconds: updated.idleReminderSeconds,
    fxLevel: updated.fxLevel,
    hostAvatar: updated.hostAvatar,
    overlayTheme: updated.overlayTheme,
    autoThemeMinutes: updated.autoThemeMinutes,
    autoThemeOnReading: updated.autoThemeOnReading,
    bgmEnabled: updated.bgmEnabled,
    bgmVolume: updated.bgmVolume,
    ttsVoice: updated.ttsVoice,
    ...(action ? { action } : {}),
  });
  res.json({
    success: true,
    idleReminderSeconds: updated.idleReminderSeconds,
    fxLevel: updated.fxLevel,
    hostAvatar: updated.hostAvatar,
    overlayTheme: updated.overlayTheme,
    autoThemeMinutes: updated.autoThemeMinutes,
    autoThemeOnReading: updated.autoThemeOnReading,
    bgmEnabled: updated.bgmEnabled,
    bgmVolume: updated.bgmVolume,
    action: action || null,
  });
});

server.listen(PORT, process.env.TUVI_BIND_HOST || '::', () => {
  console.log(`\n🔮 TuVi TikTok Live Server đã chạy tại: http://localhost:${PORT}`);
  console.log(`   📺 OBS Browser Source (9:16): http://localhost:${PORT}/overlay`);
  console.log(`   🎛️  Dashboard điều khiển:     http://localhost:${PORT}/dashboard`);
  console.log(`   🔗 Palm_tuvi API:            ${initialConfig.tuviApiBaseUrl}\n`);

  if (initialConfig.tiktokUsername) {
    tiktokService.connect(initialConfig.tiktokUsername).catch((err) => {
      console.warn('[Startup] Chưa kết nối được TikTok Live lúc khởi động:', err instanceof Error ? err.message : err);
    });
  }
});
