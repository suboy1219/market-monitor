const { test } = require('node:test');
const assert = require('node:assert/strict');
const { stockSession } = require('../packages/core/dist');
const phase = (market, time) => stockSession(market, Date.parse(time)).phase;

test('US phases follow New York daylight saving time and exact boundaries', () => {
  for (const [date, offset] of [['2026-07-06', '-04:00'], ['2026-12-07', '-05:00']]) {
    for (const [clock, expected] of [['04:00', 'pre'], ['09:29', 'pre'], ['09:30', 'regular'], ['15:59', 'regular'], ['16:00', 'post'], ['19:59', 'post'], ['20:00', 'closed']]) {
      assert.equal(phase('US', `${date}T${clock}:00${offset}`), expected, `${date} ${clock}`);
    }
  }
  assert.equal(phase('US', '2026-03-09T13:30:00Z'), 'regular');
  assert.equal(phase('US', '2026-11-02T14:30:00Z'), 'regular');
});

test('US overnight starts at launch, rolls trade date and respects weekends and holidays', () => {
  for (const [time, expected] of [
    ['2026-12-03T21:00:00-05:00', 'closed'],
    ['2026-12-06T20:59:00-05:00', 'closed'],
    ['2026-12-06T21:00:00-05:00', 'overnight'],
    ['2026-12-07T03:59:00-05:00', 'overnight'],
    ['2026-12-07T04:00:00-05:00', 'pre'],
    ['2026-12-11T21:00:00-05:00', 'closed'],
    ['2026-12-12T03:00:00-05:00', 'closed'],
    ['2026-12-24T21:00:00-05:00', 'closed'],
    ['2026-12-25T10:00:00-05:00', 'closed'],
    ['2026-12-27T21:00:00-05:00', 'overnight'],
    ['2026-12-31T21:00:00-05:00', 'closed'],
    ['2027-12-31T21:00:00-05:00', 'closed'],
  ]) assert.equal(phase('US', time), expected, time);
});

test('US early closes and holiday late-session cutoff do not imply regular trading', () => {
  assert.equal(phase('US', '2026-11-27T12:59:00-05:00'), 'regular');
  assert.equal(phase('US', '2026-11-27T13:00:00-05:00'), 'post');
  assert.equal(phase('US', '2026-11-27T17:00:00-05:00'), 'closed');
  assert.equal(phase('US', '2027-12-23T16:00:00-05:00'), 'post');
  assert.equal(phase('US', '2027-12-23T17:00:00-05:00'), 'closed');
});

test('HK phases include pre-opening, lunch, closing auction and half days without a night session', () => {
  for (const [clock, expected] of [['08:59', 'closed'], ['09:00', 'pre'], ['09:30', 'regular'], ['12:00', 'break'], ['13:00', 'regular'], ['16:00', 'auction'], ['16:10', 'closed'], ['21:00', 'closed']]) {
    assert.equal(phase('HK', `2026-12-07T${clock}:00+08:00`), expected, clock);
  }
  assert.equal(phase('HK', '2026-12-24T12:00:00+08:00'), 'auction');
  assert.equal(phase('HK', '2026-12-24T12:10:00+08:00'), 'closed');
  assert.equal(phase('HK', '2026-12-25T10:00:00+08:00'), 'closed');
  assert.equal(phase('HK', '2027-02-08T10:00:00+08:00'), 'closed');
  assert.equal(phase('HK', '2027-02-05T13:00:00+08:00'), 'closed');
  assert.equal(phase('HK', '2026-12-06T10:00:00+08:00'), 'closed');
});

test('unverified calendar years and invalid clocks return unknown', () => {
  assert.equal(phase('HK', '2028-01-03T10:00:00+08:00'), 'unknown');
  assert.equal(phase('US', '2029-01-02T10:00:00-05:00'), 'unknown');
  assert.equal(stockSession('US', NaN).phase, 'unknown');
});
