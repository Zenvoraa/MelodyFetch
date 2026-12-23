const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

const source = fs.readFileSync(require.resolve('../src/index.js'), 'utf8');

test('download workers are detached from Telegraf update handlers', () => {
  assert.match(source, /void runScheduledJob\(job\)/);
  assert.doesNotMatch(source, /return runScheduledJob\(job\)/);
  assert.match(source, /polling processes updates sequentially/i);
});

test('admin status reports active and queued download capacity', () => {
  assert.match(source, /Active downloads: '\s*\+ activeDownloadJobs/);
  assert.match(source, /Queued downloads: '\s*\+ jobQueue\.length/);
});

test('Instagram profile lookups also use the background job scheduler', () => {
  assert.match(source, /if \(isIg && isInstagramProfileUrl\(safe\)\) \{\s*return scheduleDownloadJob\(ctx, id,/);
});
