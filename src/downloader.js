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
  const processResult = await run(config.ytdlpPath, args, 600000);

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

async function downloadSoundCloud(url, config) {
  const safeUrl = assertSupportedUrl(url);
  if (!config.soundcloudClientId) throw new Error('SoundCloud API Client ID is not configured. Ask the server administrator to set SOUNDCLOUD_CLIENT_ID.');
  const endpoint = new URL('https://api-v2.soundcloud.com/resolve');
  endpoint.searchParams.set('url', safeUrl);
  endpoint.searchParams.set('client_id', config.soundcloudClientId);
  const response = await fetch(endpoint, {headers:{'accept':'application/json'}, signal:AbortSignal.timeout(20000)});
  if (!response.ok) throw new Error(`SoundCloud API error: HTTP ${response.status}`);
  const track = await response.json();
  if (!track || track.kind !== 'track') throw new Error('The SoundCloud URL did not resolve to a track.');
  if (!track.downloadable || !track.download_url) {
    throw new Error('This track is not marked downloadable by its creator/API. MelodyFetch will not extract or bypass its stream.');
  }
  const downloadUrl = new URL(track.download_url);
  downloadUrl.searchParams.set('client_id', config.soundcloudClientId);
  const media = await fetch(downloadUrl, {redirect:'follow', signal:AbortSignal.timeout(120000)});
  if (!media.ok || !media.body) throw new Error(`SoundCloud download failed: HTTP ${media.status}`);
  const dir = path.resolve(config.downloadDir);
  await fs.mkdir(dir,{recursive:true,mode:'0o700'});
  const file = path.join(dir, `${crypto.randomUUID()}.mp3`);
  const buffer = Buffer.from(await media.arrayBuffer());
  if (buffer.length > config.maxFileSizeMb * 1024 * 1024) throw new Error(`File exceeds configured limit (${config.maxFileSizeMb} MB).`);
  await fs.writeFile(file,buffer,{mode:0o600});
  const title = track.title || 'SoundCloud track';
  const caption = `🎵 ${title.slice(0, 700)}\n☁️ SoundCloud\n📦 حجم فایل: ${formatFileSize(buffer.length)}`;
  return {file,title,caption,cleanup:()=>fs.rm(file,{force:true})};
}

module.exports = { downloadYouTube, downloadSoundCloud, assertSupportedUrl, buildYouTubeArgs };
