import type {
  KinhDichCastData,
  PalaceData,
  ParsedBirthInfo,
  ParsedKinhDichInfo,
  ReadingTopic,
  TuViChart,
} from '../types.js';
import {
  LivestreamDb,
  type LiveRuleRecord,
  normalizeStarKey,
  toLivestreamSpoken,
} from './livestreamDb.js';

export interface LivestreamReadingResult {
  displaySummary: string;
  spokenScript: string;
}

const TUVI_OPENERS = [
  (name: string) =>
    `Chào bạn ${name} nhé, thầy vừa xem lá số của bạn rồi đây!`,
  (name: string) =>
    `Lên sóng cho bạn ${name} nào, nhìn lá số của bạn là thấy nét tính cách rất rõ luôn.`,
  (name: string) =>
    `Xin chào ${name}, để thầy đọc nhanh vài nét tính cách nổi bật nhất của bạn xem có đúng không nhé.`,
  (name: string) =>
    `Chào ${name} nha, lá số của bạn nhìn vào là nhận ra ngay kiểu người rất đặc trưng luôn.`,
  (name: string) =>
    `Đến lượt bạn ${name} rồi đây! Để thầy xem nhanh tính cách ngoài đời của bạn thế nào nhé.`,
  (name: string) =>
    `Hello bạn ${name}, thầy vừa lên xong lá số của bạn, có mấy điểm rất hay muốn nói ngay với bạn nè.`,
  (name: string) =>
    `Chào bạn ${name}, nhìn tổng thể lá số của bạn có vài nét tính cách rất ấn tượng đấy.`,
  (name: string) =>
    `Lá số của bạn ${name} lên sóng rồi đây, nghe thử xem thầy nói có trúng tính bạn ngoài đời không nhé.`,
  (name: string) =>
    `Cảm ơn bạn ${name} đã bình luận nhé, mở lá số của bạn ra là thầy thấy ngay điểm rất thú vị này.`,
  (name: string) =>
    `Mời bạn ${name} cùng nghe lá số của mình nhé, nét tính cách của bạn hiện lên rất sắc nét đấy.`,
  (name: string) =>
    `Ồ, lá số của bạn ${name} hay quá nè! Để thầy phân tích nhanh tính cách của bạn cho cả nhà cùng nghe nhé.`,
  (name: string) =>
    `Chào bạn ${name} thân mến, vừa an xong lá số cho bạn, nói thật là tính cách của bạn rất có dấu ấn riêng.`,
  (name: string) =>
    `Tiếp theo là lá số của bạn ${name} nhé! Ngồi nghe xem có đúng tới bảy tám phần con người bạn không nha.`,
  (name: string) =>
    `Xin chào bạn ${name}, lá số này nhìn qua một lượt là đoán ngay được kiểu sống của bạn ngoài đời luôn.`,
  (name: string) =>
    `Bạn ${name} ơi tới lượt bạn rồi nè, thầy xem nhanh nét tính cách cốt lõi nhất cho bạn nhé.`,
  (name: string) =>
    `Chào ${name}, cảm ơn bạn đã ghé livestream, để thầy bật mí vài điều rất đúng về con người bạn nhé.`,
  (name: string) =>
    `Rồi, lên ngay lá số cho bạn ${name} nha! Nhìn vào đây là thấy rõ ưu điểm lẫn góc khuất của bạn luôn.`,
  (name: string) =>
    `Chào bạn ${name}, lá số của bạn có nguồn năng lượng rất riêng, nghe thử xem có giống mình không nhé.`,
  (name: string) =>
    `Đến phiên bạn ${name} lên sóng rồi đây, để thầy đọc nhanh bức tranh tính cách của bạn nha.`,
  (name: string) =>
    `Hello ${name} nhé! Thầy vừa mở lá số của bạn, có vài điểm rất trúng tâm lý muốn chia sẻ ngay với bạn.`,
];

const TUVI_CLOSERS = [
  (name: string) =>
    `Bạn ${name} thấy có giống mình ngoài đời không? Bình luận cho thầy biết, còn muốn xem chi tiết hơn thì ghé Tử Vi Của Tôi chấm com nhé.`,
  () =>
    `Đúng với tính bạn không nào? Nhớ thả tim và vào Tử Vi Của Tôi chấm com để xem đầy đủ cả vận hạn từng năm nhé.`,
  (name: string) =>
    `Cảm ơn ${name} đã lên sóng! Muốn đọc kỹ hơn về công danh, tài lộc, tình duyên thì bạn ghé Tử Vi Của Tôi chấm com nha.`,
  () =>
    `Đó là nét tính cách rõ nhất của bạn, muốn xem đầy đủ hơn thì cứ vào Tử Vi Của Tôi chấm com xem miễn phí nhé.`,
  () =>
    `Thấy trúng ý nào thì chấm một cái cho thầy biết nha, bản đầy đủ hơn có sẵn trên Tử Vi Của Tôi chấm com đấy.`,
  (name: string) =>
    `Chúc bạn ${name} luôn vững vàng và hanh thông nhé, muốn xem sâu từng giai đoạn cuộc đời thì ghé Tử Vi Của Tôi chấm com nha.`,
  (name: string) =>
    `Bạn ${name} nghe xong thấy đúng mấy phần? Comment phía dưới cho thầy vui nhé, bản chi tiết có sẵn tại Tử Vi Của Tôi chấm com.`,
  () =>
    `Ai muốn lên sóng tiếp thì cứ bình luận ngày tháng năm sinh, giờ sinh và nam hay nữ nha, hoặc tự xem đầy đủ tại Tử Vi Của Tôi chấm com.`,
  (name: string) =>
    `Hy vọng vài phút ngắn này giúp bạn ${name} hiểu mình rõ hơn, nhớ ghé Tử Vi Của Tôi chấm com để xem trọn bộ nhé.`,
  () =>
    `Nghe thấy quen quen như đang tả chính mình đúng không? Vào Tử Vi Của Tôi chấm com để khám phá thêm nhiều điều thú vị nữa nha.`,
  (name: string) =>
    `Chúc ${name} gặp nhiều may mắn và bình an nhé, muốn xem sâu hơn về sự nghiệp và gia đạo thì ghé Tử Vi Của Tôi chấm com.`,
  () =>
    `Thả tim ủng hộ kênh rồi ghé Tử Vi Của Tôi chấm com để xem bản luận giải đầy đủ từng năm cho riêng bạn nhé.`,
];

const TOPIC_BRIDGES: Record<Exclude<ReadingTopic, 'tong_quan'>, string[]> = {
  tinh_duyen: [
    'Còn về chuyện tình duyên bạn hỏi thì',
    'Nói riêng về đường tình cảm của bạn nhé,',
    'Về chuyện tình cảm mà bạn đang quan tâm,',
  ],
  tai_loc: [
    'Còn về đường tài lộc bạn hỏi thì',
    'Nói nhanh về chuyện tiền bạc của bạn nhé,',
    'Về chuyện tiền tài của bạn,',
  ],
  cong_danh: [
    'Còn về công danh sự nghiệp bạn hỏi thì',
    'Nói riêng về hướng công việc của bạn nhé,',
    'Về đường công việc của bạn,',
  ],
  suc_khoe: [
    'Còn về sức khỏe mà bạn hỏi thì',
    'Nhắc nhẹ về phần sức khỏe của bạn nhé,',
  ],
  nam_nay: [
    'Bước sang vận năm nay,',
    'Còn về nhịp vận trình năm nay của bạn,',
  ],
};

const TOPIC_TO_PALACE: Partial<Record<ReadingTopic, string>> = {
  tinh_duyen: 'Phu Thê',
  tai_loc: 'Tài Bạch',
  cong_danh: 'Quan Lộc',
  suc_khoe: 'Tật Ách',
};

const KINH_DICH_OPENERS = [
  (name: string, q: string, hex: string, vn: string) =>
    `Chào bạn ${name} nhé, với câu hỏi "${q}", mình vừa gieo được quẻ ${hex}, nghĩa là ${vn}.`,
  (name: string, q: string, hex: string, vn: string) =>
    `Lên quẻ cho bạn ${name} nào! Hỏi về "${q}", quẻ hiện lên là ${hex}, tức là ${vn}.`,
  (name: string, q: string, hex: string, vn: string) =>
    `Xin chào ${name}, cho việc "${q}" bạn đang băn khoăn, quẻ Kinh Dịch báo về là ${hex}, mang nghĩa ${vn}.`,
  (name: string, q: string, hex: string, vn: string) =>
    `Quẻ của bạn ${name} ra rồi đây! Về chuyện "${q}", mình gặp quẻ ${hex}, tức ${vn}.`,
  (name: string, q: string, hex: string, vn: string) =>
    `Chào ${name} nha, gieo quẻ cho câu hỏi "${q}", lá quẻ lên là ${hex}, ý nghĩa là ${vn}.`,
  (name: string, q: string, hex: string, vn: string) =>
    `Đến lượt bạn ${name} gieo quẻ nhé! Với chuyện "${q}", ta bắt được quẻ ${hex}, tức là ${vn}.`,
];

const KINH_DICH_CLOSERS = [
  () => `Bạn thấy quẻ báo có sát tình hình hiện tại không? Muốn xem chi tiết hơn thì ghé Tử Vi Của Tôi chấm com nhé.`,
  (name: string) => `Chúc bạn ${name} xử lý thật sáng suốt và hanh thông, xem bản Lục Hào đầy đủ tại Tử Vi Của Tôi chấm com nha.`,
  () => `Nhớ giữ tâm bình tĩnh để chọn đúng thời điểm nhé, bản luận giải chi tiết có sẵn trên Tử Vi Của Tôi chấm com đấy.`,
  (name: string) => `Cảm ơn ${name} đã gieo quẻ cùng thầy! Muốn xem sâu hơn từng hào thì bạn ghé Tử Vi Của Tôi chấm com nhé.`,
];

function lowerFirstForClause(s: string): string {
  const t = s.trim();
  if (!t) return '';
  if (/^(Bạn|Người|Tính|Đường|Con|Chuyện|Công|Tài|Tình|Sức|Đôi|Nhìn|Điểm|Khả|Vận|Đời|Duyên|Hình|Mọi|Sự|Cách|Nét|Nguồn|Thể|Giữ|Bao|Cần|Về)\b/.test(t)) {
    return t.charAt(0).toLowerCase() + t.slice(1);
  }
  return t;
}

function trimToBudget(parts: string[], maxChars: number): string {
  const joined = parts
    .map((p) => p.trim())
    .filter(Boolean)
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (joined.length <= maxChars) return joined;

  const sentences = joined
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const out: string[] = [];
  let len = 0;
  for (const s of sentences) {
    if (out.length > 0 && len + s.length + 1 > maxChars) break;
    out.push(s);
    len += s.length + 1;
  }
  return out.join(' ').trim();
}

function findPalace(chart: TuViChart, palaceName: string): PalaceData | undefined {
  const target = palaceName.toLowerCase();
  return Object.values(chart.palaces || {}).find((p) =>
    p.name.toLowerCase().includes(target),
  );
}

function getAllPalaceStars(palace: PalaceData | undefined): {
  mainStars: string[];
  auxStars: string[];
  allSet: Set<string>;
} {
  if (!palace) return { mainStars: [], auxStars: [], allSet: new Set() };
  const mainStars = (palace.mainStars || []).map((s) => normalizeStarKey(s.name)).filter(Boolean);
  const auxStars = [...(palace.luckyStars || []), ...(palace.badStars || [])]
    .map(normalizeStarKey)
    .filter(Boolean);
  return {
    mainStars,
    auxStars,
    allSet: new Set([...mainStars, ...auxStars]),
  };
}

export class LivestreamNarrator {
  private readonly db: LivestreamDb;
  private openerIdx = 0;
  private closerIdx = 0;
  private kdOpenerIdx = 0;
  private kdCloserIdx = 0;
  private readonly starAngleCounter = new Map<string, number>();

  constructor(db: LivestreamDb) {
    this.db = db;
  }

  private nextIndex(current: number, len: number): number {
    return (current + 1) % Math.max(1, len);
  }

  private matchRulesForPalace(
    palaceName: string,
    chart: TuViChart,
  ): { primary: LiveRuleRecord[]; combo: LiveRuleRecord[]; aux: LiveRuleRecord[] } {
    const palace = findPalace(chart, palaceName);
    const { mainStars, allSet } = getAllPalaceStars(palace);
    const isBodyHere = Boolean(chart.thanCu && chart.thanCu.toLowerCase().includes(palaceName.toLowerCase()));

    const rules = this.db.getRulesForPalace(palaceName);
    const primary: LiveRuleRecord[] = [];
    const combo: LiveRuleRecord[] = [];
    const aux: LiveRuleRecord[] = [];

    for (const rule of rules) {
      if (rule.requiresBodyPalace) {
        if (!isBodyHere) continue;
      }

      if (rule.mode === 'FOCAL_VCD_V3') {
        if (mainStars.length === 0) primary.push(rule);
        continue;
      }

      if (rule.stars.length === 0) continue;
      const matchedAll = rule.stars.every((s) => allSet.has(s));
      if (!matchedAll) continue;

      const involvesMain = rule.stars.some((s) => mainStars.includes(s));
      if (rule.stars.length >= 2 || rule.requiresBodyPalace || rule.mode === 'FOCAL_TAM_HOP_HOI') {
        combo.push(rule);
      } else if (involvesMain && (rule.mode === 'EXACT_PLACEMENT' || rule.mode === 'FOCAL_THRONE')) {
        primary.push(rule);
      } else {
        aux.push(rule);
      }
    }

    return { primary, combo, aux };
  }

  public buildTuViLivestreamReading(
    viewerName: string,
    chart: TuViChart,
    birthInfo?: ParsedBirthInfo,
  ): LivestreamReadingResult | null {
    const menhPalace = findPalace(chart, 'Mệnh');
    if (!menhPalace) return null;

    const mainStarObjs = (menhPalace.mainStars || []).filter(
      (s) => s.name && normalizeStarKey(s.name) !== 'vô chính diệu',
    );
    const isVcd = mainStarObjs.length === 0;
    const primaryStarDisplay = !isVcd
      ? mainStarObjs.slice(0, 2).map((s) => s.name).join(' và ')
      : 'Vô Chính Diệu';
    const primaryStarKey = !isVcd ? normalizeStarKey(mainStarObjs[0].name) : 'vô chính diệu';

    // Xoay góc nhìn mỗi lần gặp cùng 1 sao để không bao giờ bị trùng lặp câu
    const angle = this.starAngleCounter.get(primaryStarKey) || 0;
    this.starAngleCounter.set(primaryStarKey, angle + 1);

    const matchedMenh = this.matchRulesForPalace('Mệnh', chart);
    const starProfile = this.db.getStarProfile(primaryStarKey);

    // 1. Mở chào tự nhiên, xoay vòng — KHÔNG nhắc cung/sao khó hiểu, đi thẳng vào tính cách
    const opener = TUVI_OPENERS[this.openerIdx % TUVI_OPENERS.length](viewerName);
    this.openerIdx = this.nextIndex(this.openerIdx, TUVI_OPENERS.length);

    // 2. Luận tính cách cốt lõi (lấy thẳng từ DB biên dịch từ rules_plain + xoay góc đa dạng)
    const primaryRule = matchedMenh.primary[angle % Math.max(1, matchedMenh.primary.length)];
    const comboRule = matchedMenh.combo[angle % Math.max(1, matchedMenh.combo.length)];

    let corePersonality = '';
    let secondPersonality = '';

    if (angle % 3 === 0) {
      // Góc 1: Lấy thẳng đoạn tính cách cốt lõi từ rules_plain đã chuyển văn nói
      corePersonality = primaryRule?.spokenCore || starProfile?.variants[0] || '';
      secondPersonality =
        (comboRule?.spokenCore && comboRule.spokenCore !== corePersonality ? comboRule.spokenCore : '') ||
        primaryRule?.spokenAngle2 ||
        '';
    } else if (angle % 3 === 1) {
      // Góc 2: Văn nói đời thường từ hồ sơ sao + góc nhìn thứ 2 của rules_plain
      corePersonality = starProfile?.variants[angle % Math.max(1, starProfile.variants.length)] || primaryRule?.spokenCore || '';
      secondPersonality = primaryRule?.spokenAngle2 || comboRule?.spokenCore || primaryRule?.spokenCore || '';
    } else {
      // Góc 3: Nhấn mạnh tổ hợp sao / song tinh + điểm tinh tế từ rules_plain
      corePersonality = comboRule?.spokenCore || starProfile?.variants[angle % Math.max(1, starProfile.variants.length)] || primaryRule?.spokenCore || '';
      secondPersonality = primaryRule?.spokenCore && primaryRule.spokenCore !== corePersonality
        ? primaryRule.spokenCore
        : (primaryRule?.spokenAngle2 || '');
    }

    // 3. Cá nhân hóa thêm bằng 1 phụ tinh sáng nhất ở cung Mệnh
    const { auxStars } = getAllPalaceStars(menhPalace);
    const auxCandidates = auxStars
      .map((k) => this.db.getStarProfile(k))
      .filter((p): p is NonNullable<typeof p> => Boolean(p && p.kind === 'aux' && p.variants.length > 0));
    const auxLine = auxCandidates.length > 0
      ? auxCandidates[angle % auxCandidates.length].variants[0]
      : '';

    // 4. Điểm nhấn theo đúng chủ đề khách hỏi + lời khuyên đời thực cho sâu sắc hơn
    let topicLine = '';
    const topic = birthInfo?.topic || 'tong_quan';

    if (topic !== 'tong_quan') {
      const bridges = TOPIC_BRIDGES[topic];
      const bridge = bridges[angle % bridges.length];

      if (topic === 'nam_nay') {
        const fortuneRaw = chart.generalReading?.currentYearFortune || '';
        const fortuneClean = fortuneRaw ? toLivestreamSpoken(fortuneRaw).split(/(?<=[.!?])\s+/).slice(0, 2).join(' ') : '';
        topicLine = fortuneClean
          ? `${bridge} ${lowerFirstForClause(fortuneClean)}`
          : `${bridge} bạn cứ giữ nhịp ổn định và tận dụng đúng thế mạnh của mình thì cơ hội sẽ mở ra rõ rệt hơn.`;
      } else {
        const targetPalaceName = TOPIC_TO_PALACE[topic] || '';
        const topicMatched = targetPalaceName ? this.matchRulesForPalace(targetPalaceName, chart) : null;
        const topicRule = topicMatched?.primary[0] || topicMatched?.combo[0] || topicMatched?.aux[0];

        if (topicRule?.spokenCore) {
          const twoSents = topicRule.spokenCore.split(/(?<=[.!?])\s+/).slice(0, 2).join(' ');
          topicLine = `${bridge} ${lowerFirstForClause(twoSents)}`;
        } else {
          const gr = chart.generalReading;
          const rawFallback =
            topic === 'tinh_duyen' ? gr?.loveReading :
            topic === 'tai_loc' ? gr?.wealthReading :
            topic === 'cong_danh' ? gr?.careerReading :
            topic === 'suc_khoe' ? gr?.healthReading : '';
          const fallbackSent = rawFallback ? toLivestreamSpoken(rawFallback).split(/(?<=[.!?])\s+/).slice(0, 2).join(' ') : '';
          if (fallbackSent) {
            topicLine = `${bridge} ${lowerFirstForClause(fallbackSent)}`;
          }
        }
      }
    }

    const adviceList = starProfile?.advice || [];
    const adviceLine =
      (adviceList.length > 0 ? adviceList[angle % adviceList.length] : '') ||
      primaryRule?.spokenCaution ||
      starProfile?.caution ||
      '';

    // 5. Câu kết tự nhiên, xoay vòng
    const closer = TUVI_CLOSERS[this.closerIdx % TUVI_CLOSERS.length](viewerName);
    this.closerIdx = this.nextIndex(this.closerIdx, TUVI_CLOSERS.length);

    if (!corePersonality) return null;

    // Bản đọc livestream: đầy đặn, sâu sắc (~720-940 ký tự ≈ 30-40s ở 1.25x)
    const distinctSecond =
      secondPersonality && secondPersonality !== corePersonality ? secondPersonality : '';

    const orderedBodyParts =
      topic !== 'tong_quan'
        ? [corePersonality, auxLine, topicLine, adviceLine, distinctSecond]
        : [corePersonality, distinctSecond, auxLine, adviceLine];

    const bodyForSpeech = trimToBudget(orderedBodyParts, 650);
    const spokenScript = [opener, bodyForSpeech, closer]
      .filter(Boolean)
      .join(' ')
      .replace(/([.!?]\s+)([a-zà-ỹ])/g, (_m, sep: string, ch: string) => sep + ch.toUpperCase())
      .replace(/\s+/g, ' ')
      .trim();

    // Bản hiển thị cố định trên khung giấy dó (~420-520 ký tự, rõ ràng vừa khung)
    const displaySummary = trimToBudget(
      [corePersonality, topicLine || auxLine, adviceLine],
      500,
    );

    return {
      displaySummary: displaySummary || corePersonality,
      spokenScript,
    };
  }

  public buildKinhDichLivestreamReading(
    viewerName: string,
    req: ParsedKinhDichInfo,
    cast: KinhDichCastData,
  ): LivestreamReadingResult {
    const ben = cast.content.benQuai;
    const ho = cast.content.hoQuai;
    const bian = cast.content.bianQuai;
    const movingLines = cast.chuHy?.movingLines || [];

    const primaryLinePos = cast.chuHy?.primary?.line || movingLines[0];
    const primaryLineObj =
      primaryLinePos && Array.isArray(ben.lines)
        ? ben.lines.find((l) => l.position === primaryLinePos)
        : undefined;

    const benOverview = toLivestreamSpoken(ben.overview || ben.guaciTranslation || ben.imagery || '');
    const benTwo = benOverview.split(/(?<=[.!?])\s+/).slice(0, 2).join(' ') || '';

    const lineSpoken = primaryLineObj
      ? `Quẻ này có hào ${primaryLinePos} đang động, nhắc bạn là ${lowerFirstForClause(
          toLivestreamSpoken(primaryLineObj.meaning || primaryLineObj.translation || '').split(/(?<=[.!?])\s+/).slice(0, 2).join(' ') || '',
        )}`
      : ben.daxiang
        ? `Lời khuyên của quẻ là ${lowerFirstForClause(
            toLivestreamSpoken(ben.daxiang.replace(/^[^.]*\.\s*\(/, '').replace(/\)$/, '')).split(/(?<=[.!?])\s+/).slice(0, 2).join(' ') || '',
          )}`
        : '';

    const bianSpoken =
      bian && movingLines.length > 0
        ? `Về sau quẻ biến sang ${bian.hanVietName}, tức ${bian.pureVietnameseName}: ${lowerFirstForClause(
            toLivestreamSpoken(bian.overview || bian.guaciTranslation || '').split(/(?<=[.!?])\s+/).slice(0, 2).join(' ') || '',
          )}`
        : cast.tiYong?.applicable && cast.tiYong.benStage?.fortune
          ? `Nhìn chung khí quẻ đang theo hướng ${cast.tiYong.benStage.fortune}${
              cast.tiYong.bianStage?.fortune ? `, về sau chuyển sang ${cast.tiYong.bianStage.fortune}` : ''
            }.`
          : ho?.overview
            ? `Diễn biến bên trong mang khí quẻ ${ho.hanVietName}: ${lowerFirstForClause(
                toLivestreamSpoken(ho.overview).split(/(?<=[.!?])\s+/).slice(0, 2).join(' ') || '',
              )}`
            : '';

    const opener = KINH_DICH_OPENERS[this.kdOpenerIdx % KINH_DICH_OPENERS.length](
      viewerName,
      req.question,
      ben.hanVietName,
      ben.pureVietnameseName,
    );
    this.kdOpenerIdx = this.nextIndex(this.kdOpenerIdx, KINH_DICH_OPENERS.length);

    const closer = KINH_DICH_CLOSERS[this.kdCloserIdx % KINH_DICH_CLOSERS.length](viewerName);
    this.kdCloserIdx = this.nextIndex(this.kdCloserIdx, KINH_DICH_CLOSERS.length);

    const bodyForSpeech = trimToBudget([benTwo, lineSpoken, bianSpoken], 480);
    const spokenScript = [opener, bodyForSpeech, closer]
      .filter(Boolean)
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim();

    const displaySummary = trimToBudget(
      [
        `Quẻ ${ben.hanVietName} (${ben.pureVietnameseName}): ${benOverview}`,
        lineSpoken,
        bianSpoken,
      ],
      470,
    );

    return {
      displaySummary: displaySummary || benOverview,
      spokenScript: spokenScript || displaySummary,
    };
  }
}
