import { EventEmitter } from 'node:events';
import {
  ControlEvent,
  TikTokLiveConnection,
  WebcastEvent,
} from 'tiktok-live-connector';
import type { TikTokConnectionStatus } from '../types.js';

export interface IncomingChatEvent {
  uniqueId: string;
  nickname: string;
  avatarUrl: string;
  comment: string;
}

export interface IncomingGiftEvent {
  uniqueId: string;
  nickname: string;
  avatarUrl: string;
  giftName: string;
  repeatCount: number;
  coins: number;
}

function extractAvatarUrl(user: Record<string, unknown> | undefined): string {
  if (!user) return '';
  const avatarThumb = user.avatarThumb as { urlList?: string[]; url?: string[] } | undefined;
  if (avatarThumb?.urlList && Array.isArray(avatarThumb.urlList) && avatarThumb.urlList[0]) {
    return String(avatarThumb.urlList[0]);
  }
  const pic = user.profilePicture as { url?: string[] } | undefined;
  if (pic?.url && Array.isArray(pic.url) && pic.url[0]) {
    return String(pic.url[0]);
  }
  if (typeof user.profilePictureUrl === 'string') {
    return user.profilePictureUrl;
  }
  return '';
}

function extractUserIdentity(data: Record<string, unknown>): {
  uniqueId: string;
  nickname: string;
  avatarUrl: string;
} {
  const user = (data.user as Record<string, unknown> | undefined) || data;
  const uniqueId = String(
    user.displayId ||
      user.uniqueId ||
      data.uniqueId ||
      user.idStr ||
      user.id ||
      '',
  ).trim();
  const nickname = String(
    user.nickname || data.nickname || uniqueId || 'Khán giả',
  ).trim();

  return {
    uniqueId,
    nickname,
    avatarUrl: extractAvatarUrl(user),
  };
}

export class TikTokService extends EventEmitter {
  private connection: TikTokLiveConnection | null = null;
  private status: TikTokConnectionStatus = {
    state: 'disconnected',
    username: '',
    viewerCount: 0,
  };
  private readonly eulerStreamApiKey: string;

  constructor(eulerStreamApiKey = '') {
    super();
    this.eulerStreamApiKey = eulerStreamApiKey.trim();
  }

  public getStatus(): TikTokConnectionStatus {
    return { ...this.status };
  }

  private emitStatus(): void {
    this.emit('status', this.getStatus());
  }

  public async connect(rawUsername: string): Promise<TikTokConnectionStatus> {
    const username = rawUsername.trim().replace(/^@/, '');
    if (!username) {
      throw new Error('Vui lòng nhập TikTok @username đang phát trực tiếp');
    }

    await this.disconnect();

    this.status = {
      state: 'connecting',
      username,
      viewerCount: 0,
    };
    this.emitStatus();

    const options: Record<string, unknown> = {
      enableExtendedGiftInfo: true,
      processInitialData: false,
    };
    if (this.eulerStreamApiKey) {
      options.signApiKey = this.eulerStreamApiKey;
    }

    const conn = new TikTokLiveConnection(username, options);
    this.connection = conn;
    const emitter = conn as unknown as EventEmitter;

    emitter.on(ControlEvent.CONNECTED, (state: Record<string, unknown>) => {
      const roomInfo = (state?.roomInfo as Record<string, unknown> | undefined) || {};
      const initialViewers = Number(roomInfo.user_count ?? roomInfo.viewerCount ?? this.status.viewerCount ?? 0);
      this.status = {
        state: 'connected',
        username,
        roomId: state?.roomId ? String(state.roomId) : undefined,
        viewerCount: Number.isFinite(initialViewers) ? initialViewers : 0,
      };
      this.emitStatus();
    });

    emitter.on(ControlEvent.DISCONNECTED, () => {
      if (this.connection === conn) {
        this.status = {
          state: 'disconnected',
          username,
          viewerCount: 0,
        };
        this.emitStatus();
      }
    });

    emitter.on(ControlEvent.ERROR, (err: unknown) => {
      const msg =
        err instanceof Error
          ? err.message
          : typeof err === 'object' && err !== null && 'info' in err
            ? String((err as Record<string, unknown>).info)
            : String(err);
      this.status = {
        ...this.status,
        state: 'error',
        lastError: msg,
      };
      this.emitStatus();
    });

    // v2.6.0 protobuf trả về data.total (chuỗi số), v1/v2.0 trả về data.viewerCount
    emitter.on(WebcastEvent.ROOM_USER, (data: Record<string, unknown>) => {
      const rawCount = data?.total ?? data?.viewerCount;
      const count = Number(rawCount);
      if (Number.isFinite(count) && count >= 0) {
        this.status.viewerCount = count;
        this.emitStatus();
      }
    });

    emitter.on(WebcastEvent.STREAM_END, () => {
      this.status = {
        state: 'disconnected',
        username,
        viewerCount: 0,
        lastError: 'Phiên livestream TikTok đã kết thúc.',
      };
      this.emitStatus();
    });

    // v2.6.0 protobuf trả về data.content & data.user.displayId
    emitter.on(WebcastEvent.CHAT, (data: Record<string, unknown>) => {
      const identity = extractUserIdentity(data);
      const comment = String(data.content || data.comment || '').trim();
      if (!identity.uniqueId || !comment) return;

      const payload: IncomingChatEvent = {
        ...identity,
        comment,
      };
      this.emit('chat', payload);
    });

    // v2.6.0 protobuf trả về data.gift / data.giftDetails / data.extendedGiftInfo
    emitter.on(WebcastEvent.GIFT, (data: Record<string, unknown>) => {
      const giftObj =
        (data.gift as Record<string, unknown> | undefined) ||
        (data.giftDetails as Record<string, unknown> | undefined) ||
        (data.extendedGiftInfo as Record<string, unknown> | undefined) ||
        {};
      const giftType = Number(data.giftType ?? giftObj.type ?? giftObj.giftType ?? 0);
      const repeatEnd = Boolean(Number(data.repeatEnd ?? 0) === 1 || data.repeatEnd === true);

      // Bỏ qua các bước trung gian của combo streak để tránh cộng trùng xu
      if (giftType === 1 && !repeatEnd) {
        return;
      }

      const identity = extractUserIdentity(data);
      if (!identity.uniqueId) return;

      const common = (data.common as Record<string, unknown> | undefined) || {};
      const giftName = String(
        giftObj.name ||
          giftObj.giftName ||
          data.giftName ||
          common.describe ||
          `Quà #${data.giftId || ''}`,
      ).trim();

      const repeatCount = Math.max(1, Number(data.repeatCount ?? data.comboCount ?? 1));
      const diamondCount = Math.max(
        1,
        Number(giftObj.diamondCount ?? giftObj.diamond_count ?? data.diamondCount ?? 1),
      );

      const payload: IncomingGiftEvent = {
        ...identity,
        giftName,
        repeatCount,
        coins: diamondCount * repeatCount,
      };
      this.emit('gift', payload);
    });

    // Bắt thêm sự kiện thả tim & người vào phòng để bắn hiệu ứng động trên OBS Overlay
    emitter.on(WebcastEvent.LIKE, (data: Record<string, unknown>) => {
      const identity = extractUserIdentity(data);
      const count = Math.max(1, Number(data.likeCount ?? data.count ?? 1));
      this.emit('like', { ...identity, count });
    });

    emitter.on(WebcastEvent.MEMBER, (data: Record<string, unknown>) => {
      const identity = extractUserIdentity(data);
      if (!identity.uniqueId) return;
      this.emit('join', identity);
    });

    try {
      const state = await conn.connect();
      this.status = {
        state: 'connected',
        username,
        roomId: state?.roomId ? String(state.roomId) : undefined,
        viewerCount: this.status.viewerCount,
      };
      this.emitStatus();
      return this.getStatus();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      this.status = {
        state: 'error',
        username,
        viewerCount: 0,
        lastError: msg,
      };
      this.emitStatus();
      throw err;
    }
  }

  public async disconnect(): Promise<void> {
    if (this.connection) {
      try {
        this.connection.disconnect();
      } catch {
        // ignore disconnect errors
      }
      this.connection = null;
    }
    this.status = {
      state: 'disconnected',
      username: this.status.username,
      viewerCount: 0,
    };
    this.emitStatus();
  }
}
