import type {
  KinhDichCastData,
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

const TOPIC_TO_CODE: Record<ReadingTopic, string> = {
  tong_quan: 'CD01',
  cong_danh: 'CD02',
  tinh_duyen: 'CD03',
  tai_loc: 'CD04',
  suc_khoe: 'CD05',
  nam_nay: 'tieu_van',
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

function pickUnlockedReadingExcerpt(readData: Record<string, unknown> | null, topic: ReadingTopic): string {
  if (!readData) return '';

  const selected = readData.selectedTopic as
    | { isUnlocked?: boolean; summary?: string; items?: Array<{ content?: string }> }
    | undefined;
  if (selected && selected.isUnlocked === true) {
    const parts: string[] = [];
    if (selected.summary) parts.push(cleanForSpeech(selected.summary));
    if (Array.isArray(selected.items)) {
      for (const item of selected.items.slice(0, 2)) {
        if (item?.content) {
          const cleaned = cleanForSpeech(item.content);
          if (cleaned && !cleaned.endsWith('...') && !parts.includes(cleaned)) {
            parts.push(cleaned);
          }
        }
      }
    }
    const joined = parts.join(' ').trim();
    if (joined.length >= 40 && !joined.endsWith('...')) return joined.slice(0, 560);
  }

  const overview = readData.overview as
    | Array<{ isUnlocked?: boolean; topicCode?: string; summary?: string; items?: Array<{ content?: string }> }>
    | undefined;
  if (Array.isArray(overview) && overview.length > 0) {
    const code = TOPIC_TO_CODE[topic];
    const matched =
      overview.find((s) => s.topicCode === code && s.isUnlocked === true) ||
      overview.find((s) => s.isUnlocked === true);
    if (matched) {
      const text = cleanForSpeech(matched?.items?.[0]?.content || matched?.summary || '');
      if (text.length >= 30 && !text.endsWith('...')) return text.slice(0, 560);
    }
  }

  return '';
}

function buildPalmTuViSpokenScript(
  viewerName: string,
  birthInfo: ParsedBirthInfo,
  chart: TuViChart,
  readData: Record<string, unknown> | null,
): string {
  const calendarLabel = birthInfo.calendarType === 'lunar' ? 'âm lịch' : 'dương lịch';
  const intro = `Xin chào bạn ${viewerName}, cảm ơn bạn đã ủng hộ phiên live. Lá số Tử Vi của bạn sinh ngày ${birthInfo.day} tháng ${birthInfo.month} năm ${birthInfo.year} ${calendarLabel}, ${birthInfo.hourLabel}, giới tính ${birthInfo.gender}.`;

  // Tận dụng trực tiếp tóm tắt chuẩn của Palm_tuvi (aiSummary) + thông số Mệnh/Cục/Thân cư
  const coreSummary = chart.aiSummary
    ? cleanForSpeech(chart.aiSummary)
    : `Bạn thuộc ${chart.amDuong || birthInfo.gender}, bản mệnh ${chart.menh || ''}, ${chart.cuc || ''}${chart.thanCu ? `, ${chart.thanCu}` : ''}${chart.canLuong ? `, cân lượng ${chart.canLuong}` : ''}.`;

  // Luận giải chuyên sâu theo đúng chủ đề người xem hỏi từ Palm_tuvi
  let topicBody = pickUnlockedReadingExcerpt(readData, birthInfo.topic);
  if (!topicBody && chart.generalReading) {
    const gr = chart.generalReading;
    const mapByTopic: Record<ReadingTopic, string | undefined> = {
      tong_quan: gr.menhReading,
      tinh_duyen: gr.loveReading,
      tai_loc: gr.wealthReading,
      cong_danh: gr.careerReading,
      suc_khoe: gr.healthReading,
      nam_nay: gr.currentYearFortune,
    };
    const primary = cleanForSpeech(mapByTopic[birthInfo.topic] || '');
    const secondary =
      birthInfo.topic === 'tong_quan'
        ? cleanForSpeech(gr.currentYearFortune || gr.wealthReading || '')
        : '';
    topicBody = [primary, secondary].filter(Boolean).join(' ');
  }

  const outro = `Chúc bạn ${viewerName} luôn bình an và gặp nhiều cát lành. Để xem trọn bộ 12 cung và đại vận chi tiết, bạn có thể ghé tuvicuatoi.com nhé.`;

  return cleanForSpeech([intro, coreSummary, topicBody, outro].filter(Boolean).join(' '));
}

function buildKinhDichSpokenScript(
  viewerName: string,
  req: ParsedKinhDichInfo,
  cast: KinhDichCastData,
): string {
  const ben = cast.content.benQuai;
  const bian = cast.content.bianQuai;
  const movingLines = cast.chuHy?.movingLines || [];

  const intro = `Xin chào bạn ${viewerName}, cảm ơn bạn đã gieo quẻ Kinh Dịch trên phiên live. Với câu hỏi "${req.question}", hệ thống đã khởi được Bản quái là quẻ ${ben.hanVietName}, nghĩa là ${ben.pureVietnameseName}.`;

  const imagery = ben.imagery ? `Tượng quẻ: ${cleanForSpeech(ben.imagery)}` : '';
  const guaci = ben.guaciTranslation ? `Lời Quái: ${cleanForSpeech(ben.guaciTranslation)}` : '';

  let movingPart = '';
  if (movingLines.length > 0 && Array.isArray(ben.lines)) {
    const firstPos = movingLines[0];
    const lineObj = ben.lines.find((l) => l.position === firstPos);
    if (lineObj) {
      movingPart = `Quẻ có hào động tại ${lineObj.label} (Hào ${firstPos}): ${cleanForSpeech(lineObj.translation)} ${lineObj.meaning ? cleanForSpeech(lineObj.meaning) : ''}`;
    }
  } else if (ben.overview) {
    movingPart = cleanForSpeech(ben.overview).slice(0, 260);
  } else if (ben.tuanci) {
    movingPart = cleanForSpeech(ben.tuanci);
  }

  let bianPart = '';
  if (bian && movingLines.length > 0) {
    bianPart = `Quẻ biến sang ${bian.hanVietName}, nghĩa là ${bian.pureVietnameseName}. ${bian.guaciTranslation ? cleanForSpeech(bian.guaciTranslation) : ''}`;
  }

  const tiYongPart =
    cast.tiYong?.applicable && cast.tiYong.benStage?.fortune
      ? `Xét Thể Dụng ngũ hành, bản quái ở trạng thái ${cast.tiYong.benStage.fortune}.`
      : '';

  const outro = `Chúc bạn ${viewerName} sáng suốt và gặp nhiều thuận lợi. Bạn có thể xem chi tiết Lục Hào tại tuvicuatoi.com/kinh-dich nhé.`;

  return cleanForSpeech(
    [intro, imagery, guaci, movingPart, bianPart, tiYongPart, outro]
      .filter(Boolean)
      .join(' '),
  );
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

    // 1. Gọi POST /api/chart/generate chuẩn đúng tham số của Palm_tuvi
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

    // 2. Nếu có TUVI_INTERNAL_SECRET, gọi thêm /api/tuvi/read để lấy luận giải cổ thư đã mở khóa
    let readData: Record<string, unknown> | null = null;
    if (this.internalSecret) {
      try {
        const now = new Date();
        const readRes = await fetch(`${this.baseUrl}/api/tuvi/read`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
            'x-internal-secret': this.internalSecret,
          },
          body: JSON.stringify({
            chart,
            type: 'full',
            year: now.getFullYear(),
            month: now.getMonth() + 1,
            day: now.getDate(),
            mode: 'doi-thuong',
            topic: TOPIC_TO_CODE[birthInfo.topic],
          }),
          signal: AbortSignal.timeout(15_000),
        });

        if (readRes.ok) {
          const readJson = (await readRes.json()) as { success?: boolean; data?: Record<string, unknown> };
          if (readJson.success && readJson.data) {
            readData = readJson.data;
          }
        }
      } catch (err) {
        console.warn('[TuViClient] /api/tuvi/read fallback:', err instanceof Error ? err.message : err);
      }
    }

    // 3. Nếu cấu hình x-internal-engine-key, tóm tắt mượt bằng /api/ai/chat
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
            message: `Hãy luận giải ngắn gọn, ấm áp, chuẩn Tử Vi để đọc trực tiếp trên livestream TikTok (khoảng 120-160 từ, không dùng markdown) cho bạn ${viewerName} về chủ đề: ${birthInfo.topicLabel}.`,
          }),
          signal: AbortSignal.timeout(20_000),
        });

        if (aiRes.ok) {
          const aiJson = (await aiRes.json()) as { success?: boolean; data?: { reply?: string } };
          if (aiJson.success && aiJson.data?.reply) {
            spokenScript = cleanForSpeech(
              `Xin chào bạn ${viewerName}, cảm ơn bạn đã ủng hộ phiên live. ${aiJson.data.reply}`,
            );
          }
        }
      } catch (err) {
        console.warn('[TuViClient] /api/ai/chat fallback:', err instanceof Error ? err.message : err);
      }
    }

    if (!spokenScript) {
      spokenScript = buildPalmTuViSpokenScript(viewerName, birthInfo, chart, readData);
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
    const spokenScript = buildKinhDichSpokenScript(viewerName, req, cast);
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
