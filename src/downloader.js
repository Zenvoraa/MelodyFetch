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
  if (!['youtube.com','m.youtube.com','youtu.be','music.youtube.com','soundcloud.com','m.soundcloud.com','instagram.com','m.instagram.com'].includes(host)) {
    throw new Error('Only YouTube, SoundCloud and Instagram links are supported.');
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
    '--extractor-args', 'youtube:player-client=mweb,web_safari',
    '--max-filesize', `${config.maxFileSizeMb}M`,
    '-f', `bestvideo[height<=${height}]+bestaudio/best[height<=${height}]/best`,
    '--merge-output-format', 'mp4',
    '--print', 'after_move:%(title)s',
    '-o', output
  ];
  if (config.youtubeUseCookies === true && config.youtubeCookiesPath) args.push('--cookies', config.youtubeCookiesPath);
  args.push(url);
  return args;
}

function isYouTubeAuthError(error) {
  const detail = String(error && error.message || error || '');
  return /sign in to confirm|not a bot|login_required|please sign in|authentication required|login required|http error 401|cookies? (?:are|is) no longer valid/i.test(detail);
}

function getYouTubeErrorMessage(error, hasCookies) {
  const detail = String(error && error.message || error || '');
  if (isYouTubeAuthError(detail)) {
    return 'YouTube درخواست دانلود را به دلیل محدودیت دسترسی، IP سرور یا نیاز به ورود رد کرده است. کوکی منقضی‌شده علت قطعی نیست و PO Token هم این محدودیت را همیشه برطرف نمی‌کند. بعداً دوباره امتحان کنید یا از شبکه/اتصال مجاز دیگری استفاده کنید.';
  }
  if (hasCookies && /could not find.*cookie|error reading.*cookie|failed to load.*cookie|cookie file/i.test(detail)) {
    return 'فایل کوکی اختیاری YouTube پیدا نشد یا قابل خواندن نیست؛ دانلود بدون کوکی هم امتحان شد اما موفق نبود.';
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

  // PO Tokens are provided automatically by the local bgutil provider when installed.
  // Cookies are disabled by default; if explicitly enabled and rejected, retry once without them.
  let processResult;
  try {
    processResult = await run(config.ytdlpPath, args, 600000);
  } catch (error) {
    if (config.youtubeUseCookies === true && config.youtubeCookiesPath && isYouTubeAuthError(error)) {
      const fallbackConfig = { ...config, youtubeUseCookies: false, youtubeCookiesPath: '' };
      try {
        processResult = await run(config.ytdlpPath, buildYouTubeArgs(safeUrl, quality, fallbackConfig, output), 600000);
      } catch (fallbackError) {
        throw new Error(getYouTubeErrorMessage(fallbackError, false));
      }
    } else {
      throw new Error(getYouTubeErrorMessage(error, false));
    }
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


async function downloadYouTubeAudio(url, config) {
  const safeUrl = assertSupportedUrl(url);
  const host = new URL(safeUrl).hostname.toLowerCase().replace(/^www\./, '');
  if (!['youtube.com','m.youtube.com','youtu.be','music.youtube.com'].includes(host)) throw new Error('Please send a YouTube URL.');
  const dir = path.resolve(config.downloadDir);
  await fs.mkdir(dir, { recursive: true, mode: 0o700 });
  const id = crypto.randomUUID();
  const output = path.join(dir, id + '.%(ext)s');
  const args = ['--no-playlist','--no-warnings','--restrict-filenames','--js-runtimes','node','--remote-components','ejs:github','--extractor-args','youtube:player-client=mweb,web_safari','-f','bestaudio/best','--print','after_move:%(title)s','-o',output];
  if (config.youtubeUseCookies === true && config.youtubeCookiesPath) args.push('--cookies',config.youtubeCookiesPath);
  args.push(safeUrl);

  let processResult;
  try {
    processResult = await run(config.ytdlpPath,args,600000);
  } catch (error) {
    throw new Error(getYouTubeErrorMessage(error,config.youtubeUseCookies === true));
  }

  const candidates = (await fs.readdir(dir)).filter(n => n.startsWith(id + '.') && !n.endsWith('.part'));
  if (!candidates.length) throw new Error('Audio download completed but no output file was found.');
  const sourceFile = path.join(dir,candidates[0]);
  const outputFile = path.join(dir,id + '.mp3');
  const maxBytes = config.maxFileSizeMb * 1024 * 1024;
  const targetBytes = Math.floor(maxBytes * 0.92);

  try {
    const probe = await run('ffprobe',['-v','error','-show_entries','format=duration','-of','default=noprint_wrappers=1:nokey=1',sourceFile],30000);
    const duration = Number(probe.stdout.trim());
    if (!Number.isFinite(duration) || duration <= 0) throw new Error('Could not determine audio duration.');

    // Choose the highest practical MP3 bitrate that should stay below Telegram's upload limit.
    const bitrate = Math.min(192, Math.floor((targetBytes * 8 / duration) / 1000));
    if (bitrate < 32) {
      throw new Error('This audio is too long to fit into Telegram’s file limit, even at the minimum supported MP3 bitrate.');
    }

    await run('ffmpeg',[
      '-hide_banner','-loglevel','error','-y','-i',sourceFile,
      '-map','0:a:0','-vn','-map_metadata','0',
      '-codec:a','libmp3lame','-b:a',String(bitrate)+'k',
      '-id3v2_version','3',outputFile
    ],600000);

    const stat = await fs.stat(outputFile);
    if (stat.size > maxBytes) {
      throw new Error("Compressed audio is still larger than Telegram's " + config.maxFileSizeMb + ' MB limit.');
    }

    await fs.rm(sourceFile,{force:true});
    const title = processResult.stdout.trim().split(/\r?\n/).filter(Boolean).at(-1) || path.basename(sourceFile,path.extname(sourceFile));
    const caption = '🎵 ' + title.slice(0,650) + '\n🎧 YouTube Audio | MP3 با کیفیت ' + bitrate + ' kbps\n📦 حجم فایل: ' + formatFileSize(stat.size);
    return {
      file: outputFile,
      title,
      caption,
      cleanup: async () => {
        await Promise.all([
          fs.rm(outputFile,{force:true}),
          fs.rm(sourceFile,{force:true})
        ]);
      }
    };
  } catch (error) {
    await Promise.all([
      fs.rm(sourceFile,{force:true}),
      fs.rm(outputFile,{force:true})
    ]);
    throw error;
  }
}

function buildSoundCloudArgs(url, config, output) {
  const safeUrl = assertSupportedUrl(url);
  const host = new URL(safeUrl).hostname.toLowerCase().replace(/^www\./, '');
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
  const title = processResult.stdout.trim().split(/\r?\n/).filter(Boolean).at(-1) || path.basename(file, path.extname(file));
  const caption = '🎵 ' + title.slice(0, 700) + '\n☁️ SoundCloud\n📦 حجم فایل: ' + formatFileSize(stat.size);
  return { file, title, caption, cleanup: () => fs.rm(file, { force: true }) };
}


function normalizeInstagramUrl(raw) {
  const safe = assertSupportedUrl(raw);
  const u = new URL(safe);
  const host = u.hostname.toLowerCase().replace(/^www\./, '');
  if (!['instagram.com','m.instagram.com'].includes(host)) throw new Error('Please send an Instagram URL.');
  u.search = '';
  u.hash = '';
  u.hostname = 'www.instagram.com';
  if (!u.pathname.endsWith('/')) u.pathname += '/';
  return u.toString();
}

function instagramUsernameFromUrl(raw) {
  const u = new URL(normalizeInstagramUrl(raw));
  const parts = u.pathname.split('/').filter(Boolean);
  if (parts.length === 1 && !['p','reel','reels','tv','stories','explore','accounts','about','developer'].includes(parts[0].toLowerCase())) return parts[0];
  const story = u.pathname.match(/^\/stories\/([A-Za-z0-9._]+)/i);
  return story ? story[1] : null;
}

function isInstagramProfileUrl(raw) {
  return Boolean(instagramUsernameFromUrl(raw)) && !/^\/stories\//i.test(new URL(normalizeInstagramUrl(raw)).pathname);
}

async function runInstagramEngine(args, config, timeout = 180000) {
  const python = config.pythonPath || process.env.PYTHON_PATH || (process.platform === 'win32' ? 'python' : 'python3');
  const script = path.resolve(__dirname, '../scripts/instagram_engine.py');
  const result = await run(python, [script, ...args], timeout);
  const line = result.stdout.trim().split(/\r?\n/).filter(Boolean).at(-1);
  if (!line) throw new Error('Instagram engine returned no metadata.');
  return JSON.parse(line);
}

async function importInstagramCookies(cookieFile, config) {
  return runInstagramEngine(['import-cookies','--cookiefile',cookieFile,'--session',config.instagramSessionPath],config,120000);
}

async function getInstagramProfile(url, config) {
  const safeUrl = normalizeInstagramUrl(url);
  if (!isInstagramProfileUrl(safeUrl)) throw new Error('Please send a direct Instagram profile URL.');
  const username = instagramUsernameFromUrl(safeUrl);
  const args = ['profile', '--profile', username];
  if (config.instagramSessionPath) args.push('--session', config.instagramSessionPath);
  if (config.instagramSessionUsername) args.push('--username', config.instagramSessionUsername);
  let data;
  try {
    data = await runInstagramEngine(args, config, 120000);
  } catch (error) {
    const detail = String(error.message || error);
    if (/login|session|checkpoint|challenge|401|403|429|private/i.test(detail)) {
      throw new Error('اطلاعات پروفایل از اینستاگرام در دسترس نیست. ممکن است نیاز به Session معتبر حساب خودت باشد یا اینستاگرام درخواست را محدود کرده باشد.');
    }
    throw new Error('استخراج اطلاعات پروفایل ناموفق بود: ' + detail.slice(-700));
  }
  return {
    username: data.username || username,
    name: data.name || '',
    description: data.biography || '',
    thumbnail: data.profile_pic_url || null,
    followers: data.followers ?? null,
    following: data.following ?? null,
    posts: data.posts ?? null,
    isPrivate: data.is_private === true,
    isVerified: data.is_verified === true
  };
}

async function listFilesRecursive(directory) {
  const found = [];
  for (const entry of await fs.readdir(directory,{withFileTypes:true})) {
    const full = path.join(directory,entry.name);
    if (entry.isDirectory()) found.push(...await listFilesRecursive(full));
    else if (entry.isFile()) found.push(full);
  }
  return found;
}

async function downloadInstagram(url, config) {
  const safeUrl = normalizeInstagramUrl(url);
  if (isInstagramProfileUrl(safeUrl)) throw new Error('این لینک پروفایل است؛ اطلاعات پروفایل نمایش داده می‌شود. برای دانلود، لینک Reel، Post یا Story را بفرست.');
  const dir = path.resolve(config.downloadDir);
  await fs.mkdir(dir, { recursive: true, mode: 0o700 });
  const id = crypto.randomUUID();
  const workDir = path.join(dir, 'instagram-' + id);
  await fs.mkdir(workDir, { recursive: true, mode: 0o700 });
  const args = ['download', '--url', safeUrl, '--output', workDir];
  if (config.instagramSessionPath) args.push('--session', config.instagramSessionPath);
  if (config.instagramSessionUsername) args.push('--username', config.instagramSessionUsername);

  let files = [];
  let engine = 'Instaloader';
  try {
    const data = await runInstagramEngine(args, config, 600000);
    files = Array.isArray(data.files) ? data.files : [];
  } catch (instaloaderError) {
    // Public media fallback engines. They do not bypass login, privacy, DRM or other access controls.
    const fallbacks = [
      async () => {
        engine = 'gallery-dl';
        await run(config.galleryDlPath || 'gallery-dl', ['--no-mtime', '-D', workDir, safeUrl], 600000);
      },
      async () => {
        engine = 'yt-dlp';
        await run(config.ytdlpPath, ['--no-playlist','--no-warnings','--restrict-filenames','--max-filesize',String(config.maxFileSizeMb)+'M','-f','best','-o',path.join(workDir,'%(id)s.%(ext)s'),safeUrl], 600000);
      }
    ];
    let lastError = instaloaderError;
    for (const fallback of fallbacks) {
      try { await fallback(); break; } catch (error) { lastError = error; }
    }
    if (lastError !== instaloaderError || engine !== 'Instaloader') {
      files = await listFilesRecursive(workDir);
    } else {
      await fs.rm(workDir,{recursive:true,force:true});
      throw new Error('Instagram download failed with Instaloader and public fallbacks. The content may require a valid session or be restricted. Details: ' + String(lastError.message || lastError).slice(-700));
    }
  }
  files = [...new Set(files.map(file => path.resolve(file)))].filter(file => file.startsWith(workDir + path.sep));
  const valid = [];
  for (const file of files) {
    try {
      const stat = await fs.stat(file);
      if (stat.isFile() && stat.size > 0) valid.push({file,size:stat.size});
    } catch {}
  }
  if (!valid.length) {
    await fs.rm(workDir,{recursive:true,force:true});
    throw new Error('Instagram did not return any media files. The post may be restricted or unavailable.');
  }
  const maxBytes = config.maxFileSizeMb * 1024 * 1024;
  const tooLarge = valid.find(item => item.size > maxBytes);
  if (tooLarge) {
    await fs.rm(workDir,{recursive:true,force:true});
    throw new Error('An Instagram media file exceeds the Telegram limit (' + config.maxFileSizeMb + ' MB).');
  }
  const title = 'Instagram media';
  const caption = '📸 Instagram | ' + engine + ' | ' + valid.length + ' فایل\n📦 مجموع حجم: ' + formatFileSize(valid.reduce((sum,item)=>sum+item.size,0));
  return {
    files: valid.map(item=>item.file), file: valid[0].file, title, caption,
    cleanup: () => fs.rm(workDir,{recursive:true,force:true})
  };
}

module.exports = { downloadYouTube, downloadYouTubeAudio, downloadSoundCloud, downloadInstagram, getInstagramProfile, importInstagramCookies, isInstagramProfileUrl, normalizeInstagramUrl, assertSupportedUrl, buildYouTubeArgs, buildSoundCloudArgs, getYouTubeErrorMessage, isYouTubeAuthError };
