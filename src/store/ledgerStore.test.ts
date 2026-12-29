import assert from 'node:assert/strict';
import test from 'node:test';
import { parseBirthComment } from '../parser/birthParser.js';
import { LedgerStore } from './ledgerStore.js';

test('LedgerStore lưu xu khi tặng quà và trừ xu khi đủ điều kiện luận giải', () => {
  const store = new LedgerStore(':memory:');
  try {
    const w1 = store.recordGift({
      uniqueId: '@MinhAnh95',
      nickname: 'Minh Anh',
      giftName: 'Hoa Hồng',
      repeatCount: 5,
      coins: 5,
    });
    assert.equal(w1.uniqueId, 'minhanh95');
    assert.equal(w1.coinBalance, 5);

    const spent = store.consumeCoinsForReading('minhanh95', 3);
    assert.equal(spent.ok, true);
    if (spent.ok) {
      assert.equal(spent.coinsSpent, 3);
      assert.equal(spent.remainingBalance, 2);
    }

    const fail = store.consumeCoinsForReading('minhanh95', 3);
    assert.equal(fail.ok, false);
    if (!fail.ok) {
      assert.equal(fail.currentBalance, 2);
    }
  } finally {
    store.close();
  }
});

test('LedgerStore hỗ trợ lưu comment chờ tặng xu rồi khớp sau khi tặng', () => {
  const store = new LedgerStore(':memory:');
  try {
    const parsed = parseBirthComment('15/08/1995 14h nữ');
    assert.equal(parsed.matched, true);

    store.savePendingComment({
      uniqueId: 'viewer_a',
      nickname: 'Viewer A',
      request: parsed.data!,
      ttlMinutes: 30,
    });

    const pending = store.getActivePendingComment('viewer_a');
    assert.ok(pending);
    assert.equal(pending.request.kind, 'tuvi');
    if (pending.request.kind === 'tuvi') {
      assert.equal(pending.request.year, 1995);
    }

    store.recordGift({
      uniqueId: 'viewer_a',
      nickname: 'Viewer A',
      giftName: 'Hoa Hồng',
      repeatCount: 2,
      coins: 2,
    });

    const consumed = store.consumeCoinsForReading('viewer_a', 1);
    assert.equal(consumed.ok, true);
    assert.equal(store.getActivePendingComment('viewer_a'), null);
  } finally {
    store.close();
  }
});
