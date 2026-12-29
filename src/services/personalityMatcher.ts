import fs from 'node:fs';
import path from 'node:path';
import type { PalaceData, TuViChart } from '../types.js';

interface PlainRuleEntry {
  id?: string;
  name?: string;
  match?: {
    role?: string;
    mode?: string;
    requirements?: {
      focal_palace?: string;
      stars_at_focal?: string[];
      stars?: string[];
    };
  };
  content?: string;
  plain_visible?: boolean;
  plain_summary?: string | null;
  plain_content?: string | null;
}

export interface PersonalityReading {
  displaySummary: string;
  spokenScript: string;
}

function normalizeStarName(name: string): string {
  return name
    .replace(/\([^)]*\)/g, '')
    .replace(/\[[^\]]*\]/g, '')
    .replace(/^L\./i, '')
    .trim()
    .toLowerCase();
}

/**
 * Chuyển văn phong sách tử vi ("Người có Tham Lang tọa thủ tại cung Mệnh sở hữu...")
 * thành văn phong nói trực tiếp, tự nhiên ("Bạn là người sở hữu...").
 */
function humanizePersonalityText(raw: string): string {
  let text = raw
    .replace(/[#*_`>~]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  // Loại bỏ mở đầu kiểu "Người có (sao) [Sao] tọa thủ tại cung Mệnh..." -> "Bạn là người..."
  text = text
    .replace(
      /^Người có\s+(?:sao\s+)?[^,.]{2,40}\s+(?:tọa thủ|ngự|an|đóng|cư)\s+(?:tại\s+)?cung\s+Mệnh\s+(?:sở hữu|mang trong mình|mang|có)\s+/i,
      'Bạn là người có ',
    )
    .replace(
      /^(?:Sao\s+)?[^,.]{2,40}\s+(?:tọa thủ|ngự|an|đóng|cư)\s+(?:tại\s+)?cung\s+Mệnh\s+(?:ban tặng cho bạn|mang đến cho bạn|giúp bạn có|tạo cho bạn|khiến bạn có|mang)\s+/i,
      'Bạn là người có ',
    )
    .replace(
      /^Khi\s+(?:sao\s+)?[^,.]{2,40}\s+(?:tọa thủ|ngự|an|đóng|cư|chiếu)[^,.]*cung\s+Mệnh[^,.]*,\s*/i,
      '',
    )
    .replace(/\b(?:tại\s+)?cung\s+Mệnh\b/gi, 'trong bản tính')
    .replace(/\blá số\s+(?:của\s+)?bạn\b/gi, 'bạn')
    .replace(/\s+/g, ' ')
    .trim();

  if (text && !/^[A-ZÀ-Ỹ]/.test(text)) {
    text = text.charAt(0).toUpperCase() + text.slice(1);
  }
  return text;
}

function takeSentences(text: string, count: number, maxChars: number): string {
  const sentences = text
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const picked: string[] = [];
  let len = 0;
  for (const s of sentences) {
    if (picked.length >= count) break;
    if (picked.length > 0 && len + s.length > maxChars) break;
    picked.push(s);
    len += s.length + 1;
  }
  return picked.join(' ').trim();
}

export class PersonalityMatcher {
  private readonly menhRules: PlainRuleEntry[] = [];

  constructor(rulesPlainDir?: string) {
    const candidateDirs = [
      rulesPlainDir,
      process.env.RULES_PLAIN_DIR,
      '/app/rules_plain',
      path.resolve(process.cwd(), '../tuvi/database/rules_plain'),
    ].filter(Boolean) as string[];

    for (const dir of candidateDirs) {
      const filePath = path.join(dir, '1_LUAN_CUNG_PLAIN.json');
      if (fs.existsSync(filePath)) {
        try {
          const raw = JSON.parse(fs.readFileSync(filePath, 'utf8')) as PlainRuleEntry[];
          this.menhRules = raw.filter(
            (r) =>
              r.plain_visible !== false &&
              r.match?.requirements?.focal_palace === 'Mệnh' &&
              Boolean(r.plain_content || r.content),
          );
          console.log(`[PersonalityMatcher] Đã nạp ${this.menhRules.length} luật tính cách Mệnh từ ${filePath}`);
          break;
        } catch (err) {
          console.warn('[PersonalityMatcher] Không đọc được 1_LUAN_CUNG_PLAIN.json:', err);
        }
      }
    }
  }

  public hasRules(): boolean {
    return this.menhRules.length > 0;
  }

  public buildPersonalityReading(viewerName: string, chart: TuViChart): PersonalityReading | null {
    if (this.menhRules.length === 0) return null;

    const menhPalace: PalaceData | undefined = Object.values(chart.palaces || {}).find((p) =>
      /mệnh/i.test(p.name),
    );
    if (!menhPalace) return null;

    const mainStars = (menhPalace.mainStars || []).map((s) => normalizeStarName(s.name));
    const auxStars = [...(menhPalace.luckyStars || []), ...(menhPalace.badStars || [])].map(normalizeStarName);
    const allStars = new Set([...mainStars, ...auxStars]);

    const matchedPrimary: PlainRuleEntry[] = [];
    const matchedAux: PlainRuleEntry[] = [];

    for (const rule of this.menhRules) {
      const reqStars = (rule.match?.requirements?.stars_at_focal || rule.match?.requirements?.stars || []).map(
        normalizeStarName,
      );
      if (reqStars.length === 0) continue;

      const allMatch = reqStars.every((s) => allStars.has(s));
      if (!allMatch) continue;

      if (rule.match?.mode === 'EXACT_PLACEMENT' && reqStars.some((s) => mainStars.includes(s))) {
        matchedPrimary.push(rule);
      } else if (rule.match?.mode === 'EXACT_PLACEMENT') {
        matchedAux.push(rule);
      }
    }

    const chosen = [...matchedPrimary, ...matchedAux].slice(0, 2);
    if (chosen.length === 0) return null;

    const firstRaw = chosen[0].plain_content || chosen[0].content || '';
    const firstParagraphs = firstRaw
      .split(/\n+/)
      .map((p) => p.trim())
      .filter(Boolean);

    const p1 = humanizePersonalityText(firstParagraphs[0] || firstRaw);
    const p2 = firstParagraphs[1] ? humanizePersonalityText(firstParagraphs[1]) : '';

    let extraNuance = '';
    if (chosen.length > 1) {
      const secondSummary = chosen[1].plain_summary || chosen[1].plain_content || '';
      extraNuance = takeSentences(humanizePersonalityText(secondSummary), 1, 200);
    }

    // Bản đọc giọng nói: 1 đoạn súc tích, tự nhiên về Tính cách (~320-400 ký tự để VieNeu-TTS v3turbo sinh nhanh trên CPU)
    const spokenParts = [
      `Chào bạn ${viewerName}.`,
      takeSentences(p1, 2, 240),
      p2 ? takeSentences(p2, 1, 130) : extraNuance ? takeSentences(extraNuance, 1, 130) : '',
      `Muốn xem trọn bộ chi tiết hơn, bạn nhớ ghé Tử Vi Của Tôi chấm com nhé.`,
    ].filter(Boolean);

    const spokenScript = spokenParts.join(' ').replace(/\s+/g, ' ').trim();

    // Bản hiển thị cố định trên màn hình (không cuộn): 2-3 câu cốt lõi vừa khít khung
    const displaySummary = takeSentences(
      [takeSentences(p1, 2, 240), p2 ? takeSentences(p2, 1, 110) : ''].filter(Boolean).join(' '),
      3,
      320,
    );

    return {
      displaySummary: displaySummary || takeSentences(spokenScript, 2, 210),
      spokenScript,
    };
  }
}
