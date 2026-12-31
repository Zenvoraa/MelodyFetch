const test = require('node:test');
const assert = require('node:assert/strict');
const { assertSupportedUrl, buildYouTubeArgs, buildSoundCloudArgs, getYouTubeErrorMessage, isYouTubeAuthError, isInstagramProfileUrl, normalizeInstagramUrl, instagramPathType, buildGalleryDlArgs, buildInstagramYtDlpArgs, extractInstagramCaption } = require('../src/downloader');

test('accepts supported YouTube and SoundCloud URLs', () => {
  assert.match(assertSupportedUrl('https://youtu.be/abc123'), /youtu\.be/);
  assert.match(assertSupportedUrl('https://www.youtube.com/watch?v=abc123'), /youtube\.com/);
  assert.match(assertSupportedUrl('https://soundcloud.com/artist/track'), /soundcloud\.com/);
  assert.match(assertSupportedUrl('https://on.soundcloud.com/nIzOOu4nJAhPhotCAo'), /on\.soundcloud\.com/);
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
  // Include regular HTTPS/DASH and SABR formats so high resolutions remain selectable.
  assert.ok(args.includes('--extractor-args'));
  assert.ok(args.includes('youtube:formats=duplicate'));
  assert.equal(args.includes('youtube:player-client=mweb,web_safari'), false);
  assert.ok(args.includes('--print'));
  assert.ok(args.includes('after_move:%(title)s'));
  assert.ok(args.includes('bv*[height<=1080]+ba/b[height<=1080]'));
});

test('YouTube quality selector supports every requested resolution from 240p to 1080p', () => {
  const tiers = { '240p': 240, '360p': 360, '480p': 480, '720p': 720, '1080p': 1080 };
  for (const [quality, height] of Object.entries(tiers)) {
    const args = buildYouTubeArgs('https://youtu.be/abc123', quality, {}, 'downloads/test.%(ext)s');
    assert.ok(args.includes(`bv*[height<=${height}]+ba/b[height<=${height}]`), quality);
    assert.ok(args.includes(`height:${height},fps,vcodec`), quality);
  }
});

test('YouTube cookies stay disabled by default even when an old path exists', () => {
  const args = buildYouTubeArgs('https://youtu.be/abc123', '240p', {
    maxFileSizeMb: 49,
    youtubeCookiesPath: 'C:/MelodyFetch/cookies.txt'
  }, 'downloads/test.%(ext)s');

  assert.equal(args.includes('--cookies'), false);
  assert.ok(args.includes('bv*[height<=240]+ba/b[height<=240]'));
});

test('Chrome cookie mode reads cookies from the configured persistent profile', () => {
  const args = buildYouTubeArgs('https://youtu.be/abc123', '720p', {
    youtubeCookieMode: 'chrome',
    youtubeChromeProfilePath: '/opt/melodyfetch/data/chrome-profile',
    youtubeCookiesPath: '/opt/melodyfetch/data/youtube-cookies.txt',
    youtubeUseCookies: true
  }, 'downloads/test.%(ext)s');
  const index = args.indexOf('--cookies-from-browser');
  assert.notEqual(index, -1);
  assert.equal(args[index + 1], 'chrome:/opt/melodyfetch/data/chrome-profile');
  assert.equal(args.includes('--cookies'), false);
});

test('automatic YouTube cookie mode prefers Chrome and can retain manual fallback settings', () => {
  const args = buildYouTubeArgs('https://youtu.be/abc123', '480p', {
    youtubeCookieMode: 'auto',
    youtubeChromeProfilePath: '/opt/melodyfetch/data/chrome-profile',
    youtubeCookiesPath: '/opt/melodyfetch/data/youtube-cookies.txt',
    youtubeUseCookies: true
  }, 'downloads/test.%(ext)s');
  assert.equal(args[args.indexOf('--cookies-from-browser') + 1], 'chrome:/opt/melodyfetch/data/chrome-profile');
  assert.equal(args.includes('--cookies'), false);
});

test('manual YouTube cookie mode remains the default and does not read Chrome', () => {
  const args = buildYouTubeArgs('https://youtu.be/abc123', '360p', {
    youtubeCookieMode: 'manual',
    youtubeCookiesPath: '/opt/melodyfetch/data/youtube-cookies.txt',
    youtubeUseCookies: true
  }, 'downloads/test.%(ext)s');
  assert.equal(args[args.indexOf('--cookies') + 1], '/opt/melodyfetch/data/youtube-cookies.txt');
  assert.equal(args.includes('--cookies-from-browser'), false);
});

test('maps YouTube login or bot-check restrictions without claiming the cookie expired', () => {
  const error = new Error("Sign in to confirm you're not a bot");
  const message = getYouTubeErrorMessage(error, true);
  assert.equal(isYouTubeAuthError(error), true);
  assert.match(message, /محدودیت دسترسی/);
  assert.doesNotMatch(message, /کوکی تازه|منقضی شده است/);
});

test('allows cookies only after an explicit opt-in', () => {
  const args = buildYouTubeArgs('https://youtu.be/abc123', '720p', {
    maxFileSizeMb: 49,
    youtubeCookiesPath: '/opt/melodyfetch/cookies.txt',
    youtubeUseCookies: true
  }, 'downloads/test.%(ext)s');
  const index = args.indexOf('--cookies');
  assert.notEqual(index, -1);
  assert.equal(args[index + 1], '/opt/melodyfetch/cookies.txt');
});

test('maps missing cookie files to an actionable message', () => {
  const message = getYouTubeErrorMessage(new Error('Could not find cookie file'), true);
  assert.match(message, /فایل کوکی اختیاری YouTube/);
});

test('does not mislabel unrelated YouTube failures as expired cookies', () => {
  const message = getYouTubeErrorMessage(new Error('Network connection timed out'), true);
  assert.equal(message, 'Network connection timed out');
});

test('SoundCloud uses yt-dlp directly without API keys or browser cookies', () => {
  const args = buildSoundCloudArgs('https://soundcloud.com/artist/track', { maxFileSizeMb: 49 }, 'downloads/test.%(ext)s');
  assert.ok(args.includes('--no-playlist'));
  assert.ok(args.includes('--max-filesize'));
  assert.ok(args.includes('49M'));
  assert.ok(args.includes('-f'));
  assert.ok(args.includes('bestaudio/best'));
  assert.ok(args.includes('https://soundcloud.com/artist/track'));
  assert.ok(!args.includes('--cookies'));
  assert.ok(!args.includes('--username'));
});

test('SoundCloud downloader rejects non-SoundCloud URLs before invoking yt-dlp', () => {
  assert.throws(() => buildSoundCloudArgs('https://example.com/track', { maxFileSizeMb: 49 }, 'downloads/test.%(ext)s'));
});


test('accepts supported Instagram profile, Reel and post URLs', () => {
  assert.ok(assertSupportedUrl('https://www.instagram.com/example_user/').includes('instagram.com'));
  assert.ok(assertSupportedUrl('https://www.instagram.com/reel/ABC123/').includes('instagram.com'));
  assert.ok(assertSupportedUrl('https://www.instagram.com/p/ABC123/').includes('instagram.com'));
});

test('detects Instagram profile URLs but not media or reserved paths', () => {
  assert.equal(isInstagramProfileUrl('https://www.instagram.com/example_user/'), true);
  assert.equal(isInstagramProfileUrl('https://instagram.com/reel/ABC123/'), false);
  assert.equal(isInstagramProfileUrl('https://instagram.com/p/ABC123/'), false);
  assert.equal(isInstagramProfileUrl('https://instagram.com/stories/example_user/123/'), false);
  assert.equal(isInstagramProfileUrl('https://instagram.com/explore/'), false);
});

test('rejects Instagram lookalike domains', () => {
  assert.throws(() => assertSupportedUrl('https://instagram.com.example.org/reel/ABC123/'));
  assert.throws(() => assertSupportedUrl('https://notinstagram.com/example_user/'));
});

test('normalizes Instagram share links and strips tracking query parameters', () => {
  assert.equal(normalizeInstagramUrl('https://www.instagram.com/leomessi?bqrl=tracking'), 'https://www.instagram.com/leomessi/');
  assert.equal(normalizeInstagramUrl('https://instagram.com/reel/ABC123/?igsh=abc'), 'https://www.instagram.com/reel/ABC123/');
});

test('classifies Instagram profile, post, reel and story URLs', () => {
  assert.equal(instagramPathType('https://instagram.com/leomessi/'), 'profile');
  assert.equal(instagramPathType('https://instagram.com/p/ABC123/'), 'post');
  assert.equal(instagramPathType('https://instagram.com/reel/ABC123/'), 'post');
  assert.equal(instagramPathType('https://instagram.com/stories/leomessi/123456/'), 'story');
});

test('gallery-dl fallback uses the normalized URL and optional account cookie file', () => {
  const args = buildGalleryDlArgs('https://instagram.com/reel/ABC123/?igsh=tracking', {
    instagramCookiesPath: '/opt/melodyfetch/data/instagram-cookies.txt'
  }, '/tmp/instagram-output');
  assert.deepEqual(args.slice(0, 4), ['--cookies','/opt/melodyfetch/data/instagram-cookies.txt','--directory','/tmp/instagram-output']);
  assert.equal(args.at(-1), 'https://www.instagram.com/reel/ABC123/');
});


test('Instagram yt-dlp fallback enables carousel playlist extraction and numbered filenames', () => {
  const args = buildInstagramYtDlpArgs('https://instagram.com/p/ABC123/?igsh=tracking', {
    maxFileSizeMb: 1900,
    instagramCookiesPath: '/opt/melodyfetch/data/instagram-cookies.txt'
  }, '/tmp/instagram/%(playlist_index)03d-%(id)s.%(ext)s');
  assert.ok(args.includes('--yes-playlist'));
  assert.ok(args.includes('--ignore-errors'));
  assert.ok(args.includes('--cookies'));
  assert.ok(args.includes('/opt/melodyfetch/data/instagram-cookies.txt'));
  assert.ok(args.includes('/tmp/instagram/%(playlist_index)03d-%(id)s.%(ext)s'));
  assert.equal(args.at(-1), 'https://www.instagram.com/p/ABC123/');
});

test('Instagram yt-dlp fallback works without optional cookies for public posts', () => {
  const args = buildInstagramYtDlpArgs('https://instagram.com/p/ABC123/', {
    maxFileSizeMb: 1900,
    instagramCookiesPath: null
  }, '/tmp/instagram/%(playlist_index)03d-%(id)s.%(ext)s');
  assert.equal(args.includes('--cookies'), false);
  assert.ok(args.includes('--yes-playlist'));
});

test('large YouTube and SoundCloud media use the configured Local Bot API limit', () => {
  const yt = buildYouTubeArgs('https://youtu.be/abc123', '1080p', {
    maxDownloadSizeMb: 1900,
    maxFileSizeMb: 1900,
    youtubeCookiesPath: ''
  }, 'downloads/test.%(ext)s');
  assert.equal(yt[yt.indexOf('--max-filesize') + 1], '1900M');
  const sc = buildSoundCloudArgs('https://soundcloud.com/artist/track', {
    maxDownloadSizeMb: 1900,
    maxFileSizeMb: 1900
  }, 'downloads/test.%(ext)s');
  assert.equal(sc[sc.indexOf('--max-filesize') + 1], '1900M');
});

test('SoundCloud accepts official on.soundcloud.com share URLs', () => {
  const args = buildSoundCloudArgs('https://on.soundcloud.com/nIzOOu4nJAhPhotCAo', { maxFileSizeMb: 49 }, 'downloads/test.%(ext)s');
  assert.ok(args.includes('https://on.soundcloud.com/nIzOOu4nJAhPhotCAo'));
});


test('extracts Instagram captions from gallery-dl and yt-dlp metadata shapes', () => {
  assert.equal(extractInstagramCaption({ description: '  Caption from gallery-dl  ' }), 'Caption from gallery-dl');
  assert.equal(extractInstagramCaption({ caption: { text: 'Caption from Instagram API' } }), 'Caption from Instagram API');
  assert.equal(extractInstagramCaption({ edge_media_to_caption: { edges: [{ node: { text: 'GraphQL caption' } }] } }), 'GraphQL caption');
  assert.equal(extractInstagramCaption({ description: '', title: 'Unrelated title' }), '');
});

test('Instagram yt-dlp fallback writes info JSON so the original post caption can be recovered', () => {
  const args = buildInstagramYtDlpArgs('https://instagram.com/reel/ABC123/', {
    maxFileSizeMb: 1900,
    instagramCookiesPath: null
  }, '/tmp/instagram/%(playlist_index)03d-%(id)s.%(ext)s');
  assert.ok(args.includes('--write-info-json'));
});
