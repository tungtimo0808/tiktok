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
      /^Người có\s+(?:sao\s+)?[^,.]{2,40}\s+(?:tọa thủ|ngự|an|đóng|cư)\s+(?:tại\s+)?cung\s+Mệnh\s+/i,
      'Bạn là người ',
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

    const chosen = [...matchedPrimary, ...matchedAux].slice(0, 3);
    if (chosen.length === 0) return null;

    const firstRaw = chosen[0].plain_content || chosen[0].content || '';
    const firstParagraphs = firstRaw
      .split(/\n+/)
      .map((p) => p.trim())
      .filter(Boolean);

    const p1 = humanizePersonalityText(firstParagraphs[0] || firstRaw);
    const p2 = firstParagraphs[1] ? humanizePersonalityText(firstParagraphs[1]) : '';
    const p3 = firstParagraphs[2] ? humanizePersonalityText(firstParagraphs[2]) : '';

    let secondText = '';
    if (chosen.length > 1) {
      const secondRaw = chosen[1].plain_content || chosen[1].plain_summary || '';
      const secondParas = secondRaw.split(/\n+/).map((p) => p.trim()).filter(Boolean);
      const s1 = humanizePersonalityText(secondParas[0] || secondRaw);
      const s2 = secondParas[1] ? humanizePersonalityText(secondParas[1]) : '';
      secondText = [takeSentences(s1, 3, 320), s2 ? takeSentences(s2, 2, 220) : ''].filter(Boolean).join(' ');
    }

    let thirdText = '';
    if (chosen.length > 2) {
      const thirdRaw = chosen[2].plain_summary || chosen[2].plain_content || '';
      thirdText = takeSentences(humanizePersonalityText(thirdRaw), 2, 200);
    }

    // 1. Bản hiển thị cố định trên màn hình (~460-540 ký tự, 7-8 dòng vừa khít khung, không cuộn)
    const displayCombined = [
      takeSentences(p1, 3, 360),
      p2 ? takeSentences(p2, 2, 220) : '',
      secondText ? takeSentences(secondText, 1, 180) : '',
    ]
      .filter(Boolean)
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim();

    const displaySummary = takeSentences(displayCombined, 6, 540);

    // 2. Bản luận giải thật để giọng AI đọc (~900-1150 ký tự — sâu, đầy đủ từ các sao cung Mệnh trong Palm_tuvi)
    const fullSpokenBody = [
      takeSentences(p1, 4, 480),
      p2 ? takeSentences(p2, 3, 360) : '',
      p3 ? takeSentences(p3, 2, 260) : '',
      secondText,
      thirdText,
    ]
      .filter(Boolean)
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim();

    const spokenBodyTrimmed = takeSentences(fullSpokenBody, 11, 1100);

    const spokenScript = [
      `Chào bạn ${viewerName}.`,
      spokenBodyTrimmed,
      `Muốn xem trọn bộ chi tiết hơn, bạn nhớ ghé Tử Vi Của Tôi chấm com nhé.`,
    ]
      .filter(Boolean)
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim();

    return {
      displaySummary: displaySummary || takeSentences(spokenScript, 4, 480),
      spokenScript,
    };
  }
}
