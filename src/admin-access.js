'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');

function createAdminAccess(dataDir, configuredAdminIds = '') {
  const file = path.join(dataDir, 'admin-access.json');
  const configured = String(configuredAdminIds || '').split(',').map(x => x.trim()).filter(x => /^\d{4,20}$/.test(x));
  let ownerId = null;
  const adminIds = new Set();

  async function persist() {
    await fs.mkdir(dataDir, { recursive: true, mode: 0o700 });
    const temp = file + '.tmp';
    await fs.writeFile(temp, JSON.stringify({ ownerId, adminIds: [...adminIds].filter(id => id !== ownerId) }, null, 2) + '\n', { mode: 0o600 });
    await fs.chmod(temp, 0o600);
    await fs.rename(temp, file);
  }

  async function init() {
    await fs.mkdir(dataDir, { recursive: true, mode: 0o700 });
    let saved = null;
    try {
      saved = JSON.parse(await fs.readFile(file, 'utf8'));
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
    ownerId = saved && /^\d{4,20}$/.test(String(saved.ownerId || ''))
      ? String(saved.ownerId)
      : (configured[0] || null);
    adminIds.clear();
    if (ownerId) adminIds.add(ownerId);
    if (saved && Array.isArray(saved.adminIds)) {
      for (const id of saved.adminIds) if (/^\d{4,20}$/.test(String(id)) && String(id) !== ownerId) adminIds.add(String(id));
    } else {
      for (const id of configured.slice(1)) if (id !== ownerId) adminIds.add(id);
    }
    // Preserve additional IDs explicitly configured in the environment during migration.
    for (const id of configured.slice(1)) if (id !== ownerId) adminIds.add(id);
    await persist();
    return api;
  }

  function isOwner(id) { return Boolean(ownerId) && String(id) === ownerId; }
  function isAdmin(id) { return adminIds.has(String(id)); }
  function list() { return [...adminIds]; }

  async function add(id) {
    id = String(id || '').trim();
    if (!/^\d{4,20}$/.test(id)) throw new Error('شناسه تلگرام باید یک عدد معتبر باشد.');
    if (!ownerId) throw new Error('شناسه مالک اصلی از ADMIN_CHAT_IDS مشخص نشده است.');
    if (adminIds.has(id)) return false;
    adminIds.add(id);
    await persist();
    return true;
  }

  async function remove(id) {
    id = String(id || '').trim();
    if (!/^\d{4,20}$/.test(id)) throw new Error('شناسه تلگرام باید یک عدد معتبر باشد.');
    if (isOwner(id)) throw new Error('مالک اصلی قابل حذف نیست.');
    if (!adminIds.has(id)) return false;
    adminIds.delete(id);
    await persist();
    return true;
  }

  const api = { init, isOwner, isAdmin, list, add, remove, get ownerId() { return ownerId; } };
  return api;
}

module.exports = { createAdminAccess };
