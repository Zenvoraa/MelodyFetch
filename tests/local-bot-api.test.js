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

test('large media is sent as playable Telegram video or audio and file_id is retained', () => {
  const app = read('src/index.js');
  assert.match(app, /apiRoot: process\.env\.TELEGRAM_API_ROOT \|\| 'http:\/\/127\.0\.0\.1:8081'/);
  assert.match(app, /await uploadAndRemember\(ctx, mediaFiles\[i\], itemTitle, platformName, quality\.get\(ctx\.chat\.id\)\)/);
  assert.match(app, /replyWithVideo\(\{ source: file, filename \}, \{ caption, parse_mode: 'HTML', supports_streaming: true \}\)/);
  assert.match(app, /replyWithAudio\(\{ source: file, filename \}/);
  assert.match(app, /saveUploadedFileRecord/);
  assert.match(app, /await ctx\.replyWithVideo\(item\.fileId/);
  assert.match(app, /await ctx\.replyWithAudio\(item\.fileId/);
  assert.doesNotMatch(app, /Cloudflare|R2|uploadLargeFileToCloud/);
});

test('Cloudflare R2 dependencies and storage module are absent', () => {
  const pkg = JSON.parse(read('package.json'));
  assert.equal(Object.keys(pkg.dependencies).some(name => name.startsWith('@aws-sdk/')), false);
  assert.equal(fs.existsSync(path.join(root, 'src/storage.js')), false);
});
