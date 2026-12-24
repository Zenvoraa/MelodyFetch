const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

const source = fs.readFileSync(require.resolve('../src/index.js'), 'utf8');

test('download workers are detached from Telegraf update handlers', () => {
  assert.match(source, /void runScheduledJob\(job\)/);
  assert.doesNotMatch(source, /return runScheduledJob\(job\)/);
  assert.match(source, /polling processes updates sequentially/i);
});

test('the shared queue defaults to three workers and has a bounded waiting queue', () => {
  assert.match(source, /MAX_CONCURRENT_JOBS \|\| 3/);
  assert.match(source, /MAX_QUEUED_JOBS \|\| 50/);
  assert.match(source, /activeDownloadJobs < maxConcurrentJobs/);
  assert.match(source, /jobQueue\.push\(job\)/);
});

test('each request has its own quality-selection token, so one user can submit multiple links', () => {
  assert.match(source, /const pendingSelections = new Map\(\)/);
  assert.match(source, /pendingSelections\.set\(requestId, request\)/);
  assert.match(source, /q_\(\[a-f0-9\]\{10\}\)_/);
  assert.match(source, /scq_\(\[a-f0-9\]\{10\}\)_/);
  assert.doesNotMatch(source, /if \(busy\.has\(id\) \|\| queuedChats\.has\(id\) \|\| pendingChats\.has\(id\)/);
  assert.doesNotMatch(source, /Your previous request is still processing/);
});

test('jobs are queued independently and do not lock other users or the same user', () => {
  assert.match(source, /async function scheduleDownloadJob\(ctx, chatId, run\)/);
  assert.match(source, /const job = \\{ ctx, chatId: String\\(chatId\\), userId: String\\(ctx\\.from\\.id\\), run,/);
  assert.doesNotMatch(source, /if \(busy\.has\(id\) \|\| queuedChats\.has\(id\)\) return ctx\.reply/);
});

test('admin status reports active and queued download capacity', () => {
  assert.match(source, /Active downloads: '\s*\+ activeDownloadJobs/);
  assert.match(source, /Queued downloads: '\s*\+ jobQueue\.length/);
});

test('Instagram profile lookups also use the background job scheduler', () => {
  assert.match(source, /if \\(isIg && isInstagramProfileUrl\\(safe\\)\\) \\{\\s*return scheduleDownloadJob\\(ctx, chatId,/);
});
