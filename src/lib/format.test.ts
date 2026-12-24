import assert from 'node:assert/strict';
import test from 'node:test';
import {
  clampCarouselIndex,
  extractHashtags,
  formatCompactNumber,
  formatRelativeTime,
  getFilterCss,
  getSafeMediaUrl,
  parseCaptionTokens,
} from './format';

test('formatCompactNumber formats small, medium, and large counts cleanly', () => {
  assert.equal(formatCompactNumber(0), '0');
  assert.equal(formatCompactNumber(42), '42');
  assert.equal(formatCompactNumber(2841), '2,841');
  assert.equal(formatCompactNumber(48200), '48.2K');
  assert.equal(formatCompactNumber(1200000), '1.2M');
  assert.equal(formatCompactNumber(-10), '0');
});

test('formatRelativeTime produces concise Instagram timestamps', () => {
  const now = new Date('2026-12-24T12:00:00Z').getTime();
  assert.equal(formatRelativeTime('2026-12-24T11:59:40Z', now), 'now');
  assert.equal(formatRelativeTime('2026-12-24T11:45:00Z', now), '15m');
  assert.equal(formatRelativeTime('2026-12-24T09:00:00Z', now), '3h');
  assert.equal(formatRelativeTime('2026-12-22T12:00:00Z', now), '2d');
  assert.equal(formatRelativeTime('2026-12-10T12:00:00Z', now), '2w');
  assert.equal(formatRelativeTime('not-a-date', now), '');
});

test('parseCaptionTokens separates plain text, hashtags, and mentions', () => {
  const tokens = parseCaptionTokens('Morning in #tokyo with @kenji.frames! #film');
  assert.deepEqual(tokens, [
    { type: 'text', value: 'Morning in ' },
    { type: 'hashtag', value: '#tokyo' },
    { type: 'text', value: ' with ' },
    { type: 'mention', value: '@kenji.frames' },
    { type: 'text', value: '! ' },
    { type: 'hashtag', value: '#film' },
  ]);
});

test('extractHashtags deduplicates and lowercases tags', () => {
  assert.deepEqual(extractHashtags('Sunset #Travel #film #travel #Architecture_2026'), [
    'travel',
    'film',
    'architecture_2026',
  ]);
});

test('clampCarouselIndex keeps slide index in bounds', () => {
  assert.equal(clampCarouselIndex(-2, 3), 0);
  assert.equal(clampCarouselIndex(1, 3), 1);
  assert.equal(clampCarouselIndex(9, 3), 2);
  assert.equal(clampCarouselIndex(2, 0), 0);
});

test('getSafeMediaUrl permits app assets, uploads, and http(s) while blocking unsafe schemes', () => {
  assert.equal(getSafeMediaUrl('/src/assets/images/foo.jpg'), '/src/assets/images/foo.jpg');
  assert.equal(getSafeMediaUrl('/api/uploads/abc.jpg'), '/api/uploads/abc.jpg');
  assert.equal(getSafeMediaUrl('https://example.com/photo.jpg'), 'https://example.com/photo.jpg');
  assert.equal(getSafeMediaUrl('javascript:alert(1)'), null);
  assert.equal(getSafeMediaUrl('data:image/svg+xml;base64,PHN2Zz4='), null);
});

test('getFilterCss returns preset filter strings and falls back safely', () => {
  assert.equal(getFilterCss('original'), 'none');
  assert.match(getFilterCss('moon'), /grayscale\(1\)/);
  assert.equal(getFilterCss('unknown-filter'), 'none');
});
