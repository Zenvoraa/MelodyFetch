const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { createAnalytics } = require('../src/analytics');

test('report includes exact submitted URL, downloaded title, platform and per-user history', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'yis-analytics-'));
  try {
    const analytics = createAnalytics(dir);
    await analytics.init();
    const ctx = { from: { id: 12345, username: 'tester', first_name: 'Test' }, chat: { id: 12345 } };
    const url = 'https://www.youtube.com/watch?v=example123';
    await analytics.record(ctx, 'start');
    await analytics.record(ctx, 'link', { platform: 'youtube', url, status: 'submitted' });
    await analytics.record(ctx, 'success', { platform: 'youtube', url, title: 'Example video title', quality: '720p' });
    const report = await analytics.exportText();
    assert.match(report, /YIS Downloader - User & Activity Report/);
    assert.match(report, /Telegram ID: 12345/);
    assert.match(report, /Bot started \/ first seen:/);
    assert.match(report, /LINK SUBMITTED/);
    assert.match(report, /DOWNLOAD SUCCESS/);
    assert.match(report, new RegExp(url.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
    assert.match(report, /Downloaded title: Example video title/);
    assert.match(report, /Platform: youtube/);
    assert.match(report, /Quality: 720p/);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});
