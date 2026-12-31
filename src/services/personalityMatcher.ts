import type {
  KinhDichCastData,
  ParsedBirthInfo,
  ParsedKinhDichInfo,
  TuViChart,
} from '../types.js';
import { LivestreamDb } from './livestreamDb.js';
import { LivestreamNarrator, type LivestreamReadingResult } from './livestreamNarrator.js';

export type PersonalityReading = LivestreamReadingResult;

export class PersonalityMatcher {
  private readonly db: LivestreamDb;
  private readonly narrator: LivestreamNarrator;

  constructor(rulesPlainDir?: string, dbPath?: string) {
    this.db = new LivestreamDb({ rulesPlainDir, dbPath });
    this.narrator = new LivestreamNarrator(this.db);
    const stats = this.db.getStats();
    console.log(
      `[PersonalityMatcher] DB Livestream sẵn sàng: ${stats.totalRules} luật (${Object.entries(stats.palaces)
        .map(([k, v]) => `${k}:${v}`)
        .join(', ')}) + ${stats.starProfiles} hồ sơ văn nói sao.`,
    );
  }

  public hasRules(): boolean {
    const stats = this.db.getStats();
    return stats.totalRules > 0 || stats.starProfiles > 0;
  }

  public buildPersonalityReading(
    viewerName: string,
    chart: TuViChart,
    birthInfo?: ParsedBirthInfo,
  ): PersonalityReading | null {
    return this.narrator.buildTuViLivestreamReading(viewerName, chart, birthInfo);
  }

  public buildKinhDichReading(
    viewerName: string,
    req: ParsedKinhDichInfo,
    cast: KinhDichCastData,
  ): PersonalityReading {
    return this.narrator.buildKinhDichLivestreamReading(viewerName, req, cast);
  }
}
