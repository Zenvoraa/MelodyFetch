const fs = require('node:fs/promises');
const path = require('node:path');

function createAnalytics(dataDir) {
  const usersFile = path.join(dataDir, 'users.json');
  const eventsFile = path.join(dataDir, 'activity.jsonl');
  let writeChain = Promise.resolve();
  let users = {};
  async function init() {
    await fs.mkdir(dataDir, { recursive: true, mode: 0o700 });
    try {
      users = JSON.parse(await fs.readFile(usersFile, 'utf8'));
      if (!users || typeof users !== 'object' || Array.isArray(users)) users = {};
    } catch (e) { if (e.code !== 'ENOENT') throw e; }
  }
  async function persistUsers() {
    const tmp = usersFile + '.tmp';
    await fs.writeFile(tmp, JSON.stringify(users, null, 2) + String.fromCharCode(10), { mode: 0o600 });
    await fs.chmod(tmp, 0o600);
    await fs.rename(tmp, usersFile);
  }
  function queue(task) { writeChain = writeChain.then(task); return writeChain; }
  async function record(ctx, type, details = {}) {
    if (!ctx?.from || !ctx?.chat) return;
    const id = String(ctx.from.id);
    return queue(async () => {
      const now = new Date().toISOString();
      const old = users[id] || { id, firstSeenAt: now, totalLinks: 0, downloadsSucceeded: 0, downloadsFailed: 0, platforms: { youtube: 0, soundcloud: 0, instagram: 0 }, lastSeenAt: now };
      old.username = ctx.from.username || old.username || null;
      old.firstName = String(ctx.from.first_name || old.firstName || '').slice(0, 100);
      old.lastName = String(ctx.from.last_name || old.lastName || '').slice(0, 100);
      old.lastSeenAt = now;
      if (type === 'start' && !old.startedAt) old.startedAt = now;
      if (type === 'link') {
        old.totalLinks++;
        const p = ['youtube', 'soundcloud', 'instagram'].includes(details.platform) ? details.platform : null;
        if (p) old.platforms[p]++;
      }
      if (type === 'success') old.downloadsSucceeded++;
      if (type === 'failure') old.downloadsFailed++;
      users[id] = old;
      await persistUsers();
      const event = { at: now, userId: id, type, platform: details.platform || null, status: details.status || (type === 'success' ? 'success' : type === 'failure' ? 'failed' : null), url: details.url ? String(details.url).slice(0, 2048) : null, title: details.title ? String(details.title).slice(0, 200) : null, quality: details.quality ? String(details.quality).slice(0, 30) : null };
      await fs.appendFile(eventsFile, JSON.stringify(event) + String.fromCharCode(10), { mode: 0o600 });
      await fs.chmod(eventsFile, 0o600).catch(() => {});
      try {
        const stat = await fs.stat(eventsFile);
        if (stat.size > 5 * 1024 * 1024) {
          const recent = (await fs.readFile(eventsFile, 'utf8')).split(String.fromCharCode(10)).filter(Boolean).slice(-5000);
          const tmp = eventsFile + '.tmp';
          await fs.writeFile(tmp, recent.join(String.fromCharCode(10)) + String.fromCharCode(10), { mode: 0o600 });
          await fs.chmod(tmp, 0o600);
          await fs.rename(tmp, eventsFile);
        }
      } catch (e) { if (e.code !== 'ENOENT') throw e; }
    });
  }
  async function summary() {
    await writeChain;
    const all = Object.values(users);
    const platforms = ['youtube', 'soundcloud', 'instagram'].reduce((o, p) => {
      o[p] = all.reduce((n, u) => n + (u.platforms?.[p] || 0), 0);
      return o;
    }, {});
    return {
      users: all.length,
      links: all.reduce((n, u) => n + (u.totalLinks || 0), 0),
      success: all.reduce((n, u) => n + (u.downloadsSucceeded || 0), 0),
      failed: all.reduce((n, u) => n + (u.downloadsFailed || 0), 0),
      platforms
    };
  }
  async function reset() {
    return queue(async () => {
      const all = Object.values(users);
      const previous = {
        users: all.length,
        links: all.reduce((n, u) => n + (u.totalLinks || 0), 0),
        success: all.reduce((n, u) => n + (u.downloadsSucceeded || 0), 0),
        failed: all.reduce((n, u) => n + (u.downloadsFailed || 0), 0)
      };
      try {
        previous.events = (await fs.readFile(eventsFile, 'utf8')).split(String.fromCharCode(10)).filter(Boolean).length;
      } catch (e) { if (e.code !== 'ENOENT') throw e; previous.events = 0; }
      users = {};
      await persistUsers();
      const tmp = eventsFile + '.tmp';
      await fs.writeFile(tmp, '', { mode: 0o600 });
      await fs.chmod(tmp, 0o600);
      await fs.rename(tmp, eventsFile);
      return previous;
    });
  }
  async function listUsers() {
    await writeChain;
    return Object.values(users).sort((a, b) => String(b.lastSeenAt).localeCompare(String(a.lastSeenAt)));
  }
  async function user(id) { await writeChain; return users[String(id)] || null; }
  async function exportText() {
    await writeChain;
    const rows = Object.values(users).sort((a, b) => String(a.firstSeenAt).localeCompare(String(b.firstSeenAt)));
    const lines = ['YIS Downloader - User & Activity Report', 'Generated: ' + new Date().toISOString(), 'Users: ' + rows.length, ''];
    let events = [];
    try { events = (await fs.readFile(eventsFile, 'utf8')).split(String.fromCharCode(10)).filter(Boolean).map(line => { try { return JSON.parse(line); } catch { return null; } }).filter(Boolean); } catch {}
    const eventsByUser = new Map();
    for (const event of events) { const list = eventsByUser.get(String(event.userId)) || []; list.push(event); eventsByUser.set(String(event.userId), list); }
    for (const u of rows) {
      lines.push([
        'Telegram ID: ' + u.id,
        'Name: ' + [u.firstName, u.lastName].filter(Boolean).join(' '),
        'Username: ' + (u.username ? '@' + u.username : '-'),
        'Bot started / first seen: ' + (u.startedAt || u.firstSeenAt),
        'Last active: ' + u.lastSeenAt,
        'Links: ' + u.totalLinks,
        'Successful downloads: ' + u.downloadsSucceeded,
        'Failed downloads: ' + u.downloadsFailed,
        'YouTube: ' + (u.platforms?.youtube || 0),
        'SoundCloud: ' + (u.platforms?.soundcloud || 0),
        'Instagram: ' + (u.platforms?.instagram || 0),
        '',
        'LINK / DOWNLOAD HISTORY:'
      ].join(String.fromCharCode(10)));
      const history = eventsByUser.get(String(u.id)) || [];
      if (!history.length) lines.push('No detailed activity recorded.');
      // Some older event writers recorded the submitted URL only on the LINK event.
      // Carry that URL forward to a matching success/failure event if its own URL is absent.
      const lastUrlByPlatform = new Map();
      for (const e of history) {
        if (e.type === 'link' && e.url && e.platform) lastUrlByPlatform.set(e.platform, e.url);
        const eventUrl = e.url || (e.platform ? lastUrlByPlatform.get(e.platform) : null) || null;
        const label = e.type === 'link' ? 'LINK SUBMITTED' : e.type === 'success' ? 'DOWNLOAD SUCCESS' : e.type === 'failure' ? 'DOWNLOAD FAILED' : e.type.toUpperCase();
        lines.push('[' + e.at + '] ' + label + ' | Platform: ' + (e.platform || '-') + ' | Status: ' + (e.status || '-') + (e.quality ? ' | Quality: ' + e.quality : ''));
        if (eventUrl) lines.push('🔗 Submitted link (open/copy): ' + eventUrl);
        else if (e.type === 'link' || e.type === 'success' || e.type === 'failure') lines.push('🔗 Submitted link: URL was not recorded for this historical event.');
        if (e.title) lines.push('Downloaded title: ' + e.title);
      }
      lines.push('---');
    }
    lines.push('', 'Total recorded events: ' + events.length);
    return lines.join(String.fromCharCode(10)) + String.fromCharCode(10);
  }
  return { init, record, summary, reset, listUsers, user, exportText };
}
module.exports = { createAnalytics };
