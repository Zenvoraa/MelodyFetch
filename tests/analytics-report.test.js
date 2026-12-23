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
    const soundCloudUrl = 'https://soundcloud.com/example/track';
    await analytics.record(ctx, 'link', { platform: 'soundcloud', url: soundCloudUrl, status: 'submitted' });
    await analytics.record(ctx, 'failure', { platform: 'soundcloud', status: 'failed' });
    const instagramUrl = 'https://www.instagram.com/reel/ABC123/';
    await analytics.record(ctx, 'link', { platform: 'instagram', url: instagramUrl, status: 'submitted' });
    await analytics.record(ctx, 'success', { platform: 'instagram', title: 'Instagram Reel' });
    const report = await analytics.exportText();
    assert.match(report, /YIS Downloader - User & Activity Report/);
    assert.match(report, /Telegram ID: 12345/);
    assert.match(report, /Bot started \/ first seen:/);
    assert.match(report, /LINK SUBMITTED/);
    assert.match(report, /DOWNLOAD SUCCESS/);
    assert.ok(report.includes(url));
    assert.match(report, /Downloaded title: Example video title/);
    assert.match(report, /Platform: youtube/);
    assert.match(report, /Quality: 720p/);
    assert.ok(report.includes('Submitted link (open/copy): ' + url));
    assert.ok(report.includes('Submitted link (open/copy): ' + soundCloudUrl));
    assert.ok(report.includes('Submitted link (open/copy): ' + instagramUrl));
    assert.match(report, /DOWNLOAD FAILED/);
    assert.match(report, /Platform: soundcloud \\| Status: failed/);
    assert.match(report, /Platform: instagram \\| Status: success/);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test('reset clears previous users and activity, then starts fresh tracking', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'yis-analytics-reset-'));
  try {
    const analytics = createAnalytics(dir);
    await analytics.init();
    const oldUser = { from: { id: 11111, username: 'old-user', first_name: 'Old' }, chat: { id: 11111 } };
    await analytics.record(oldUser, 'start');
    await analytics.record(oldUser, 'link', { platform: 'youtube', url: 'https://youtu.be/old-video', status: 'submitted' });
    await analytics.record(oldUser, 'success', { platform: 'youtube', url: 'https://youtu.be/old-video' });
    const previous = await analytics.reset();
    assert.equal(previous.users, 1);
    assert.equal(previous.links, 1);
    assert.equal(previous.success, 1);
    assert.equal(previous.failed, 0);
    assert.equal(previous.events, 3);
    assert.deepEqual(await analytics.summary(), {
      users: 0, links: 0, success: 0, failed: 0,
      platforms: { youtube: 0, soundcloud: 0, instagram: 0 }
    });
    assert.equal(await analytics.user('11111'), null);
    const emptyReport = await analytics.exportText();
    assert.match(emptyReport, /Users: 0/);
    assert.match(emptyReport, /Total recorded events: 0/);
    assert.doesNotMatch(emptyReport, /old-video|old-user|Telegram ID: 11111/);
    const newUser = { from: { id: 22222, username: 'new-user', first_name: 'New' }, chat: { id: 22222 } };
    await analytics.record(newUser, 'start');
    await analytics.record(newUser, 'link', { platform: 'instagram', url: 'https://www.instagram.com/reel/new123/' });
    assert.equal((await analytics.summary()).users, 1);
    const freshReport = await analytics.exportText();
    assert.match(freshReport, /Telegram ID: 22222/);
    assert.doesNotMatch(freshReport, /11111|old-video/);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});
