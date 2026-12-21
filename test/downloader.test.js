const test = require('node:test');
const assert = require('node:assert/strict');
const { assertSupportedUrl } = require('../src/downloader');

test('accepts supported YouTube and SoundCloud URLs', () => {
  assert.match(assertSupportedUrl('https://youtu.be/abc123'), /youtu\.be/);
  assert.match(assertSupportedUrl('https://www.youtube.com/watch?v=abc123'), /youtube\.com/);
  assert.match(assertSupportedUrl('https://soundcloud.com/artist/track'), /soundcloud\.com/);
});

test('rejects unsupported domains and malformed URLs', () => {
  assert.throws(() => assertSupportedUrl('https://example.com/video'));
  assert.throws(() => assertSupportedUrl('not a url'));
});
