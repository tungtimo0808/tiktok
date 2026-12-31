import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export interface PlainRuleRaw {
  id?: string;
  name?: string;
  match?: {
    role?: string;
    mode?: string;
    requirements?: {
      focal_palace?: string;
      body_palace?: string;
      stars_at_focal?: string[];
      stars?: string[];
    };
  };
  content?: string;
  plain_visible?: boolean;
  plain_summary?: string | null;
  plain_content?: string | null;
}

export interface LiveRuleRecord {
  id: string;
  palace: string;
  mode: string;
  role: string;
  stars: string[];
  requiresBodyPalace: string | null;
  spokenCore: string;
  spokenAngle2: string;
  spokenCaution: string;
  displayShort: string;
}

export interface StarSpokenProfile {
  starKey: string;
  displayName: string;
  kind: 'main' | 'aux';
  variants: string[];
  advice: string[];
  caution: string;
}

const SCHEMA_VERSION = '7';

const SUPPORTED_PALACES = new Set([
  'Mệnh',
  'Phu Thê',
  'Tài Bạch',
  'Quan Lộc',
  'Tật Ách',
  'Thiên Di',
]);

const SUPPORTED_MODES = new Set([
  'EXACT_PLACEMENT',
  'FOCAL_THRONE',
  'FOCAL_STAR_SUPPORT',
  'FOCAL_TAM_HOP_HOI',
  'FOCAL_VCD_V3',
]);

export function normalizeStarKey(name: string): string {
  return name
    .replace(/\([^)]*\)/g, '')
    .replace(/\[[^\]]*\]/g, '')
    .replace(/^L\./i, '')
    .trim()
    .toLowerCase();
}

/**
 * Chuyển văn phong sách tử vi sang văn nói livestream: ngắn gọn, đời thường, mượt tai khi TTS đọc.
 */
export function toLivestreamSpoken(raw: string): string {
  // Loại bỏ các câu định nghĩa sách vở kiểu "Trong khoa Tử Vi, Thiên Lương là sao..."
  const filteredRaw = String(raw || '')
    .split(/(?<=[.!?])\s+/)
    .filter((s) => !/^\s*(?:Trong\s+khoa\s+Tử\s+Vi|Trong\s+Tử\s+Vi|Theo\s+khoa\s+Tử\s+Vi|Sao\s+\S+\s+(?:là|thuộc)\s+(?:chính\s+tinh|phụ\s+tinh|hành))/i.test(s))
    .join(' ');

  let text = filteredRaw
    .replace(/\(Mở khóa bằng Xu[^)]*\)/gi, '')
    .replace(/Mở khóa bằng Xu[^.!?\n]*[.!?]?/gi, '')
    .replace(/[#*_`>~•▪►]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  // Mở đầu kiểu sách giáo khoa -> văn nói trực tiếp với người xem
  text = text
    .replace(
      /^Người có\s+(?:sao\s+)?[^,.]{2,45}\s+(?:tọa thủ|ngự|an|đóng|cư)\s+(?:tại\s+)?cung\s+Mệnh\s+(?:sở hữu|mang trong mình|mang|có)\s+/i,
      'Bạn có ',
    )
    .replace(
      /^Người có\s+(?:sao\s+)?[^,.]{2,45}\s+(?:tọa thủ|ngự|an|đóng|cư)\s+(?:tại\s+)?cung\s+Mệnh\s+/i,
      'Bạn là kiểu người ',
    )
    .replace(
      /^(?:Sao\s+)?[^,.]{2,45}\s+(?:tọa thủ|ngự|an|đóng|cư)\s+(?:tại\s+)?cung\s+(?:Mệnh|Phu Thê|Tài Bạch|Quan Lộc|Tật Ách|Thiên Di)\s+(?:kiến tạo nên|tạo nên|hình thành nên)\s+(?:một\s+)?(?:mẫu|kiểu)\s+người\s+/i,
      'Bạn là kiểu người ',
    )
    .replace(
      /^(?:Sao\s+)?[^,.]{2,45}\s+(?:tọa thủ|ngự|an|đóng|cư)\s+(?:tại\s+)?cung\s+(?:Mệnh|Phu Thê|Tài Bạch|Quan Lộc|Tật Ách|Thiên Di)\s+(?:mang\s+đến|đem\s+đến)\s+hình\s+ảnh\s+/i,
      'Duyên của bạn gắn với ',
    )
    .replace(
      /^(?:Sao\s+)?[^,.]{2,45}\s+(?:tọa thủ|ngự|an|đóng|cư)\s+(?:tại\s+)?cung\s+(?:Mệnh|Phu Thê|Tài Bạch|Quan Lộc|Tật Ách|Thiên Di)\s+(?:mang\s+lại|mang\s+đến|đem\s+lại|đem\s+đến)\s+/i,
      'Đường này mở ra ',
    )
    .replace(
      /^(?:Sao\s+)?[^,.]{2,45}\s+(?:tọa thủ|ngự|an|đóng|cư)\s+(?:tại\s+)?cung\s+(?:Mệnh|Phu Thê|Tài Bạch|Quan Lộc|Tật Ách|Thiên Di)\s+(?:ban tặng cho bạn|mang đến cho bạn|giúp bạn có|tạo cho bạn|khiến bạn có|thể hiện)\s+/i,
      'Bạn có ',
    )
    .replace(
      /^(?:Sao\s+)?[^,.]{2,45}\s+(?:tọa thủ|ngự|an|đóng|cư)\s+(?:tại\s+)?cung\s+(?:Mệnh|Phu Thê|Tài Bạch|Quan Lộc|Tật Ách|Thiên Di)\s+mang\s+(?!lại\b|đến\b)/i,
      'Bạn mang ',
    )
    .replace(
      /^Khi\s+(?:sao\s+)?[^,.]{2,55}\s+(?:tọa thủ|ngự|an|đóng|cư|chiếu|hội)[^,.]{0,55}cung\s+(?:Mệnh|Phu Thê|Tài Bạch|Quan Lộc|Tật Ách|Thiên Di)[^,.]*,\s*/i,
      '',
    )
    .replace(/^câu chuyện không nằm ở những khái niệm sách vở xa xôi mà chạm thẳng vào\s+/i, 'Điểm rất rõ ở bạn là ')
    .replace(/\btoát lên khí chất của một bậc đại gia đình quyền quý\b/gi, 'toát lên khí chất rất sang trọng, đĩnh đạc')
    .replace(/\btoát lên khí chất của một bậc đại trượng phu mẫu mực\b/gi, 'toát lên khí chất đàng hoàng, chính trực và đáng tin')
    .replace(/\bở phương diện tính nết cốt lõi, lòng tự trọng và cách bạn tự đứng vững giữa đời\b/gi, 'trong suy nghĩ và lòng tự trọng bên trong')
    .replace(/\bkiến tạo nên một mẫu người\b/gi, 'tạo nên kiểu người')
    .replace(/\btọa thủ tại cung\s+[A-ZÀ-Ỹa-zà-ỹ\s]{2,18}\b/gi, '')
    .replace(/\bngự tại cung\s+[A-ZÀ-Ỹa-zà-ỹ\s]{2,18}\b/gi, '')
    .replace(/\bđóng tại cung\s+[A-ZÀ-Ỹa-zà-ỹ\s]{2,18}\b/gi, '')
    .replace(/\btại cung\s+(?:Mệnh|Thân|Phu Thê|Tài Bạch|Quan Lộc|Tật Ách|Thiên Di|Phúc Đức|Điền Trạch|Phụ Mẫu|Huynh Đệ|Tử Tức|Nô Bộc)\b/gi, 'trong tính cách')
    .replace(/\bcung\s+(?:Mệnh|Thân|Phu Thê|Tài Bạch|Quan Lộc|Tật Ách|Thiên Di|Phúc Đức|Điền Trạch|Phụ Mẫu|Huynh Đệ|Tử Tức|Nô Bộc)\b/gi, 'bản tính của bạn')
    .replace(/\b(?:từ\s+)?vòng\s+tam\s+hợp\b/gi, '')
    .replace(/\btam\s+phương\s+tứ\s+chính\b/gi, '')
    .replace(/\bchiếu\s+vào\b/gi, '')
    .replace(/\bchiếu\s+về\b/gi, '')
    .replace(/\bngự tại\b/gi, 'ở')
    .replace(/\bcư tại\b/gi, 'ở')
    .replace(/\bsở hữu một\b/gi, 'có một')
    .replace(/\bsở hữu\b/gi, 'có')
    .replace(/\bđương đầu với mọi sóng gió thử thách của số phận\b/gi, 'dám đối mặt với thử thách, càng khó càng bản lĩnh')
    .replace(/\bđương đầu với\b/gi, 'đối mặt với')
    .replace(/\bsinh lòng kiêng nể\b/gi, 'rất nể trọng')
    .replace(/\bkhiến người xung quanh tự nhiên\b/gi, 'nên người xung quanh dễ')
    .replace(/\btác phong nhanh nhẹn dứt khoát\b/gi, 'làm việc nhanh nhẹn, dứt khoát')
    .replace(/\bbản năng sinh tồn và năng lực xử lý khủng hoảng phi thường\b/gi, 'khả năng xoay xở lúc gặp chuyện khó cực kỳ tốt')
    .replace(/\bngặt nghèo nhất\b/gi, 'căng thẳng nhất')
    .replace(/\bngặt nghèo\b/gi, 'khó khăn')
    .replace(/\btư duy sắc bén\b/gi, 'đầu óc rất nhanh nhạy')
    .replace(/\bphẩm giá của bản thân\b/gi, 'giá trị và danh dự của mình')
    .replace(/\bcốt cách của một vị đại tướng soái nơi chiến trường:\s*/gi, 'khí chất rất mạnh mẽ, ')
    .replace(/\bcốt cách\b/gi, 'khí chất')
    .replace(/\bnhững khái niệm sách vở xa xôi\b/gi, 'lý thuyết khô khan')
    .replace(/\blá số của bạn\b/gi, 'bạn')
    // Dọn sạch mọi tên sao / cụm "tọa thủ bản tính của bạn" còn sót đầu câu
    .replace(
      /^(?:Sao\s+)?(?:Tử Vi|Thiên Cơ|Thái Dương|Vũ Khúc|Thiên Đồng|Liêm Trinh|Thiên Phủ|Thái Âm|Tham Lang|Cự Môn|Thiên Tướng|Thiên Lương|Thất Sát|Phá Quân|Hóa Lộc|Hóa Quyền|Hóa Khoa|Hóa Kỵ|Lộc Tồn|Kình Dương|Đà La|Địa Không|Địa Kiếp|Thiên Không|Tang Môn|Bạch Hổ|Cô Thần|Quả Tú|Đào Hoa|Hồng Loan|Thiên Mã|Văn Xương|Văn Khúc)(?:\s*(?:-|–|và|,|&|gặp|hội|cùng)\s*(?:Tử Vi|Thiên Cơ|Thái Dương|Vũ Khúc|Thiên Đồng|Liêm Trinh|Thiên Phủ|Thái Âm|Tham Lang|Cự Môn|Thiên Tướng|Thiên Lương|Thất Sát|Phá Quân|Hóa Lộc|Hóa Quyền|Hóa Khoa|Hóa Kỵ|Lộc Tồn|Kình Dương|Đà La|Địa Không|Địa Kiếp|Thiên Không|Tang Môn|Bạch Hổ|Cô Thần|Quả Tú|Đào Hoa|Hồng Loan|Thiên Mã|Văn Xương|Văn Khúc))?\s*(?:(?:tọa thủ|ngự|đóng|cư)\s*)?(?:(?:trong\s+tính\s+cách|bản\s+tính\s+của\s+bạn)\s*)?(?:là\s+dấu\s+hiệu\s+(?:tuyệt\s+vời\s+)?cho\s+thấy\s+|cho\s+thấy\s+|báo\s+hiệu\s+|[,:-]\s*)?/i,
      '',
    )
    .replace(/\b(?:tọa thủ|ngự|đóng|cư)\s+(?:bản tính của bạn|trong tính cách)\b/gi, '')
    .replace(/\b(?:bạn\s+)?có\s+(?:đến|lại)\s+(?=hình ảnh|một|nhiều|sự|nguồn|đời sống|bức tranh)/gi, 'mở ra ')
    .replace(/\s+([,.;!?])/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();

  if (text && !/^[A-ZÀ-Ỹ]/.test(text)) {
    text = text.charAt(0).toUpperCase() + text.slice(1);
  }
  return text;
}

function takeCleanSentences(text: string, maxSentences: number, maxChars: number): string {
  const sentences = text
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 12);

  const picked: string[] = [];
  let total = 0;
  for (const s of sentences) {
    if (picked.length >= maxSentences) break;
    if (picked.length > 0 && total + s.length > maxChars) break;
    picked.push(s);
    total += s.length + 1;
  }
  return picked.join(' ').trim();
}

function extractCautionSentence(paragraphs: string[]): string {
  const all = paragraphs.join(' ');
  const sentences = all
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);

  for (const s of sentences) {
    if (/(tuy nhiên|cần lưu ý|đôi khi|dễ bị|tránh|nên giữ|nên học cách|điểm yếu|hạn chế|nóng nảy|cả nể|suy nghĩ nhiều)/i.test(s)) {
      const cleaned = toLivestreamSpoken(s);
      if (cleaned.length >= 25 && cleaned.length <= 210) {
        return cleaned;
      }
    }
  }
  return '';
}

/**
 * Kho hồ sơ văn nói livestream chuyên biệt cho 14 Chính Tinh + Vô Chính Diệu + Phụ tinh nổi bật.
 * Mỗi sao có 3 biến thể tự nhiên để livestream không bị lặp câu nhàm chán.
 */
const BUILTIN_STAR_PROFILES: StarSpokenProfile[] = [
  {
    starKey: 'tử vi',
    displayName: 'Tử Vi',
    kind: 'main',
    variants: [
      'Bạn có khí chất khá đĩnh đạc, làm gì cũng thích nắm thế chủ động và rất trọng chữ tín.',
      'Tính bạn có cái uy tự nhiên, không thích dựa dẫm ai, đã nhận việc là muốn làm cho ra ngô ra khoai.',
      'Nhìn nét Mệnh là thấy bạn có tầm nhìn rộng, biết bao quát và hay được mọi người tin tưởng giao việc lớn.',
    ],
    advice: [
      'Điểm nhỏ cần lưu ý là đôi lúc bạn hơi tự trọng cao, bớt ôm đồm và chia sẻ việc ra thì sẽ nhẹ đầu hơn nhiều.',
      'Bạn chỉ cần mở lòng lắng nghe góp ý thêm một chút là đường công danh lẫn quan hệ đều rất sáng.',
    ],
    caution: 'Đôi khi bạn hơi cầu toàn và tự trọng cao nên dễ tự tạo áp lực cho mình.',
  },
  {
    starKey: 'thiên cơ',
    displayName: 'Thiên Cơ',
    kind: 'main',
    variants: [
      'Đầu óc bạn cực kỳ nhanh nhạy, nhìn vấn đề rất tinh và luôn nghĩ ra nhiều hướng xử lý linh hoạt.',
      'Bạn là kiểu người thông minh, ham học hỏi, tiếp thu cái mới rất nhanh và sống rất biết điều.',
      'Tính bạn khéo léo, giỏi phân tích, chuyện gì khó rơi vào tay bạn cũng tìm được cách gỡ rất gọn.',
    ],
    advice: [
      'Thầy nhắc nhỏ là bạn hay suy nghĩ nhiều quá, chuyện gì thấy đủ chín rồi thì chốt làm luôn kẻo lỡ nhịp nhé.',
      'Bớt lo xa một chút và tập trung dứt điểm từng mục tiêu thì bạn tiến rất nhanh.',
    ],
    caution: 'Bạn dễ bị suy nghĩ nhiều, đôi lúc do dự khi phải chọn một hướng đi dứt khoát.',
  },
  {
    starKey: 'thái dương',
    displayName: 'Thái Dương',
    kind: 'main',
    variants: [
      'Bạn sống rất thẳng thắn, nhiệt tình, có sao nói vậy và rất thích giúp đỡ người xung quanh.',
      'Tính bạn cởi mở, năng lượng tích cực, đi đâu cũng dễ tạo thiện cảm và hay đứng ra gánh vác cho tập thể.',
      'Bạn có tâm sáng, trọng nghĩa khí, làm việc luôn hết mình chứ không thích kiểu tính toán nhỏ nhen.',
    ],
    advice: [
      'Vì bạn hay thương người và nhiệt tình quá nên nhớ giữ sức cho bản thân, đừng ôm hết việc của người khác nhé.',
      'Học cách nói không đúng lúc sẽ giúp bạn giữ được năng lượng và làm việc hiệu quả hơn hẳn.',
    ],
    caution: 'Bạn hay nhiệt tình quá mức nên đôi khi tự làm mình mệt vì chuyện của người khác.',
  },
  {
    starKey: 'vũ khúc',
    displayName: 'Vũ Khúc',
    kind: 'main',
    variants: [
      'Bạn rất thực tế, quyết đoán, nói ít làm nhiều và có duyên quản lý tiền bạc rất chắc tay.',
      'Tính bạn độc lập, mạnh mẽ, không thích vòng vo màu mè mà luôn đi thẳng vào hiệu quả thực tế.',
      'Nhìn lá số thấy bạn có ý chí bền bỉ, chịu khó cày cuốc và càng về sau tích lũy càng vững vàng.',
    ],
    advice: [
      'Trong giao tiếp và tình cảm, bạn chỉ cần mềm mỏng và chia sẻ cảm xúc nhiều hơn một chút là cực kỳ trọn vẹn.',
      'Đừng quá khắt khe với bản thân, thỉnh thoảng cho mình nghỉ ngơi và tận hưởng thành quả nhé.',
    ],
    caution: 'Đôi lúc bạn hơi khô khan, thẳng quá nên người ngoài dễ hiểu nhầm là khó gần.',
  },
  {
    starKey: 'thiên đồng',
    displayName: 'Thiên Đồng',
    kind: 'main',
    variants: [
      'Bạn là người hiền hòa, sống tình cảm, dễ gần và đi đâu cũng hay gặp người quý mến.',
      'Tính bạn thoải mái, không thích tranh giành hơn thua, thích cuộc sống bình an và biết tận hưởng niềm vui nhỏ.',
      'Bạn có phúc khí tự nhiên, tâm tính thiện lương, khéo thích nghi nên vào môi trường nào cũng hòa nhập nhanh.',
    ],
    advice: [
      'Điểm cần rèn thêm là sự kiên trì, khi đã chọn mục tiêu rồi thì cố đi tới cùng đừng dễ chán giữa chừng nhé.',
      'Giữ kỷ luật nhỏ mỗi ngày sẽ giúp vận may của bạn nở rộ rõ rệt hơn nhiều.',
    ],
    caution: 'Bạn đôi khi hơi cả nể và dễ mất tập trung nếu công việc quá áp lực hoặc lặp lại.',
  },
  {
    starKey: 'liêm trinh',
    displayName: 'Liêm Trinh',
    kind: 'main',
    variants: [
      'Bạn có cá tính rất rõ nét, thẳng thắn, sống có nguyên tắc và có sức hút riêng với người đối diện.',
      'Tính bạn thông minh, sắc sảo, có khả năng tổ chức tốt và rất nhạy bén với thời cuộc.',
      'Bạn là người yêu ghét rõ ràng, đã làm gì là dồn hết tâm huyết và không chịu khuất phục trước khó khăn.',
    ],
    advice: [
      'Khi gặp chuyện trái ý, bạn cứ hít sâu chậm lại một nhịp để tránh nói lời nóng nảy làm thiệt cho mình nhé.',
      'Giữ tâm bình tĩnh và mềm dẻo hơn một chút thì quý nhân sẽ nâng đỡ bạn rất mạnh.',
    ],
    caution: 'Bạn hơi nóng tính và dễ phản ứng mạnh khi thấy chuyện bất công hoặc không đúng ý.',
  },
  {
    starKey: 'thiên phủ',
    displayName: 'Thiên Phủ',
    kind: 'main',
    variants: [
      'Bạn có phong thái điềm đạm, chắc chắn, làm gì cũng tính đường dài và biết giữ của rất tốt.',
      'Tính bạn chững chạc, đáng tin cậy, không thích mạo hiểm liều lĩnh mà luôn chọn bước đi an toàn, bền vững.',
      'Bạn là kiểu người biết lo toan chu đáo, rộng lượng với người thân và có duyên tích lũy tài sản ổn định.',
    ],
    advice: [
      'Thỉnh thoảng gặp cơ hội tốt, bạn cứ mạnh dạn bước ra khỏi vùng an toàn một chút để bứt phá mạnh hơn nhé.',
      'Đừng quá cầu toàn hay lo giữ an toàn mà bỏ lỡ những cơ hội đổi mới đáng giá.',
    ],
    caution: 'Đôi lúc bạn hơi thận trọng quá mức nên dễ chậm chân trước những cơ hội mới.',
  },
  {
    starKey: 'thái âm',
    displayName: 'Thái Âm',
    kind: 'main',
    variants: [
      'Bạn rất tinh tế, nhẹ nhàng, sống sâu sắc và có con mắt thẩm mỹ lẫn trực giác cực kỳ nhạy.',
      'Tính bạn điềm tĩnh, chu đáo, giỏi quan sát tâm lý người khác và có duyên tích lũy tài chính âm thầm.',
      'Bạn là người trọng tình cảm, thích sự gọn gàng yên bình và luôn biết cách chăm chút cho gia đình.',
    ],
    advice: [
      'Bạn hay giữ chuyện trong lòng một mình, nhớ chia sẻ bớt với người tin cậy để tâm luôn nhẹ nhàng nhé.',
      'Tự tin thể hiện quan điểm của mình nhiều hơn sẽ giúp bạn được ghi nhận xứng đáng.',
    ],
    caution: 'Bạn dễ nhạy cảm và hay suy nghĩ âm thầm một mình khi gặp chuyện buồn.',
  },
  {
    starKey: 'tham lang',
    displayName: 'Tham Lang',
    kind: 'main',
    variants: [
      'Bạn rất khéo giao tiếp, tài hoa, nhiều ý tưởng và đi đâu cũng dễ thu hút ánh nhìn của mọi người.',
      'Tính bạn linh hoạt, tham vọng lớn, thích khám phá cái mới và rất biết cách nắm bắt cơ hội xung quanh.',
      'Bạn là kiểu người đa tài, sống hết mình, giỏi tạo mối quan hệ và có duyên với kinh doanh, nghệ thuật.',
    ],
    advice: [
      'Vì bạn thích nhiều thứ cùng lúc nên chọn 1–2 hướng trọng tâm làm tới nơi tới chốn là tiền tài lên rất nhanh.',
      'Giữ nhịp sinh hoạt điều độ và đừng ôm quá nhiều mối bận tâm cùng lúc nhé.',
    ],
    caution: 'Bạn dễ bị phân tán vì thích quá nhiều thứ mới mẻ cùng một lúc.',
  },
  {
    starKey: 'cự môn',
    displayName: 'Cự Môn',
    kind: 'main',
    variants: [
      'Bạn có khả năng ăn nói sắc bén, tư duy phân tích rất sâu và nhìn người cực kỳ tinh ý.',
      'Tính bạn thẳng thắn, thích tìm hiểu mọi chuyện tới tận gốc rễ, rất hợp làm tư vấn, giảng dạy hoặc kinh doanh.',
      'Bạn là người cẩn trọng, trí nhớ tốt, chuyện gì người khác bỏ qua thì bạn lại nhìn ra rất nhanh.',
    ],
    advice: [
      'Lời nói của bạn rất có trọng lượng, chỉ cần chọn cách diễn đạt nhẹ nhàng hơn một chút là tránh hết thị phi.',
      'Bớt đa nghi và tin tưởng người thân thêm một phần thì lòng bạn sẽ nhẹ nhõm hơn nhiều.',
    ],
    caution: 'Đôi khi bạn nói thẳng quá hoặc hay suy xét kỹ quá nên dễ vướng hiểu lầm không đáng có.',
  },
  {
    starKey: 'thiên tướng',
    displayName: 'Thiên Tướng',
    kind: 'main',
    variants: [
      'Bạn sống rất trượng nghĩa, đàng hoàng, giữ chữ tín và hay được người khác tin cậy nhờ cậy.',
      'Tính bạn chín chắn, công bằng, biết đối nhân xử thế nên ra ngoài dễ gặp quý nhân nâng đỡ.',
      'Bạn là kiểu người chu đáo, có trách nhiệm cao, đã hứa với ai là luôn cố gắng làm cho tròn vẹn.',
    ],
    advice: [
      'Bạn hay nể nang và đứng ra lo giúp người khác, nhớ cân bằng để không tự làm thiệt mình nhé.',
      'Khi cần quyết định cho bản thân, cứ mạnh dạn chọn điều tốt nhất cho mình thay vì chiều hết mọi người.',
    ],
    caution: 'Bạn hay cả nể và dễ bị cuốn vào chuyện nhờ vả của người xung quanh.',
  },
  {
    starKey: 'thiên lương',
    displayName: 'Thiên Lương',
    kind: 'main',
    variants: [
      'Bạn sống rất chín chắn, có nguyên tắc, tâm thiện lương và hay có duyên che chở, khuyên nhủ người khác.',
      'Tính bạn điềm đạm, suy nghĩ già dặn hơn tuổi, trọng đạo lý và không thích kiểu làm ăn chụp giật.',
      'Bạn là người có phúc khí bền, gặp chuyện khó thường có cách hóa giải êm đẹp nhờ sống tử tế.',
    ],
    advice: [
      'Đôi lúc bạn hơi nguyên tắc và hay lo giùm người khác, cứ thả lỏng hơn một chút cho cuộc sống nhẹ nhàng nhé.',
      'Linh hoạt hơn với những thay đổi mới sẽ giúp bạn mở thêm nhiều cơ hội tài lộc.',
    ],
    caution: 'Bạn đôi khi hơi cầu toàn và hay tự lo lắng thay cho người thân.',
  },
  {
    starKey: 'thất sát',
    displayName: 'Thất Sát',
    kind: 'main',
    variants: [
      'Bạn có bản lĩnh rất mạnh, độc lập, quyết đoán và càng gặp thử thách lại càng bứt phá giỏi.',
      'Tính bạn thẳng như ruột ngựa, dám nghĩ dám làm, đã chốt việc gì là lao vào làm tới cùng chứ không ngại khó.',
      'Nhìn lá số thấy bạn có khí chất tiên phong, chịu áp lực cực tốt và rất có tài xoay xở khi gặp tình huống khó.',
    ],
    advice: [
      'Lúc nóng vội dễ quyết nhanh quá, bạn chỉ cần chậm lại một nhịp nghe thêm góc nhìn xung quanh là cực kỳ chắc thắng.',
      'Nhớ giữ cân bằng giữa công việc và nghỉ ngơi, đừng dồn sức quá căng nhé.',
    ],
    caution: 'Bạn quyết nhanh và hơi nóng tính nên đôi lúc dễ tự đẩy mình vào thế căng thẳng.',
  },
  {
    starKey: 'phá quân',
    displayName: 'Phá Quân',
    kind: 'main',
    variants: [
      'Bạn là người giàu năng lượng đổi mới, dám phá bỏ lối mòn cũ để tự mở ra con đường riêng cho mình.',
      'Tính bạn phóng khoáng, mạnh mẽ, thích thử thách và cực kỳ hợp giai đoạn khởi đầu, khai phá việc mới.',
      'Bạn không thích sự gò bó nhàm chán, càng được tự do sáng tạo thì năng lực của bạn càng tỏa sáng rõ rệt.',
    ],
    advice: [
      'Khi công việc đã vào guồng, bạn nhớ giữ nhịp ổn định và tích lũy chắc tay, tránh thay đổi quá đột ngột nhé.',
      'Có thêm một người cộng sự điềm tĩnh đồng hành sẽ giúp bạn biến ý tưởng lớn thành tiền bạc bền vững.',
    ],
    caution: 'Bạn dễ chán khi mọi thứ quá lặp lại và đôi lúc tiêu xài hoặc quyết định hơi nhanh tay.',
  },
  {
    starKey: 'vô chính diệu',
    displayName: 'Vô Chính Diệu',
    kind: 'main',
    variants: [
      'Bạn là người cực kỳ linh hoạt, dễ thích nghi, vào môi trường nào cũng nhanh chóng nắm bắt và hòa nhập tốt.',
      'Tính bạn tinh tế, nhạy cảm với hoàn cảnh xung quanh và học hỏi từ người giỏi bên cạnh cực kỳ nhanh.',
      'Điểm đặc biệt của bạn là không bị đóng khung một kiểu, chọn đúng môi trường tốt là bạn phát triển vượt bậc.',
    ],
    advice: [
      'Vì bạn dễ bị ảnh hưởng bởi môi trường nên chọn bạn mà chơi, chọn thầy mà học là chìa khóa vàng của bạn đấy.',
      'Hãy tập thói quen tự tin vào quyết định của mình thay vì nghe quá nhiều ý kiến trái chiều nhé.',
    ],
    caution: 'Bạn đôi lúc hơi thiếu quyết đoán nếu xung quanh có quá nhiều ý kiến khác nhau.',
  },
  // Phụ tinh nổi bật — nói thẳng 100% tính cách đời thường, KHÔNG nhắc tên sao hay "chiếu vào"
  { starKey: 'hóa lộc', displayName: 'Hóa Lộc', kind: 'aux', variants: ['Một điểm rất hay nữa là bạn khá có duyên với tiền bạc, ăn nói dễ nghe và hay gặp cơ hội may mắn.'], advice: [], caution: '' },
  { starKey: 'hóa quyền', displayName: 'Hóa Quyền', kind: 'aux', variants: ['Trong công việc, bạn làm gì cũng có uy, dám đứng mũi chịu sào và dễ nắm vị trí dẫn dắt.'], advice: [], caution: '' },
  { starKey: 'hóa khoa', displayName: 'Hóa Khoa', kind: 'aux', variants: ['Bạn học nhanh hiểu sâu, cư xử lịch thiệp và lúc gặp chuyện khó hay có quý nhân chỉ lối.'], advice: [], caution: '' },
  { starKey: 'hóa kỵ', displayName: 'Hóa Kỵ', kind: 'aux', variants: ['Bạn hay suy nghĩ kỹ và hơi cầu toàn, nhớ bớt để bụng chuyện nhỏ cho nhẹ lòng nhé.'], advice: [], caution: '' },
  { starKey: 'lộc tồn', displayName: 'Lộc Tồn', kind: 'aux', variants: ['Về tiền bạc thì bạn biết tính toán chặt chẽ, tích lũy bền và ít khi rơi vào cảnh túng thiếu.'], advice: [], caution: '' },
  { starKey: 'thiên mã', displayName: 'Thiên Mã', kind: 'aux', variants: ['Ngoài ra bạn rất năng động, càng chịu khó di chuyển và mở rộng quan hệ thì tài lộc càng hanh thông.'], advice: [], caution: '' },
  { starKey: 'đào hoa', displayName: 'Đào Hoa', kind: 'aux', variants: ['Bạn có duyên ngầm rất hút người khác, khéo giao tiếp nên đi đâu cũng dễ được yêu mến.'], advice: [], caution: '' },
  { starKey: 'hồng loan', displayName: 'Hồng Loan', kind: 'aux', variants: ['Phong thái của bạn tươi sáng, có gu thẩm mỹ tốt và rất dễ tạo thiện cảm ngay lần đầu gặp.'], advice: [], caution: '' },
  { starKey: 'văn xương', displayName: 'Văn Xương', kind: 'aux', variants: ['Bạn ăn nói mạch lạc, có khiếu viết lách, học hỏi nhanh và rất hợp những việc dùng trí óc.'], advice: [], caution: '' },
  { starKey: 'văn khúc', displayName: 'Văn Khúc', kind: 'aux', variants: ['Bạn có khiếu ăn nói truyền cảm, tâm hồn tinh tế và xử lý tình huống với mọi người rất khéo.'], advice: [], caution: '' },
  { starKey: 'thiên khôi', displayName: 'Thiên Khôi', kind: 'aux', variants: ['Số bạn có duyên gặp quý nhân, những lúc cần nhất là hay có người tốt đứng ra nâng đỡ.'], advice: [], caution: '' },
  { starKey: 'thiên việt', displayName: 'Thiên Việt', kind: 'aux', variants: ['Ra ngoài bạn hay gặp cơ hội bất ngờ và rất dễ được người lớn tuổi, người có vị thế quý mến.'], advice: [], caution: '' },
  { starKey: 'tả phù', displayName: 'Tả Phù', kind: 'aux', variants: ['Bạn rất hợp làm việc nhóm, hay có bạn bè hoặc cộng sự hỗ trợ đắc lực những lúc bận rộn.'], advice: [], caution: '' },
  { starKey: 'hữu bật', displayName: 'Hữu Bật', kind: 'aux', variants: ['Bạn khéo kết nối mọi người, càng có đồng đội hợp ý thì công việc càng nhẹ nhàng và tiến nhanh.'], advice: [], caution: '' },
  { starKey: 'kình dương', displayName: 'Kình Dương', kind: 'aux', variants: ['Tính bạn khá quyết liệt và thẳng thắn, chỉ cần kiểm soát độ nóng nảy một chút là cực kỳ mạnh.'], advice: [], caution: '' },
  { starKey: 'đà la', displayName: 'Đà La', kind: 'aux', variants: ['Bạn làm gì cũng hay suy đi tính lại khá kỹ, cứ mạnh dạn quyết nhanh hơn một chút sẽ đỡ lỡ cơ hội nhé.'], advice: [], caution: '' },
];

export class LivestreamDb {
  private readonly db: DatabaseSync;
  private readonly rulesByPalace = new Map<string, LiveRuleRecord[]>();
  private readonly starProfiles = new Map<string, StarSpokenProfile>();

  constructor(options?: { dbPath?: string; rulesPlainDir?: string }) {
    const dbPath =
      options?.dbPath ||
      path.join(process.cwd(), 'data', 'livestream_tuvi.sqlite');
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    this.db = new DatabaseSync(dbPath);
    this.db.exec('PRAGMA journal_mode = WAL;');
    this.initSchema();
    this.seedBuiltinStarProfiles();
    this.syncFromRulesPlain(options?.rulesPlainDir);
    this.loadIntoMemory();
  }

  private initSchema(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS db_meta (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS live_rules (
        id TEXT PRIMARY KEY,
        palace TEXT NOT NULL,
        mode TEXT NOT NULL,
        role TEXT NOT NULL,
        stars_json TEXT NOT NULL,
        requires_body_palace TEXT,
        spoken_core TEXT NOT NULL,
        spoken_angle_2 TEXT NOT NULL,
        spoken_caution TEXT NOT NULL,
        display_short TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_live_rules_palace ON live_rules(palace);

      CREATE TABLE IF NOT EXISTS star_spoken_profiles (
        star_key TEXT PRIMARY KEY,
        display_name TEXT NOT NULL,
        kind TEXT NOT NULL,
        variants_json TEXT NOT NULL,
        advice_json TEXT NOT NULL,
        caution TEXT NOT NULL
      );
    `);
  }

  private seedBuiltinStarProfiles(): void {
    const upsert = this.db.prepare(`
      INSERT INTO star_spoken_profiles (star_key, display_name, kind, variants_json, advice_json, caution)
      VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT(star_key) DO UPDATE SET
        display_name = excluded.display_name,
        kind = excluded.kind,
        variants_json = excluded.variants_json,
        advice_json = excluded.advice_json,
        caution = excluded.caution
    `);

    this.db.exec('BEGIN');
    try {
      for (const p of BUILTIN_STAR_PROFILES) {
        upsert.run(
          p.starKey,
          p.displayName,
          p.kind,
          JSON.stringify(p.variants),
          JSON.stringify(p.advice),
          p.caution,
        );
      }
      this.db.exec('COMMIT');
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }
  }

  private resolveRulesPlainDir(customDir?: string): string | null {
    const candidates = [
      customDir,
      process.env.RULES_PLAIN_DIR,
      '/app/rules_plain',
      path.resolve(process.cwd(), '../tuvi/database/rules_plain'),
    ].filter(Boolean) as string[];

    for (const dir of candidates) {
      if (fs.existsSync(path.join(dir, '1_LUAN_CUNG_PLAIN.json'))) {
        return dir;
      }
    }
    return null;
  }

  private syncFromRulesPlain(customDir?: string): void {
    const dir = this.resolveRulesPlainDir(customDir);
    if (!dir) return;

    const sourceFiles = ['1_LUAN_CUNG_PLAIN.json', '2_TO_HOP_PLAIN.json']
      .map((f) => path.join(dir, f))
      .filter((p) => fs.existsSync(p));
    if (sourceFiles.length === 0) return;

    const fingerprint = `${SCHEMA_VERSION}|${sourceFiles
      .map((p) => {
        const st = fs.statSync(p);
        return `${path.basename(p)}:${st.size}:${Math.floor(st.mtimeMs)}`;
      })
      .join('|')}`;

    const existingFp = (
      this.db.prepare('SELECT value FROM db_meta WHERE key = ?').get('source_fingerprint') as
        | { value: string }
        | undefined
    )?.value;

    const existingCount = (
      this.db.prepare('SELECT COUNT(*) as c FROM live_rules').get() as { c: number }
    ).c;

    if (existingFp === fingerprint && existingCount > 0) {
      return;
    }

    const compiled: LiveRuleRecord[] = [];
    const seenIds = new Set<string>();

    for (const filePath of sourceFiles) {
      try {
        const rawList = JSON.parse(fs.readFileSync(filePath, 'utf8')) as PlainRuleRaw[];
        for (const entry of rawList) {
          if (entry.plain_visible === false) continue;
          const palace = entry.match?.requirements?.focal_palace || '';
          const mode = entry.match?.mode || '';
          if (!SUPPORTED_PALACES.has(palace)) continue;
          if (!SUPPORTED_MODES.has(mode)) continue;

          const reqStars = (
            entry.match?.requirements?.stars_at_focal ||
            entry.match?.requirements?.stars ||
            []
          )
            .map(normalizeStarKey)
            .filter(Boolean);

          // Cho phép Vô Chính Diệu không cần stars_at_focal
          if (reqStars.length === 0 && mode !== 'FOCAL_VCD_V3') continue;

          const rawText = (entry.plain_content || entry.content || entry.plain_summary || '').trim();
          if (!rawText) continue;

          const paragraphs = rawText
            .split(/\n+/)
            .map((p) => p.trim())
            .filter(Boolean);

          const p1Spoken = toLivestreamSpoken(paragraphs[0] || rawText);
          const p2Spoken = paragraphs[1] ? toLivestreamSpoken(paragraphs[1]) : '';
          const summarySpoken = entry.plain_summary ? toLivestreamSpoken(entry.plain_summary) : '';

          const spokenCore = takeCleanSentences(p1Spoken, 3, 350) || takeCleanSentences(summarySpoken, 3, 350);
          if (!spokenCore) continue;

          const spokenAngle2 =
            (p2Spoken ? takeCleanSentences(p2Spoken, 3, 320) : '') ||
            (summarySpoken && summarySpoken !== spokenCore ? takeCleanSentences(summarySpoken, 2, 280) : '');

          const spokenCaution = extractCautionSentence(paragraphs);
          const displayShort = takeCleanSentences(
            [spokenCore, spokenAngle2].filter(Boolean).join(' '),
            4,
            460,
          );

          const id = entry.id || `${path.basename(filePath)}:${palace}:${mode}:${reqStars.join('+')}:${compiled.length}`;
          if (seenIds.has(id)) continue;
          seenIds.add(id);

          compiled.push({
            id,
            palace,
            mode,
            role: entry.match?.role || 'PRIMARY',
            stars: mode === 'FOCAL_VCD_V3' && reqStars.length === 0 ? ['vô chính diệu'] : reqStars,
            requiresBodyPalace: entry.match?.requirements?.body_palace || null,
            spokenCore,
            spokenAngle2,
            spokenCaution,
            displayShort,
          });
        }
      } catch (err) {
        console.warn(`[LivestreamDb] Không đọc được ${filePath}:`, err);
      }
    }

    const insertRule = this.db.prepare(`
      INSERT OR REPLACE INTO live_rules
      (id, palace, mode, role, stars_json, requires_body_palace, spoken_core, spoken_angle_2, spoken_caution, display_short)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const upsertMeta = this.db.prepare(`
      INSERT INTO db_meta (key, value) VALUES (?, ?)
      ON CONFLICT(key) DO UPDATE SET value = excluded.value
    `);

    this.db.exec('BEGIN');
    try {
      this.db.prepare('DELETE FROM live_rules').run();
      for (const r of compiled) {
        insertRule.run(
          r.id,
          r.palace,
          r.mode,
          r.role,
          JSON.stringify(r.stars),
          r.requiresBodyPalace,
          r.spokenCore,
          r.spokenAngle2,
          r.spokenCaution,
          r.displayShort,
        );
      }
      upsertMeta.run('source_fingerprint', fingerprint);
      this.db.exec('COMMIT');
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }
    console.log(`[LivestreamDb] Đã biên soạn ${compiled.length} luật văn nói livestream vào SQLite DB.`);
  }

  private loadIntoMemory(): void {
    this.rulesByPalace.clear();
    const rows = this.db.prepare('SELECT * FROM live_rules').all() as Array<{
      id: string;
      palace: string;
      mode: string;
      role: string;
      stars_json: string;
      requires_body_palace: string | null;
      spoken_core: string;
      spoken_angle_2: string;
      spoken_caution: string;
      display_short: string;
    }>;

    for (const row of rows) {
      const rec: LiveRuleRecord = {
        id: row.id,
        palace: row.palace,
        mode: row.mode,
        role: row.role,
        stars: JSON.parse(row.stars_json) as string[],
        requiresBodyPalace: row.requires_body_palace,
        spokenCore: row.spoken_core,
        spokenAngle2: row.spoken_angle_2,
        spokenCaution: row.spoken_caution,
        displayShort: row.display_short,
      };
      const arr = this.rulesByPalace.get(rec.palace) || [];
      arr.push(rec);
      this.rulesByPalace.set(rec.palace, arr);
    }

    this.starProfiles.clear();
    const sRows = this.db.prepare('SELECT * FROM star_spoken_profiles').all() as Array<{
      star_key: string;
      display_name: string;
      kind: 'main' | 'aux';
      variants_json: string;
      advice_json: string;
      caution: string;
    }>;
    for (const s of sRows) {
      this.starProfiles.set(s.star_key, {
        starKey: s.star_key,
        displayName: s.display_name,
        kind: s.kind,
        variants: JSON.parse(s.variants_json) as string[],
        advice: JSON.parse(s.advice_json) as string[],
        caution: s.caution,
      });
    }
  }

  public getRulesForPalace(palace: string): LiveRuleRecord[] {
    return this.rulesByPalace.get(palace) || [];
  }

  public getStarProfile(starName: string): StarSpokenProfile | undefined {
    return this.starProfiles.get(normalizeStarKey(starName));
  }

  public getStats(): { totalRules: number; palaces: Record<string, number>; starProfiles: number } {
    const palaces: Record<string, number> = {};
    let totalRules = 0;
    for (const [k, v] of this.rulesByPalace.entries()) {
      palaces[k] = v.length;
      totalRules += v.length;
    }
    return { totalRules, palaces, starProfiles: this.starProfiles.size };
  }

  public close(): void {
    this.db.close();
  }
}
