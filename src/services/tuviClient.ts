import type {
  KinhDichCastData,
  PalaceData,
  ParsedBirthInfo,
  ParsedKinhDichInfo,
  ReadingTopic,
  TuViChart,
} from '../types.js';
import { PersonalityMatcher } from './personalityMatcher.js';

export interface TuViClientOptions {
  baseUrl: string;
  internalSecret?: string;
  internalEngineSecret?: string;
}

export interface TuViReadingOutput {
  kind: 'tuvi';
  chart: TuViChart;
  scriptTitle: string;
  displaySummary: string;
  spokenScript: string;
  scriptSegments: string[];
}

export interface KinhDichReadingOutput {
  kind: 'kinh_dich';
  kinhDich: KinhDichCastData;
  scriptTitle: string;
  displaySummary: string;
  spokenScript: string;
  scriptSegments: string[];
}

const STAR_TRAITS: Record<string, string> = {
  'Tử Vi': 'có khí chất dẫn dắt, trọng uy tín và dễ nắm vị thế chủ động',
  'Thiên Cơ': 'đầu óc linh hoạt, mưu lược sắc sảo và hợp công việc trí óc',
  'Thái Dương': 'tính tình quang minh, nhiệt huyết và dễ tỏa sáng trước đám đông',
  'Vũ Khúc': 'thực tế, quyết đoán, có duyên quản lý tài chính và tích lũy bền vững',
  'Thiên Đồng': 'ôn hòa, giàu phúc khí, sống tình cảm và khéo thích nghi',
  'Liêm Trinh': 'cá tính mạnh, thẳng thắn, có năng lực tổ chức và sức hút riêng',
  'Thiên Phủ': 'điềm đạm, chắc chắn, có lộc giữ của và biết tính đường dài',
  'Thái Âm': 'tinh tế, sâu sắc, hợp lĩnh vực nghệ thuật, tài chính hoặc bất động sản',
  'Tham Lang': 'tài hoa, giỏi giao tiếp, nhiều hoài bão và biết nắm bắt cơ hội',
  'Cự Môn': 'khẩu tài sắc bén, tư duy phân tích sâu và hợp nghề tư vấn, giảng dạy',
  'Thiên Tướng': 'trượng nghĩa, đáng tin cậy, dễ được quý nhân nâng đỡ và trọng dụng',
  'Thiên Lương': 'chín chắn, sống có nguyên tắc, có duyên che chở và giúp đỡ người khác',
  'Thất Sát': 'bản lĩnh độc lập, dám đột phá và càng qua thử thách càng vững vàng',
  'Phá Quân': 'tiên phong đổi mới, giàu năng lượng khai phá và không ngại thay đổi',
};

const TOPIC_PALACE_KEYWORD: Record<ReadingTopic, string> = {
  tong_quan: 'mệnh',
  tinh_duyen: 'phu thê',
  tai_loc: 'tài bạch',
  cong_danh: 'quan lộc',
  suc_khoe: 'tật ách',
  nam_nay: 'mệnh',
};

function cleanForSpeech(raw: string): string {
  return raw
    .replace(/\(Mở khóa bằng Xu[^)]*\)/gi, '')
    .replace(/Mở khóa bằng Xu[^.!?\n]*[.!?]?/gi, '')
    .replace(/[#*_`>~]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function splitIntoSegments(text: string, maxLen = 170): string[] {
  const sentences = text
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const segments: string[] = [];
  let buffer = '';
  for (const s of sentences) {
    if (!buffer) {
      buffer = s;
    } else if ((buffer + ' ' + s).length <= maxLen) {
      buffer += ' ' + s;
    } else {
      segments.push(buffer);
      buffer = s;
    }
  }
  if (buffer) segments.push(buffer);
  return segments.length > 0 ? segments : [text];
}

function findPalace(chart: TuViChart, keyword: string): PalaceData | undefined {
  const target = keyword.toLowerCase();
  return Object.values(chart.palaces || {}).find((p) =>
    p.name.toLowerCase().includes(target),
  );
}

function describePalaceStars(palace: PalaceData | undefined): {
  namesText: string;
  traitText: string;
  highlightGood: string;
  highlightBad: string;
} {
  if (!palace) {
    return { namesText: '', traitText: '', highlightGood: '', highlightBad: '' };
  }
  const mains = palace.mainStars || [];
  const namesText = mains.length > 0
    ? mains.map((s) => s.name).join(' và ')
    : 'Vô Chính Diệu';

  const primaryStar = mains[0]?.name || '';
  const traitText = primaryStar && STAR_TRAITS[primaryStar]
    ? STAR_TRAITS[primaryStar]
    : 'linh hoạt, dễ thích ứng với hoàn cảnh và cần mượn lực từ tam phương chiếu về';

  const goodPriority = ['Hóa Lộc', 'Hóa Quyền', 'Hóa Khoa', 'Lộc Tồn', 'Thiên Mã', 'Đào Hoa', 'Hồng Loan', 'Thiên Khôi', 'Thiên Việt', 'Tả Phù', 'Hữu Bật', 'Văn Xương', 'Văn Khúc'];
  const badPriority = ['Hóa Kỵ', 'Kình Dương', 'Đà La', 'Hỏa Tinh', 'Linh Tinh', 'Địa Không', 'Địa Kiếp', 'Cô Thần', 'Quả Tú'];

  const allLucky = palace.luckyStars || [];
  const allBad = palace.badStars || [];
  const matchedGood = allLucky.filter((s) => goodPriority.some((g) => s.includes(g))).slice(0, 2);
  const matchedBad = allBad.filter((s) => badPriority.some((b) => s.includes(b))).slice(0, 1);

  return {
    namesText,
    traitText,
    highlightGood: matchedGood.join(', '),
    highlightBad: matchedBad.join(', '),
  };
}

function careerExample(chart: TuViChart): string {
  const star = findPalace(chart, 'quan lộc')?.mainStars?.[0]?.name || '';
  if (['Thiên Cơ', 'Cự Môn', 'Thái Âm'].includes(star))
    return 'Khi cả nhóm gặp một việc khó, bạn có thể thử vai trò tìm nguyên nhân và đề xuất hai phương án. Điểm cần lưu ý là đặt hạn cho việc phân tích, để còn đủ thời gian thử cách mình chọn.';
  if (['Phá Quân', 'Thất Sát', 'Tham Lang'].includes(star))
    return 'Bạn có thể thấy hứng thú nhất ở giai đoạn mở đầu một dự án. Để giữ được đà khi công việc đi vào guồng, hãy chia mục tiêu thành từng chặng nhỏ và chọn một người cùng theo sát tiến độ.';
  if (['Thiên Đồng', 'Thiên Lương', 'Thiên Tướng', 'Thái Dương'].includes(star))
    return 'Một cách phát huy thế mạnh này là nhận hướng dẫn người mới hoặc kết nối các thành viên trong nhóm. Khi có người nhờ hỗ trợ, bạn nên nói rõ mình giúp được phần nào để vẫn còn thời gian cho việc riêng.';
  if (!star || star === 'Vô Chính Diệu')
    return 'Nếu đang phân vân giữa hai hướng nghề nghiệp, bạn có thể thử một dự án ngắn ở mỗi hướng. Hãy để ý xem môi trường nào giúp mình tập trung và học nhanh hơn.';
  return 'Chẳng hạn, khi nhận một dự án chung, bạn có thể đứng ra phân chia đầu việc và thống nhất mốc hoàn thành. Điều đáng lưu ý là giao cho mỗi người quyền tự quyết trong phần việc của họ để bạn không phải ôm hết.';
}

export function buildPersonalizedTuViScript(
  viewerName: string,
  birthInfo: ParsedBirthInfo,
  chart: TuViChart,
): string {
  const menhPalace = findPalace(chart, 'mệnh');
  const menhInfo = describePalaceStars(menhPalace);

  // Câu 1: Mở đầu ngắn gọn, vào thẳng Bản Mệnh - Cục - Chính tinh Mệnh
  const s1 = `Chào bạn ${viewerName}, lá số của bạn thuộc ${chart.menh || ''}, ${chart.cuc || ''}, ${chart.amDuong || birthInfo.gender}${chart.thanCu ? `, ${chart.thanCu}` : ''}.`;

  // Câu 2: Luận cá nhân hóa theo đúng Chính tinh cung Mệnh + Cát tinh nổi bật
  const goodNote = menhInfo.highlightGood ? `, thêm cát tinh ${menhInfo.highlightGood} trợ lực` : '';
  const s2 = `Cung Mệnh tọa tại ${menhPalace?.branch || ''} có ${menhInfo.namesText}${goodNote}, cho thấy bạn ${menhInfo.traitText}.`;

  const gr = chart.generalReading;
  const sections = [
    ['cong_danh', gr?.careerReading],
    ['tai_loc', gr?.wealthReading],
    ['tinh_duyen', gr?.loveReading],
  ].map(([topic, reading]) => ({
    topic,
    text: cleanForSpeech(reading || '').split(/(?<=[.!?])\s+/).slice(0, 3).join(' '),
  })).filter(section => section.text);
  let s3 = '';
  if (birthInfo.topic === 'tong_quan' && !sections.length) {
    const taiPalace = findPalace(chart, 'tài bạch');
    const quanPalace = findPalace(chart, 'quan lộc');
    const taiInfo = describePalaceStars(taiPalace);
    const quanInfo = describePalaceStars(quanPalace);
    s3 = `Về công việc và tài lộc, Quan Lộc có ${quanInfo.namesText} còn Tài Bạch có ${taiInfo.namesText}, ${taiInfo.traitText}.`;
  } else if (birthInfo.topic === 'nam_nay') {
    const yr = chart.namXem || `năm ${chart.viewingYear || new Date().getFullYear()}`;
    const fortune = cleanForSpeech(chart.generalReading?.currentYearFortune || '');
    s3 = fortune
      ? fortune.split(/(?<=[.!?])\s+/).slice(0, 2).join(' ')
      : `Bước sang ${yr}, bạn nên tận dụng thế mạnh của sao ${menhInfo.namesText} để chủ động mở rộng cơ hội và giữ nhịp ổn định.`;
  } else if (birthInfo.topic !== 'tong_quan') {
    const topicPalace = findPalace(chart, TOPIC_PALACE_KEYWORD[birthInfo.topic]);
    const tInfo = describePalaceStars(topicPalace);
    const rawTopicReading =
      birthInfo.topic === 'tinh_duyen' ? gr?.loveReading :
      birthInfo.topic === 'tai_loc' ? gr?.wealthReading :
      birthInfo.topic === 'cong_danh' ? gr?.careerReading :
      birthInfo.topic === 'suc_khoe' ? gr?.healthReading : '';
    const shortTopicSentence = cleanForSpeech(rawTopicReading || '')
      .split(/(?<=[.!?])\s+/)
      .slice(0, 2)
      .join(' ');

    if (shortTopicSentence) {
      s3 = shortTopicSentence;
    } else {
      const caution = tInfo.highlightBad ? ` Tuy nhiên có ${tInfo.highlightBad}, nên giữ bình tĩnh và tránh quyết định vội vàng.` : '';
      s3 = `Xét riêng ${birthInfo.topicLabel}, cung ${topicPalace?.name || ''} có ${tInfo.namesText}, thể hiện xu hướng ${tInfo.traitText}.${caution}`;
    }
  }

  // Câu 4: Kết ngắn gọn, điều hướng về tuvicuatoi.com
  const s4 = `Xem chi tiết trọn bộ 12 cung tại tuvicuatoi.com nhé.`;

  const details = sections.filter(section => section.topic !== birthInfo.topic)
    .map(section => section.text);
  const advice = careerExample(chart);
  if (birthInfo.topic === 'cong_danh' || !gr?.careerReading) details.unshift(advice);
  else details.splice(1, 0, advice);
  return cleanForSpeech([s1, s2, s3, ...details, s4].filter(Boolean).join(' '));
}

function buildPalmTuViKinhDichReading(
  viewerName: string,
  req: ParsedKinhDichInfo,
  cast: KinhDichCastData,
): { displaySummary: string; spokenScript: string } {
  const ben = cast.content.benQuai;
  const ho = cast.content.hoQuai;
  const bian = cast.content.bianQuai;
  const movingLines = cast.chuHy?.movingLines || [];

  // Chọn Hào chủ theo đúng Luật Chu Hy từ Palm_tuvi (primary.line -> movingLines[0])
  const primaryLinePos = cast.chuHy?.primary?.line || movingLines[0];
  const primaryLineObj = primaryLinePos && Array.isArray(ben.lines)
    ? ben.lines.find((l) => l.position === primaryLinePos)
    : undefined;

  const benOverview = cleanForSpeech(ben.overview || ben.guaciTranslation || ben.imagery || '');
  const lineAdvice = primaryLineObj
    ? `Động tại ${primaryLineObj.label} (Hào ${primaryLinePos}): ${cleanForSpeech(primaryLineObj.meaning || primaryLineObj.translation || '')}`
    : (ben.daxiang ? `Lời khuyên Đại Tượng: ${cleanForSpeech(ben.daxiang.replace(/^[^.]*\.\s*\(/, '').replace(/\)$/, ''))}` : '');

  const hoText = ho?.overview
    ? `Diễn biến bên trong mang khí quẻ ${ho.hanVietName}: ${cleanForSpeech(ho.overview)}`
    : '';

  const bianText = bian && movingLines.length > 0
    ? `Quẻ biến sang ${bian.hanVietName} (${bian.pureVietnameseName}): ${cleanForSpeech(bian.overview || bian.guaciTranslation || '')}`
    : '';

  const tiYongText = cast.tiYong?.applicable && cast.tiYong.benStage?.fortune
    ? `Xét Thể (${cast.tiYong.tiElement}) và Dụng (${cast.tiYong.yongElement}) cho thấy khí quẻ ${cast.tiYong.benStage.fortune}${cast.tiYong.bianStage?.fortune ? `, về sau chuyển hướng ${cast.tiYong.bianStage.fortune}` : ''}.`
    : '';

  // Bản hiển thị cố định trên khung giấy dó bên cạnh MC (~430-520 ký tự chuẩn Palm_tuvi)
  const displayParts = [
    `Quẻ ${ben.hanVietName} (${ben.pureVietnameseName}): ${benOverview}`,
    lineAdvice,
    bianText || tiYongText,
  ].filter(Boolean);
  const displaySummary = cleanForSpeech(displayParts.join(' '))
    .split(/(?<=[.!?])\s+/)
    .reduce((acc, s) => (!acc ? s : (acc + ' ' + s).length <= 510 ? acc + ' ' + s : acc), '');

  // Bản đọc súc tích, chuẩn Palm_tuvi (~360-430 ký tự) để VieNeu-TTS v3turbo tạo giọng nhanh cho livestream
  const spokenParts = [
    `Chào bạn ${viewerName}, với câu hỏi "${req.question}", quẻ Kinh Dịch khởi được là ${ben.hanVietName}, nghĩa là ${ben.pureVietnameseName}.`,
    benOverview.split(/(?<=[.!?])\s+/).slice(0, 1).join(' '),
    lineAdvice.split(/(?<=[.!?])\s+/).slice(0, 1).join(' '),
    (bianText || tiYongText || hoText).split(/(?<=[.!?])\s+/).slice(0, 1).join(' '),
    `Muốn xem trọn bộ Lục Hào chi tiết hơn, bạn nhớ ghé Tử Vi Của Tôi chấm com nhé.`,
  ].filter(Boolean);

  const spokenScript = cleanForSpeech(spokenParts.join(' '))
    .split(/(?<=[.!?])\s+/)
    .reduce((acc, s) => (!acc ? s : (acc + ' ' + s).length <= 440 ? acc + ' ' + s : acc), '');

  return {
    displaySummary: displaySummary || benOverview,
    spokenScript: spokenScript || displaySummary,
  };
}

export class TuViClient {
  private baseUrl: string;
  private internalSecret: string;
  private internalEngineSecret: string;
  private readonly personalityMatcher: PersonalityMatcher;

  constructor(options: TuViClientOptions) {
    this.baseUrl = options.baseUrl.replace(/\/+$/, '');
    this.internalSecret = (options.internalSecret || '').trim();
    this.internalEngineSecret = (options.internalEngineSecret || '').trim();
    this.personalityMatcher = new PersonalityMatcher();
  }

  public updateBaseUrl(baseUrl: string): void {
    this.baseUrl = baseUrl.trim().replace(/\/+$/, '');
  }

  public async healthCheck(): Promise<{ ok: boolean; status?: number; error?: string }> {
    try {
      const res = await fetch(`${this.baseUrl}/health`, {
        signal: AbortSignal.timeout(4000),
      });
      return { ok: res.ok, status: res.status };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : 'Không kết nối được Palm_tuvi' };
    }
  }

  public async generateChartAndReading(
    viewerName: string,
    birthInfo: ParsedBirthInfo,
  ): Promise<TuViReadingOutput> {
    const viewingYear = new Date().getFullYear();

    const chartRes = await fetch(`${this.baseUrl}/api/chart/generate`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'Accept-Language': 'vi',
      },
      body: JSON.stringify({
        name: viewerName,
        gender: birthInfo.gender,
        day: birthInfo.day,
        month: birthInfo.month,
        year: birthInfo.year,
        hour: birthInfo.hour,
        calendarType: birthInfo.calendarType,
        viewingYear,
        locale: 'vi',
      }),
      signal: AbortSignal.timeout(12_000),
    });

    if (!chartRes.ok) {
      const errText = await chartRes.text().catch(() => '');
      throw new Error(`Palm_tuvi /api/chart/generate lỗi ${chartRes.status}: ${errText.slice(0, 200)}`);
    }

    const chartJson = (await chartRes.json()) as { success?: boolean; data?: TuViChart; error?: string };
    if (!chartJson.success || !chartJson.data) {
      throw new Error(chartJson.error || 'Palm_tuvi không trả về dữ liệu lá số');
    }

    const chart = chartJson.data;

    let spokenScript = '';
    let displaySummary = '';

    // Ưu tiên 1: Lấy luận Tính cách + Chủ đề từ DB văn nói Livestream (biên soạn từ rules_plain + hồ sơ văn nói 14 Chính Tinh & Phụ Tinh)
    const plainPersonality = this.personalityMatcher.buildPersonalityReading(viewerName, chart, birthInfo);
    if (plainPersonality) {
      spokenScript = plainPersonality.spokenScript;
      displaySummary = plainPersonality.displaySummary;
    }

    if (!spokenScript) {
      spokenScript = buildPersonalizedTuViScript(viewerName, birthInfo, chart);
      displaySummary = spokenScript.split(/(?<=[.!?])\s+/).slice(0, 2).join(' ');
    }

    const scriptTitle = `Luận giải lá số — ${viewerName}`;
    return {
      kind: 'tuvi',
      chart,
      scriptTitle,
      displaySummary,
      spokenScript,
      scriptSegments: splitIntoSegments(spokenScript),
    };
  }

  public async castAndReadKinhDich(
    viewerName: string,
    req: ParsedKinhDichInfo,
  ): Promise<KinhDichReadingOutput> {
    const body: Record<string, unknown> =
      req.method === 'mai_hoa_numbers'
        ? {
            method: 'mai_hoa_numbers',
            firstNumber: req.firstNumber,
            secondNumber: req.secondNumber,
            ...(req.thirdNumber ? { thirdNumber: req.thirdNumber } : {}),
          }
        : {
            method: 'three_coins',
          };

    const res = await fetch(`${this.baseUrl}/api/kinh-dich/cast`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'Accept-Language': 'vi',
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(12_000),
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      throw new Error(`Palm_tuvi /api/kinh-dich/cast lỗi ${res.status}: ${errText.slice(0, 200)}`);
    }

    const json = (await res.json()) as { success?: boolean; data?: KinhDichCastData; error?: string };
    if (!json.success || !json.data) {
      throw new Error(json.error || 'Palm_tuvi không trả về dữ liệu quẻ Kinh Dịch');
    }

    const cast = json.data;
    let { displaySummary, spokenScript } = this.personalityMatcher.buildKinhDichReading(viewerName, req, cast);

    // Nếu có INTERNAL_API_SECRET bên Palm_tuvi thì gọi thêm /api/kinh-dich/interpret lấy luận AI chuyên sâu
    if (this.internalSecret) {
      try {
        const interpRes = await fetch(`${this.baseUrl}/api/kinh-dich/interpret`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
            'X-Internal-Secret': this.internalSecret,
          },
          body: JSON.stringify({
            question: req.question,
            castData: cast,
            locale: 'vi',
          }),
          signal: AbortSignal.timeout(12_000),
        });
        if (interpRes.ok) {
          const interpJson = (await interpRes.json()) as {
            success?: boolean;
            data?: { summary?: string; interpretation?: string; advice?: string };
          };
          const aiText = cleanForSpeech(
            interpJson.data?.interpretation || interpJson.data?.summary || '',
          );
          if (aiText.length > 60) {
            const trimmedAi = aiText
              .split(/(?<=[.!?])\s+/)
              .reduce((acc, s) => (!acc ? s : (acc + ' ' + s).length <= 640 ? acc + ' ' + s : acc), '');
            spokenScript = cleanForSpeech(
              `Chào bạn ${viewerName}, với câu hỏi "${req.question}", quẻ ${cast.content.benQuai.hanVietName}: ${trimmedAi} Muốn xem trọn bộ Lục Hào chi tiết hơn, bạn nhớ ghé Tử Vi Của Tôi chấm com nhé.`,
            );
            displaySummary = cleanForSpeech(trimmedAi)
              .split(/(?<=[.!?])\s+/)
              .reduce((acc, s) => (!acc ? s : (acc + ' ' + s).length <= 500 ? acc + ' ' + s : acc), '');
          }
        }
      } catch {
        // Giữ nguyên bản luận chuẩn từ Palm_tuvi /api/kinh-dich/cast
      }
    }

    const scriptTitle = `Kinh Dịch: ${cast.content.benQuai.hanVietName} — ${viewerName}`;

    return {
      kind: 'kinh_dich',
      kinhDich: cast,
      scriptTitle,
      displaySummary,
      spokenScript,
      scriptSegments: splitIntoSegments(spokenScript),
    };
  }
}
