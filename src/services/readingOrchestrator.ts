import crypto from 'node:crypto';
import { EventEmitter } from 'node:events';
import { parseLiveComment } from '../parser/birthParser.js';
import type { LedgerStore } from '../store/ledgerStore.js';
import type {
  LiveFeedEvent,
  LiveReadingPayload,
  ParsedLiveRequest,
  QueueItem,
  RuntimeConfig,
} from '../types.js';
import type { IncomingChatEvent, IncomingGiftEvent } from './tiktokService.js';
import type { TtsService } from './ttsService.js';
import type { TuViClient } from './tuviClient.js';

function summarizeRequest(req: ParsedLiveRequest): string {
  if (req.kind === 'kinh_dich') {
    return `Quẻ Kinh Dịch: "${req.question}"`;
  }
  const cal = req.calendarType === 'lunar' ? ' ÂL' : '';
  return `${req.day}/${req.month}/${req.year}${cal} · ${req.hourLabel} · ${req.gender} (${req.topicLabel})`;
}

export class ReadingOrchestrator extends EventEmitter {
  private readonly store: LedgerStore;
  private readonly tuviClient: TuViClient;
  private readonly ttsService: TtsService;
  private config: RuntimeConfig;

  private queue: QueueItem[] = [];
  private consecutiveReadings = 0;
  private processingItem: QueueItem | null = null;
  private currentReading: LiveReadingPayload | null = null;
  private isProcessing = false;
  private playbackDoneResolver: (() => void) | null = null;
  private playbackSafetyTimer: NodeJS.Timeout | null = null;
  private recentFeed: LiveFeedEvent[] = [];

  constructor(params: {
    store: LedgerStore;
    tuviClient: TuViClient;
    ttsService: TtsService;
    config: RuntimeConfig;
  }) {
    super();
    this.store = params.store;
    this.tuviClient = params.tuviClient;
    this.ttsService = params.ttsService;
    this.config = { ...params.config };
  }

  public getConfig(): RuntimeConfig {
    return { ...this.config };
  }

  public updateConfig(partial: Partial<RuntimeConfig>): RuntimeConfig {
    this.config = {
      ...this.config,
      ...partial,
      minCoinsPerReading: Math.max(0, Math.floor(Number(partial.minCoinsPerReading ?? this.config.minCoinsPerReading))),
      pendingCommentTtlMinutes: Math.max(1, Math.floor(Number(partial.pendingCommentTtlMinutes ?? this.config.pendingCommentTtlMinutes))),
    };
    if (partial.tuviApiBaseUrl) {
      this.tuviClient.updateBaseUrl(partial.tuviApiBaseUrl);
    }
    this.emit('stateChanged');
    return this.getConfig();
  }

  public getSnapshot() {
    return {
      config: this.getConfig(),
      queue: this.queue,
      currentReading: this.currentReading,
      wallets: this.store.listWallets(40),
      pendingComments: this.store.listPendingComments(20),
      recentReadings: this.store.listRecentReadings(20),
      recentFeed: this.recentFeed,
    };
  }

  private pushFeed(event: Omit<LiveFeedEvent, 'id' | 'timestamp'>): void {
    const full: LiveFeedEvent = {
      ...event,
      id: crypto.randomUUID(),
      timestamp: Date.now(),
    };
    this.recentFeed = [full, ...this.recentFeed].slice(0, 80);
    this.emit('feed', full);
  }

  public handleGift(gift: IncomingGiftEvent): void {
    const wallet = this.store.recordGift({
      uniqueId: gift.uniqueId,
      nickname: gift.nickname,
      avatarUrl: gift.avatarUrl,
      giftName: gift.giftName,
      repeatCount: gift.repeatCount,
      coins: gift.coins,
    });

    this.pushFeed({
      type: 'gift',
      uniqueId: wallet.uniqueId,
      nickname: wallet.nickname,
      avatarUrl: wallet.avatarUrl,
      coins: gift.coins,
      text: `Tặng ${gift.giftName} x${gift.repeatCount} (+${gift.coins} xu · Số dư: ${wallet.coinBalance} xu)`,
    });

    this.emit('giftAlert', {
      uniqueId: wallet.uniqueId,
      nickname: wallet.nickname,
      avatarUrl: wallet.avatarUrl,
      giftName: gift.giftName,
      repeatCount: gift.repeatCount,
      coins: gift.coins,
      newBalance: wallet.coinBalance,
    });

    const pending = this.store.getActivePendingComment(wallet.uniqueId);
    if (pending && wallet.coinBalance >= this.config.minCoinsPerReading) {
      const consumed = this.store.consumeCoinsForReading(
        wallet.uniqueId,
        this.config.minCoinsPerReading,
      );
      if (consumed.ok) {
        this.enqueueItem({
          uniqueId: wallet.uniqueId,
          nickname: wallet.nickname,
          avatarUrl: wallet.avatarUrl || pending.avatarUrl,
          request: pending.request,
          coinsSpent: consumed.coinsSpent,
          priority: gift.coins,
        });
      }
    } else {
      this.emit('stateChanged');
    }
  }

  public handleChat(chat: IncomingChatEvent, options?: { allowDuplicate?: boolean }): void {
    this.pushFeed({
      type: 'chat',
      uniqueId: chat.uniqueId,
      nickname: chat.nickname,
      avatarUrl: chat.avatarUrl,
      text: chat.comment,
    });

    const parsed = parseLiveComment(chat.comment);
    if (!parsed.matched || !parsed.data) {
      if (parsed.hint) {
        this.pushFeed({
          type: 'system',
          uniqueId: chat.uniqueId,
          nickname: chat.nickname,
          text: `Gợi ý cho @${chat.uniqueId}: ${parsed.hint}`,
        });
      }
      return;
    }

    const request = parsed.data;
    // Chống trừ xu trùng khi khách spam liên tục trên live thật; chế độ giả lập Dashboard (allowDuplicate) luôn cho test thoải mái.
    if (!options?.allowDuplicate) {
      const user = this.store.normalizeUserId(chat.uniqueId);
      const summary = summarizeRequest(request);
      const same = (item: QueueItem | LiveReadingPayload) =>
        item.uniqueId === user && summarizeRequest(item.request) === summary;
      if (this.queue.some(same) ||
          (this.processingItem && same(this.processingItem)) ||
          this.store.listRecentReadings(100).some(item =>
            item.uniqueId === user && item.birthSummary === summary &&
            Date.now() - item.createdAt < 90000)) {
        this.pushFeed({
          type: 'system',
          uniqueId: chat.uniqueId,
          nickname: chat.nickname,
          text: `Bỏ qua bình luận trùng vừa xử lý của ${chat.nickname} (${summary}).`,
        });
        return;
      }
    }
    const consumed = this.store.consumeCoinsForReading(
      chat.uniqueId,
      this.config.minCoinsPerReading,
    );

    if (consumed.ok) {
      this.enqueueItem({
        uniqueId: this.store.normalizeUserId(chat.uniqueId),
        nickname: chat.nickname,
        avatarUrl: chat.avatarUrl,
        request,
        coinsSpent: consumed.coinsSpent,
        priority: consumed.coinsSpent,
      });
    } else {
      this.store.savePendingComment({
        uniqueId: chat.uniqueId,
        nickname: chat.nickname,
        avatarUrl: chat.avatarUrl,
        request,
        ttlMinutes: this.config.pendingCommentTtlMinutes,
      });

      const missing = Math.max(0, this.config.minCoinsPerReading - consumed.currentBalance);
      this.pushFeed({
        type: 'system',
        uniqueId: chat.uniqueId,
        nickname: chat.nickname,
        text: `Đã lưu yêu cầu của ${chat.nickname} (${summarizeRequest(request)}). Cần thêm ${missing} xu để tự động lên sóng!`,
      });
      this.emit('stateChanged');
    }
  }

  public enqueueManual(params: {
    uniqueId: string;
    nickname: string;
    request: ParsedLiveRequest;
    coinsSpent?: number;
  }): QueueItem {
    return this.enqueueItem({
      uniqueId: this.store.normalizeUserId(params.uniqueId || 'host_manual'),
      nickname: params.nickname || 'Khách mời',
      avatarUrl: '',
      request: params.request,
      coinsSpent: params.coinsSpent ?? 0,
      priority: 9999,
    });
  }

  private enqueueItem(params: {
    uniqueId: string;
    nickname: string;
    avatarUrl: string;
    request: ParsedLiveRequest;
    coinsSpent: number;
    priority: number;
  }): QueueItem {
    const item: QueueItem = {
      id: crypto.randomUUID(),
      uniqueId: params.uniqueId,
      nickname: params.nickname,
      avatarUrl: params.avatarUrl,
      request: params.request,
      coinsSpent: params.coinsSpent,
      priority: params.priority,
      status: 'queued',
      createdAt: Date.now(),
    };

    this.queue.push(item);
    this.queue.sort((a, b) => b.priority - a.priority || a.createdAt - b.createdAt);

    this.pushFeed({
      type: 'reading',
      uniqueId: item.uniqueId,
      nickname: item.nickname,
      avatarUrl: item.avatarUrl,
      coins: item.coinsSpent,
      text: `Đã vào hàng đợi: ${summarizeRequest(item.request)}`,
    });

    this.emit('stateChanged');
    void this.kickWorker();
    return item;
  }

  public notifyPlaybackFinished(queueId?: string): void {
    if (queueId && this.currentReading && this.currentReading.queueId !== queueId) {
      return;
    }
    if (this.playbackSafetyTimer) {
      clearTimeout(this.playbackSafetyTimer);
      this.playbackSafetyTimer = null;
    }
    if (this.playbackDoneResolver) {
      const resolve = this.playbackDoneResolver;
      this.playbackDoneResolver = null;
      resolve();
    }
  }

  public skipCurrent(): void {
    this.emit('reading:stop');
    this.notifyPlaybackFinished();
  }

  public replayCurrent(): void {
    if (!this.currentReading) return;
    this.emit('reading:start', this.currentReading);
  }

  public async switchVoiceRealtime(ttsVoice: string): Promise<LiveReadingPayload | null> {
    this.updateConfig({ ttsVoice });
    if (!this.currentReading) return null;

    const switchingPayload: LiveReadingPayload = {
      ...this.currentReading,
      audioUrl: null,
      ttsProvider: 'synthesizing',
    };
    this.currentReading = switchingPayload;
    this.emit('reading:start', switchingPayload);
    this.emit('stateChanged');

    const ttsResult = await this.ttsService.synthesize(
      switchingPayload.spokenScript,
      this.config.ttsVoice,
      this.config.ttsRate,
    );

    if (!this.currentReading || this.currentReading.queueId !== switchingPayload.queueId) {
      return this.currentReading;
    }

    this.currentReading = {
      ...this.currentReading,
      audioUrl: ttsResult?.audioUrl ?? null,
      ttsProvider: ttsResult ? ttsResult.provider : 'browser-fallback',
    };
    this.emit('reading:start', this.currentReading);
    this.emit('stateChanged');
    return this.currentReading;
  }

  private async kickWorker(): Promise<void> {
    if (this.isProcessing || !this.config.autoPlay) return;
    const next = this.queue.shift();
    if (!next) return;

    this.isProcessing = true;
    this.processingItem = next;
    next.status = 'processing';
    this.emit('stateChanged');

    try {
      const result =
        next.request.kind === 'kinh_dich'
          ? await this.tuviClient.castAndReadKinhDich(next.nickname, next.request)
          : await this.tuviClient.generateChartAndReading(next.nickname, next.request);

      const includeGuide = ++this.consecutiveReadings >= 3;
      if (includeGuide) this.consecutiveReadings = 0;
      const spokenScript = result.spokenScript + (includeGuide
        ? ' Để xem tử vi, hãy bình luận theo cú pháp ghim trên màn hình, gồm ngày, tháng, năm sinh, giờ sinh và giới tính. Để xem lá số chi tiết, hãy truy cập tử vi của tôi chấm com.'
        : '');
      const basePayload: LiveReadingPayload = {
        kind: result.kind,
        queueId: next.id,
        uniqueId: next.uniqueId,
        nickname: next.nickname,
        avatarUrl: next.avatarUrl,
        request: next.request,
        coinsSpent: next.coinsSpent,
        ...(result.kind === 'tuvi' ? { chart: result.chart } : { kinhDich: result.kinhDich }),
        scriptTitle: result.scriptTitle,
        displaySummary: result.displaySummary,
        spokenScript,
        scriptSegments: result.scriptSegments,
        audioUrl: null,
        ttsProvider: 'synthesizing',
        createdAt: Date.now(),
      };

      // Hiển thị ngay lá số & phần luận lên OBS (<0.5s) trong lúc chờ tổng hợp giọng đọc
      this.currentReading = basePayload;
      next.status = 'playing';
      this.emit('reading:start', basePayload);
      this.emit('stateChanged');

      const ttsResult = await this.ttsService.synthesize(
        spokenScript,
        this.config.ttsVoice,
        this.config.ttsRate,
      );

      const payload: LiveReadingPayload = {
        ...basePayload,
        audioUrl: ttsResult?.audioUrl ?? null,
        ttsProvider: ttsResult ? ttsResult.provider : 'browser-fallback',
      };

      this.store.recordReadingHistory({
        id: next.id,
        uniqueId: next.uniqueId,
        nickname: next.nickname,
        birthSummary: summarizeRequest(next.request),
        topic: next.request.kind === 'kinh_dich' ? 'Kinh Dịch' : next.request.topicLabel,
        coinsSpent: next.coinsSpent,
        spokenScript: result.spokenScript,
        createdAt: payload.createdAt,
      });

      this.currentReading = payload;
      this.emit('reading:start', payload);
      this.emit('stateChanged');

      const estimatedMs = Math.min(180_000, Math.max(25_000, spokenScript.length * 105));
      await new Promise<void>((resolve) => {
        this.playbackDoneResolver = resolve;
        this.playbackSafetyTimer = setTimeout(() => {
          this.playbackSafetyTimer = null;
          this.playbackDoneResolver = null;
          resolve();
        }, estimatedMs);
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error('[Orchestrator] Lỗi xử lý yêu cầu:', msg);
      this.pushFeed({
        type: 'system',
        uniqueId: next.uniqueId,
        nickname: next.nickname,
        text: `Lỗi gọi Palm_tuvi cho ${next.nickname}: ${msg}`,
      });
    } finally {
      this.isProcessing = false;
      this.processingItem = null;
      if (!this.queue.length) this.consecutiveReadings = 0;
      this.emit('stateChanged');
      if (this.queue.length > 0 && this.config.autoPlay) {
        setTimeout(() => void this.kickWorker(), 1200);
      }
    }
  }
}
