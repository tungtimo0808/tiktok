import assert from 'node:assert/strict';
import test from 'node:test';
import { parseLiveComment } from './birthParser.js';

test('parseLiveComment nhận diện chuẩn Tử Vi DD/MM/YYYY + giờ số + giới tính + chủ đề', () => {
  const res = parseLiveComment('15/08/1995 14h30 nữ tình duyên');
  assert.equal(res.matched, true);
  assert.equal(res.data?.kind, 'tuvi');
  if (res.data?.kind === 'tuvi') {
    assert.equal(res.data.day, 15);
    assert.equal(res.data.month, 8);
    assert.equal(res.data.year, 1995);
    assert.equal(res.data.hour, '14:30');
    assert.equal(res.data.gender, 'Nữ');
    assert.equal(res.data.calendarType, 'solar');
    assert.equal(res.data.topic, 'tinh_duyen');
  }
});

test('parseLiveComment nhận diện giờ địa chi (Ngọ) và âm lịch chuẩn Palm_tuvi', () => {
  const res = parseLiveComment('xem 5-12-1998 giờ ngọ nam al tài lộc');
  assert.equal(res.matched, true);
  assert.equal(res.data?.kind, 'tuvi');
  if (res.data?.kind === 'tuvi') {
    assert.equal(res.data.day, 5);
    assert.equal(res.data.month, 12);
    assert.equal(res.data.year, 1998);
    assert.equal(res.data.hour, 'Ngọ');
    assert.equal(res.data.gender, 'Nam');
    assert.equal(res.data.calendarType, 'lunar');
    assert.equal(res.data.topic, 'tai_loc');
  }
});

test('parseLiveComment không nhầm 8h am sang âm lịch', () => {
  const res = parseLiveComment('20/03/2000 8h am nam');
  assert.equal(res.matched, true);
  assert.equal(res.data?.kind, 'tuvi');
  if (res.data?.kind === 'tuvi') {
    assert.equal(res.data.hour, '08:00');
    assert.equal(res.data.calendarType, 'solar');
  }
});

test('parseLiveComment nhận diện Gieo Quẻ Kinh Dịch 3 đồng xu và Mai Hoa theo số', () => {
  const q1 = parseLiveComment('quẻ công việc tháng này có thuận lợi không');
  assert.equal(q1.matched, true);
  assert.equal(q1.data?.kind, 'kinh_dich');
  if (q1.data?.kind === 'kinh_dich') {
    assert.equal(q1.data.method, 'three_coins');
    assert.equal(q1.data.question, 'công việc tháng này có thuận lợi không');
  }

  const q2 = parseLiveComment('gieo quẻ 18 29 tình duyên năm nay thế nào');
  assert.equal(q2.matched, true);
  assert.equal(q2.data?.kind, 'kinh_dich');
  if (q2.data?.kind === 'kinh_dich') {
    assert.equal(q2.data.method, 'mai_hoa_numbers');
    assert.equal(q2.data.firstNumber, 18);
    assert.equal(q2.data.secondNumber, 29);
    assert.equal(q2.data.question, 'tình duyên năm nay thế nào');
  }

  const q3 = parseLiveComment('thầy ơi cho em xin quẻ bao giờ mua được nhà');
  assert.equal(q3.matched, true);
  assert.equal(q3.data?.kind, 'kinh_dich');
  if (q3.data?.kind === 'kinh_dich') {
    assert.equal(q3.data.question, 'bao giờ mua được nhà');
  }

  const q4 = parseLiveComment('xin quẻ');
  assert.equal(q4.matched, true);
  assert.equal(q4.data?.kind, 'kinh_dich');
});

test('parseLiveComment báo gợi ý khi thiếu giờ hoặc giới tính và bỏ qua chat thường', () => {
  const missingHour = parseLiveComment('15/08/1995 nam');
  assert.equal(missingHour.matched, false);
  assert.ok(missingHour.hint?.includes('giờ'));

  const missingGender = parseLiveComment('15/08/1995 14h');
  assert.equal(missingGender.matched, false);
  assert.ok(missingGender.hint?.includes('giới tính'));

  const normalChat = parseLiveComment('chào shop live hay quá 100 điểm');
  assert.equal(normalChat.matched, false);
  assert.equal(normalChat.hint, undefined);
});
