// Unit tests for plate text normalisation (Testing Strategy 4.4, FR-13).
// Run: npm test
const test = require('node:test');
const assert = require('node:assert/strict');
const { normalizePlate } = require('../src/utils/plate');

test('uppercases and replaces hyphens with spaces', () => {
  assert.equal(normalizePlate('dhaka metro-ha 12-3456'), 'DHAKA METRO HA 12 3456');
});

test('different OCR spellings of the same plate give the same result', () => {
  const a = normalizePlate('DHAKA METRO-HA 12-3456');
  const b = normalizePlate('  Dhaka  Metro HA-12 3456 ');
  const c = normalizePlate('DHAKA_METRO.HA/12-3456');
  assert.equal(a, b);
  assert.equal(a, c);
});

test('keeps Bangla characters', () => {
  assert.equal(normalizePlate('ঢাকা মেট্রো-হ ১২-৩৪৫৬'), 'ঢাকা মেট্রো হ ১২ ৩৪৫৬');
});

test('empty or missing input gives an empty string', () => {
  assert.equal(normalizePlate(''), '');
  assert.equal(normalizePlate('  --  '), '');
  assert.equal(normalizePlate(undefined), '');
  assert.equal(normalizePlate(null), '');
});
