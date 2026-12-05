import assert from 'node:assert/strict';
import { test } from 'node:test';
import { interestSnapshot } from './refresh-interest.mjs';

const series = (article, omit = []) => ({
  article,
  payload: {
    items: Array.from({ length: 9 }, (_, i) => i + 1).filter(i => !omit.includes(i)).map(i => ({
      project: 'en.wikipedia', agent: 'user', granularity: 'daily',
      timestamp: `2026120${i}00`, views: i === 9 ? 300 : 100,
    })),
  },
});

test('interest compares the same complete day against seven prior dates for every article shown', () => {
  const got = interestSnapshot([series('one'), series('two', [9]), series('three'), series('four')], '2026-12-09');
  assert.equal(got.date, '2026-12-09');
  assert.deepEqual(got.rows, ['one', 'three', 'four'].map(article => ({ article, views: 300, previousTotal: 700 })));
});

test('interest falls back to the latest comparable day and does not convert missing days into zero views', () => {
  const got = interestSnapshot([series('one'), series('two', [9])], '2026-12-09');
  assert.equal(got.date, '2026-12-08');
  assert.equal(got.rows.length, 2);
  assert.equal(interestSnapshot([series('one', [6]), series('two', [6])], '2026-12-09'), null);
});
