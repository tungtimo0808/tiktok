import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { ParsedLiveRequest, PendingCommentRecord, ViewerWallet } from '../types.js';

export interface GiftLogRecord {
  id: number;
  uniqueId: string;
  nickname: string;
  giftName: string;
  repeatCount: number;
  coins: number;
  createdAt: number;
}

export interface ReadingHistoryRecord {
  id: string;
  uniqueId: string;
  nickname: string;
  birthSummary: string;
  topic: string;
  coinsSpent: number;
  spokenScript: string;
  createdAt: number;
}

export class LedgerStore {
  private readonly db: DatabaseSync;

  constructor(dbFilePath: string) {
    if (dbFilePath !== ':memory:') {
      fs.mkdirSync(path.dirname(dbFilePath), { recursive: true });
    }
    this.db = new DatabaseSync(dbFilePath);
    this.initSchema();
  }

  private initSchema(): void {
    this.db.exec(`
      PRAGMA journal_mode = WAL;

      CREATE TABLE IF NOT EXISTS viewer_wallets (
        unique_id TEXT PRIMARY KEY,
        nickname TEXT NOT NULL,
        avatar_url TEXT NOT NULL DEFAULT '',
        coin_balance INTEGER NOT NULL DEFAULT 0,
        total_coins_gifted INTEGER NOT NULL DEFAULT 0,
        total_readings INTEGER NOT NULL DEFAULT 0,
        updated_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS gift_logs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        unique_id TEXT NOT NULL,
        nickname TEXT NOT NULL,
        gift_name TEXT NOT NULL,
        repeat_count INTEGER NOT NULL,
        coins INTEGER NOT NULL,
        created_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS pending_comments (
        unique_id TEXT PRIMARY KEY,
        nickname TEXT NOT NULL,
        avatar_url TEXT NOT NULL DEFAULT '',
        birth_info_json TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        expires_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS reading_history (
        id TEXT PRIMARY KEY,
        unique_id TEXT NOT NULL,
        nickname TEXT NOT NULL,
        birth_summary TEXT NOT NULL,
        topic TEXT NOT NULL,
        coins_spent INTEGER NOT NULL,
        spoken_script TEXT NOT NULL,
        created_at INTEGER NOT NULL
      );
    `);
  }

  public close(): void {
    this.db.close();
  }

  public normalizeUserId(uniqueId: string): string {
    return uniqueId.trim().replace(/^@/, '').toLowerCase();
  }

  public getWallet(uniqueId: string): ViewerWallet | null {
    const uid = this.normalizeUserId(uniqueId);
    const row = this.db
      .prepare(
        `SELECT unique_id, nickname, avatar_url, coin_balance, total_coins_gifted, total_readings, updated_at
         FROM viewer_wallets WHERE unique_id = ?`,
      )
      .get(uid) as Record<string, unknown> | undefined;

    if (!row) return null;
    return {
      uniqueId: String(row.unique_id),
      nickname: String(row.nickname),
      avatarUrl: String(row.avatar_url || ''),
      coinBalance: Number(row.coin_balance || 0),
      totalCoinsGifted: Number(row.total_coins_gifted || 0),
      totalReadings: Number(row.total_readings || 0),
      updatedAt: Number(row.updated_at || 0),
    };
  }

  public recordGift(params: {
    uniqueId: string;
    nickname: string;
    avatarUrl?: string;
    giftName: string;
    repeatCount: number;
    coins: number;
  }): ViewerWallet {
    const uid = this.normalizeUserId(params.uniqueId);
    const now = Date.now();
    const safeCoins = Math.max(0, Math.floor(params.coins));
    const safeRepeat = Math.max(1, Math.floor(params.repeatCount));
    const avatar = params.avatarUrl || '';

    this.db
      .prepare(
        `INSERT INTO viewer_wallets (unique_id, nickname, avatar_url, coin_balance, total_coins_gifted, total_readings, updated_at)
         VALUES (?, ?, ?, ?, ?, 0, ?)
         ON CONFLICT(unique_id) DO UPDATE SET
           nickname = excluded.nickname,
           avatar_url = CASE WHEN excluded.avatar_url <> '' THEN excluded.avatar_url ELSE viewer_wallets.avatar_url END,
           coin_balance = viewer_wallets.coin_balance + excluded.coin_balance,
           total_coins_gifted = viewer_wallets.total_coins_gifted + excluded.total_coins_gifted,
           updated_at = excluded.updated_at`,
      )
      .run(uid, params.nickname || uid, avatar, safeCoins, safeCoins, now);

    this.db
      .prepare(
        `INSERT INTO gift_logs (unique_id, nickname, gift_name, repeat_count, coins, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
      )
      .run(uid, params.nickname || uid, params.giftName, safeRepeat, safeCoins, now);

    return this.getWallet(uid)!;
  }

  public savePendingComment(params: {
    uniqueId: string;
    nickname: string;
    avatarUrl?: string;
    request: ParsedLiveRequest;
    ttlMinutes: number;
  }): PendingCommentRecord {
    const uid = this.normalizeUserId(params.uniqueId);
    const now = Date.now();
    const expiresAt = now + Math.max(1, params.ttlMinutes) * 60_000;

    this.db
      .prepare(
        `INSERT INTO pending_comments (unique_id, nickname, avatar_url, birth_info_json, created_at, expires_at)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(unique_id) DO UPDATE SET
           nickname = excluded.nickname,
           avatar_url = excluded.avatar_url,
           birth_info_json = excluded.birth_info_json,
           created_at = excluded.created_at,
           expires_at = excluded.expires_at`,
      )
      .run(uid, params.nickname || uid, params.avatarUrl || '', JSON.stringify(params.request), now, expiresAt);

    return {
      uniqueId: uid,
      nickname: params.nickname || uid,
      avatarUrl: params.avatarUrl || '',
      request: params.request,
      createdAt: now,
      expiresAt,
    };
  }

  private normalizeParsedRequest(raw: Record<string, unknown>): ParsedLiveRequest {
    if (raw.kind === 'kinh_dich') return raw as unknown as ParsedLiveRequest;
    return { kind: 'tuvi', ...raw } as unknown as ParsedLiveRequest;
  }

  public getActivePendingComment(uniqueId: string): PendingCommentRecord | null {
    const uid = this.normalizeUserId(uniqueId);
    const now = Date.now();
    const row = this.db
      .prepare(
        `SELECT unique_id, nickname, avatar_url, birth_info_json, created_at, expires_at
         FROM pending_comments WHERE unique_id = ? AND expires_at > ?`,
      )
      .get(uid, now) as Record<string, unknown> | undefined;

    if (!row) return null;
    try {
      const parsed = JSON.parse(String(row.birth_info_json)) as Record<string, unknown>;
      return {
        uniqueId: String(row.unique_id),
        nickname: String(row.nickname),
        avatarUrl: String(row.avatar_url || ''),
        request: this.normalizeParsedRequest(parsed),
        createdAt: Number(row.created_at),
        expiresAt: Number(row.expires_at),
      };
    } catch {
      return null;
    }
  }

  public clearPendingComment(uniqueId: string): void {
    const uid = this.normalizeUserId(uniqueId);
    this.db.prepare(`DELETE FROM pending_comments WHERE unique_id = ?`).run(uid);
  }

  public consumeCoinsForReading(
    uniqueId: string,
    requiredCoins: number,
  ): { ok: true; coinsSpent: number; remainingBalance: number } | { ok: false; currentBalance: number } {
    const uid = this.normalizeUserId(uniqueId);
    const cost = Math.max(0, Math.floor(requiredCoins));

    if (cost === 0) {
      this.clearPendingComment(uid);
      const wallet = this.getWallet(uid);
      return { ok: true, coinsSpent: 0, remainingBalance: wallet?.coinBalance ?? 0 };
    }

    const wallet = this.getWallet(uid);
    const currentBalance = wallet?.coinBalance ?? 0;
    if (currentBalance < cost) {
      return { ok: false, currentBalance };
    }

    const now = Date.now();
    this.db
      .prepare(
        `UPDATE viewer_wallets
         SET coin_balance = coin_balance - ?,
             total_readings = total_readings + 1,
             updated_at = ?
         WHERE unique_id = ? AND coin_balance >= ?`,
      )
      .run(cost, now, uid, cost);

    this.clearPendingComment(uid);

    const updated = this.getWallet(uid);
    return {
      ok: true,
      coinsSpent: cost,
      remainingBalance: updated?.coinBalance ?? 0,
    };
  }

  public recordReadingHistory(entry: ReadingHistoryRecord): void {
    this.db
      .prepare(
        `INSERT OR REPLACE INTO reading_history
         (id, unique_id, nickname, birth_summary, topic, coins_spent, spoken_script, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        entry.id,
        this.normalizeUserId(entry.uniqueId),
        entry.nickname,
        entry.birthSummary,
        entry.topic,
        entry.coinsSpent,
        entry.spokenScript,
        entry.createdAt,
      );
  }

  public listWallets(limit = 50): ViewerWallet[] {
    const rows = this.db
      .prepare(
        `SELECT unique_id, nickname, avatar_url, coin_balance, total_coins_gifted, total_readings, updated_at
         FROM viewer_wallets
         ORDER BY coin_balance DESC, total_coins_gifted DESC, updated_at DESC
         LIMIT ?`,
      )
      .all(limit) as Array<Record<string, unknown>>;

    return rows.map((row) => ({
      uniqueId: String(row.unique_id),
      nickname: String(row.nickname),
      avatarUrl: String(row.avatar_url || ''),
      coinBalance: Number(row.coin_balance || 0),
      totalCoinsGifted: Number(row.total_coins_gifted || 0),
      totalReadings: Number(row.total_readings || 0),
      updatedAt: Number(row.updated_at || 0),
    }));
  }

  public listPendingComments(limit = 30): PendingCommentRecord[] {
    const now = Date.now();
    const rows = this.db
      .prepare(
        `SELECT unique_id, nickname, avatar_url, birth_info_json, created_at, expires_at
         FROM pending_comments
         WHERE expires_at > ?
         ORDER BY created_at DESC
         LIMIT ?`,
      )
      .all(now, limit) as Array<Record<string, unknown>>;

    const results: PendingCommentRecord[] = [];
    for (const row of rows) {
      try {
        const parsed = JSON.parse(String(row.birth_info_json)) as Record<string, unknown>;
        results.push({
          uniqueId: String(row.unique_id),
          nickname: String(row.nickname),
          avatarUrl: String(row.avatar_url || ''),
          request: this.normalizeParsedRequest(parsed),
          createdAt: Number(row.created_at),
          expiresAt: Number(row.expires_at),
        });
      } catch {
        // skip corrupted row
      }
    }
    return results;
  }

  public listRecentReadings(limit = 30): ReadingHistoryRecord[] {
    const rows = this.db
      .prepare(
        `SELECT id, unique_id, nickname, birth_summary, topic, coins_spent, spoken_script, created_at
         FROM reading_history
         ORDER BY created_at DESC
         LIMIT ?`,
      )
      .all(limit) as Array<Record<string, unknown>>;

    return rows.map((row) => ({
      id: String(row.id),
      uniqueId: String(row.unique_id),
      nickname: String(row.nickname),
      birthSummary: String(row.birth_summary),
      topic: String(row.topic),
      coinsSpent: Number(row.coins_spent || 0),
      spokenScript: String(row.spoken_script),
      createdAt: Number(row.created_at),
    }));
  }
}
