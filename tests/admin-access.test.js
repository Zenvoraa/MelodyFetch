const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { createAdminAccess } = require('../src/admin-access');

test('first configured Telegram admin is the immutable owner and secondary admins persist', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'melodyfetch-admin-'));
  try {
    const access = createAdminAccess(dir, '12345678');
    await access.init();
    assert.equal(access.ownerId, '12345678');
    assert.equal(access.isOwner('12345678'), true);
    assert.equal(access.isAdmin('12345678'), true);
    assert.equal(await access.add('87654321'), true);
    assert.equal(access.isAdmin('87654321'), true);
    assert.equal(await access.add('87654321'), false);
    await assert.rejects(() => access.remove('12345678'), /مالک اصلی قابل حذف نیست/);
    assert.equal(await access.remove('87654321'), true);
    assert.equal(access.isAdmin('87654321'), false);
    const reloaded = createAdminAccess(dir, '12345678');
    await reloaded.init();
    assert.equal(reloaded.ownerId, '12345678');
    assert.equal(reloaded.isAdmin('87654321'), false);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test('legacy ADMIN_CHAT_IDS migrates first ID as owner and remaining IDs as admins', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'melodyfetch-admin-'));
  try {
    const access = createAdminAccess(dir, '12345678,87654321');
    await access.init();
    assert.equal(access.ownerId, '12345678');
    assert.equal(access.isAdmin('87654321'), true);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});
