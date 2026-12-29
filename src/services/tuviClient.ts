import type {
  KinhDichCastData,
  PalaceData,
  ParsedBirthInfo,
  ParsedKinhDichInfo,
  ReadingTopic,
  TuViChart,
} from '../types.js';

export interface TuViClientOptions {
  baseUrl: string;
  internalSecret?: string;
  internalEngineSecret?: string;
}

export interface TuViReadingOutput {
  kind: 'tuvi';
  chart: TuViChart;
  scriptTitle: string;
  spokenScript: string;
  scriptSegments: string[];
}

export interface KinhDichReadingOutput {
  kind: 'kinh_dich';
  kinhDich: KinhDichCastData;
  scriptTitle: string;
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

/**
 * Tạo đoạn luận giải NGẮN GỌN (3-4 câu, ~20-28 giây đọc) và CÁ NHÂN HÓA 100%
 * theo đúng Chính tinh, Cát/Sát tinh, Bản mệnh, Cục và Chủ đề của từng người.
 */
function buildConcisePersonalizedTuViScript(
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

  // Câu 3: Luận đúng trọng tâm chủ đề người xem hỏi (khác nhau rõ rệt theo từng cung & từng lá số)
  let s3 = '';
  if (birthInfo.topic === 'tong_quan') {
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
  } else {
    const topicPalace = findPalace(chart, TOPIC_PALACE_KEYWORD[birthInfo.topic]);
    const tInfo = describePalaceStars(topicPalace);
    const gr = chart.generalReading;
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

  return cleanForSpeech([s1, s2, s3, s4].filter(Boolean).join(' '));
}

function buildConciseKinhDichScript(
  viewerName: string,
  req: ParsedKinhDichInfo,
  cast: KinhDichCastData,
): string {
  const ben = cast.content.benQuai;
  const bian = cast.content.bianQuai;
  const movingLines = cast.chuHy?.movingLines || [];

  const s1 = `Chào bạn ${viewerName}, với câu hỏi "${req.question}", quẻ Kinh Dịch khởi được là ${ben.hanVietName} (${ben.pureVietnameseName}).`;

  let s2 = ben.guaciTranslation ? cleanForSpeech(ben.guaciTranslation) : cleanForSpeech(ben.imagery || '');
  if (movingLines.length > 0 && Array.isArray(ben.lines)) {
    const lineObj = ben.lines.find((l) => l.position === movingLines[0]);
    if (lineObj) {
      s2 = `Động tại ${lineObj.label} (Hào ${movingLines[0]}): ${cleanForSpeech(lineObj.meaning || lineObj.translation)}`;
    }
  }

  const s3 = bian && movingLines.length > 0
    ? `Quẻ biến sang ${bian.hanVietName} (${bian.pureVietnameseName}), khuyên bạn giữ vững tâm thế và hành động đúng thời điểm.`
    : `Tượng quẻ: ${cleanForSpeech(ben.imagery || '')}`;

  const s4 = `Xem chi tiết Lục Hào tại tuvicuatoi.com nhé.`;

  return cleanForSpeech([s1, s2, s3, s4].filter(Boolean).join(' '));
}

export class TuViClient {
  private baseUrl: string;
  private internalSecret: string;
  private internalEngineSecret: string;

  constructor(options: TuViClientOptions) {
    this.baseUrl = options.baseUrl.replace(/\/+$/, '');
    this.internalSecret = (options.internalSecret || '').trim();
    this.internalEngineSecret = (options.internalEngineSecret || '').trim();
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
    if (this.internalEngineSecret) {
      try {
        const aiRes = await fetch(`${this.baseUrl}/api/ai/chat`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
            'x-internal-engine-key': this.internalEngineSecret,
          },
          body: JSON.stringify({
            chartData: chart,
            message: `Luận giải thật ngắn gọn trong đúng 3-4 câu (tối đa 75 từ, không markdown, cá nhân hóa theo chính tinh lá số này) cho bạn ${viewerName} về ${birthInfo.topicLabel}.`,
          }),
          signal: AbortSignal.timeout(15_000),
        });

        if (aiRes.ok) {
          const aiJson = (await aiRes.json()) as { success?: boolean; data?: { reply?: string } };
          if (aiJson.success && aiJson.data?.reply) {
            spokenScript = cleanForSpeech(`Chào bạn ${viewerName}. ${aiJson.data.reply}`);
          }
        }
      } catch (err) {
        console.warn('[TuViClient] /api/ai/chat fallback:', err instanceof Error ? err.message : err);
      }
    }

    if (!spokenScript) {
      spokenScript = buildConcisePersonalizedTuViScript(viewerName, birthInfo, chart);
    }

    const scriptTitle = `${birthInfo.topicLabel} — ${viewerName}`;
    return {
      kind: 'tuvi',
      chart,
      scriptTitle,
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
    const spokenScript = buildConciseKinhDichScript(viewerName, req, cast);
    const scriptTitle = `Kinh Dịch: ${cast.content.benQuai.hanVietName} — ${viewerName}`;

    return {
      kind: 'kinh_dich',
      kinhDich: cast,
      scriptTitle,
      spokenScript,
      scriptSegments: splitIntoSegments(spokenScript),
    };
  }
}
