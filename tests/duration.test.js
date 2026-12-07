// Unit tests for session duration calculation (Testing Strategy 4.4, FR-17).
// Run: npm test
const test = require('node:test');
const assert = require('node:assert/strict');
const { durationMinutes } = require('../src/utils/duration');

test('exact minutes between entry and exit', () => {
  assert.equal(durationMinutes('2026-12-07T09:00:00Z', '2026-12-07T10:35:00Z'), 95);
});

test('same entry and exit time gives 0', () => {
  assert.equal(durationMinutes('2026-12-07T09:00:00Z', '2026-12-07T09:00:00Z'), 0);
});

test('rounds to the nearest minute', () => {
  assert.equal(durationMinutes('2026-12-07T09:00:00Z', '2026-12-07T09:10:29Z'), 10);
  assert.equal(durationMinutes('2026-12-07T09:00:00Z', '2026-12-07T09:10:30Z'), 11);
});

test('session across midnight', () => {
  assert.equal(durationMinutes('2026-12-07T23:50:00Z', '2026-12-08T00:20:00Z'), 30);
});

test('long session of several days', () => {
  assert.equal(durationMinutes('2026-12-01T08:00:00Z', '2026-12-03T08:00:00Z'), 2 * 24 * 60);
});

test('exit earlier than entry never gives a negative duration', () => {
  assert.equal(durationMinutes('2026-12-07T10:00:00Z', '2026-12-07T09:58:00Z'), 0);
});

test('accepts Date objects as well as strings', () => {
  const entry = new Date('2026-12-07T09:00:00Z');
  const exit = new Date(entry.getTime() + 45 * 60000);
  assert.equal(durationMinutes(entry, exit), 45);
});

test('invalid time throws an error', () => {
  assert.throws(() => durationMinutes('not a date', '2026-12-07T09:00:00Z'), /Invalid/);
});
