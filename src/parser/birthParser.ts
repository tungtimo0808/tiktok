import type {
  CalendarType,
  CommentParseResult,
  Gender,
  ParsedKinhDichInfo,
  ReadingTopic,
} from '../types.js';

const BRANCH_TO_HOUR: Array<{ pattern: RegExp; hour: string; label: string }> = [
  { pattern: /\bgio\s+ty\b/i, hour: 'Tý', label: 'Giờ Tý (23h-01h)' },
  { pattern: /\b(?:gio\s+)?suu\b/i, hour: 'Sửu', label: 'Giờ Sửu (01h-03h)' },
  { pattern: /\bgio\s+dan\b/i, hour: 'Dần', label: 'Giờ Dần (03h-05h)' },
  { pattern: /\b(?:gio\s+)?mao\b/i, hour: 'Mão', label: 'Giờ Mão (05h-07h)' },
  { pattern: /\b(?:gio\s+)?thin\b/i, hour: 'Thìn', label: 'Giờ Thìn (07h-09h)' },
  { pattern: /\bgio\s+ti\b/i, hour: 'Tỵ', label: 'Giờ Tỵ (09h-11h)' },
  { pattern: /\b(?:gio\s+)?ngo\b/i, hour: 'Ngọ', label: 'Giờ Ngọ (11h-13h)' },
  { pattern: /\b(?:gio\s+)?mui\b/i, hour: 'Mùi', label: 'Giờ Mùi (13h-15h)' },
  { pattern: /\bgio\s+than\b/i, hour: 'Thân', label: 'Giờ Thân (15h-17h)' },
  { pattern: /\b(?:gio\s+)?dau\b/i, hour: 'Dậu', label: 'Giờ Dậu (17h-19h)' },
  { pattern: /\b(?:gio\s+)?tuat\b/i, hour: 'Tuất', label: 'Giờ Tuất (19h-21h)' },
  { pattern: /\b(?:gio\s+)?hoi\b/i, hour: 'Hợi', label: 'Giờ Hợi (21h-23h)' },
];

const TOPIC_RULES: Array<{ topic: ReadingTopic; label: string; pattern: RegExp }> = [
  { topic: 'tinh_duyen', label: 'Tình Duyên & Hôn Nhân', pattern: /\b(tinh duyen|hon nhan|phu the|vo chong|nguoi yeu|tinh cam)\b/i },
  { topic: 'tai_loc', label: 'Tài Lộc & Tiền Bạc', pattern: /\b(tai loc|tai bach|tien bac|kinh doanh|lam an|giau)\b/i },
  { topic: 'cong_danh', label: 'Công Danh & Sự Nghiệp', pattern: /\b(cong danh|su nghiep|quan loc|cong viec|nghe nghiep)\b/i },
  { topic: 'suc_khoe', label: 'Sức Khỏe & Bình An', pattern: /\b(suc khoe|tat ach|binh an)\b/i },
  { topic: 'nam_nay', label: 'Vận Hạn Năm Nay', pattern: /\b(nam nay|tieu han|luu nien|van han|han nam)\b/i },
];

export function stripVietnameseAccents(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D');
}

function isValidCalendarDate(day: number, month: number, year: number): boolean {
  if (year < 1920 || year > 2026) return false;
  if (month < 1 || month > 12) return false;
  if (day < 1 || day > 31) return false;
  const dt = new Date(Date.UTC(year, month - 1, day));
  return (
    dt.getUTCFullYear() === year &&
    dt.getUTCMonth() + 1 === month &&
    dt.getUTCDate() === day
  );
}

function parseKinhDichComment(rawComment: string, normalized: string): ParsedKinhDichInfo | null {
  const prefixMatch = normalized.match(/^(?:(?:xin|xem|hoi|gieo)\s+)?(?:que|kinh\s*dich|luc\s*hao|mai\s*hoa)\b[:\s-]*(.*)$/i);
  if (!prefixMatch) return null;

  // Lấy phần câu hỏi gốc (giữ nguyên dấu tiếng Việt) bằng cách bỏ prefix tương ứng ở đầu chuỗi gốc
  const rawWithoutPrefix = rawComment
    .trim()
    .replace(/^(?:(?:xin|xem|hỏi|hoi|gieo)\s+)?(?:quẻ|que|kinh\s*dịch|kinh\s*dich|lục\s*hào|luc\s*hao|mai\s*hoa)(?:[\s:-]+)/iu, '')
    .trim();

  if (rawWithoutPrefix.length < 3) {
    return null;
  }

  // Hỗ trợ Mai Hoa theo 2 hoặc 3 con số ở đầu câu hỏi: VD "quẻ 18 29 công việc tháng này"
  const numMatch = rawWithoutPrefix.match(/^(\d{1,4})[\s,/-]+(\d{1,4})(?:[\s,/-]+(\d{1,4}))?\s+(.+)$/);
  if (numMatch) {
    const firstNumber = Number(numMatch[1]);
    const secondNumber = Number(numMatch[2]);
    const thirdNumber = numMatch[3] ? Number(numMatch[3]) : undefined;
    const question = numMatch[4].trim();
    if (firstNumber >= 1 && secondNumber >= 1 && question.length >= 3) {
      return {
        kind: 'kinh_dich',
        method: 'mai_hoa_numbers',
        firstNumber,
        secondNumber,
        thirdNumber,
        question,
        rawComment: rawComment.trim(),
      };
    }
  }

  return {
    kind: 'kinh_dich',
    method: 'three_coins',
    question: rawWithoutPrefix,
    rawComment: rawComment.trim(),
  };
}

function parseDateFromText(normalized: string): { day: number; month: number; year: number; matchedText: string } | null {
  const dmy = normalized.match(/\b(\d{1,2})\s*[\/\-.]\s*(\d{1,2})\s*[\/\-.]\s*(\d{4})\b/);
  if (dmy) {
    const day = Number(dmy[1]);
    const month = Number(dmy[2]);
    const year = Number(dmy[3]);
    if (isValidCalendarDate(day, month, year)) {
      return { day, month, year, matchedText: dmy[0] };
    }
  }

  const ymd = normalized.match(/\b(\d{4})\s*[\/\-.]\s*(\d{1,2})\s*[\/\-.]\s*(\d{1,2})\b/);
  if (ymd) {
    const year = Number(ymd[1]);
    const month = Number(ymd[2]);
    const day = Number(ymd[3]);
    if (isValidCalendarDate(day, month, year)) {
      return { day, month, year, matchedText: ymd[0] };
    }
  }

  const verbose = normalized.match(/\bngay\s+(\d{1,2})\s+thang\s+(\d{1,2})\s+nam\s+(\d{4})\b/i);
  if (verbose) {
    const day = Number(verbose[1]);
    const month = Number(verbose[2]);
    const year = Number(verbose[3]);
    if (isValidCalendarDate(day, month, year)) {
      return { day, month, year, matchedText: verbose[0] };
    }
  }

  return null;
}

function parseHourFromText(restNormalized: string): { hour: string; label: string; matchedText: string } | null {
  const numeric = restNormalized.match(
    /\b(\d{1,2})\s*(?:(?::|h|g|gio)\s*(\d{1,2})?|(?::|h|g|gio))\s*(sang|chieu|toi|dem|am|pm)?\b/i,
  );
  if (numeric) {
    let h = Number(numeric[1]);
    const m = numeric[2] ? Number(numeric[2]) : 0;
    const period = (numeric[3] || '').toLowerCase();

    if (m >= 0 && m <= 59) {
      if ((period === 'chieu' || period === 'toi' || period === 'pm') && h >= 1 && h <= 11) {
        h += 12;
      } else if (period === 'am' && h === 12) {
        h = 0;
      }
      if (h >= 0 && h <= 23) {
        const hh = String(h).padStart(2, '0');
        const mm = String(m).padStart(2, '0');
        return { hour: `${hh}:${mm}`, label: `${hh}:${mm}`, matchedText: numeric[0] };
      }
    }
  }

  for (const item of BRANCH_TO_HOUR) {
    const match = restNormalized.match(item.pattern);
    if (match) {
      return { hour: item.hour, label: item.label, matchedText: match[0] };
    }
  }

  return null;
}

function parseGenderFromText(restNormalized: string): Gender | null {
  if (/\b(nam|trai|male)\b/i.test(restNormalized)) return 'Nam';
  if (/\b(nu|gai|female)\b/i.test(restNormalized)) return 'Nữ';
  return null;
}

function parseCalendarType(restNormalized: string): CalendarType {
  if (/\b(am lich|am|al|lunar)\b/i.test(restNormalized)) return 'lunar';
  return 'solar';
}

function parseTopic(restNormalized: string): { topic: ReadingTopic; label: string } {
  for (const rule of TOPIC_RULES) {
    if (rule.pattern.test(restNormalized)) {
      return { topic: rule.topic, label: rule.label };
    }
  }
  return { topic: 'tong_quan', label: 'Tổng Quan Bản Mệnh' };
}

/**
 * Phân tích bình luận TikTok hỗ trợ cả 2 chế độ:
 * 1. Kinh Dịch: "quẻ công việc tháng này", "gieo quẻ 18 29 tình duyên"
 * 2. Tử Vi:     "15/08/1995 14h nam tình duyên", "15-8-1995 giờ ngọ nữ al"
 */
export function parseLiveComment(rawComment: string): CommentParseResult {
  const trimmed = (rawComment || '').trim();
  if (!trimmed || trimmed.length < 5) {
    return { matched: false };
  }

  const normalized = stripVietnameseAccents(trimmed).toLowerCase();

  // 1. Ưu tiên nhận diện cú pháp Kinh Dịch / Gieo Quẻ
  const kinhDich = parseKinhDichComment(trimmed, normalized);
  if (kinhDich) {
    return { matched: true, data: kinhDich };
  }

  // 2. Nhận diện cú pháp Tử Vi ngày giờ sinh
  if (trimmed.length < 8) {
    return { matched: false };
  }

  const datePart = parseDateFromText(normalized);
  if (!datePart) {
    return { matched: false };
  }

  const rest = normalized.replace(datePart.matchedText, ' ').trim();
  const hourPart = parseHourFromText(rest);
  if (!hourPart) {
    return {
      matched: false,
      hint: 'Thiếu giờ sinh! Mẫu chuẩn: 15/08/1995 14h nam',
    };
  }

  const afterHour = rest.replace(hourPart.matchedText, ' ').trim();
  const gender = parseGenderFromText(afterHour);
  if (!gender) {
    return {
      matched: false,
      hint: 'Thiếu giới tính (nam/nữ)! Mẫu chuẩn: 15/08/1995 14h nam',
    };
  }

  const calendarType = parseCalendarType(afterHour);
  const topicInfo = parseTopic(afterHour);

  return {
    matched: true,
    data: {
      kind: 'tuvi',
      day: datePart.day,
      month: datePart.month,
      year: datePart.year,
      hour: hourPart.hour,
      hourLabel: hourPart.label,
      gender,
      calendarType,
      topic: topicInfo.topic,
      topicLabel: topicInfo.label,
      rawComment: trimmed,
    },
  };
}

export const parseBirthComment = parseLiveComment;
