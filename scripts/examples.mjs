import 'dotenv/config';
import {writeFileSync,copyFileSync} from 'node:fs';
import {extname} from 'node:path';
import {TuViClient} from '../src/services/tuviClient.ts';
import {TtsService} from '../src/services/ttsService.ts';
import {parseLiveComment} from '../src/parser/birthParser.ts';
const client = new TuViClient({baseUrl:process.env.TUVI_API_BASE_URL || 'http://127.0.0.1:1702',
  internalSecret:process.env.TUVI_INTERNAL_SECRET, internalEngineSecret:process.env.TUVI_INTERNAL_ENGINE_SECRET});
const voice = new TtsService('data/tts_cache');
const examples = [];
const roll = n => Math.floor(Math.random()*n);
for (let i=0;i<6;i++) {
  const d=1+roll(28), m=1+roll(12), y=1980+roll(25), h=1+roll(22), gender=roll(2)?'nam':'nữ';
  const request=parseLiveComment(`${d}/${m}/${y} ${h}h ${gender}`).data;
  const result=await client.generateChartAndReading('Lá số mẫu',request);
  result.displaySummary=result.displaySummary.replace(/^Chào bạn Lá số mẫu, lá số của bạn/i,'Lá số này');
  const spoken=`Mời bạn xem một ví dụ minh họa. ${gender}, sinh ngày ${d} tháng ${m} năm ${y}, lúc ${h} giờ. ${result.displaySummary}`;
  const audio=await voice.synthesize(spoken,process.env.TTS_VOICE);
  if(!audio) continue;
  const file='example-'+i+extname(audio.filePath);
  copyFileSync(audio.filePath,'public/assets/'+file);
  examples.push({kind:'tuvi',nickname:'Ví dụ minh họa',request,chart:result.chart,
    scriptTitle:'Lá số mẫu · Ví dụ minh họa',displaySummary:result.displaySummary,audioUrl:'/assets/'+file});
  writeFileSync('public/assets/examples.json',JSON.stringify(examples));
  console.log(file,spoken.slice(0,150));
}
