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

// Câu kết tự nhiên KHÔNG nhắc tên web (dùng cho 2/3 lượt để livestream tự nhiên, không bị cảm giác quảng cáo lặp)
const TUVI_CLOSERS_NATURAL = [
  (name: string) =>
    `Bạn ${name} thấy có giống mình ngoài đời không? Bình luận phía dưới cho thầy biết nhé!`,
  () =>
    `Đúng với tính bạn mấy phần nào? Nhớ thả tim ủng hộ livestream để thầy lên tiếp lá số cho cả nhà nha.`,
  (name: string) =>
    `Cảm ơn ${name} đã lên sóng nhé, chúc bạn thời gian tới thật nhiều may mắn và hanh thông!`,
  () =>
    `Thấy trúng ý nào thì chấm một cái hoặc thả tim cho thầy vui nha, ai muốn lên sóng tiếp cứ bình luận ngày tháng năm sinh nhé.`,
  (name: string) =>
    `Hy vọng vài phút ngắn này giúp bạn ${name} hiểu rõ thế mạnh của mình hơn, chúc bạn luôn vững vàng và bình an nhé.`,
  () =>
    `Nghe thấy quen quen như đang tả chính mình đúng không nào? Cả nhà nhớ follow kênh để xem live mỗi ngày nhé.`,
  (name: string) =>
    `Chúc bạn ${name} công việc thuận buồm xuôi gió và mọi sự như ý nhé, cảm ơn bạn đã ghé phòng live!`,
  () =>
    `Đó là những nét tính cách rõ nét nhất của bạn đấy, ai muốn xem tiếp cho mình hoặc người thân cứ bình luận bên dưới nha.`,
];

// Câu kết CÓ nhắc nhẹ website (chỉ xuất hiện sau mỗi 3 lượt đọc Tử Vi hoặc Kinh Dịch)
const TUVI_CLOSERS_CTA = [
  (name: string) =>
    `Bạn ${name} thấy có giống mình không? Muốn xem chi tiết hơn trọn bộ lá số thì bạn nhớ ghé Tử Vi Của Tôi chấm com nhé.`,
  () =>
    `Đúng với tính bạn không nào? Nếu muốn xem đầy đủ cả vận hạn từng năm thì ghé Tử Vi Của Tôi chấm com nha.`,
  (name: string) =>
    `Cảm ơn ${name} đã lên sóng! Muốn đọc sâu hơn về công danh, tài lộc, tình duyên thì bạn ghé Tử Vi Của Tôi chấm com nhé.`,
  () =>
    `Thấy hay thì thả tim nha, bản luận giải chi tiết hơn luôn có sẵn miễn phí trên Tử Vi Của Tôi chấm com đấy.`,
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
    `Chào bạn ${name} nhé, với câu hỏi "${q}", thầy vừa gieo được quẻ ${hex}, nghĩa là ${vn}.`,
  (name: string, q: string, hex: string, vn: string) =>
    `Lên quẻ cho bạn ${name} nào! Hỏi về "${q}", quẻ hiện lên là ${hex}, tức là ${vn}.`,
  (name: string, q: string, hex: string, vn: string) =>
    `Xin chào ${name}, cho việc "${q}" bạn đang băn khoăn, quẻ báo về là ${hex}, mang nghĩa ${vn}.`,
  (name: string, q: string, hex: string, vn: string) =>
    `Quẻ của bạn ${name} ra rồi đây! Về chuyện "${q}", mình gặp quẻ ${hex}, tức ${vn}.`,
  (name: string, q: string, hex: string, vn: string) =>
    `Chào ${name} nha, gieo quẻ cho câu hỏi "${q}", lá quẻ lên là ${hex}, ý nghĩa là ${vn}.`,
  (name: string, q: string, hex: string, vn: string) =>
    `Đến lượt bạn ${name} gieo quẻ nhé! Với chuyện "${q}", ta bắt được quẻ ${hex}, tức là ${vn}.`,
  (name: string, q: string, hex: string, vn: string) =>
    `Hello bạn ${name}, ba đồng xu vừa gieo xong cho câu hỏi "${q}" và ra quẻ ${hex}, nghĩa là ${vn}.`,
  (name: string, q: string, hex: string, vn: string) =>
    `Cảm ơn ${name} đã đặt câu hỏi "${q}" nhé, quẻ của bạn lên rất rõ là ${hex}, tức ${vn}.`,
  (name: string, q: string, hex: string, vn: string) =>
    `Mời bạn ${name} cùng nghe quẻ cho chuyện "${q}" nha! Mình vừa gieo ra quẻ ${hex}, mang ý nghĩa ${vn}.`,
  (name: string, q: string, hex: string, vn: string) =>
    `Ồ, câu hỏi "${q}" của bạn ${name} lên quẻ ${hex}, tức là ${vn}, nghe khá thú vị đấy.`,
  (name: string, q: string, hex: string, vn: string) =>
    `Tiếp theo là quẻ của bạn ${name} về "${q}" nhé! Quẻ mở ra là ${hex}, nghĩa là ${vn}.`,
  (name: string, q: string, hex: string, vn: string) =>
    `Chào bạn ${name} thân mến, gieo quẻ xong cho việc "${q}", ta gặp ngay quẻ ${hex}, tức ${vn}.`,
  (name: string, q: string, hex: string, vn: string) =>
    `Rồi, lên quẻ ngay cho ${name} nha! Với điều bạn hỏi là "${q}", quẻ ứng là ${hex}, nghĩa là ${vn}.`,
  (name: string, q: string, hex: string, vn: string) =>
    `Bạn ${name} ơi quẻ của bạn về "${q}" hiện lên rồi đây: quẻ ${hex}, mang nghĩa ${vn}.`,
  (name: string, q: string, hex: string, vn: string) =>
    `Xin chào bạn ${name}, để thầy xem nhanh chuyện "${q}" cho bạn nhé, quẻ vừa gieo là ${hex}, tức ${vn}.`,
  (name: string, q: string, hex: string, vn: string) =>
    `Chào ${name}, vừa lắc xu xong cho câu hỏi "${q}", tín hiệu quẻ báo là ${hex}, nghĩa là ${vn}.`,
  (name: string, q: string, hex: string, vn: string) =>
    `Đến phiên bạn ${name} rồi đây! Hỏi về "${q}", quẻ cho thấy tượng ${hex}, tức là ${vn}.`,
  (name: string, q: string, hex: string, vn: string) =>
    `Hello ${name} nhé, chuyện "${q}" bạn đang suy nghĩ vừa ứng vào quẻ ${hex}, nghĩa là ${vn}.`,
  (name: string, q: string, hex: string, vn: string) =>
    `Lên sóng quẻ Kinh Dịch cho bạn ${name} nào! Về "${q}", mình gieo được quẻ ${hex}, tức ${vn}.`,
  (name: string, q: string, hex: string, vn: string) =>
    `Chào bạn ${name}, nghe thử quẻ ứng cho câu hỏi "${q}" nhé: quẻ ${hex}, mang ý nghĩa ${vn}.`,
];

// Câu kết Kinh Dịch tự nhiên KHÔNG nhắc web (dùng cho 2/3 lượt)
const KINH_DICH_CLOSERS_NATURAL = [
  () => `Bạn thấy quẻ báo có sát tình hình hiện tại không? Bình luận cho thầy biết cảm nhận của bạn nhé!`,
  (name: string) => `Chúc bạn ${name} xử lý mọi việc thật sáng suốt và hanh thông nhé, cảm ơn bạn đã gieo quẻ cùng thầy!`,
  () => `Nhớ giữ tâm bình tĩnh để chọn đúng thời điểm nha, ai muốn gieo quẻ tiếp cứ gõ chữ quẻ kèm câu hỏi bên dưới nhé.`,
  (name: string) => `Bạn ${name} nghe xong thấy đúng mấy phần? Thả tim và comment phía dưới cho thầy biết nha.`,
  (name: string) => `Hy vọng lời khuyên từ quẻ giúp bạn ${name} vững tin hơn trong quyết định sắp tới nhé!`,
  () => `Mọi việc thuận hay chậm đều có lý do của nó, cứ bình tĩnh đi từng bước chắc chắn nha cả nhà.`,
  (name: string) => `Chúc ${name} vạn sự hanh thông và gặp thật nhiều may mắn trong thời gian tới nhé!`,
  () => `Thấy trúng tâm trạng hiện tại thì thả tim ủng hộ phòng live nha, thầy chuẩn bị lên tiếp quẻ sau đây.`,
];

// Câu kết Kinh Dịch CÓ nhắc nhẹ website (chỉ xuất hiện sau mỗi 3 lượt)
const KINH_DICH_CLOSERS_CTA = [
  () => `Bạn thấy quẻ báo có sát không? Muốn xem chi tiết hơn thì bạn nhớ ghé Tử Vi Của Tôi chấm com nhé.`,
  (name: string) => `Chúc bạn ${name} thật sáng suốt và hanh thông, bản luận quẻ đầy đủ có sẵn trên Tử Vi Của Tôi chấm com nha.`,
  (name: string) => `Cảm ơn ${name} đã gieo quẻ cùng thầy! Muốn xem sâu hơn cả Tử Vi lẫn Kinh Dịch thì ghé Tử Vi Của Tôi chấm com nhé.`,
  () => `Nhớ giữ tâm vững vàng nhé, muốn tự gieo quẻ chi tiết hơn bất cứ lúc nào thì bạn cứ vào Tử Vi Của Tôi chấm com nha.`,
];

type KinhDichCategory =
  | 'tinh_cam'
  | 'cong_viec'
  | 'tai_loc'
  | 'bat_dong_san'
  | 'suc_khoe'
  | 'hoc_hanh'
  | 'di_chuyen'
  | 'phap_ly'
  | 'gia_dinh'
  | 'tong_quan';

function stripAccentsLower(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase();
}

function detectKinhDichCategory(question: string): KinhDichCategory {
  const q = stripAccentsLower(question);
  if (/(mua nha|ban nha|mua dat|ban dat|dat dai|mat bang|thue nha|xay nha|sua nha|mua xe|ban xe|o to|chung cu|bat dong san)/.test(q)) return 'bat_dong_san';
  if (/(suc khoe|benh|om|mo xe|phau thuat|kham|bac si|binh an|tai nan|the trang)/.test(q)) return 'suc_khoe';
  if (/(kien tung|phap ly|tranh chap|giay to|thu tuc|ho so|hop dong|mat do|tim do|mat xe|bi lua|doi no)/.test(q)) return 'phap_ly';
  if (/(bo me|cha me|con cai|mang bau|sinh con|bau bi|gia dinh|gia dao|anh em|nha cua|ong ba)/.test(q)) return 'gia_dinh';
  if (/(xuat ngoai|di xa|visa|du lich|dinh cu|chuyen nha|di nuoc ngoai|sang my|sang nhat|sang han|di lam xa)/.test(q)) return 'di_chuyen';
  if (/(thi cu|hoc|bang lai|du hoc|do dai hoc|thi dau|hoc bong|luan van|bao ve|diem thi)/.test(q)) return 'hoc_hanh';
  if (/(tinh|yeu|nguoi cu|ny|vo|chong|hon nhan|cuoi|crush|chia tay|quay lai|duyen|het e|fa|ban gai|ban trai|thich minh)/.test(q)) return 'tinh_cam';
  if (/(tien|tai loc|kinh doanh|buon ban|dau tu|chung khoan|crypto|mo quan|mo shop|lam an|no nan|hop tac|loc|vang|co phieu)/.test(q)) return 'tai_loc';
  if (/(cong viec|viec lam|doi viec|nhay viec|phong van|thang chuc|sep|du an|su nghiep|cong danh|luong|xin viec|di lam|nghi viec)/.test(q)) return 'cong_viec';
  return 'tong_quan';
}

function isTimingQuestion(question: string): boolean {
  const q = stripAccentsLower(question);
  return /(bao gio|khi nao|bao lau|thang may|nam nay co|sap toi co)/.test(q);
}

function isDecisionQuestion(question: string): boolean {
  const q = stripAccentsLower(question);
  return /(co nen|nen hay|hay la|chon|tiep tuc hay|dung lai hay|duoc khong|on khong)/.test(q);
}

const TIMING_HINTS: Record<HexagramTone, string> = {
  bright: 'Về mặt thời điểm, tín hiệu quẻ báo khá gần rồi, chỉ cần bạn chủ động nắm bắt trong vài tháng tới là rất dễ thành.',
  turning: 'Về mặt thời điểm, chuyện này sắp có bước ngoặt rõ rệt trong giai đoạn chuyển mùa hoặc vài tháng tới đấy.',
  steady: 'Về mặt thời điểm, việc này đi theo nhịp từ từ nên đừng nóng vội, cứ đều đặn vun đắp thì sẽ tới đúng lúc chín muồi.',
  caution: 'Về mặt thời điểm, ngay lúc này chưa phải lúc chín nhất, bạn cứ kiên nhẫn thêm một nhịp để gỡ vướng trước đã nhé.',
};

const DECISION_HINTS: Record<HexagramTone, string> = {
  bright: 'Nếu bạn đang phân vân có nên làm hay không thì quẻ nghiêng hẳn về hướng làm được, cứ tự tin chuẩn bị rồi triển khai nhé.',
  turning: 'Với lựa chọn này, bạn hoàn toàn có thể mạnh dạn thay đổi, miễn là chuẩn bị sẵn phương án dự phòng cho bước chuyển đầu tiên.',
  steady: 'Với quyết định này, không cần vội chốt ngay hôm nay, cứ làm thử ở quy mô nhỏ hoặc kiểm chứng thêm một bước rồi hẵng dốc toàn lực.',
  caution: 'Nếu đang đắn đo có nên làm ngay không thì quẻ khuyên khoan hãy vội, rà lại hết rủi ro và chờ tín hiệu rõ hơn sẽ an toàn hơn nhiều.',
};

const KINH_DICH_CATEGORY_TIPS: Record<KinhDichCategory, string[]> = {
  tinh_cam: [
    'Riêng với chuyện tình cảm bạn đang hỏi, điều quan trọng nhất lúc này là nói chuyện thẳng thắn, chân thành và đừng vội đoán ý nhau trong im lặng.',
    'Trong chuyện tình duyên, quẻ khuyên bạn cứ giữ nhịp tự nhiên, đừng ép buộc quá gấp thì duyên lành sẽ tự mở lối êm đẹp hơn.',
    'Về mặt tình cảm, lắng nghe cảm xúc thật của cả hai và bớt cái tôi đi một chút sẽ giúp mối quan hệ nhẹ nhàng hơn rất nhiều.',
  ],
  cong_viec: [
    'Với chuyện công việc bạn đang băn khoăn, bạn nên làm chắc phần việc cốt lõi trước, chuẩn bị kỹ phương án dự phòng rồi hẵng bước tiếp.',
    'Trong công việc lúc này, giữ thái độ chuyên nghiệp, chủ động trao đổi rõ ràng với người có thẩm quyền sẽ giúp bạn mở ra cơ hội rất tốt.',
    'Về hướng sự nghiệp, đừng vội quyết định theo cảm xúc nhất thời, cứ cân nhắc đường dài và chọn nơi giúp bạn phát huy đúng thế mạnh nhé.',
  ],
  tai_loc: [
    'Còn về chuyện tiền bạc làm ăn, quẻ nhắc bạn tính toán chặt chẽ dòng tiền, làm chắc từng bước và tránh xuống tiền vội theo số đông.',
    'Với đường tài lộc, chọn những phương án rõ ràng, minh bạch và hợp tác với người đáng tin cậy sẽ giúp bạn giữ tiền bền hơn nhiều.',
    'Về đầu tư hay buôn bán, đừng tham nhanh mà bỏ qua chi tiết nhỏ, kiểm tra kỹ hợp đồng và thời điểm là chìa khóa an toàn nhất.',
  ],
  bat_dong_san: [
    'Với chuyện nhà cửa, đất đai hay mua tài sản lớn, bạn nhớ kiểm tra kỹ pháp lý, giấy tờ và khảo giá xung quanh thật cẩn thận trước khi đặt cọc nhé.',
    'Chuyện mua bán tài sản lớn không nên chốt vội theo lời thúc giục, cứ xem kỹ vị trí, hướng nhà và khả năng tài chính an toàn của mình.',
  ],
  suc_khoe: [
    'Về phần sức khỏe bạn đang lo, quẻ nhắc bạn giữ tinh thần thật thoải mái, nghỉ ngơi điều độ và nếu có dấu hiệu bất thường thì đi kiểm tra sớm cho yên tâm nhé.',
    'Sức khỏe luôn đi đôi với tâm trạng, giảm bớt áp lực suy nghĩ và duy trì nhịp sinh hoạt đều đặn sẽ giúp thể trạng hồi phục rất nhanh.',
  ],
  hoc_hanh: [
    'Với chuyện học hành, thi cử, bạn cứ giữ tâm lý thật vững, ôn chắc phần nền tảng và phân bổ thời gian hợp lý thì kết quả sẽ rất đáng mừng.',
    'Quẻ khuyên bạn tập trung vào mục tiêu chính, bớt lo lắng so sánh với người khác thì lúc vào phòng thi đầu óc sẽ cực kỳ sáng.',
  ],
  di_chuyen: [
    'Với chuyện đi xa, xuất ngoại hay thay đổi chỗ ở, khâu chuẩn bị hồ sơ giấy tờ và lịch trình kỹ từ sớm sẽ giúp chuyến đi hanh thông hơn nhiều.',
    'Đi xa dịp này nên có kế hoạch rõ ràng và giữ liên lạc tốt với người thân hoặc người hỗ trợ ở nơi đến thì mọi việc sẽ rất êm.',
  ],
  phap_ly: [
    'Với chuyện giấy tờ, tranh chấp hay tìm đồ bạn đang hỏi, giữ bình tĩnh, đối chiếu đủ chứng cứ rõ ràng và ưu tiên thương lượng mềm dẻo sẽ lợi hơn là đôi co căng thẳng.',
    'Mọi thủ tục giấy tờ lúc này nên đọc kỹ từng điều khoản và hỏi thêm người có chuyên môn để tránh sơ suất nhỏ gây mất thời gian.',
  ],
  gia_dinh: [
    'Về chuyện gia đình và người thân, sự lắng nghe nhẹ nhàng và nhường nhịn nhau một chút sẽ giúp không khí trong nhà ấm áp, hòa thuận hơn rất nhiều.',
    'Trong nhà có chuyện gì cũng nên ngồi lại nói nhẹ với nhau từ sớm, càng chân thành và thấu hiểu thì mọi khúc mắc đều hóa giải êm đẹp.',
  ],
  tong_quan: [
    'Nhìn chung lúc này bạn cứ giữ tâm thế chủ động, việc gì thấy rõ ràng rồi thì mạnh dạn làm, việc gì còn mơ hồ thì khoan vội quyết nhé.',
    'Lời khuyên thực tế nhất cho bạn là giữ nhịp ổn định, lắng nghe thêm ý kiến người có kinh nghiệm rồi hãy chốt bước đi tiếp theo.',
    'Mọi chuyện đều có thời điểm của nó, chỉ cần bạn làm đúng việc cần làm hôm nay thì kết quả tốt sẽ tự tìm đến thôi.',
    'Đừng để những lo lắng nhỏ làm phân tâm, cứ đi từng bước chắc chắn là bạn sẽ thấy mọi thứ dần sáng rõ ra ngay.',
  ],
};

const KINH_DICH_KEYPOINT_BRIDGES = [
  'Điểm mấu chốt nhất mà quẻ muốn nhắn bạn là',
  'Trọng tâm quan trọng của quẻ này nhắc bạn rằng',
  'Lời nhắn nổi bật nhất từ quẻ là',
  'Điều đáng chú ý nhất trong quẻ này cho thấy',
];

const KINH_DICH_FUTURE_BRIDGES = [
  'Còn diễn biến về sau sẽ chuyển sang hướng',
  'Về giai đoạn tiếp theo, tình hình có xu hướng chuyển sang',
  'Nhìn xa hơn một chút, vận trình việc này sẽ đi theo hướng',
  'Càng về sau, cục diện chuyện này sẽ nghiêng về thế',
];

type HexagramTone = 'bright' | 'caution' | 'turning' | 'steady';

function detectHexagramTone(
  benName: string,
  overview: string,
  movingCount: number,
  fortuneHint?: string,
): HexagramTone {
  const txt = `${benName} ${overview} ${fortuneHint || ''}`.toLowerCase();
  if (/(bĩ|khảm|khốn|truân|kiển|bác|minh di|khuê|tụng|vị tế|tắc nghẽn|trở ngại|xung đột|rủi ro|cẩn trọng|bế tắc|hung)/.test(txt)) {
    return 'caution';
  }
  if (/(thái|đại hữu|thuần càn|phong|tấn|dự|tụy|đồng nhân|đỉnh|ích|gia nhân|ký tế|giải|trung phu|tùy|hanh thông|thuận lợi|đại cát|tốt đẹp|rất tốt)/.test(txt)) {
    return 'bright';
  }
  if (movingCount >= 2 || /(cách|phục|chấn|lâm|phệ hạp|chuyển mình|bước ngoặt|thay đổi)/.test(txt)) {
    return 'turning';
  }
  return 'steady';
}

const KINH_DICH_VERDICTS: Record<HexagramTone, string[]> = {
  bright: [
    'Tín hiệu quẻ này khá sáng đấy, việc bạn hỏi đang vào đà thuận lợi rõ rệt.',
    'Tin vui là quẻ báo cửa sáng đang mở ra khá rộng cho chuyện này.',
    'Nhìn tổng thể quẻ này rất khả quan, bạn có đủ thiên thời để chủ động tiến tới.',
  ],
  caution: [
    'Nói thật là quẻ này báo chuyện bạn hỏi hiện đang hơi vướng một chút, chưa nên nóng vội đâu nhé.',
    'Quẻ đang bật đèn vàng nhắc bạn chậm lại một nhịp để tránh những rủi ro không đáng có.',
    'Thời điểm này chuyện bạn hỏi còn vài nút thắt cần gỡ trước khi chốt quyết định lớn.',
  ],
  turning: [
    'Chuyện bạn hỏi đang đứng ngay trước một bước ngoặt chuyển mình khá rõ rệt đấy.',
    'Quẻ báo tình hình sắp có sự thay đổi mới, không còn đứng yên như giai đoạn trước nữa.',
    'Đây là lúc cục diện đang chuyển pha, chỉ cần bạn bắt đúng nhịp là xoay chuyển rất nhanh.',
  ],
  steady: [
    'Nhịp của chuyện này hiện đang ở thế đi chậm mà chắc, không cần quá sốt ruột nhé.',
    'Quẻ cho thấy mọi thứ vẫn nằm trong tầm kiểm soát, chỉ cần bạn giữ đều nhịp là ổn.',
    'Tín hiệu quẻ nghiêng về sự bền bỉ, làm chắc từng bước nhỏ sẽ ra kết quả tốt hơn là đốt cháy giai đoạn.',
  ],
};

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
  private closerCtaIdx = 0;
  private kdOpenerIdx = 0;
  private kdCloserIdx = 0;
  private kdCloserCtaIdx = 0;
  private totalReadingsSpoken = 0;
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

    // 5. Câu kết tự nhiên — cứ sau mỗi 3 lượt (Tử Vi hoặc Kinh Dịch) mới nhắc nhẹ tuvicuatoi.com 1 lần
    this.totalReadingsSpoken += 1;
    const includeSiteCta = this.totalReadingsSpoken % 3 === 0;
    const closer = includeSiteCta
      ? TUVI_CLOSERS_CTA[this.closerCtaIdx++ % TUVI_CLOSERS_CTA.length](viewerName)
      : TUVI_CLOSERS_NATURAL[this.closerIdx++ % TUVI_CLOSERS_NATURAL.length](viewerName);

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

    const turnIdx = this.kdOpenerIdx;
    const keyBridge = KINH_DICH_KEYPOINT_BRIDGES[turnIdx % KINH_DICH_KEYPOINT_BRIDGES.length];
    const futureBridge = KINH_DICH_FUTURE_BRIDGES[turnIdx % KINH_DICH_FUTURE_BRIDGES.length];

    const lineSpoken = primaryLineObj
      ? `${keyBridge} ${lowerFirstForClause(
          toLivestreamSpoken(primaryLineObj.meaning || primaryLineObj.translation || '').split(/(?<=[.!?])\s+/).slice(0, 2).join(' ') || '',
        )}`
      : ben.daxiang
        ? `${keyBridge} ${lowerFirstForClause(
            toLivestreamSpoken(ben.daxiang.replace(/^[^.]*\.\s*\(/, '').replace(/\)$/, '')).split(/(?<=[.!?])\s+/).slice(0, 2).join(' ') || '',
          )}`
        : '';

    const bianSpoken =
      bian && movingLines.length > 0
        ? `${futureBridge} ${bian.pureVietnameseName.toLowerCase()}: ${lowerFirstForClause(
            toLivestreamSpoken(bian.overview || bian.guaciTranslation || '').split(/(?<=[.!?])\s+/).slice(0, 2).join(' ') || '',
          )}`
        : cast.tiYong?.applicable && cast.tiYong.benStage?.fortune
          ? `Nhìn chung nhịp việc hiện tại đang khá ${cast.tiYong.benStage.fortune}${
              cast.tiYong.bianStage?.fortune ? `, về sau chuyển dần sang hướng ${cast.tiYong.bianStage.fortune}` : ''
            }.`
          : ho?.overview
            ? `Ẩn sâu bên trong sự việc này là ${lowerFirstForClause(
                toLivestreamSpoken(ho.overview).split(/(?<=[.!?])\s+/).slice(0, 2).join(' ') || '',
              )}`
            : '';

    const category = detectKinhDichCategory(req.question);
    const tips = KINH_DICH_CATEGORY_TIPS[category];
    const categoryTip = tips[turnIdx % tips.length];

    const tone = detectHexagramTone(
      `${ben.hanVietName} ${ben.pureVietnameseName}`,
      benOverview,
      movingLines.length,
      cast.tiYong?.benStage?.fortune,
    );
    const verdicts = KINH_DICH_VERDICTS[tone];
    const extraHint = isTimingQuestion(req.question)
      ? TIMING_HINTS[tone]
      : isDecisionQuestion(req.question)
        ? DECISION_HINTS[tone]
        : '';
    const verdictLine = extraHint
      ? `${verdicts[turnIdx % verdicts.length]} ${extraHint}`
      : verdicts[turnIdx % verdicts.length];

    const opener = KINH_DICH_OPENERS[this.kdOpenerIdx % KINH_DICH_OPENERS.length](
      viewerName,
      req.question,
      ben.hanVietName,
      ben.pureVietnameseName,
    );
    this.kdOpenerIdx = this.nextIndex(this.kdOpenerIdx, KINH_DICH_OPENERS.length);

    this.totalReadingsSpoken += 1;
    const includeSiteCta = this.totalReadingsSpoken % 3 === 0;
    const closer = includeSiteCta
      ? KINH_DICH_CLOSERS_CTA[this.kdCloserCtaIdx++ % KINH_DICH_CLOSERS_CTA.length](viewerName)
      : KINH_DICH_CLOSERS_NATURAL[this.kdCloserIdx++ % KINH_DICH_CLOSERS_NATURAL.length](viewerName);

    // Xoay 4 cấu trúc kể chuyện khác nhau để các quẻ liên tiếp nghe tự nhiên và khác biệt rõ rệt!
    const structure = turnIdx % 4;
    const orderedParts =
      structure === 0
        ? [verdictLine, benTwo, lineSpoken, bianSpoken, categoryTip]
        : structure === 1
          ? [lineSpoken, benTwo, verdictLine, categoryTip, bianSpoken]
          : structure === 2
            ? [benTwo, bianSpoken, verdictLine, categoryTip, lineSpoken]
            : [categoryTip, verdictLine, lineSpoken, benTwo, bianSpoken];

    const bodyForSpeech = trimToBudget(orderedParts, 580);
    const spokenScript = [opener, bodyForSpeech, closer]
      .filter(Boolean)
      .join(' ')
      .replace(/([.!?]\s+)([a-zà-ỹ])/g, (_m, sep: string, ch: string) => sep + ch.toUpperCase())
      .replace(/\s+/g, ' ')
      .trim();

    const displaySummary = trimToBudget(
      [
        verdictLine,
        `Quẻ ${ben.hanVietName} (${ben.pureVietnameseName}): ${benOverview}`,
        lineSpoken,
        bianSpoken,
        categoryTip,
      ],
      500,
    );

    return {
      displaySummary: displaySummary || benOverview,
      spokenScript: spokenScript || displaySummary,
    };
  }
}
