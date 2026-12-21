const test = require('node:test');
const assert = require('node:assert/strict');
const { assertSupportedUrl, buildYouTubeArgs, getYouTubeErrorMessage } = require('../src/downloader');

test('accepts supported YouTube and SoundCloud URLs', () => {
  assert.match(assertSupportedUrl('https://youtu.be/abc123'), /youtu\.be/);
  assert.match(assertSupportedUrl('https://www.youtube.com/watch?v=abc123'), /youtube\.com/);
  assert.match(assertSupportedUrl('https://soundcloud.com/artist/track'), /soundcloud\.com/);
});

test('rejects unsupported domains and malformed URLs', () => {
  assert.throws(() => assertSupportedUrl('https://example.com/video'));
  assert.throws(() => assertSupportedUrl('not a url'));
});

test('YouTube arguments enable Node JS runtime and official EJS remote component', () => {
  const args = buildYouTubeArgs('https://youtu.be/abc123', '1080p', {
    maxFileSizeMb: 49,
    youtubeCookiesPath: ''
  }, 'downloads/test.%(ext)s');

  assert.ok(args.includes('--js-runtimes'));
  assert.ok(args.includes('node'));
  assert.ok(args.includes('--remote-components'));
  assert.ok(args.includes('ejs:github'));
  assert.ok(args.includes('--print'));
  assert.ok(args.includes('after_move:%(title)s'));
  assert.ok(args.includes('bestvideo[height<=1080]+bestaudio/best[height<=1080]/best'));
});

test('YouTube cookies are optional and only added when configured', () => {
  const args = buildYouTubeArgs('https://youtu.be/abc123', '240p', {
    maxFileSizeMb: 49,
    youtubeCookiesPath: 'C:/MelodyFetch/cookies.txt'
  }, 'downloads/test.%(ext)s');

  const index = args.indexOf('--cookies');
  assert.notEqual(index, -1);
  assert.equal(args[index + 1], 'C:/MelodyFetch/cookies.txt');
  assert.ok(args.includes('bestvideo[height<=240]+bestaudio/best[height<=240]/best'));
});

test('maps YouTube rejected or expired cookie errors to clear Persian guidance', () => {
  const message = getYouTubeErrorMessage(new Error("Sign in to confirm you're not a bot"), true);
  assert.match(message, /پذیرفته نشد یا منقضی شده است/);
  assert.match(message, /کوکی تازه/);
});

test('maps missing cookie files to an actionable message', () => {
  const message = getYouTubeErrorMessage(new Error('Could not find cookie file'), true);
  assert.match(message, /فایل کوکی YouTube/);
});

test('does not mislabel unrelated YouTube failures as expired cookies', () => {
  const message = getYouTubeErrorMessage(new Error('Network connection timed out'), true);
  assert.equal(message, 'Network connection timed out');
});
