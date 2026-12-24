const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

test('Local Telegram Bot API is configured with private localhost binding and credentials', () => {
  const setup = read('scripts/setup-local-bot-api.sh');
  assert.match(setup, /TELEGRAM_API_ID/);
  assert.match(setup, /TELEGRAM_API_HASH/);
  assert.match(setup, /--local --http-ip-address=127\.0\.0\.1 --http-port=8081/);
  assert.match(setup, /\/logOut/);
  assert.match(setup, /TELEGRAM_API_ROOT=http:\/\/127\.0\.0\.1:8081/);
});

test('large media is sent directly as playable Telegram video or audio without an archive', () => {
  const app = read('src/index.js');
  assert.match(app, /apiRoot: process\.env\.TELEGRAM_API_ROOT \|\| 'http:\/\/127\.0\.0\.1:8081'/);
  assert.match(app, /await uploadMedia\(ctx, mediaFiles\[i\], itemTitle, platformName, quality\.get\(ctx\.chat\.id\)\)/);
  assert.match(app, /replyWithVideo\(\{ source: file, filename \}, \{ caption, parse_mode: 'HTML', supports_streaming: true \}\)/);
  assert.match(app, /replyWithAudio\(\{ source: file, filename \}/);
  assert.doesNotMatch(app, /uploadAndRemember|saveUploadedFileRecord|file-cache\.json|\/myfiles|item\.fileId/);
  assert.doesNotMatch(app, /Cloudflare|R2|uploadLargeFileToCloud/);
});

test('Cloudflare R2 dependencies and storage module are absent', () => {
  const pkg = JSON.parse(read('package.json'));
  assert.equal(Object.keys(pkg.dependencies).some(name => name.startsWith('@aws-sdk/')), false);
  assert.equal(fs.existsSync(path.join(root, 'src/storage.js')), false);
});

test('users can send links directly and the bot automatically detects the platform', () => {
  const app = read('src/index.js');
  assert.match(app, /const isYt = \['youtube\.com','m\.youtube\.com','youtu\.be','music\.youtube\.com'\]/);
  assert.match(app, /const isSc = \['soundcloud\.com','m\.soundcloud\.com','on\.soundcloud\.com'\]/);
  assert.match(app, /const isIg = \['instagram\.com','m\.instagram\.com'\]/);
  assert.doesNotMatch(app, /bot\.action\(\/\^p_\(yt\|sc\|ig\)/);
  assert.doesNotMatch(app, /const selected = platform\.get/);
  assert.match(app, /Choose YouTube video quality/);
  assert.match(app, /scq_\(\[a-f0-9\]\{10\}\)_128/);
  assert.match(app, /scq_\(\[a-f0-9\]\{10\}\)_320/);
  assert.match(app, /Welcome to YIS Downloader/);
  assert.match(app, /سلام! 👋 به YIS Downloader خوش اومدی/);
  assert.doesNotMatch(app, /No need to select a platform|نیازی به انتخاب پلتفرم/);
  assert.match(app, /pendingCookieUpload\.has\(cookieUserId\)/);
  assert.match(app, /pendingInstagramCookieUpload\.has\(cookieUserId\)/);
  assert.match(app, /saveInstagramCookieText\(ctx, current\.join\(/);
  assert.match(app, /pendingInstagramCookieTextParts\.set\(String\(ctx\.from\.id\), \[\]\)/);
  assert.match(app, /validateInstagramCookieText\(current\.join\(/);
  assert.match(app, /Could not delete sensitive Instagram cookie message/);
  assert.match(app, /saveYoutubeCookieText\(ctx, current\.join\(/);
  assert.match(app, /pendingCookieTextParts\.set\(String\(ctx\.from\.id\), \[\]\)/);
  assert.match(app, /validateYoutubeCookieText\(current\.join\(/);
  assert.doesNotMatch(app, /END_COOKIES\\s*\$|finalChunk/);
  assert.match(app, /bot\.command\('cancel_cookies'/);
  assert.match(app, /Could not delete sensitive YouTube cookie message/);
  assert.match(app, /Could not delete sensitive cookie document message/);
  assert.match(app, /pendingCookieTextTimers\.set\(cookieUserId, setTimeout/);
  assert.match(app, /pendingInstagramCookieTextTimers\.set\(cookieUserId, setTimeout/);
  assert.match(app, /about 8 seconds|حدود ۸ ثانیه صبر می‌کنم/);
  assert.doesNotMatch(app, /در پیام آخر END_COOKIES/);
});
