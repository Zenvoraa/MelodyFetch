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
  if (!['youtube.com','m.youtube.com','youtu.be','music.youtube.com','soundcloud.com','m.soundcloud.com','on.soundcloud.com','instagram.com','m.instagram.com'].includes(host)) {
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
    '--extractor-args', 'youtube:formats=duplicate',
    '--max-filesize', `${config.maxDownloadSizeMb || 2048}M`,
    '-f', `bv*[height<=${height}]+ba/b[height<=${height}]`,
    '--format-sort', `height:${height},fps,vcodec`,
    '--merge-output-format', 'mp4',
    '--print', 'after_move:%(title)s',
    '-o', output
  ];
  const cookieMode = config.youtubeCookieMode || 'manual';
  if ((cookieMode === 'chrome' || cookieMode === 'auto') && config.youtubeChromeProfilePath) {
    args.push('--cookies-from-browser', `chrome:${config.youtubeChromeProfilePath}`);
  } else if (config.youtubeUseCookies === true && config.youtubeCookiesPath) {
    args.push('--cookies', config.youtubeCookiesPath);
  }
  args.push(url);
  return args;
}

async function runYouTubeYtDlp(config, args, timeoutMs = 600000) {
  const mode = config.youtubeCookieMode || 'manual';
  if (process.platform === 'linux' && ['chrome', 'auto'].includes(mode) && config.youtubeChromeRunnerPath) {
    return run(config.sudoPath || 'sudo', ['-n', config.youtubeChromeRunnerPath, ...args], timeoutMs);
  }
  return run(config.ytdlpPath, args, timeoutMs);
}

function isYouTubeAuthError(error) {
  const detail = String(error && error.message || error || '');
  return /sign in to confirm|not a bot|login_required|please sign in|authentication required|login required|http error 401|cookies? (?:are|is) no longer valid/i.test(detail);
}

function getYouTubeErrorMessage(error, hasCookies) {
  const detail = String(error && error.message || error || '');
  if (isYouTubeAuthError(detail)) {
    const safeDetail = detail.replace(/\\x1b\\[[0-9;]*m/g, '').slice(-900);
    return 'YouTube درخواست را به دلیل احراز هویت یا محدودیت دسترسی رد کرده است. جزئیات واقعی yt-dlp: ' + safeDetail;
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
  // Keep the original yt-dlp error: retrying without cookies can hide the real cause.
  let processResult;
  try {
    processResult = await runYouTubeYtDlp(config, args, 600000);
  } catch (error) {
    if ((config.youtubeCookieMode || 'manual') === 'auto' && config.youtubeUseCookies === true && config.youtubeCookiesPath) {
      const fallbackConfig = { ...config, youtubeCookieMode: 'manual' };
      try {
        processResult = await run(config.ytdlpPath, buildYouTubeArgs(safeUrl, quality, fallbackConfig, output), 600000);
      } catch {
        throw new Error(getYouTubeErrorMessage(error, true));
      }
    } else {
      throw new Error(getYouTubeErrorMessage(error, config.youtubeUseCookies === true || ['chrome','auto'].includes(config.youtubeCookieMode)));
    }
  }

  const candidates = (await fs.readdir(dir)).filter(n => n.startsWith(id + '.') && !n.endsWith('.part'));
  if (!candidates.length) throw new Error('Download completed but no output file was found.');
  const file = path.join(dir, candidates[0]);
  const stat = await fs.stat(file);
  if (stat.size > (config.maxDownloadSizeMb || 2048) * 1024 * 1024) {
    await fs.rm(file, {force:true});
    throw new Error(`Video exceeds the configured VPS download limit (${config.maxDownloadSizeMb || 2048} MB).`);
  }
  let actualHeight;
  try {
    const probe = await run(config.ffprobePath || 'ffprobe', [
      '-v', 'error', '-select_streams', 'v:0',
      '-show_entries', 'stream=height,width', '-of', 'json', file
    ], 30000);
    const probeData = JSON.parse(probe.stdout || '{}');
    const videoStream = (probeData.streams || []).find(stream => Number(stream.height) > 0);
    if (!videoStream) throw new Error('No video stream found in downloaded file.');
    actualHeight = Number(videoStream.height);
    if (actualHeight > height) throw new Error(`Downloaded video is ${actualHeight}p, above the requested ${height}p limit.`);
  } catch (error) {
    await fs.rm(file, { force: true });
    throw new Error('اعتبارسنجی کیفیت ویدیوی دانلودشده با FFprobe ناموفق بود: ' + String(error.message || error).slice(0, 500));
  }
  const title = processResult.stdout.trim().split(/\r?\n/).filter(Boolean).at(-1) || path.basename(file, path.extname(file));
  const qualityLabel = actualHeight + 'p' + (actualHeight < height ? ' (بالاترین کیفیت موجود)' : '');
  const caption = `🎬 ${title.slice(0, 650)}\n📺 YouTube | کیفیت واقعی: ${qualityLabel}\n📦 حجم فایل: ${formatFileSize(stat.size)}`;
  return { file, title, actualHeight, qualityLabel, caption, cleanup: () => fs.rm(file,{force:true}) };
}


async function downloadYouTubeAudio(url, config) {
  const safeUrl = assertSupportedUrl(url);
  const host = new URL(safeUrl).hostname.toLowerCase().replace(/^www\./, '');
  if (!['youtube.com','m.youtube.com','youtu.be','music.youtube.com'].includes(host)) throw new Error('Please send a YouTube URL.');
  const dir = path.resolve(config.downloadDir);
  await fs.mkdir(dir, { recursive: true, mode: 0o700 });
  const id = crypto.randomUUID();
  const output = path.join(dir, id + '.%(ext)s');
  const args = ['--no-playlist','--no-warnings','--restrict-filenames','--js-runtimes','node','--remote-components','ejs:github','-f','bestaudio/best','--print','after_move:%(title)s','-o',output];
  const cookieMode = config.youtubeCookieMode || 'manual';
  if ((cookieMode === 'chrome' || cookieMode === 'auto') && config.youtubeChromeProfilePath) args.push('--cookies-from-browser', `chrome:${config.youtubeChromeProfilePath}`);
  else if (config.youtubeUseCookies === true && config.youtubeCookiesPath) args.push('--cookies',config.youtubeCookiesPath);
  args.push(safeUrl);

  let processResult;
  try {
    processResult = await runYouTubeYtDlp(config,args,600000);
  } catch (error) {
    if ((config.youtubeCookieMode || 'manual') === 'auto' && config.youtubeUseCookies === true && config.youtubeCookiesPath) {
      const fallbackArgs = ['--no-playlist','--no-warnings','--restrict-filenames','--js-runtimes','node','--remote-components','ejs:github','-f','bestaudio/best','--print','after_move:%(title)s','-o',output,'--cookies',config.youtubeCookiesPath,safeUrl];
      try { processResult = await run(config.ytdlpPath,fallbackArgs,600000); }
      catch { throw new Error(getYouTubeErrorMessage(error,true)); }
    } else {
      throw new Error(getYouTubeErrorMessage(error,config.youtubeUseCookies === true || ['chrome','auto'].includes(config.youtubeCookieMode)));
    }
  }

  const candidates = (await fs.readdir(dir)).filter(n => n.startsWith(id + '.') && !n.endsWith('.part'));
  if (!candidates.length) throw new Error('Audio download completed but no output file was found.');
  const sourceFile = path.join(dir,candidates[0]);
  const outputFile = path.join(dir,id + '.mp3');
  const maxBytes = (config.maxDownloadSizeMb || config.maxFileSizeMb || 1900) * 1024 * 1024;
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
  if (!['soundcloud.com', 'm.soundcloud.com', 'on.soundcloud.com'].includes(host)) throw new Error('Please send a SoundCloud track URL.');
  return ['--no-playlist','--no-warnings','--restrict-filenames','--max-filesize',String(config.maxDownloadSizeMb || config.maxFileSizeMb || 1900)+'M','-f','bestaudio/best','--print','after_move:%(title)s','-o',output,safeUrl];
}

async function downloadSoundCloud(url, config, bitrate = 320) {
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
  const sourceFile = path.join(dir, candidates[0]);
  const selectedBitrate = Number(bitrate) === 128 ? 128 : 320;
  const file = path.join(dir, id + '-' + selectedBitrate + 'kbps.mp3');
  try {
    await run(config.ffmpegPath || 'ffmpeg', ['-y','-i',sourceFile,'-vn','-codec:a','libmp3lame','-b:a',selectedBitrate + 'k','-map_metadata','0',file], 600000);
  } catch (error) {
    await fs.rm(sourceFile,{force:true});
    await fs.rm(file,{force:true});
    throw new Error('تبدیل فایل SoundCloud به MP3 با کیفیت انتخابی انجام نشد: ' + String(error.message || error).slice(-700));
  }
  await fs.rm(sourceFile,{force:true});
  const stat = await fs.stat(file);
  if (stat.size > (config.maxDownloadSizeMb || config.maxFileSizeMb || 1900) * 1024 * 1024) {
    await fs.rm(file, { force: true });
    throw new Error('File exceeds configured Telegram Local Bot API limit (' + (config.maxDownloadSizeMb || config.maxFileSizeMb || 1900) + ' MB).');
  }
  const title = processResult.stdout.trim().split(/\r?\n/).filter(Boolean).at(-1) || path.basename(sourceFile, path.extname(sourceFile));
  const caption = '🎵 ' + title.slice(0, 700) + '\n☁️ SoundCloud | MP3 ' + selectedBitrate + ' kbps\n📦 حجم فایل: ' + formatFileSize(stat.size);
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

function instagramPathType(raw) {
  const u = new URL(normalizeInstagramUrl(raw));
  const parts = u.pathname.split('/').filter(Boolean);
  if (parts.length === 1 && !['p','reel','reels','tv','stories','explore','accounts','direct'].includes(parts[0].toLowerCase())) return 'profile';
  if (parts[0] === 'stories') return parts[1] === 'highlights' ? 'highlight' : 'story';
  if (['p','reel','reels','tv'].includes((parts[0] || '').toLowerCase())) return 'post';
  throw new Error('این نوع لینک Instagram پشتیبانی نمی‌شود. لینک پروفایل، پست، Reel یا Story را ارسال کن.');
}

function isInstagramProfileUrl(raw) {
  try { return instagramPathType(raw) === 'profile'; } catch { return false; }
}

function buildGalleryDlArgs(url, config, outputDir) {
  const safeUrl = normalizeInstagramUrl(url);
  const args = ['--directory', outputDir, '--no-mtime', '--write-metadata', safeUrl];
  if (config.instagramCookiesPath) args.unshift('--cookies', config.instagramCookiesPath);
  return args;
}

async function listInstagramMedia(dir, id, config) {
  const allowed = new Set(['.jpg','.jpeg','.png','.webp','.mp4','.m4v','.mov']);
  const files = [];
  async function walk(current) {
    for (const entry of await fs.readdir(current, { withFileTypes: true })) {
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) { await walk(full); continue; }
      if (!entry.isFile() || (id && !entry.name.startsWith(id)) || !allowed.has(path.extname(entry.name).toLowerCase())) continue;
      const stat = await fs.stat(full);
      if (stat.size > (config.maxDownloadSizeMb || config.maxFileSizeMb || 1900) * 1024 * 1024) { await fs.rm(full, { force: true }); continue; }
      files.push(full);
    }
  }
  await walk(dir);
  // Keep carousel order (1, 2, ... 10) instead of lexicographic order (1, 10, 2).
  return files.sort((a, b) => path.basename(a).localeCompare(path.basename(b), undefined, { numeric: true, sensitivity: 'base' }));
}

function extractInstagramCaption(metadata) {
  if (!metadata || typeof metadata !== 'object') return '';
  const direct = [
    metadata.description,
    typeof metadata.caption === 'string' ? metadata.caption : metadata.caption && metadata.caption.text,
    metadata.text,
    metadata.edge_media_to_caption && metadata.edge_media_to_caption.edges &&
      metadata.edge_media_to_caption.edges[0] && metadata.edge_media_to_caption.edges[0].node &&
      metadata.edge_media_to_caption.edges[0].node.text,
    metadata.graphql && metadata.graphql.shortcode_media &&
      metadata.graphql.shortcode_media.edge_media_to_caption &&
      metadata.graphql.shortcode_media.edge_media_to_caption.edges &&
      metadata.graphql.shortcode_media.edge_media_to_caption.edges[0] &&
      metadata.graphql.shortcode_media.edge_media_to_caption.edges[0].node &&
      metadata.graphql.shortcode_media.edge_media_to_caption.edges[0].node.text
  ];
  for (const value of direct) {
    if (typeof value === 'string' && value.trim()) return value.trim();
  }
  return '';
}

async function readInstagramCaption(dir) {
  const metadataFiles = [];
  async function walk(current) {
    for (const entry of await fs.readdir(current, { withFileTypes: true })) {
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) await walk(full);
      else if (entry.isFile() && /\.json$/i.test(entry.name)) metadataFiles.push(full);
    }
  }
  await walk(dir);
  metadataFiles.sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' }));
  for (const file of metadataFiles) {
    try {
      const stat = await fs.stat(file);
      if (stat.size > 2 * 1024 * 1024) continue;
      const metadata = JSON.parse(await fs.readFile(file, 'utf8'));
      const caption = extractInstagramCaption(metadata);
      if (caption) return caption;
    } catch { /* Ignore malformed or unrelated metadata sidecars. */ }
  }
  return '';
}

async function getInstagramProfile(url, config) {
  const safeUrl = normalizeInstagramUrl(url);
  if (instagramPathType(safeUrl) !== 'profile') throw new Error('Please send an Instagram profile URL.');
  const username = new URL(safeUrl).pathname.split('/').filter(Boolean)[0];
  const args = [config.instagramHelperPath, 'profile', '--url', safeUrl, '--output', config.downloadDir];
  if (config.instagramCookiesPath && await fs.access(config.instagramCookiesPath).then(()=>true).catch(()=>false)) args.push('--cookies', config.instagramCookiesPath);
  try {
    const result = await run(config.pythonPath || 'python3', args, 120000);
    return JSON.parse(result.stdout.trim().split(/\r?\n/).at(-1));
  } catch (error) {
    // yt-dlp is retained as a best-effort public metadata fallback, not the sole Instagram engine.
    try {
      const result = await run(config.ytdlpPath, ['--no-warnings','--dump-single-json','--skip-download',safeUrl], 90000);
      const data = JSON.parse(result.stdout.trim().split(/\r?\n/).at(-1));
      return {
        username: data.uploader_id || data.id || username,
        name: data.uploader || data.channel || data.title || '',
        description: data.description || '',
        thumbnail: data.thumbnail || null,
        followers: data.followers || data.follower_count || null,
        posts: data.playlist_count || data.n_entries || null
      };
    } catch {
      throw new Error('اطلاعات پروفایل از Instagram دریافت نشد. ممکن است Instagram ورود را الزامی کرده یا موقتاً درخواست‌ها را محدود کرده باشد. کوکی معتبر حسابی که به آن دسترسی دارید را از پنل ادمین ثبت کنید و دوباره تلاش کنید. جزئیات: ' + String(error.message || error).slice(-350));
    }
  }
}

function buildInstagramYtDlpArgs(url, config, output) {
  const safeUrl = normalizeInstagramUrl(url);
  const args = [
    '--yes-playlist',
    '--no-warnings',
    '--restrict-filenames',
    '--ignore-errors',
    '--write-info-json',
    '--max-filesize', String(config.maxFileSizeMb || config.maxDownloadSizeMb || 1900) + 'M',
    '-f', 'best/bestvideo+bestaudio',
    '-o', output,
    safeUrl
  ];
  if (config.instagramCookiesPath) args.splice(args.length - 1, 0, '--cookies', config.instagramCookiesPath);
  return args;
}

async function downloadInstagram(url, config) {
  const safeUrl = normalizeInstagramUrl(url);
  const type = instagramPathType(safeUrl);
  if (type === 'profile') throw new Error('این لینک پروفایل است؛ برای مشاهده اطلاعات از خود لینک پروفایل استفاده کن و برای رسانه لینک پست، Reel یا Story را بفرست.');
  const dir = path.resolve(config.downloadDir);
  await fs.mkdir(dir, { recursive: true, mode: 0o700 });
  const id = crypto.randomUUID();
  const targetDir = path.join(dir, 'instagram-' + id);
  await fs.mkdir(targetDir, { recursive: true, mode: 0o700 });

  const hasCookies = Boolean(config.instagramCookiesPath && await fs.access(config.instagramCookiesPath).then(() => true).catch(() => false));
  const engineConfig = { ...config, instagramCookiesPath: hasCookies ? config.instagramCookiesPath : null };
  const errors = [];
  let files = [];

  // gallery-dl is attempted first because its Instagram extractor handles carousel/sidecar entries.
  try {
    await run(config.galleryDlPath || 'gallery-dl', buildGalleryDlArgs(safeUrl, engineConfig, targetDir), 600000);
    files = await listInstagramMedia(targetDir, '', config);
  } catch (error) {
    errors.push('gallery-dl: ' + error.message.slice(-500));
  }

  // yt-dlp can expose carousel entries as a playlist; use a numbered output template.
  if (!files.length) {
    await fs.rm(targetDir, { recursive: true, force: true });
    await fs.mkdir(targetDir, { recursive: true, mode: 0o700 });
    const output = path.join(targetDir, '%(playlist_index)03d-%(id)s.%(ext)s');
    try {
      await run(config.ytdlpPath, buildInstagramYtDlpArgs(safeUrl, engineConfig, output), 600000);
      files = await listInstagramMedia(targetDir, '', config);
    } catch (error) {
      errors.push('yt-dlp: ' + error.message.slice(-500));
    }
  }

  // Instaloader remains a final fallback; some versions fail on carousel nodes with empty media URLs.
  if (!files.length) {
    await fs.rm(targetDir, { recursive: true, force: true });
    await fs.mkdir(targetDir, { recursive: true, mode: 0o700 });
    const helperArgs = [config.instagramHelperPath, 'download', '--url', safeUrl, '--output', targetDir];
    if (engineConfig.instagramCookiesPath) helperArgs.push('--cookies', engineConfig.instagramCookiesPath);
    try {
      await run(config.pythonPath || 'python3', helperArgs, 600000);
      files = await listInstagramMedia(targetDir, '', config);
    } catch (error) {
      errors.push('Instaloader: ' + error.message.slice(-500));
    }
  }

  if (!files.length) {
    await fs.rm(targetDir, { recursive: true, force: true });
    const cookieHint = hasCookies
      ? 'Session ثبت‌شده ممکن است منقضی یا فاقد دسترسی به این پست باشد؛ از حسابی استفاده کن که مجاز به دیدن پست است.'
      : 'فایل Session اینستاگرام روی سرور ثبت نشده است. در ربات دستور /instagram_cookies را بزن و از پنل مدیریت، فایل Netscape cookies.txt حساب مجاز را بارگذاری کن.';
    throw new Error('دانلود پست Instagram با موتورهای gallery-dl، yt-dlp و Instaloader موفق نشد. ' + cookieHint + ' جزئیات: ' + errors.join(' | ').slice(-1000));
  }

  const postCaption = await readInstagramCaption(targetDir);
  const totalBytes = (await Promise.all(files.map(file => fs.stat(file)))).reduce((sum, stat) => sum + stat.size, 0);
  const title = type === 'story' || type === 'highlight' ? 'Instagram Story' : 'Instagram carousel/post';
  const caption = '📸 ' + title + '\nInstagram | ' + files.length + ' فایل\n📦 حجم مجموع: ' + formatFileSize(totalBytes);
  return {
    files, file: files[0], title, caption, postCaption,
    cleanup: () => fs.rm(targetDir, { recursive: true, force: true })
  };
}

module.exports = { downloadYouTube, downloadYouTubeAudio, downloadSoundCloud, downloadInstagram, getInstagramProfile, isInstagramProfileUrl, normalizeInstagramUrl, instagramPathType, buildGalleryDlArgs, buildInstagramYtDlpArgs, extractInstagramCaption, readInstagramCaption, assertSupportedUrl, buildYouTubeArgs, buildSoundCloudArgs, getYouTubeErrorMessage, isYouTubeAuthError };
