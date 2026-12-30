export type Gender = 'Nam' | 'Nữ';
export type CalendarType = 'solar' | 'lunar';

export type ReadingKind = 'tuvi' | 'kinh_dich';

export type ReadingTopic =
  | 'tong_quan'
  | 'tinh_duyen'
  | 'tai_loc'
  | 'cong_danh'
  | 'suc_khoe'
  | 'nam_nay';

export interface ParsedBirthInfo {
  kind: 'tuvi';
  day: number;
  month: number;
  year: number;
  hour: string;
  hourLabel: string;
  gender: Gender;
  calendarType: CalendarType;
  topic: ReadingTopic;
  topicLabel: string;
  rawComment: string;
}

export interface ParsedKinhDichInfo {
  kind: 'kinh_dich';
  question: string;
  method: 'three_coins' | 'mai_hoa_numbers';
  firstNumber?: number;
  secondNumber?: number;
  thirdNumber?: number;
  rawComment: string;
}

export type ParsedLiveRequest = ParsedBirthInfo | ParsedKinhDichInfo;

export interface CommentParseResult {
  matched: boolean;
  data?: ParsedLiveRequest;
  hint?: string;
}

export interface StarDetail {
  name: string;
  brightness?: string;
  tag?: string;
  element?: string;
  type: 'chinh-tinh' | 'cat-tinh' | 'sat-tinh' | 'phu-tinh';
}

export interface PalaceData {
  id: string;
  branch: string;
  canChi?: string;
  name: string;
  element: string;
  isThan?: boolean;
  tieuHanBranch?: string;
  thangHan?: string;
  mainStars: StarDetail[];
  luckyStars: string[];
  badStars: string[];
  vongTrangSinh?: string;
  daiHanAge?: number;
  summary?: string;
}

export interface TuViChart {
  id: string;
  fullName: string;
  gender: Gender;
  solarDate: string;
  solarTime: string;
  hourBranch: string;
  lunarDate: string;
  lunarYearCanChi: string;
  viewingYear?: number;
  namXem?: string;
  amDuongThuanLy?: string;
  menhCucBinhHoa?: string;
  thanCu?: string;
  canLuong?: string;
  menh: string;
  cuc: string;
  amDuong: string;
  chuMenh?: string;
  chuThan?: string;
  palaces: Record<string, PalaceData>;
  aiSummary?: string;
  generalReading?: {
    menhReading?: string;
    careerReading?: string;
    wealthReading?: string;
    loveReading?: string;
    healthReading?: string;
    currentYearFortune?: string;
  };
}

export interface KinhDichLineContent {
  position: number;
  label: string;
  polarity: number;
  yaoci: string;
  translation: string;
  xiaoxiang?: string;
  meaning?: string;
}

export interface KinhDichHexagramContent {
  id: number;
  unicode: string;
  hanVietName: string;
  shortName: string;
  pureVietnameseName: string;
  bits: string;
  imagery: string;
  guaci: string;
  guaciTranslation: string;
  tuanci?: string;
  daxiang?: string;
  overview?: string;
  lines?: KinhDichLineContent[];
}

export interface KinhDichCastData {
  casting: {
    method: string;
    lines: number[]; // 6 values in {6,7,8,9} from Hào 1 -> Hào 6
    coinTosses?: number[][];
  };
  chuHy: {
    movingCount: number;
    movingLines: number[];
    ruleSummary: string;
    primary?: { scope?: string; hexagramId?: number; line?: number };
    secondary?: { scope?: string; hexagramId?: number; line?: number };
  };
  tiYong?: {
    applicable?: boolean;
    tiElement?: string;
    yongElement?: string;
    relation?: string;
    favorability?: string;
    benStage?: {
      relation?: string;
      fortune?: string;
      score?: number;
    };
    bianStage?: {
      relation?: string;
      fortune?: string;
      score?: number;
    };
  };
  content: {
    benQuai: KinhDichHexagramContent;
    hoQuai?: KinhDichHexagramContent;
    bianQuai?: KinhDichHexagramContent;
  };
}

export interface ViewerWallet {
  uniqueId: string;
  nickname: string;
  avatarUrl: string;
  coinBalance: number;
  totalCoinsGifted: number;
  totalReadings: number;
  updatedAt: number;
}

export interface PendingCommentRecord {
  uniqueId: string;
  nickname: string;
  avatarUrl: string;
  request: ParsedLiveRequest;
  createdAt: number;
  expiresAt: number;
}

export interface QueueItem {
  id: string;
  uniqueId: string;
  nickname: string;
  avatarUrl: string;
  request: ParsedLiveRequest;
  coinsSpent: number;
  priority: number;
  status: 'queued' | 'processing' | 'playing' | 'done' | 'error';
  createdAt: number;
  errorMessage?: string;
}

export interface LiveReadingPayload {
  kind: ReadingKind;
  queueId: string;
  uniqueId: string;
  nickname: string;
  avatarUrl: string;
  request: ParsedLiveRequest;
  coinsSpent: number;
  chart?: TuViChart;
  kinhDich?: KinhDichCastData;
  scriptTitle: string;
  displaySummary: string;
  spokenScript: string;
  scriptSegments: string[];
  audioUrl: string | null;
  ttsProvider: 'vieneu-v3turbo' | 'edge-tts' | 'google-tts' | 'browser-fallback' | 'synthesizing';
  createdAt: number;
}

export interface RuntimeConfig {
  tiktokUsername: string;
  tuviApiBaseUrl: string;
  minCoinsPerReading: number;
  pendingCommentTtlMinutes: number;
  ttsVoice: string;
  ttsRate: string;
  autoPlay: boolean;
  idleReminderSeconds: number;
  fxLevel: 'off' | 'normal' | 'vivid';
  hostAvatar: 'auto' | 'female' | 'male' | 'off';
  overlayTheme: 'jade' | 'crimson' | 'pine' | 'night' | 'peach' | 'temple';
  autoThemeMinutes: number;
  autoThemeOnReading: boolean;
  bgmEnabled: boolean;
  bgmVolume: number;
}

export interface TikTokConnectionStatus {
  state: 'disconnected' | 'connecting' | 'connected' | 'error';
  username: string;
  roomId?: string;
  viewerCount: number;
  lastError?: string;
}

export interface LiveFeedEvent {
  id: string;
  type: 'chat' | 'gift' | 'system' | 'reading';
  uniqueId?: string;
  nickname?: string;
  avatarUrl?: string;
  text: string;
  coins?: number;
  timestamp: number;
}
