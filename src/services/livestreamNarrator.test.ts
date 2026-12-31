import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import type { KinhDichCastData, ParsedBirthInfo, ParsedKinhDichInfo, TuViChart } from '../types.js';
import { LivestreamDb, toLivestreamSpoken } from './livestreamDb.js';
import { LivestreamNarrator } from './livestreamNarrator.js';

function makeMockChart(mainStar: string, auxLucky: string[] = ['Hóa Lộc', 'Thiên Khôi']): TuViChart {
  return {
    id: 'mock-chart-1',
    fullName: 'Khách Test',
    gender: 'Nam',
    solarDate: '15/08/1995',
    solarTime: '14:00',
    hourBranch: 'Giờ Mùi',
    lunarDate: '20/07/1995',
    lunarYearCanChi: 'Ất Hợi',
    viewingYear: 2026,
    menh: 'Hải Trung Kim',
    cuc: 'Thủy Nhị Cục',
    amDuong: 'Dương Nam',
    thanCu: 'Thân cư Mệnh',
    palaces: {
      Ty: {
        id: 'Ty',
        branch: 'Tý',
        name: 'MỆNH',
        element: 'Thủy',
        mainStars: mainStar === 'Vô Chính Diệu' ? [] : [{ name: mainStar, brightness: 'Miếu Địa', type: 'chinh-tinh' }],
        luckyStars: auxLucky,
        badStars: [],
      },
      Ngo: {
        id: 'Ngo',
        branch: 'Ngọ',
        name: 'PHU THÊ',
        element: 'Hỏa',
        mainStars: [{ name: 'Thái Âm', brightness: 'Vượng Địa', type: 'chinh-tinh' }],
        luckyStars: ['Đào Hoa'],
        badStars: [],
      },
      Than: {
        id: 'Than',
        branch: 'Thân',
        name: 'TÀI BẠCH',
        element: 'Kim',
        mainStars: [{ name: 'Vũ Khúc', brightness: 'Miếu Địa', type: 'chinh-tinh' }],
        luckyStars: ['Lộc Tồn'],
        badStars: [],
      },
      Thin: {
        id: 'Thin',
        branch: 'Thìn',
        name: 'QUAN LỘC',
        element: 'Thổ',
        mainStars: [{ name: 'Thiên Tướng', brightness: 'Vượng Địa', type: 'chinh-tinh' }],
        luckyStars: ['Tả Phù'],
        badStars: [],
      },
    },
  };
}

test('toLivestreamSpoken chuyển văn sách sang văn nói mượt mà, không còn cụm từ khô cứng', () => {
  const raw =
    'Người có sao Thất Sát tọa thủ tại cung Mệnh sở hữu cốt cách của một vị đại tướng soái nơi chiến trường: quả cảm, đương đầu với mọi sóng gió thử thách của số phận (Mở khóa bằng Xu).';
  const spoken = toLivestreamSpoken(raw);
  assert.ok(!/tọa thủ|sở hữu|Mở khóa bằng Xu|cốt cách/i.test(spoken), `Vẫn còn từ sách vở: ${spoken}`);
  assert.ok(spoken.startsWith('Bạn có '), `Không mở đầu tự nhiên: ${spoken}`);
});

test('LivestreamDb tạo SQLite DB sạch, nạp đủ hồ sơ 14 Chính Tinh + Phụ Tinh và luật từ rules_plain', () => {
  const tmpDb = path.join(os.tmpdir(), `livestream_test_${Date.now()}.sqlite`);
  const db = new LivestreamDb({ dbPath: tmpDb });
  const stats = db.getStats();
  assert.ok(stats.starProfiles >= 30, `Thiếu hồ sơ sao: ${stats.starProfiles}`);
  assert.ok(db.getStarProfile('Thiên Phủ')?.variants.length === 3);
  assert.ok(db.getStarProfile('Vô Chính Diệu')?.variants.length === 3);
  db.close();
});

test('LivestreamNarrator tạo lời đọc Tử Vi đa dạng không lặp và bám sát chủ đề khách hỏi', () => {
  const tmpDb = path.join(os.tmpdir(), `livestream_narr_${Date.now()}.sqlite`);
  const db = new LivestreamDb({ dbPath: tmpDb });
  const narrator = new LivestreamNarrator(db);
  const chart = makeMockChart('Tử Vi', ['Hóa Lộc', 'Văn Xương', 'Thiên Mã']);

  const r1 = narrator.buildTuViLivestreamReading('Minh Anh', chart);
  const r2 = narrator.buildTuViLivestreamReading('Hoàng Nam', chart);
  const r3 = narrator.buildTuViLivestreamReading('Lan Hương', chart, {
    kind: 'tuvi',
    day: 15,
    month: 8,
    year: 1995,
    hour: '14:00',
    hourLabel: '14:00',
    gender: 'Nữ',
    calendarType: 'solar',
    topic: 'tinh_duyen',
    topicLabel: 'Tình Duyên & Hôn Nhân',
    rawComment: '15/8/1995 14h nữ tình duyên',
  } as ParsedBirthInfo);

  assert.ok(r1 && r2 && r3);
  assert.notEqual(r1.spokenScript, r2.spokenScript, 'Hai lượt liên tiếp không được lặp y chang nhau');
  assert.ok(r1.spokenScript.length >= 220 && r1.spokenScript.length <= 1050, `Độ dài không hợp livestream: ${r1.spokenScript.length}`);
  assert.ok(!/cung Mệnh|cung Phu Thê|cung Tài Bạch|chiếu vào|tọa thủ|Vô Chính Diệu/i.test(r1.spokenScript), `Vẫn còn thuật ngữ cung/sao: ${r1.spokenScript}`);
  assert.ok(!/Tử Vi Của Tôi chấm com/i.test(r1.spokenScript), 'Lượt 1 chưa được nhắc web');
  assert.ok(!/Tử Vi Của Tôi chấm com/i.test(r2.spokenScript), 'Lượt 2 chưa được nhắc web');
  assert.ok(/Tử Vi Của Tôi chấm com/i.test(r3.spokenScript), 'Lượt 3 phải nhắc web 1 lần');
  assert.ok(/tình duyên|tình cảm/i.test(r3.spokenScript), `Thiếu phần chủ đề tình duyên: ${r3.spokenScript}`);
  db.close();
});

test('LivestreamNarrator tạo lời đọc Kinh Dịch tự nhiên, xoay vòng mở chào', () => {
  const tmpDb = path.join(os.tmpdir(), `livestream_kd_${Date.now()}.sqlite`);
  const db = new LivestreamDb({ dbPath: tmpDb });
  const narrator = new LivestreamNarrator(db);

  const req: ParsedKinhDichInfo = {
    kind: 'kinh_dich',
    method: 'three_coins',
    question: 'công việc tháng này',
    rawComment: 'quẻ công việc tháng này',
  };
  const cast = {
    chuHy: { movingLines: [2], primary: { line: 2 } },
    content: {
      benQuai: {
        hanVietName: 'Địa Thiên Thái',
        pureVietnameseName: 'Thái (Thông hanh)',
        overview: 'Khí trời đất giao hòa, mọi việc hanh thông thuận lợi.',
        lines: [{ position: 2, label: 'Cửu Nhị', meaning: 'Bao dung và giữ vững lập trường sẽ đạt thành công.' }],
      },
      bianQuai: {
        hanVietName: 'Địa Hỏa Minh Di',
        pureVietnameseName: 'Minh Di (Ẩn sáng)',
        overview: 'Cần giữ kín kế hoạch và kiên nhẫn chờ thời cơ.',
      },
    },
  } as unknown as KinhDichCastData;

  const k1 = narrator.buildKinhDichLivestreamReading('Quang Huy', req, cast);
  const k2 = narrator.buildKinhDichLivestreamReading('Thu Hà', req, cast);
  assert.ok(k1.spokenScript.includes('Địa Thiên Thái'));
  assert.notEqual(k1.spokenScript, k2.spokenScript);
  assert.ok(k1.spokenScript.length <= 920);
  db.close();
});
