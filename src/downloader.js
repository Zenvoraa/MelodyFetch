const { spawn } = require('node:child_process');
const fs = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');

function run(command, args, timeoutMs = 180000) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
    let stdout = '', stderr = '';
    const timer = setTimeout(() => child.kill('SIGKILL'), timeoutMs);
    child.stdout.on('data', d => { stdout += d.toString(); });
    child.stderr.on('data', d => { stderr += d.toString(); });
    child.on('error', err => { clearTimeout(timer); reject(err); });
    child.on('close', code => {
      clearTimeout(timer);
      if (code === 0) resolve({ stdout, stderr });
      else reject(new Error(stderr.slice(-1800) || `Process exited with code ${code}`));
    });
  });
}

function assertSupportedUrl(raw) {
  let u;
  try { u = new URL(raw); } catch { throw new Error('Invalid URL'); }
  const host = u.hostname.toLowerCase().replace(/^www\./, '');
  if (!['youtube.com','m.youtube.com','youtu.be','music.youtube.com','soundcloud.com','m.soundcloud.com'].includes(host)) {
    throw new Error('Only YouTube and SoundCloud links are supported.');
  }
  return u.toString();
}

function formatFileSize(bytes) {
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function buildYouTubeArgs(url, quality, config, output) {
  const height = ({'240p':240,'360p':360,'480p':480,'720p':720,'1080p':1080})[quality] || 720;
  const args = [
    '--no-playlist',
    '--no-warnings',
    '--restrict-filenames',
    '--js-runtimes', 'node',
    '--remote-components', 'ejs:github',
    '--max-filesize', `${config.maxFileSizeMb}M`,
    '-f', `bestvideo[height<=${height}]+bestaudio/best[height<=${height}]/best`,
    '--merge-output-format', 'mp4',
    '--print', 'after_move:%(title)s',
    '-o', output
  ];
  if (config.youtubeCookiesPath) args.push('--cookies', config.youtubeCookiesPath);
  args.push(url);
  return args;
}

function getYouTubeErrorMessage(error, hasCookies) {
  const detail = String(error && error.message || error || '');
  if (/sign in to confirm.*not a bot|cookies? (?:are|is) no longer valid|please sign in|authentication required|login required|http error 401/i.test(detail)) {
    return 'کوکی YouTube توسط YouTube پذیرفته نشد یا منقضی شده است. مدیر سرور باید کوکی تازه‌ای از مرورگر خودش صادر و روی سرور جایگزین کند؛ سپس سرویس MelodyFetch را Restart کند. هیچ کوکی یا رمز عبوری را برای پشتیبانی ارسال نکنید.';
  }
  if (hasCookies && /could not find.*cookie|error reading.*cookie|failed to load.*cookie|cookie file/i.test(detail)) {
    return 'فایل کوکی YouTube در دسترس نیست یا ساختار آن مشکل دارد. مدیر سرور باید فایل cookies.txt را دوباره تنظیم کند و دسترسی فایل را بررسی کند.';
  }
  return detail.slice(-1200) || 'YouTube download failed.';
}

async function downloadYouTube(url, quality, config) {
  const safeUrl = assertSupportedUrl(url);
  const height = ({'240p':240,'360p':360,'480p':480,'720p':720,'1080p':1080})[quality] || 720;
  const dir = path.resolve(config.downloadDir);
  await fs.mkdir(dir, { recursive: true, mode: 0o700 });
  const id = crypto.randomUUID();
  const output = path.join(dir, `${id}.%(ext)s`);
  const args = buildYouTubeArgs(safeUrl, quality, config, output);

  // yt-dlp is used only for content the operator/user is authorized to download.
  // EJS is fetched from the official yt-dlp GitHub repository to solve YouTube JS challenges.
  if (config.youtubeCookiesPath) {
    try { await fs.access(config.youtubeCookiesPath); }
    catch { throw new Error('فایل کوکی YouTube پیدا نشد. مدیر سرور باید کوکی را دوباره تنظیم کند.'); }
  }

  let processResult;
  try {
    processResult = await run(config.ytdlpPath, args, 600000);
  } catch (error) {
    throw new Error(getYouTubeErrorMessage(error, Boolean(config.youtubeCookiesPath)));
  }

  const candidates = (await fs.readdir(dir)).filter(n => n.startsWith(id + '.') && !n.endsWith('.part'));
  if (!candidates.length) throw new Error('Download completed but no output file was found.');
  const file = path.join(dir, candidates[0]);
  const stat = await fs.stat(file);
  if (stat.size > config.maxFileSizeMb * 1024 * 1024) {
    await fs.rm(file, {force:true});
    throw new Error(`File exceeds Telegram limit (${config.maxFileSizeMb} MB).`);
  }
  const title = processResult.stdout.trim().split(/\r?\n/).filter(Boolean).at(-1) || path.basename(file, path.extname(file));
  const caption = `🎬 ${title.slice(0, 650)}\n📺 YouTube | کیفیت انتخاب‌شده: ${height}p\n📦 حجم فایل: ${formatFileSize(stat.size)}`;
  return { file, title, caption, cleanup: () => fs.rm(file,{force:true}) };
}

function buildSoundCloudArgs(url, config, output) {
  const safeUrl = assertSupportedUrl(url);
  const host = new URL(safeUrl).hostname.toLowerCase().replace(/^www\\./, '');
  if (!['soundcloud.com', 'm.soundcloud.com'].includes(host)) throw new Error('Please send a SoundCloud track URL.');
  return ['--no-playlist','--no-warnings','--restrict-filenames','--max-filesize',String(config.maxFileSizeMb)+'M','-f','bestaudio/best','--print','after_move:%(title)s','-o',output,safeUrl];
}

async function downloadSoundCloud(url, config) {
  const safeUrl = assertSupportedUrl(url);
  const dir = path.resolve(config.downloadDir);
  await fs.mkdir(dir, { recursive: true, mode: 0o700 });
  const id = crypto.randomUUID();
  const output = path.join(dir, id + '.%(ext)s');
  const args = buildSoundCloudArgs(safeUrl, config, output);
  let processResult;
  try {
    processResult = await run(config.ytdlpPath, args, 600000);
  } catch (error) {
    const detail = String(error && error.message || error || '');
    if (/private|not available|unavailable|404|403|login|sign in|geo.?restrict|not.*downloadable/i.test(detail)) {
      throw new Error('این ترک از طریق دسترسی عمومی قابل دریافت نیست؛ ممکن است خصوصی، حذف‌شده یا محدود به حساب/منطقه باشد. MelodyFetch محدودیت دسترسی را دور نمی‌زند.');
    }
    throw new Error('SoundCloud download failed: ' + detail.slice(-1000));
  }
  const candidates = (await fs.readdir(dir)).filter(n => n.startsWith(id + '.') && !n.endsWith('.part'));
  if (!candidates.length) throw new Error('SoundCloud download completed but no output file was found.');
  const file = path.join(dir, candidates[0]);
  const stat = await fs.stat(file);
  if (stat.size > config.maxFileSizeMb * 1024 * 1024) {
    await fs.rm(file, { force: true });
    throw new Error('File exceeds configured Telegram limit (' + config.maxFileSizeMb + ' MB).');
  }
  const title = processResult.stdout.trim().split(/\\r?\\n/).filter(Boolean).at(-1) || path.basename(file, path.extname(file));
  const caption = '🎵 ' + title.slice(0, 700) + '\\n☁️ SoundCloud\\n📦 حجم فایل: ' + formatFileSize(stat.size);
  return { file, title, caption, cleanup: () => fs.rm(file, { force: true }) };
}

module.exports = { downloadYouTube, downloadSoundCloud, assertSupportedUrl, buildYouTubeArgs, buildSoundCloudArgs, getYouTubeErrorMessage };
