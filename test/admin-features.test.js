const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { createAnalytics } = require('../src/analytics');
const { createProviderStore } = require('../src/provider-store');

async function tempDir(t) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'melodyfetch-test-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  return dir;
}

test('analytics tracks users, link platforms and download outcomes', async t => {
  const dir = await tempDir(t);
  const a = createAnalytics(dir);
  await a.init();
  const ctx = { from: { id: 123456, username: 'tester', first_name: 'Test' }, chat: { id: 123456 } };
  await a.record(ctx, 'start');
  await a.record(ctx, 'link', { platform: 'youtube' });
  await a.record(ctx, 'link', { platform: 'soundcloud' });
  await a.record(ctx, 'success', { platform: 'youtube', title: 'Demo' });
  await a.record(ctx, 'failure', { platform: 'soundcloud' });
  const s = await a.summary();
  assert.equal(s.users, 1);
  assert.equal(s.links, 2);
  assert.equal(s.success, 1);
  assert.equal(s.failed, 1);
  assert.equal(s.platforms.youtube, 1);
  assert.equal(s.platforms.soundcloud, 1);
  assert.equal((await a.user('123456')).username, 'tester');
  assert.match(await a.exportText(), /Telegram ID: 123456/);
});

test('provider store encrypts API keys and never exposes them in listings', async t => {
  const dir = await tempDir(t);
  const p = createProviderStore(dir);
  await p.init();
  await p.add({ id: 'my-api', platform: 'soundcloud', name: 'Paid API', endpoint: 'https://api.example.com/v1/download', apiKey: 'secret-key-value' });
  const listed = p.list();
  assert.equal(listed.length, 1);
  assert.equal(listed[0].adapter, 'pending');
  assert.equal(JSON.stringify(listed).includes('secret-key-value'), false);
  const stored = await fs.readFile(path.join(dir, 'providers.json'), 'utf8');
  assert.equal(stored.includes('secret-key-value'), false);
  assert.equal(p.getSecret('my-api'), 'secret-key-value');
  assert.ok((await fs.stat(path.join(dir, 'provider-master.key'))).mode & 0o400);
});

test('provider store rejects insecure endpoints and refuses enabling unimplemented adapters', async t => {
  const dir = await tempDir(t);
  const p = createProviderStore(dir);
  await p.init();
  await assert.rejects(() => p.add({ id:'bad-api', platform:'youtube', name:'Bad', endpoint:'http://api.example.com', apiKey:'x' }));
  await assert.rejects(() => p.add({ id:'private-api', platform:'youtube', name:'Private', endpoint:'https://127.0.0.1/api', apiKey:'x' }));
  await assert.rejects(() => p.add({ id:'private-v6', platform:'youtube', name:'Private IPv6', endpoint:'https://[::1]/api', apiKey:'x' }));
  await p.add({ id:'good-api', platform:'youtube', name:'Good', endpoint:'https://api.example.com', apiKey:'x' });
  await assert.rejects(() => p.setEnabled('good-api', true), /Adapter/);
});
