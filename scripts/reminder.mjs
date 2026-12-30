import 'dotenv/config';
import { TtsService } from '../src/services/ttsService.ts';
import { copyFileSync } from 'node:fs';
import { extname } from 'node:path';

const text = 'Để xem tử vi, hãy bình luận theo cú pháp được ghim trên màn hình. Theo thứ tự, ngày, tháng, năm sinh, rồi đến giờ sinh. Để xem lá số chi tiết, hãy truy cập tử vi của tôi chấm com.';
const result = await new TtsService('data/tts_cache').synthesize(text, process.env.TTS_VOICE);
if (!result) throw Error('Không tạo được lời nhắc');
const file = 'public/assets/reminder' + extname(result.filePath);
copyFileSync(result.filePath, file);
console.log(file, result.provider);
