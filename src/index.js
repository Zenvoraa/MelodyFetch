require('dotenv').config();
const { Telegraf, Markup } = require('telegraf');
const fs = require('node:fs/promises');
const fsSync = require('node:fs');
const path = require('node:path');
const { downloadYouTube, downloadYouTubeAudio, downloadSoundCloud, downloadInstagram, getInstagramProfile, isInstagramProfileUrl, assertSupportedUrl } = require('./downloader');
const { createAnalytics } = require('./analytics');
const { createProviderStore } = require('./provider-store');
const { createAdminAccess } = require('./admin-access');
const { validateYoutubeCookieText, validateInstagramCookieText } = require('./cookie-utils');

const token = process.env.BOT_TOKEN;
if (!token) { console.error('BOT_TOKEN is missing.'); process.exit(1); }
const appDir = path.resolve(__dirname, '..');
const dataDir = path.join(appDir, 'data');
const settingsFile = path.join(dataDir, 'settings.json');
const analytics = createAnalytics(dataDir);
const providerStore = createProviderStore(dataDir);
const providerKeyPending = new Map();
const config = {
  downloadDir: path.resolve(process.env.DOWNLOAD_DIR || './downloads'),
  ytdlpPath: process.env.YTDLP_PATH || path.resolve(process.platform === 'win32' ? '.venv/Scripts/yt-dlp.exe' : '.venv/bin/yt-dlp'),
  youtubeCookiesPath: path.join(dataDir, 'youtube-cookies.txt'),
  youtubeChromeProfilePath: process.env.YOUTUBE_CHROME_PROFILE_PATH || path.join(dataDir, 'chrome-profile'),
  youtubeChromeRunnerPath: process.env.YOUTUBE_CHROME_RUNNER_PATH || '/usr/local/sbin/melodyfetch-ytdlp-chrome',
  youtubeCookieMode: ['manual', 'chrome', 'auto'].includes(process.env.YOUTUBE_COOKIE_MODE) ? process.env.YOUTUBE_COOKIE_MODE : 'manual',
  instagramCookiesPath: path.join(dataDir, 'instagram-cookies.txt'),
  instagramHelperPath: path.join(appDir, 'scripts', 'instagram.py'),
  pythonPath: path.resolve(process.platform === 'win32' ? '.venv/Scripts/python.exe' : '.venv/bin/python'),
  galleryDlPath: path.resolve(process.platform === 'win32' ? '.venv/Scripts/gallery-dl.exe' : '.venv/bin/gallery-dl'),
  youtubeUseCookies: false,
  maxFileSizeMb: Math.max(5, Math.min(1900, Number(process.env.MAX_DOWNLOAD_SIZE_MB || process.env.MAX_YOUTUBE_DOWNLOAD_MB || 1900))),
  maxDownloadSizeMb: Math.max(5, Math.min(1900, Number(process.env.MAX_DOWNLOAD_SIZE_MB || process.env.MAX_YOUTUBE_DOWNLOAD_MB || 1900)))
};
const adminAccess = createAdminAccess(dataDir, process.env.ADMIN_CHAT_IDS || '');
const bot = new Telegraf(token, { telegram: { apiRoot: process.env.TELEGRAM_API_ROOT || 'http://127.0.0.1:8081' } });
const pendingSelections = new Map();
const crypto = require('node:crypto');
const jobQueue = [];
const requestWindows = new Map();
const requestCooldowns = new Map();
const REQUEST_WINDOW_MS = 60 * 1000;
const REQUEST_LIMIT = 5;
const REQUEST_COOLDOWN_MS = 60 * 1000;
const MIN_REQUEST_GAP_MS = 1 * 1000;
let activeDownloadJobs = 0;
const pendingCookieUpload = new Set();
const pendingCookieTextParts = new Map();
const pendingInstagramCookieUpload = new Set();
const pendingInstagramCookieTextParts = new Map();
const pendingCookieTextTimers = new Map();
const pendingInstagramCookieTextTimers = new Map();
const maxConcurrentJobs = Math.max(1, Math.min(5, Number(process.env.MAX_CONCURRENT_JOBS || 3)));
const maxQueuedJobs = Math.max(1, Math.min(100, Number(process.env.MAX_QUEUED_JOBS || 50)));
const lang = new Map();
let settings = { forceJoinEnabled: false, channels: [], youtubeCookiesEnabled: false, youtubeCookiesUpdatedAt: null, youtubeCookieMode: config.youtubeCookieMode };
let settingsWrite = Promise.resolve();

async function saveSettings() {
  settingsWrite = settingsWrite.then(async () => {
    await fs.mkdir(dataDir, { recursive: true, mode: 0o700 });
    const temp = settingsFile + '.tmp';
    await fs.writeFile(temp, JSON.stringify(settings, null, 2) + '\n', { mode: 0o600 });
    await fs.rename(temp, settingsFile);
  });
  return settingsWrite;
}
async function loadSettings() {
  await fs.mkdir(dataDir, { recursive: true, mode: 0o700 });
  try {
    const saved = JSON.parse(await fs.readFile(settingsFile, 'utf8'));
    settings = { forceJoinEnabled: saved.forceJoinEnabled === true, channels: Array.isArray(saved.channels) ? saved.channels : [], youtubeCookiesEnabled: saved.youtubeCookiesEnabled === true, youtubeCookiesUpdatedAt: typeof saved.youtubeCookiesUpdatedAt === 'string' ? saved.youtubeCookiesUpdatedAt : null, youtubeCookieMode: ['manual','chrome','auto'].includes(saved.youtubeCookieMode) ? saved.youtubeCookieMode : config.youtubeCookieMode };
  } catch (e) {
    if (e.code !== 'ENOENT') console.error('Settings read error:', e.message);
    await saveSettings();
  }
}
const isAdmin = ctx => adminAccess.isAdmin(ctx.chat && ctx.chat.id) || adminAccess.isAdmin(ctx.from && ctx.from.id);
const isOwner = ctx => adminAccess.isOwner(ctx.from && ctx.from.id);
const texts = {
  fa: { welcome:'سلام! 👋 به YIS Downloader خوش اومدی.\n\nفقط کافیه لینک ویدیو یا آهنگت رو همین‌جا بفرستی؛ ربات خودش تشخیص می‌ده لینک برای YouTube، SoundCloud یا Instagram هست.\n\n▶️ YouTube: کیفیت ویدیو رو انتخاب می‌کنی.\n☁️ SoundCloud: کیفیت MP3 رو انتخاب می‌کنی.\n📸 Instagram: لینک Reel یا Post رو بفرست تا مستقیم دریافتش کنی.', yt:'یوتیوب', sc:'ساندکلاد', ig:'اینستاگرام', send:'لینک رو همین‌جا بفرست؛ خودش تشخیص می‌دم.', quality:'🎬 کیفیت ویدیوی YouTube رو انتخاب کن:', audio:'چه فرمتی را می‌خواهی دانلود کنی؟', audioYes:'🎬 فقط فایل ویدیویی', audioNo:'🎵 فقط فایل صوتی', audioDone:'در حال آماده‌سازی فایل صوتی…', working:'در حال پردازش لینک مجاز شما…', bad:'لطفاً یک لینک معتبر از YouTube، SoundCloud یا Instagram بفرست.', fail:'پردازش انجام نشد:', busy:'یک درخواستت هنوز در حال پردازشه؛ کمی صبر کن.', done:'فایل آماده شد.', legal:'فقط محتوایی را دریافت کن که مالک آن هستی یا اجازه دانلودش را داری.', join:'برای استفاده از ربات، ابتدا در کانال‌های زیر عضو شو و سپس دکمه «بررسی عضویت» را بزن.', joined:'عضویت تأیید شد. حالا می‌توانی از ربات استفاده کنی.', notJoined:'هنوز عضویتت در همه کانال‌ها تأیید نشده. بعد از عضویت دوباره بررسی کن.' },
  en: { welcome:'Hi! 👋 Welcome to YIS Downloader.\n\nSimply send a video or music link here. The bot automatically detects whether it is from YouTube, SoundCloud, or Instagram.\n\n▶️ YouTube: choose the video quality.\n☁️ SoundCloud: choose MP3 bitrate.\n📸 Instagram: send a Reel or Post link for direct download.', yt:'YouTube', sc:'SoundCloud', ig:'Instagram', send:'Send the link here; I will detect the platform automatically.', quality:'🎬 Choose YouTube video quality:', audio:'Which format would you like to download?', audioYes:'🎬 Video only', audioNo:'🎵 Audio only', audioDone:'Preparing the audio file…', working:'Processing your authorized link…', bad:'Please send a valid YouTube, SoundCloud, or Instagram URL.', fail:'Could not process:', busy:'You already have a job running. Please wait.', done:'Your file is ready.', legal:'Only download content you own or are authorized to download.', join:'Join all channels below, then tap “Check membership” to use the bot.', joined:'Membership verified. You can now use the bot.', notJoined:'Membership in all required channels has not been verified yet. Join and try again.' }
};
const getLang = ctx => lang.get(ctx.chat.id) || (process.env.DEFAULT_LANGUAGE === 'en' ? 'en' : 'fa');
function requestGate(ctx) {
  const id = String(ctx.chat.id);
  const now = Date.now();
  const cooldownUntil = requestCooldowns.get(id) || 0;
  if (cooldownUntil > now) return { ok: false, wait: Math.ceil((cooldownUntil - now) / 1000), reason: 'cooldown' };
  const recent = (requestWindows.get(id) || []).filter(ts => now - ts < REQUEST_WINDOW_MS);
  const last = recent.at(-1) || 0;
  if (last && now - last < MIN_REQUEST_GAP_MS) return { ok: false, wait: Math.ceil((MIN_REQUEST_GAP_MS - (now - last)) / 1000), reason: 'gap' };
  if (recent.length >= REQUEST_LIMIT) {
    requestCooldowns.set(id, now + REQUEST_COOLDOWN_MS);
    requestWindows.set(id, []);
    return { ok: false, wait: 60, reason: 'limit' };
  }
  recent.push(now);
  requestWindows.set(id, recent);
  return { ok: true };
}
const escapeHtml = value => String(value || '').replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
function prettyMediaCaption(title, platformName, size, qualityValue, fallback) {
  const name = escapeHtml(title || fallback || 'Media');
  const source = platformName.includes('YouTube') ? 'YouTube' : platformName === 'Instagram' ? 'Instagram' : 'SoundCloud';
  const kind = platformName.includes('Audio') || platformName === 'SoundCloud' ? '🎵 فایل صوتی' : '🎬 ویدیوی آماده پخش';
  const rows = [`<b>${kind}</b>`, '', `📌 <b>عنوان:</b> ${name}`, `🌐 <b>منبع:</b> ${source}`];
  if (qualityValue && platformName === 'YouTube Video') rows.push(`🎞 <b>کیفیت:</b> ${escapeHtml(qualityValue)}`);
  rows.push(`📦 <b>حجم:</b> ${escapeHtml(size)}`, '', '✅ <b>دانلود و ارسال با موفقیت انجام شد</b>');
  return rows.join('\n').slice(0, 1000);
}
const t = ctx => texts[getLang(ctx)];
const languageKeyboard = () => Markup.inlineKeyboard([
  [Markup.button.callback('🇮🇷 فارسی','l_fa'), Markup.button.callback('🇬🇧 English','l_en')]
]);
function joinKeyboard() {
  const rows = settings.channels.map(ch => [Markup.button.url(ch.title || ch.username || 'Join channel', ch.link)]);
  rows.push([Markup.button.callback('✅ بررسی عضویت / Check membership', 'fj_check')]);
  return Markup.inlineKeyboard(rows);
}
async function membershipStatus(ctx) {
  for (const ch of settings.channels) {
    try {
      const m = await ctx.telegram.getChatMember(ch.id, ctx.from.id);
      if (!['creator','administrator','member'].includes(m.status) && !(m.status === 'restricted' && m.is_member)) return false;
    } catch (e) { console.error('Membership check failed for ' + ch.id + ': ' + e.message); return false; }
  }
  return true;
}
async function checkAccess(ctx) {
  if (!settings.forceJoinEnabled || settings.channels.length === 0 || isAdmin(ctx)) return true;
  return membershipStatus(ctx);
}
async function showJoinPrompt(ctx) { return ctx.reply(t(ctx).join, joinKeyboard()); }

async function hasYoutubeCookies() {
  try { const stat = await fs.stat(config.youtubeCookiesPath); return stat.isFile() && stat.size > 0; }
  catch { return false; }
}
function youtubeCookieKeyboard() {
  return Markup.inlineKeyboard([
    [Markup.button.callback('📤 ارسال یا جایگزینی کوکی / Upload','yc_upload')],
    [Markup.button.callback('📊 وضعیت کوکی / Status','yc_status')],
    [Markup.button.callback('🖥 Chrome خودکار','yc_mode_chrome'), Markup.button.callback('📄 کوکی دستی','yc_mode_manual')],
    [Markup.button.callback('🔁 ترکیبی / Auto','yc_mode_auto')],
    [Markup.button.callback('🔛 فعال‌سازی / Enable','yc_on'), Markup.button.callback('🔕 غیرفعال‌سازی / Disable','yc_off')],
    [Markup.button.callback('🗑 حذف کوکی / Delete','yc_delete')]
  ]);
}
async function saveYoutubeCookieText(ctx, rawText) {
  let normalized;
  try {
    normalized = validateYoutubeCookieText(rawText);
  } catch (error) {
    return ctx.reply('❌ متن کوکی معتبر نیست: ' + error.message);
  }
  await fs.mkdir(dataDir, { recursive: true, mode: 0o700 });
  await fs.chmod(dataDir, 0o700);
  const temp = config.youtubeCookiesPath + '.tmp';
  try {
    await fs.writeFile(temp, normalized, { mode: 0o600 });
    await fs.chmod(temp, 0o600);
    await fs.rename(temp, config.youtubeCookiesPath);
    settings.youtubeCookiesEnabled = true;
    settings.youtubeCookiesUpdatedAt = new Date().toISOString();
    await saveSettings();
    return ctx.reply('✅ کوکی YouTube اعتبارسنجی و با دسترسی محدود ذخیره شد؛ استفاده از آن فعال است.\nبرای مدیریت: /youtube_cookies');
  } catch (error) {
    await fs.rm(temp, { force: true }).catch(() => {});
    console.error('YouTube pasted-cookie save failed:', error.message);
    return ctx.reply('ذخیره متن کوکی انجام نشد. دوباره از پنل تلاش کن.');
  }
}
async function saveInstagramCookieText(ctx, rawText) {
  let normalized;
  try {
    normalized = validateInstagramCookieText(rawText);
  } catch (error) {
    return ctx.reply('❌ متن Session اینستاگرام معتبر نیست: ' + error.message);
  }
  await fs.mkdir(dataDir, { recursive: true, mode: 0o700 });
  await fs.chmod(dataDir, 0o700);
  const temp = config.instagramCookiesPath + '.tmp';
  try {
    await fs.writeFile(temp, normalized, { mode: 0o600 });
    await fs.chmod(temp, 0o600);
    await fs.rename(temp, config.instagramCookiesPath);
    return ctx.reply('✅ Session اینستاگرام اعتبارسنجی و با دسترسی محدود ذخیره شد. قابلیت‌های نیازمند ورود فقط برای محتوایی کار می‌کنند که مجاز به مشاهده آن هستی.');
  } catch (error) {
    await fs.rm(temp, { force: true }).catch(() => {});
    console.error('Instagram pasted-cookie save failed:', error.message);
    return ctx.reply('ذخیره متن Session اینستاگرام انجام نشد. دوباره از پنل تلاش کن.');
  }
}
async function hasInstagramCookies() {
  try { const stat = await fs.stat(config.instagramCookiesPath); return stat.isFile() && stat.size > 0; }
  catch { return false; }
}
async function showInstagramCookiePanel(ctx) {
  if (!ctx.chat || ctx.chat.type !== 'private') return ctx.reply('مدیریت Session فقط در گفت‌وگوی خصوصی با ربات مجاز است.');
  const exists = await hasInstagramCookies();
  return ctx.reply('مدیریت Session اینستاگرام / Instagram Session Manager\n' +
    'فایل: ' + (exists ? 'موجود' : 'وجود ندارد') + '\n\n' +
    'برای قابلیت‌های نیازمند ورود مانند Story، فایل Netscape cookies.txt را به‌صورت Document بفرست یا متن آن را مستقیم Paste کن. برای متن بلند، آن را در چند پیام بفرست و ربات پس از ۸ ثانیه توقف ارسال، متن را به‌صورت خودکار اعتبارسنجی و ذخیره می‌کند؛ نیازی به نوشتن END_COOKIES نیست. پیام‌های حاوی کوکی بلافاصله حذف می‌شوند. فقط از Session حسابی استفاده کن که مجاز به مشاهده محتواست؛ آن را در گروه یا چت عمومی نفرست.',
    Markup.inlineKeyboard([
      [Markup.button.callback('📤 ارسال یا جایگزینی Session / Upload','ic_upload')],
      [Markup.button.callback('🗑 حذف Session / Delete','ic_delete')]
    ]));
}
async function showYoutubeCookiePanel(ctx) {
  if (!ctx.chat || ctx.chat.type !== 'private') return ctx.reply('برای امنیت حساب، مدیریت کوکی فقط در گفت‌وگوی خصوصی با ربات امکان‌پذیر است.');
  const exists = await hasYoutubeCookies();
  const enabled = settings.youtubeCookiesEnabled && exists;
  const updated = settings.youtubeCookiesUpdatedAt || 'ثبت نشده';
  let chromeAvailable = false;
  try { chromeAvailable = (await fs.stat(config.youtubeChromeProfilePath)).isDirectory(); } catch {} 
  const modeLabel = ({ manual: 'کوکی دستی', chrome: 'Chrome خودکار', auto: 'ترکیبی (Chrome سپس کوکی دستی)' })[settings.youtubeCookieMode] || 'کوکی دستی';
  return ctx.reply('مدیریت کوکی YouTube / YouTube Cookie Manager\n' +
    'فایل: ' + (exists ? 'موجود' : 'وجود ندارد') + '\n' +
    'استفاده: ' + (enabled ? 'فعال' : 'غیرفعال') + '\n' +
    'روش فعال: ' + modeLabel + '\n' +
    'پروفایل Chrome: ' + (chromeAvailable ? 'پیدا شد' : 'پیدا نشد') + '\n' +
    'آخرین بارگذاری: ' + updated + '\n\n' +
    'برای افزودن یا جایگزینی، فایل cookies.txt را بفرست یا متن کوکی Netscape را Paste کن. برای متن بلند، آن را در چند پیام بفرست و ربات پس از ۸ ثانیه توقف ارسال، متن را به‌صورت خودکار اعتبارسنجی و ذخیره می‌کند؛ نیازی به نوشتن END_COOKIES نیست. پیام‌های حاوی کوکی بلافاصله حذف می‌شوند.\n' +
    'فایل کوکی را در چت عمومی نفرست. محتوای آن در پیام‌ها یا لاگ‌ها نمایش داده نمی‌شود.',
    youtubeCookieKeyboard());
}

bot.use(async (ctx, next) => {
  if (!ctx.from || !ctx.chat) return next();
  if (!settings.forceJoinEnabled || settings.channels.length === 0 || isAdmin(ctx)) return next();
  if (ctx.callbackQuery && ctx.callbackQuery.data === 'fj_check') return next();
  if (ctx.message && ctx.message.text && ctx.message.text.startsWith('/start')) return next();
  if (!(await checkAccess(ctx))) { await showJoinPrompt(ctx); return; }
  return next();
});

bot.start(async ctx => {
  await analytics.record(ctx, 'start');
  lang.set(ctx.chat.id, process.env.DEFAULT_LANGUAGE === 'en' ? 'en' : 'fa');
  if (!(await checkAccess(ctx))) return showJoinPrompt(ctx);
  return ctx.reply(t(ctx).welcome);
});
bot.command('language', ctx => ctx.reply('Choose language / زبان را انتخاب کن:', languageKeyboard()));
bot.command('cancel', ctx => {
  const id = String(ctx.chat.id);
  for (let i = jobQueue.length - 1; i >= 0; i--) {
    if (jobQueue[i].chatId === id && jobQueue[i].userId === String(ctx.from.id)) jobQueue.splice(i, 1);
  }
  for (const [requestId, request] of pendingSelections) {
    if (request.chatId === id && request.userId === String(ctx.from.id)) pendingSelections.delete(requestId);
  }
  return ctx.reply('درخواست‌های در صف و انتخاب‌نشده لغو شدند. دانلودهای در حال اجرا متوقف نمی‌شوند. / Queued and unselected requests cancelled; active downloads continue.');
});
bot.command('status', ctx => isAdmin(ctx) ? ctx.reply('YIS Downloader is online. / ربات فعال است.\nTelegram API: ' + (process.env.TELEGRAM_API_ROOT || 'official') + '\nMax file: ' + config.maxFileSizeMb + ' MB\nActive downloads: ' + activeDownloadJobs + '/' + maxConcurrentJobs + '\nQueued downloads: ' + jobQueue.length + '/' + maxQueuedJobs) : ctx.reply('Not authorized.'));
bot.command('admins', ctx => {
  if (!isOwner(ctx)) return ctx.reply('فقط مالک اصلی اجازه مدیریت ادمین‌ها را دارد.');
  const ids = adminAccess.list();
  const secondary = ids.filter(id => id !== adminAccess.ownerId);
  return ctx.reply('👑 مالک اصلی: ' + (adminAccess.ownerId || 'تنظیم نشده') + '\n\n🛡 ادمین‌های فرعی:\n' + (secondary.length ? secondary.map((id, i) => (i + 1) + '. ' + id).join('\n') : 'ادمین فرعی ثبت نشده است.'));
});
bot.command('addadmin', async ctx => {
  if (!isOwner(ctx)) return ctx.reply('⛔ فقط مالک اصلی می‌تواند ادمین اضافه کند.');
  if (ctx.chat.type !== 'private') return ctx.reply('برای امنیت، مدیریت ادمین‌ها فقط در گفت‌وگوی خصوصی انجام می‌شود.');
  const id = (ctx.message.text.split(/\s+/)[1] || '').trim();
  if (!/^\d{4,20}$/.test(id)) return ctx.reply('فرمت صحیح: /addadmin <telegram_id>');
  try {
    const added = await adminAccess.add(id);
    await configureBotCommandMenu();
    return ctx.reply(added ? '✅ ادمین با موفقیت اضافه شد: ' + id : 'این کاربر از قبل ادمین است.');
  } catch (error) { return ctx.reply('افزودن ادمین انجام نشد: ' + error.message); }
});
bot.command('removeadmin', async ctx => {
  if (!isOwner(ctx)) return ctx.reply('⛔ فقط مالک اصلی می‌تواند ادمین حذف کند.');
  if (ctx.chat.type !== 'private') return ctx.reply('برای امنیت، مدیریت ادمین‌ها فقط در گفت‌وگوی خصوصی انجام می‌شود.');
  const id = (ctx.message.text.split(/\s+/)[1] || '').trim();
  if (!/^\d{4,20}$/.test(id)) return ctx.reply('فرمت صحیح: /removeadmin <telegram_id>');
  try {
    const removed = await adminAccess.remove(id);
    await configureBotCommandMenu();
    return ctx.reply(removed ? '✅ دسترسی ادمین حذف شد: ' + id : 'این شناسه در فهرست ادمین‌ها نیست.');
  } catch (error) { return ctx.reply('حذف ادمین انجام نشد: ' + error.message); }
});
bot.command('youtube_cookies', ctx => !isAdmin(ctx) ? ctx.reply('Not authorized.') : showYoutubeCookiePanel(ctx));
bot.command('cancel_cookies', ctx => { if (!isAdmin(ctx)) return ctx.reply('Not authorized.'); const id = String(ctx.from.id); pendingCookieUpload.delete(id); pendingCookieTextParts.delete(id); pendingInstagramCookieUpload.delete(id); pendingInstagramCookieTextParts.delete(id); clearTimeout(pendingCookieTextTimers.get(id)); pendingCookieTextTimers.delete(id); clearTimeout(pendingInstagramCookieTextTimers.get(id)); pendingInstagramCookieTextTimers.delete(id); return ctx.reply('ارسال کوکی لغو شد.'); });
bot.command('instagram_cookies', ctx => !isAdmin(ctx) ? ctx.reply('Not authorized.') : showInstagramCookiePanel(ctx));

function adminKeyboard(owner = false) {
  const rows = [
    [Markup.button.callback('🔛 Enable force join','adm_fj_on')],
    [Markup.button.callback('🔕 Disable force join','adm_fj_off')],
    [Markup.button.callback('📋 List channels','adm_fj_list')],
    [Markup.button.callback('🍪 مدیریت کوکی YouTube','adm_yc')],
    [Markup.button.callback('📸 مدیریت Session اینستاگرام','adm_ic')],
    [Markup.button.callback('👥 آمار کاربران / Users','adm_users'), Markup.button.callback('🔌 API Providers','adm_providers')]
  ];
  if (owner) rows.push([Markup.button.callback('🧹 ریست گزارش‌ها / Reset reports','adm_reset_reports')]);
  return Markup.inlineKeyboard(rows);
}
bot.action('adm_users', async ctx => { if (!isAdmin(ctx)) { await ctx.answerCbQuery('Not authorized'); return; } await ctx.answerCbQuery(); const s = await analytics.summary(); return ctx.reply('👥 آمار کاربران\nکاربران: ' + s.users + '\nلینک‌ها: ' + s.links + '\nدانلودهای موفق: ' + s.success + '\nناموفق: ' + s.failed + '\nYouTube: ' + s.platforms.youtube + '\nSoundCloud: ' + s.platforms.soundcloud + '\nInstagram: ' + s.platforms.instagram + '\n\nگزارش کامل: /report'); });
bot.action('adm_reset_reports', async ctx => {
  if (!isOwner(ctx)) { await ctx.answerCbQuery('فقط مالک اصلی مجاز است.', { show_alert: true }); return; }
  await ctx.answerCbQuery();
  return ctx.reply(
    '⚠️ مطمئنی؟ این کار آمار و تاریخچه گزارش‌ها را برای همیشه پاک می‌کند؛ تنظیمات ربات پاک نمی‌شوند.',
    Markup.inlineKeyboard([
      [Markup.button.callback('✅ تأیید ریست','adm_reset_confirm')],
      [Markup.button.callback('❌ انصراف','adm_reset_cancel')]
    ])
  );
});
bot.action('adm_reset_confirm', async ctx => {
  if (!isOwner(ctx)) { await ctx.answerCbQuery('فقط مالک اصلی مجاز است.', { show_alert: true }); return; }
  await ctx.answerCbQuery('در حال ریست گزارش‌ها…');
  try {
    const previous = await analytics.reset();
    return ctx.reply(
      '✅ گزارش‌ها با موفقیت از صفر شروع شدند.\n\nاطلاعات قبلی پاک شد:\n👤 کاربران: ' + previous.users +
      '\n🔗 لینک‌ها: ' + previous.links + '\n✅ دانلود موفق: ' + previous.success +
      '\n❌ دانلود ناموفق: ' + previous.failed + '\n🧾 رویدادها: ' + previous.events +
      '\n\nاز این لحظه فعالیت‌های جدید دوباره ثبت می‌شوند.'
    );
  } catch (error) {
    console.error('Analytics reset failed:', error.message);
    return ctx.reply('❌ ریست گزارش‌ها انجام نشد: ' + error.message.slice(0, 300));
  }
});
bot.action('adm_reset_cancel', async ctx => {
  if (!isOwner(ctx)) { await ctx.answerCbQuery('فقط مالک اصلی مجاز است.', { show_alert: true }); return; }
  await ctx.answerCbQuery('لغو شد.');
  return ctx.reply('عملیات ریست گزارش‌ها لغو شد؛ اطلاعات قبلی حفظ شدند.');
});
function providerStatusText() {
  const builtins = [
    '▶️ YouTube — فعال: yt-dlp + افزونه محلی PO Token',
    '☁️ SoundCloud — فعال: yt-dlp (بهترین جریان صوتی در دسترس)',
    '📸 Instagram — فعال: Instaloader، سپس gallery-dl و yt-dlp به‌عنوان مسیرهای جایگزین'
  ];
  const custom = providerStore.list();
  const customLines = custom.length ? custom.map(p => '• ' + p.name + ' [' + p.id + '] | ' + p.platform + ' | ' + (p.enabled ? 'فعال' : 'غیرفعال') + ' | ' + (p.adapter === 'pending' ? 'Adapter در انتظار پیاده‌سازی' : 'Adapter آماده')) : ['• Provider سفارشی ثبت نشده است.'];
  return '🔌 وضعیت موتورهای دانلود و API Providerها\n\nموتورهای داخلی مورد استفاده فعلی:\n' + builtins.join('\n') + '\n\nAPIهای سفارشی ثبت‌شده:\n' + customLines.join('\n') + '\n\nنکته: عدد صفر فقط یعنی API سفارشی ثبت نکرده‌ای؛ موتورهای داخلی بالا فعال‌اند. برای افزودن API جدید: /provider_add';
}
bot.action('adm_providers', async ctx => { if (!isAdmin(ctx)) { await ctx.answerCbQuery('Not authorized'); return; } await ctx.answerCbQuery(); return ctx.reply(providerStatusText()); });
bot.command('users', async ctx => {
  if (!isAdmin(ctx)) return ctx.reply('Not authorized.');
  const s = await analytics.summary();
  return ctx.reply('👥 آمار کاربران YIS Downloader\n\n' +
    '👤 کاربران ثبت‌شده: ' + s.users + '\n' +
    '🔗 لینک‌های دریافت‌شده: ' + s.links + '\n' +
    '✅ دانلودهای موفق: ' + s.success + '\n' +
    '❌ دانلودهای ناموفق: ' + s.failed + '\n\n' +
    '▶️ YouTube: ' + s.platforms.youtube + '\n' +
    '☁️ SoundCloud: ' + s.platforms.soundcloud + '\n' +
    '📸 Instagram: ' + s.platforms.instagram + '\n\n' +
    'برای جزئیات: /user <telegram_id>\nبرای فایل کامل: /report');
});
bot.command('user', async ctx => {
  if (!isAdmin(ctx)) return ctx.reply('Not authorized.');
  const id = (ctx.message.text.split(/\s+/)[1] || '').trim();
  if (!/^\d{4,20}$/.test(id)) return ctx.reply('فرمت: /user <telegram_id>');
  const u = await analytics.user(id);
  if (!u) return ctx.reply('کاربری با این شناسه در آمار پیدا نشد.');
  return ctx.reply(['👤 کاربر: ' + u.id, 'نام: ' + [u.firstName,u.lastName].filter(Boolean).join(' '),
    'Username: ' + (u.username ? '@'+u.username : '-'), 'عضویت: ' + u.firstSeenAt, 'آخرین فعالیت: ' + u.lastSeenAt,
    'کل لینک‌ها: ' + u.totalLinks, 'دانلود موفق: ' + u.downloadsSucceeded, 'ناموفق: ' + u.downloadsFailed,
    'YouTube: ' + (u.platforms?.youtube||0), 'SoundCloud: ' + (u.platforms?.soundcloud||0), 'Instagram: ' + (u.platforms?.instagram||0)].join('\n'));
});
bot.command('report', async ctx => {
  if (!isAdmin(ctx)) return ctx.reply('Not authorized.');
  const report = await analytics.exportText();
  const filename = 'yis-downloader-report-' + new Date().toISOString().slice(0,10) + '.txt';
  return ctx.replyWithDocument({ source: Buffer.from(report, 'utf8'), filename }, { caption: '📄 گزارش کاربران و تاریخچه فعالیت YIS Downloader' });
});
bot.command('reset_reports', async ctx => {
  if (!isOwner(ctx)) return ctx.reply('⛔ فقط مالک اصلی ربات اجازه ریست گزارش‌ها را دارد.');
  return ctx.reply(
    '⚠️ ریست گزارش‌ها\n\nبا تأیید، فهرست کاربران آماری و تمام تاریخچه لینک‌ها و دانلودهای قبلی پاک می‌شود. از این لحظه گزارش‌گیری از صفر شروع خواهد شد.\n\nتنظیمات ربات، ادمین‌ها، کوکی‌ها و Providerها دست‌نخورده می‌مانند.',
    Markup.inlineKeyboard([
      [Markup.button.callback('🧹 بله، گزارش‌ها را ریست کن','adm_reset_confirm')],
      [Markup.button.callback('لغو','adm_reset_cancel')]
    ])
  );
});
bot.command('providers', async ctx => {
  if (!isAdmin(ctx)) return ctx.reply('Not authorized.');
  return ctx.reply(providerStatusText() + '\n\nفرمت ثبت API سفارشی:\n/provider_add <youtube|soundcloud|instagram> <id> <name> <https_endpoint>\nکلید API را بعد از درخواست، فقط در همین چت خصوصی ارسال کن.');
});
bot.command('provider_add', async ctx => {
  if (!isAdmin(ctx)) return ctx.reply('Not authorized.');
  if (ctx.chat.type !== 'private') return ctx.reply('برای امنیت، ثبت API فقط در چت خصوصی مدیر انجام می‌شود.');
  const parts = ctx.message.text.trim().split(/\s+/);
  if (parts.length < 5) return ctx.reply('فرمت: /provider_add <youtube|soundcloud|instagram> <id> <name> <https_endpoint>');
  const [, platform, id, name, endpoint] = parts;
  try {
    const u = new URL(endpoint);
    if (u.protocol !== 'https:' || u.username || u.password) throw new Error('Endpoint باید HTTPS باشد.');
    providerKeyPending.set(String(ctx.from.id), { platform, id, name, endpoint });
    return ctx.reply('حالا API Key را در همین گفت‌وگوی خصوصی بفرست. کلید به‌صورت رمزنگاری‌شده ذخیره می‌شود و در گزارش‌ها نمایش داده نمی‌شود. برای لغو /cancel_provider');
  } catch (e) { return ctx.reply('اطلاعات Provider معتبر نیست: ' + e.message); }
});
bot.command('cancel_provider', ctx => {
  if (!isAdmin(ctx)) return ctx.reply('Not authorized.');
  providerKeyPending.delete(String(ctx.from.id));
  return ctx.reply('ثبت Provider لغو شد.');
});
bot.command('provider_enable', async ctx => {
  if (!isAdmin(ctx)) return ctx.reply('Not authorized.');
  const id = (ctx.message.text.split(/\s+/)[1] || '').trim();
  try { await providerStore.setEnabled(id, true); return ctx.reply('Provider فعال شد.'); }
  catch (e) { return ctx.reply('فعال‌سازی انجام نشد: ' + e.message); }
});
bot.command('admin', ctx => {
  if (!isAdmin(ctx)) return ctx.reply('Not authorized.');
  return ctx.reply('Admin panel / پنل مدیریت\nForce join: ' + (settings.forceJoinEnabled ? 'ENABLED' : 'DISABLED') +
    '\nChannels: ' + settings.channels.length +
    '\n\nCommands:\n/admins\n/addadmin <telegram_id> (owner only)\n/removeadmin <telegram_id> (owner only)\n/addchannel @channelusername\n/removechannel @channelusername\n/channels\n/forcejoin_on\n/forcejoin_off', adminKeyboard(isOwner(ctx)));
});
bot.command('forcejoin_on', async ctx => {
  if (!isAdmin(ctx)) return ctx.reply('Not authorized.');
  if (!settings.channels.length) return ctx.reply('ابتدا حداقل یک کانال با /addchannel اضافه کن.');
  settings.forceJoinEnabled = true; await saveSettings();
  return ctx.reply('عضویت اجباری فعال شد. / Force join enabled.');
});
bot.command('forcejoin_off', async ctx => {
  if (!isAdmin(ctx)) return ctx.reply('Not authorized.');
  settings.forceJoinEnabled = false; await saveSettings();
  return ctx.reply('عضویت اجباری غیرفعال شد. / Force join disabled.');
});
bot.command('channels', ctx => {
  if (!isAdmin(ctx)) return ctx.reply('Not authorized.');
  return ctx.reply(settings.channels.length ? settings.channels.map((ch,i) => (i+1) + '. ' + ch.title + ' (' + (ch.username || ch.id) + ')').join('\n') : 'هیچ کانالی ثبت نشده است.');
});
bot.command('addchannel', async ctx => {
  if (!isAdmin(ctx)) return ctx.reply('Not authorized.');
  const ref = (ctx.message.text.split(/\s+/)[1] || '').trim();
  if (!/^@[A-Za-z0-9_]{5,}$/.test(ref)) return ctx.reply('فرمت صحیح: /addchannel @channelusername\nربات را ابتدا در کانال ادمین کن.');
  try {
    const chat = await ctx.telegram.getChat(ref);
    const me = await ctx.telegram.getMe();
    const botMember = await ctx.telegram.getChatMember(chat.id, me.id);
    if (botMember.status !== 'administrator' && botMember.status !== 'creator') return ctx.reply('ربات باید در این کانال ادمین باشد.');
    const username = '@' + (chat.username || ref.slice(1));
    const link = chat.username ? 'https://t.me/' + chat.username : chat.invite_link;
    if (!link) return ctx.reply('لینک کانال در دسترس نیست؛ از کانال عمومی استفاده کن.');
    if (settings.channels.some(ch => String(ch.id) === String(chat.id))) return ctx.reply('این کانال قبلاً اضافه شده است.');
    settings.channels.push({ id:chat.id, title:chat.title || username, username, link });
    await saveSettings();
    return ctx.reply('کانال ' + (chat.title || username) + ' اضافه شد.');
  } catch (e) {
    return ctx.reply('نتوانستم کانال را اضافه کنم. کانال باید عمومی باشد و ربات در آن ادمین شده باشد.\n' + e.message.slice(0,250));
  }
});
bot.command('removechannel', async ctx => {
  if (!isAdmin(ctx)) return ctx.reply('Not authorized.');
  const target = (ctx.message.text.split(/\s+/)[1] || '').trim().replace(/^@/,'').toLowerCase();
  if (!target) return ctx.reply('فرمت صحیح: /removechannel @channelusername');
  const before = settings.channels.length;
  settings.channels = settings.channels.filter(ch => String(ch.id) !== target && String(ch.username || '').replace(/^@/,'').toLowerCase() !== target);
  if (settings.channels.length === before) return ctx.reply('کانال پیدا نشد.');
  await saveSettings(); return ctx.reply('کانال حذف شد.');
});
bot.action('adm_ic', async ctx => { if (!isAdmin(ctx)) { await ctx.answerCbQuery('Not authorized'); return; } await ctx.answerCbQuery(); return showInstagramCookiePanel(ctx); });
bot.action(/^ic_(upload|delete)$/, async ctx => {
  if (!isAdmin(ctx)) { await ctx.answerCbQuery('Not authorized'); return; }
  await ctx.answerCbQuery();
  if (ctx.match[1] === 'delete') { await fs.rm(config.instagramCookiesPath, { force: true }); return ctx.reply('فایل Session اینستاگرام حذف شد.'); }
  if (!ctx.chat || ctx.chat.type !== 'private') return ctx.reply('فقط در گفت‌وگوی خصوصی فایل را ارسال کن.');
  pendingInstagramCookieUpload.add(String(ctx.from.id));
  pendingInstagramCookieTextParts.set(String(ctx.from.id), []);
  return ctx.reply('📸 فایل Netscape cookies.txt را به‌صورت Document بفرست یا متن کوکی را مستقیم Paste کن. برای متن بلند، آن را در چند پیام بفرست و ربات پس از ۸ ثانیه توقف ارسال، متن را به‌صورت خودکار اعتبارسنجی و ذخیره می‌کند؛ نیازی به نوشتن END_COOKIES نیست. پیام‌های حاوی کوکی بلافاصله حذف می‌شوند. حداکثر حجم ۱ مگابایت و فقط در چت خصوصی.');
});
bot.action('adm_yc', async ctx => {
  if (!isAdmin(ctx)) { await ctx.answerCbQuery('Not authorized'); return; }
  await ctx.answerCbQuery();
  return showYoutubeCookiePanel(ctx);
});
bot.action(/^adm_fj_(on|off|list)$/, async ctx => {
  if (!isAdmin(ctx)) { await ctx.answerCbQuery('Not authorized'); return; }
  await ctx.answerCbQuery();
  if (ctx.match[1] === 'on') {
    if (!settings.channels.length) return ctx.reply('ابتدا حداقل یک کانال اضافه کن: /addchannel @channelusername');
    settings.forceJoinEnabled = true; await saveSettings(); return ctx.reply('عضویت اجباری فعال شد.');
  }
  if (ctx.match[1] === 'off') { settings.forceJoinEnabled = false; await saveSettings(); return ctx.reply('عضویت اجباری غیرفعال شد.'); }
  return ctx.reply(settings.channels.length ? settings.channels.map((ch,i) => (i+1) + '. ' + ch.title + ' (' + (ch.username || ch.id) + ')').join('\n') : 'هیچ کانالی ثبت نشده است.');
});
bot.action(/^yc_(upload|status|on|off|delete|mode_manual|mode_chrome|mode_auto)$/, async ctx => {
  if (!isAdmin(ctx)) { await ctx.answerCbQuery('Not authorized'); return; }
  const action = ctx.match[1];
  await ctx.answerCbQuery();
  if (action === 'status') return showYoutubeCookiePanel(ctx);
  if (action.startsWith('mode_')) {
    const mode = action.slice(5);
    if (!['manual','chrome','auto'].includes(mode)) return ctx.reply('روش انتخاب‌شده معتبر نیست.');
    if (mode === 'chrome' || mode === 'auto') {
      try { if (!(await fs.stat(config.youtubeChromeProfilePath)).isDirectory()) throw new Error('missing'); }
      catch { return ctx.reply('پروفایل Chrome پیدا نشد. ابتدا Chrome را روی سرور راه‌اندازی و یک‌بار وارد YouTube شو؛ سپس دوباره این روش را فعال کن. مسیر فعلی: ' + config.youtubeChromeProfilePath); }
    }
    if (mode === 'auto' && !(await hasYoutubeCookies())) return ctx.reply('برای حالت ترکیبی، ابتدا کوکی دستی را هم بارگذاری کن تا در صورت خطای Chrome جایگزین باشد.');
    settings.youtubeCookieMode = mode;
    await saveSettings();
    return ctx.reply('✅ روش کوکی YouTube تغییر کرد: ' + ({manual:'کوکی دستی',chrome:'Chrome خودکار',auto:'ترکیبی (Chrome سپس کوکی دستی)'})[mode] + '\nبرای بررسی وضعیت: /youtube_cookies');
  }
  if (action === 'upload') {
    if (!ctx.chat || ctx.chat.type !== 'private') return ctx.reply('برای امنیت حساب، کوکی را فقط در گفت‌وگوی خصوصی با ربات ارسال کن.');
    pendingCookieUpload.add(String(ctx.from.id));
    pendingCookieTextParts.set(String(ctx.from.id), []);
    return ctx.reply('🍪 فایل cookies.txt را بفرست یا متن کوکی Netscape را Paste کن. متن کوکی را مستقیم Paste کن؛ اگر در چند پیام ارسال شد، پس از ۸ ثانیه توقف خودکار اعتبارسنجی و ذخیره می‌شود. نیازی به نوشتن END_COOKIES یا عبارت دیگری نیست. پیام‌های حاوی کوکی بلافاصله حذف می‌شوند. فقط در چت خصوصی.');
  }
  if (action === 'on') {
    if (!(await hasYoutubeCookies())) return ctx.reply('ابتدا فایل معتبر cookies.txt را ارسال کن.');
    settings.youtubeCookiesEnabled = true;
    settings.youtubeCookieMode = 'manual';
    await saveSettings();
    return ctx.reply('استفاده از کوکی YouTube فعال شد.');
  }
  if (action === 'off') {
    settings.youtubeCookiesEnabled = false;
    if (settings.youtubeCookieMode === 'manual' || settings.youtubeCookieMode === 'auto') settings.youtubeCookieMode = 'chrome';
    await saveSettings();
    return ctx.reply('استفاده از کوکی YouTube غیرفعال شد. فایل حفظ شده است.');
  }
  settings.youtubeCookiesEnabled = false;
  await fs.rm(config.youtubeCookiesPath, { force: true });
  settings.youtubeCookiesUpdatedAt = null; await saveSettings();
  return ctx.reply('فایل کوکی حذف شد و استفاده از آن غیرفعال شد.');
});

bot.on('document', async ctx => {
  if (!isAdmin(ctx)) return;
  if (!ctx.chat || ctx.chat.type !== 'private') return ctx.reply('برای امنیت حساب، فایل کوکی را فقط در گفت‌وگوی خصوصی با ربات ارسال کن.');
  const userId = String(ctx.from.id);
  const isInstagramCookie = pendingInstagramCookieUpload.has(userId);
  if (!isInstagramCookie && !pendingCookieUpload.has(userId)) return;
  if (isInstagramCookie) pendingInstagramCookieUpload.delete(userId); else pendingCookieUpload.delete(userId);
  let deleted = false;
  try { deleted = await ctx.deleteMessage(); }
  catch (error) { console.warn('Could not delete sensitive cookie document message:', error.message); }
  if (!deleted) return ctx.reply('⚠️ پیام حاوی فایل کوکی حذف نشد؛ برای امنیت، آن را دستی از چت پاک کن و سپس دوباره ارسال کن.');
  const doc = ctx.message.document;
  const maxBytes = 1024 * 1024;
  if (doc.file_size && doc.file_size > maxBytes) return ctx.reply('حداکثر حجم فایل کوکی ۱ مگابایت است.');
  try {
    const telegramFile = await ctx.telegram.getFile(doc.file_id);
    let buffer;
    if ((process.env.TELEGRAM_API_ROOT || '').startsWith('http://127.0.0.1:8081') && path.isAbsolute(telegramFile.file_path || '')) {
      buffer = await fs.readFile(telegramFile.file_path);
    } else {
      const fileUrl = await ctx.telegram.getFileLink(doc.file_id);
      const response = await fetch(fileUrl.href, { signal: AbortSignal.timeout(30000) });
      if (!response.ok) throw new Error('Telegram file download failed');
      buffer = Buffer.from(await response.arrayBuffer());
    }
    if (!buffer.length || buffer.length > maxBytes) return ctx.reply('حجم فایل نامعتبر است.');
    const content = buffer.toString('utf8');
    if (content.includes(String.fromCharCode(0))) return ctx.reply('فرمت فایل معتبر نیست.');
    const rows = content.split(/\r?\n/).filter(line => {
      const row = line.startsWith('#HttpOnly_') ? line.slice(10) : line;
      if (!row || row.startsWith('#')) return false;
      const fields = row.split('\t');
      const domain = (fields[0] || '').replace(/^\./, '').toLowerCase();
      return fields.length >= 7 && (isInstagramCookie ? (domain === 'instagram.com' || domain.endsWith('.instagram.com')) : (domain === 'youtube.com' || domain.endsWith('.youtube.com') || domain === 'google.com' || domain.endsWith('.google.com')));
    });
    const firstLine = (content.split(/\r?\n/, 1)[0] || '').replace(/^\uFEFF/, '').trim();
    if (!['# Netscape HTTP Cookie File', '# HTTP Cookie File'].includes(firstLine) || rows.length === 0) {
      return ctx.reply(isInstagramCookie ? 'فایل Netscape cookies.txt معتبر برای instagram.com ارسال کن.' : 'فایل معتبر Netscape cookies.txt برای YouTube ارسال کن.');
    }
    await fs.mkdir(dataDir, { recursive: true, mode: 0o700 });
    await fs.chmod(dataDir, 0o700);
    const cookiePath = isInstagramCookie ? config.instagramCookiesPath : config.youtubeCookiesPath;
    const temp = cookiePath + '.tmp';
    await fs.writeFile(temp, buffer, { mode: 0o600 });
    await fs.chmod(temp, 0o600);
    await fs.rename(temp, cookiePath);
    if (isInstagramCookie) return ctx.reply('✅ Session کوکی اینستاگرام با دسترسی محدود روی سرور ذخیره شد. قابلیت‌های نیازمند ورود فقط برای محتوایی کار می‌کنند که حساب شما مجاز به مشاهده آن است.');
    settings.youtubeCookiesEnabled = true;
    settings.youtubeCookiesUpdatedAt = new Date().toISOString();
    await saveSettings();
    return ctx.reply('✅ کوکی دریافت، اعتبارسنجی و روی سرور ذخیره شد؛ استفاده از آن فعال است.\nبرای مدیریت: /youtube_cookies');
  } catch (error) {
    await fs.rm((isInstagramCookie ? config.instagramCookiesPath : config.youtubeCookiesPath) + '.tmp', { force: true }).catch(() => {});
    console.error((isInstagramCookie ? 'Instagram' : 'YouTube') + ' cookie upload failed:', error.message);
    return ctx.reply('ذخیره فایل کوکی انجام نشد. دوباره تلاش کن.');
  }
});

bot.action('fj_check', async ctx => {
  await ctx.answerCbQuery();
  if (await checkAccess(ctx)) return ctx.reply(t(ctx).joined + '\n\n' + t(ctx).welcome);
  await ctx.reply(t(ctx).notJoined); return showJoinPrompt(ctx);
});
bot.action(/^l_(fa|en)$/, async ctx => { lang.set(ctx.chat.id,ctx.match[1]); await ctx.answerCbQuery(); return ctx.reply(t(ctx).welcome); });

bot.action(/^q_([a-f0-9]{10})_(240p|360p|480p|720p|1080p)$/, async ctx => {
  const [, requestId, selectedQuality] = ctx.match;
  const request = pendingSelections.get(requestId);
  if (!request || request.chatId !== String(ctx.chat.id) || request.userId !== String(ctx.from.id) || request.platform !== 'youtube') {
    await ctx.answerCbQuery('این درخواست منقضی شده یا متعلق به شما نیست.');
    return;
  }
  pendingSelections.delete(requestId);
  await ctx.answerCbQuery('کیفیت انتخاب شد؛ درخواست وارد صف شد.');
  return scheduleDownloadJob(ctx, request.chatId, () => executeMediaRequest(request, { quality: selectedQuality, audio: false }));
});
bot.action(/^a_audio_([a-f0-9]{10})$/, async ctx => {
  const request = pendingSelections.get(ctx.match[1]);
  if (!request || request.chatId !== String(ctx.chat.id) || request.platform !== 'youtube') {
    await ctx.answerCbQuery('این درخواست منقضی شده یا متعلق به شما نیست.');
    return;
  }
  pendingSelections.delete(ctx.match[1]);
  await ctx.answerCbQuery('درخواست صوتی وارد صف شد.');
  return scheduleDownloadJob(ctx, request.chatId, () => executeMediaRequest(request, { audio: true }));
});
bot.action(/^scq_([a-f0-9]{10})_(128|320)$/, async ctx => {
  const request = pendingSelections.get(ctx.match[1]);
  if (!request || request.chatId !== String(ctx.chat.id) || request.userId !== String(ctx.from.id) || request.platform !== 'soundcloud') {
    await ctx.answerCbQuery('این درخواست منقضی شده یا متعلق به شما نیست.');
    return;
  }
  pendingSelections.delete(ctx.match[1]);
  const bitrate = Number(ctx.match[2]);
  await ctx.answerCbQuery('کیفیت ثبت شد؛ درخواست وارد صف شد.');
  return scheduleDownloadJob(ctx, request.chatId, () => executeMediaRequest(request, { bitrate }));
});

async function uploadMedia(ctx, file, title, platformName, qualityValue, originalCaption = '') {
  const stat = await fs.stat(file);
  if (stat.size > config.maxFileSizeMb * 1024 * 1024) {
    throw new Error('حجم فایل از سقف تنظیم‌شده ' + config.maxFileSizeMb + ' مگابایت بیشتر است. / File exceeds configured upload size.');
  }
  const ext = path.extname(file).toLowerCase();
  const safeBase = String(title || 'yis-downloader-media').normalize('NFKC').replace(/[\/:*?"<>|\x00-\x1f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 90) || 'yis-downloader-media';
  const filename = safeBase + ext;
  const sizeText = (stat.size / (1024 * 1024)).toFixed(2) + ' MB';
  let caption = prettyMediaCaption(title, platformName, sizeText, qualityValue, filename);
  const hasInstagramCaption = platformName === 'Instagram' && typeof originalCaption === 'string' && originalCaption.trim();
  if (hasInstagramCaption) {
    caption = '<b>📸 کپشن پست:</b>\n' + escapeHtml(originalCaption.trim().slice(0, 850));
  }
  let sent;
  if (platformName.includes('Audio') || platformName === 'SoundCloud') {
    sent = await ctx.replyWithAudio({ source: file, filename }, { caption, parse_mode: 'HTML', title: String(title || safeBase).slice(0, 64) });
  } else if (['.mp4','.m4v','.mov','.webm'].includes(ext)) {
    sent = await ctx.replyWithVideo({ source: file, filename }, { caption, parse_mode: 'HTML', supports_streaming: true });
  } else if (['.jpg','.jpeg','.png','.webp'].includes(ext)) {
    sent = await ctx.replyWithPhoto({ source: file, filename }, { caption, parse_mode: 'HTML' });
  } else {
    sent = await ctx.replyWithDocument({ source: file, filename }, { caption, parse_mode: 'HTML' });
  }
  return sent;
}


async function runScheduledJob(job) {
  activeDownloadJobs++;
  try { await job.run(); }
  catch (error) {
    console.error('Download job failed:', error.message);
    await job.ctx.reply('پردازش درخواست انجام نشد. / The download job failed.').catch(() => {});
  } finally {
    activeDownloadJobs--;
    startNextQueuedJob();
  }
}
function startNextQueuedJob() {
  while (activeDownloadJobs < maxConcurrentJobs && jobQueue.length) {
    const next = jobQueue.shift();
    void runScheduledJob(next);
  }
}
async function scheduleDownloadJob(ctx, chatId, run) {
  const job = { ctx, chatId: String(chatId), userId: String(ctx.from.id), run, requestId: crypto.randomBytes(5).toString('hex') };
  if (activeDownloadJobs < maxConcurrentJobs) {
    // Detach workers from Telegraf polling so every incoming user's update is handled immediately.
    void runScheduledJob(job);
    return ctx.reply(getLang(ctx) === 'fa'
      ? '✅ درخواستت ثبت شد و پردازش شروع شد. نتیجه را همین‌جا دریافت می‌کنی.'
      : '✅ Your request is accepted and processing has started. I will send the result here.');
  }
  if (jobQueue.length >= maxQueuedJobs) {
    return ctx.reply('صف دانلود پر است؛ کمی بعد دوباره تلاش کن. / Download queue is full. Try again later.');
  }
  jobQueue.push(job);
  return ctx.reply('⏳ درخواستت در صف دانلود قرار گرفت. جایگاه: ' + jobQueue.length + ' / Your download is queued. Position: ' + jobQueue.length);
}

async function executeMediaRequest(request, options = {}) {
  const { ctx, url, isYt, isSc, isIg } = request;
  let result;
  try {
    await ctx.reply(getLang(ctx) === 'fa' ? '⏬ پردازش درخواستت شروع شد…' : '⏬ Your request is now processing…');
    const downloadConfig = isYt ? { ...config, youtubeCookieMode: settings.youtubeCookieMode || config.youtubeCookieMode, youtubeUseCookies: settings.youtubeCookiesEnabled && await hasYoutubeCookies() } : config;
    if (isYt && options.audio) {
      result = await downloadYouTubeAudio(url, downloadConfig);
    } else if (isYt) {
      result = await downloadYouTube(url, options.quality || '720p', downloadConfig);
    } else if (isIg) {
      result = await downloadInstagram(url, downloadConfig);
    } else {
      result = await downloadSoundCloud(url, downloadConfig, options.bitrate || 320);
    }
    const mediaFiles = Array.isArray(result.files) ? result.files : [result.file];
    const platformName = isYt ? (options.audio ? 'YouTube Audio' : 'YouTube Video') : (isIg ? 'Instagram' : 'SoundCloud');
    for (let i = 0; i < mediaFiles.length; i++) {
      const itemTitle = i === 0 ? (result.title || 'Media') : ((result.title || platformName) + ' (' + (i + 1) + '/' + mediaFiles.length + ')');
      const instagramCaption = isIg && i === 0 ? String(result.postCaption || result.captionText || '') : '';
      await uploadMedia(ctx, mediaFiles[i], itemTitle, platformName, result.qualityLabel || options.quality, instagramCaption);
      if (instagramCaption.length > 850) {
        const remainder = instagramCaption.slice(850);
        for (let offset = 0; offset < remainder.length; offset += 3900) {
          await ctx.reply(remainder.slice(offset, offset + 3900));
        }
      }
      await analytics.record(ctx, 'success', {
        platform: isYt ? 'youtube' : isIg ? 'instagram' : 'soundcloud',
        url, title: itemTitle,
        quality: isYt ? (options.audio ? 'audio' : options.quality || '720p') : isSc ? (options.bitrate || 320) + ' kbps' : null
      });
    }
  } catch (error) {
    await analytics.record(ctx, 'failure', { platform: isYt ? 'youtube' : isIg ? 'instagram' : 'soundcloud', url, status: 'failed' }).catch(() => {});
    await ctx.reply(t(ctx).fail + '\n' + String(error.message).slice(0, 900)).catch(() => {});
  } finally {
    if (result && result.cleanup) await result.cleanup().catch(() => {});
  }
}

async function processLink(ctx, url) {
  if (!url) return;
  let safe;
  try { safe = assertSupportedUrl(url); }
  catch { return ctx.reply(t(ctx).bad); }
  const host = new URL(safe).hostname.toLowerCase().replace(/^www\./, '');
  const isYt = ['youtube.com','m.youtube.com','youtu.be','music.youtube.com'].includes(host);
  const isSc = ['soundcloud.com','m.soundcloud.com','on.soundcloud.com'].includes(host);
  const isIg = ['instagram.com','m.instagram.com'].includes(host);
  const chatId = String(ctx.chat.id);
  const request = { ctx, chatId, userId: String(ctx.from.id), url: safe, isYt, isSc, isIg, platform: isYt ? 'youtube' : isSc ? 'soundcloud' : 'instagram' };

  if (isIg && isInstagramProfileUrl(safe)) {
    return scheduleDownloadJob(ctx, chatId, async () => {
      try {
        await ctx.reply(t(ctx).working);
        const profile = await getInstagramProfile(safe, config);
        const fa = getLang(ctx) === 'fa';
        const lines = [fa ? '📸 اطلاعات پروفایل اینستاگرام' : '📸 Instagram profile', '👤 @' + profile.username];
        if (profile.name) lines.push((fa ? 'نام: ' : 'Name: ') + profile.name);
        if (profile.followers != null) lines.push((fa ? 'دنبال‌کننده‌ها: ' : 'Followers: ') + profile.followers);
        if (profile.posts != null) lines.push((fa ? 'تعداد پست‌ها: ' : 'Posts: ') + profile.posts);
        if (profile.following != null) lines.push((fa ? 'دنبال‌شوندگان: ' : 'Following: ') + profile.following);
        if (profile.is_private != null) lines.push((fa ? 'خصوصی: ' : 'Private: ') + (profile.is_private ? 'بله' : 'خیر'));
        if (profile.is_verified) lines.push(fa ? 'تأییدشده: بله' : 'Verified: Yes');
        if (profile.biography || profile.description) lines.push('\n' + (profile.biography || profile.description).slice(0, 700));
        lines.push(fa ? '\nبرای دانلود، لینک مستقیم یک Reel یا Post را ارسال کن.' : '\nTo download media, send a direct Reel or Post URL.');
        const caption = lines.join('\n');
        if (profile.thumbnail) return ctx.replyWithPhoto(profile.thumbnail, { caption: caption.slice(0, 1000) });
        return ctx.reply(caption);
      } catch (error) { return ctx.reply(t(ctx).fail + '\n' + String(error.message).slice(0, 700)); }
    });
  }

  if (isSc || isYt) {
    const requestId = crypto.randomBytes(5).toString('hex');
    pendingSelections.set(requestId, request);
    if (isSc) {
      return ctx.reply('🎧 کیفیت خروجی آهنگ SoundCloud را برای این درخواست انتخاب کن:', Markup.inlineKeyboard([
        [Markup.button.callback('🎵 MP3 128 kbps', 'scq_' + requestId + '_128')],
        [Markup.button.callback('🎧 MP3 320 kbps', 'scq_' + requestId + '_320')]
      ]));
    }
    return ctx.reply(t(ctx).quality, Markup.inlineKeyboard([
      ['240p','360p'], ['480p','720p'], ['1080p']
    ].map(row => row.map(q => Markup.button.callback('🎞 ' + q, 'q_' + requestId + '_' + q))).concat([
      [Markup.button.callback('🎵 فقط صدای ویدیو', 'a_audio_' + requestId)]
    ])));
  }

  if (isIg) {
    return scheduleDownloadJob(ctx, chatId, () => executeMediaRequest(request));
  }
  return ctx.reply(t(ctx).bad);
}
bot.on('text', async ctx => {
  const value = ctx.message.text.trim();
  const cookieUserId = String(ctx.from.id);
  if (pendingCookieUpload.has(cookieUserId) && isAdmin(ctx) && ctx.chat.type === 'private' && !value.startsWith('/')) {
    let deleted = false;
    try { deleted = await ctx.deleteMessage(); }
    catch (error) { console.warn('Could not delete sensitive YouTube cookie message:', error.message); }
    if (!deleted) {
      pendingCookieUpload.delete(cookieUserId);
      pendingCookieTextParts.delete(cookieUserId);
      clearTimeout(pendingCookieTextTimers.get(cookieUserId));
      pendingCookieTextTimers.delete(cookieUserId);
      return ctx.reply('⚠️ پیام حاوی کوکی حذف نشد؛ برای امنیت، آن را دستی از چت پاک کن و سپس دوباره ارسال کن.');
    }
    const parts = pendingCookieTextParts.get(cookieUserId) || [];
    const chunk = value.trim();
    if (chunk) parts.push(chunk);
    if (Buffer.byteLength(parts.join('\n'), 'utf8') > 1024 * 1024) {
      pendingCookieUpload.delete(cookieUserId);
      pendingCookieTextParts.delete(cookieUserId);
      clearTimeout(pendingCookieTextTimers.get(cookieUserId));
      pendingCookieTextTimers.delete(cookieUserId);
      return ctx.reply('❌ حجم متن کوکی از ۱ مگابایت بیشتر شد؛ ارسال لغو شد.');
    }
    pendingCookieTextParts.set(cookieUserId, parts);
    clearTimeout(pendingCookieTextTimers.get(cookieUserId));
    await ctx.reply('✅ دریافت شد. اگر بخش دیگری بفرستی، به متن اضافه می‌کنم؛ پس از پایان ارسال، حدود ۸ ثانیه صبر می‌کنم و خودکار ذخیره می‌کنم.');
    pendingCookieTextTimers.set(cookieUserId, setTimeout(async () => {
      const current = pendingCookieTextParts.get(cookieUserId);
      if (!pendingCookieUpload.has(cookieUserId) || !current) return;
      pendingCookieTextTimers.delete(cookieUserId);
      try { validateYoutubeCookieText(current.join('\n')); }
      catch (error) {
        await ctx.reply('متن هنوز کامل یا معتبر نیست. اگر ادامه دارد، بخش بعدی را بفرست؛ بعد از آخرین بخش دوباره خودکار بررسی می‌کنم. برای لغو: /cancel_cookies');
        return;
      }
      pendingCookieUpload.delete(cookieUserId);
      pendingCookieTextParts.delete(cookieUserId);
      await saveYoutubeCookieText(ctx, current.join('\n'));
    }, 8000));
    return;
  }
  if (pendingInstagramCookieUpload.has(cookieUserId) && isAdmin(ctx) && ctx.chat.type === 'private' && !value.startsWith('/')) {
    let deleted = false;
    try { deleted = await ctx.deleteMessage(); }
    catch (error) { console.warn('Could not delete sensitive Instagram cookie message:', error.message); }
    if (!deleted) {
      pendingInstagramCookieUpload.delete(cookieUserId);
      pendingInstagramCookieTextParts.delete(cookieUserId);
      clearTimeout(pendingInstagramCookieTextTimers.get(cookieUserId));
      pendingInstagramCookieTextTimers.delete(cookieUserId);
      return ctx.reply('⚠️ پیام حاوی Session اینستاگرام حذف نشد؛ برای امنیت، آن را دستی از چت پاک کن و سپس دوباره ارسال کن.');
    }
    const parts = pendingInstagramCookieTextParts.get(cookieUserId) || [];
    const chunk = value.trim();
    if (chunk) parts.push(chunk);
    if (Buffer.byteLength(parts.join('\n'), 'utf8') > 1024 * 1024) {
      pendingInstagramCookieUpload.delete(cookieUserId);
      pendingInstagramCookieTextParts.delete(cookieUserId);
      clearTimeout(pendingInstagramCookieTextTimers.get(cookieUserId));
      pendingInstagramCookieTextTimers.delete(cookieUserId);
      return ctx.reply('❌ حجم متن Session اینستاگرام از ۱ مگابایت بیشتر شد؛ ارسال لغو شد.');
    }
    pendingInstagramCookieTextParts.set(cookieUserId, parts);
    clearTimeout(pendingInstagramCookieTextTimers.get(cookieUserId));
    await ctx.reply('✅ دریافت شد. اگر بخش دیگری بفرستی، به متن اضافه می‌کنم؛ پس از پایان ارسال، حدود ۸ ثانیه صبر می‌کنم و خودکار ذخیره می‌کنم.');
    pendingInstagramCookieTextTimers.set(cookieUserId, setTimeout(async () => {
      const current = pendingInstagramCookieTextParts.get(cookieUserId);
      if (!pendingInstagramCookieUpload.has(cookieUserId) || !current) return;
      pendingInstagramCookieTextTimers.delete(cookieUserId);
      try { validateInstagramCookieText(current.join('\n')); }
      catch (error) {
        await ctx.reply('متن Session هنوز کامل یا معتبر نیست. اگر ادامه دارد، بخش بعدی را بفرست؛ بعد از آخرین بخش دوباره خودکار بررسی می‌کنم. برای لغو: /cancel_cookies');
        return;
      }
      pendingInstagramCookieUpload.delete(cookieUserId);
      pendingInstagramCookieTextParts.delete(cookieUserId);
      await saveInstagramCookieText(ctx, current.join('\n'));
    }, 8000));
    return;
  }
  const pendingProvider = providerKeyPending.get(String(ctx.from.id));
  if (pendingProvider && ctx.chat.type === 'private' && !value.startsWith('/')) {
    providerKeyPending.delete(String(ctx.from.id));
    await ctx.deleteMessage().catch(() => {});
    try {
      await providerStore.add({ ...pendingProvider, apiKey: value });
      return ctx.reply('✅ Provider ثبت شد و کلید API به‌صورت رمزنگاری‌شده ذخیره شد.\n⚠️ این Provider فعلاً در حالت ثبت‌شده/غیرفعال است؛ برای استفاده واقعی باید Adapter مخصوص API نوشته و تست شود. کلید را دوباره ارسال نکن.');
    } catch (e) { return ctx.reply('ثبت Provider انجام نشد: ' + e.message); }
  }
  if (value.startsWith('/')) return;
  const urlMatch = value.match(/https?:\/\/[^\s<>]+/i);
  const submittedUrl = urlMatch ? urlMatch[0].replace(/[),.!?]+$/, '') : value;
  const id = String(ctx.chat.id);
  try {
    const safe = assertSupportedUrl(submittedUrl);
    const host = new URL(safe).hostname.replace(/^www\./,'');
    const isYt = ['youtube.com','m.youtube.com','youtu.be','music.youtube.com'].includes(host);
    const isSc = ['soundcloud.com','m.soundcloud.com','on.soundcloud.com'].includes(host);
    const isIg = ['instagram.com','m.instagram.com'].includes(host);
    const platformKey = isYt ? 'youtube' : isSc ? 'soundcloud' : 'instagram';
    await analytics.record(ctx, 'link', { platform: platformKey, url: safe, status: 'submitted' });
    const gate = requestGate(ctx);
    if (!gate.ok) return ctx.reply(getLang(ctx) === 'fa' ? `🛡️ برای جلوگیری از فشار روی ربات، ارسال لینک محدود شده است. لطفاً ${gate.wait} ثانیه دیگر دوباره تلاش کن.` : `🛡️ To protect the bot from overload, link requests are rate-limited. Please try again in ${gate.wait} seconds.`);
    return processLink(ctx,safe);
  } catch { return ctx.reply(t(ctx).bad); }
});
bot.catch(err => console.error('Telegram bot error:',err.message));
const publicBotCommands = [
  { command: 'start', description: 'شروع و نمایش منوی اصلی' },
  { command: 'language', description: 'تغییر زبان ربات' },
  { command: 'cancel', description: 'لغو درخواست یا دانلود' }
];
const adminBotCommands = [
  ...publicBotCommands,
  { command: 'admin', description: 'باز کردن پنل مدیریت' },
  { command: 'status', description: 'وضعیت سرویس ربات' },
  { command: 'users', description: 'آمار کاربران و دانلودها' },
  { command: 'user', description: 'جزئیات یک کاربر با شناسه' },
  { command: 'report', description: 'دریافت گزارش کامل TXT' },
  { command: 'providers', description: 'وضعیت موتورهای دانلود و APIها' },
  { command: 'provider_add', description: 'ثبت API Provider سفارشی' },
  { command: 'provider_enable', description: 'فعال‌سازی Provider آماده' },
  { command: 'cancel_provider', description: 'لغو ثبت API Provider' },
  { command: 'forcejoin_on', description: 'فعال‌کردن عضویت اجباری' },
  { command: 'forcejoin_off', description: 'غیرفعال‌کردن عضویت اجباری' },
  { command: 'channels', description: 'نمایش کانال‌های عضویت اجباری' },
  { command: 'addchannel', description: 'افزودن کانال عضویت اجباری' },
  { command: 'removechannel', description: 'حذف کانال عضویت اجباری' },
  { command: 'youtube_cookies', description: 'مدیریت کوکی YouTube' },
  { command: 'instagram_cookies', description: 'مدیریت Session اینستاگرام' }
];
async function configureBotCommandMenu() {
  await bot.telegram.setMyCommands(publicBotCommands, { scope: { type: 'all_private_chats' }, language_code: 'fa' });
  await bot.telegram.setMyCommands([
    { command: 'start', description: 'Start and show the main menu' },
    { command: 'language', description: 'Change bot language' },
    { command: 'cancel', description: 'Cancel the current request' }
  ], { scope: { type: 'all_private_chats' }, language_code: 'en' });
  for (const adminId of adminAccess.list()) {
    const ownerCommandsFa = [{ command: 'admins', description: 'فهرست ادمین‌ها' }, { command: 'addadmin', description: 'افزودن ادمین (مالک اصلی)' }, { command: 'removeadmin', description: 'حذف ادمین (مالک اصلی)' }, { command: 'reset_reports', description: 'ریست کامل آمار و گزارش‌ها' }];
    const ownerCommandsEn = [{ command: 'admins', description: 'List bot admins' }, { command: 'addadmin', description: 'Add an admin (owner only)' }, { command: 'removeadmin', description: 'Remove an admin (owner only)' }, { command: 'reset_reports', description: 'Reset all analytics and reports (owner only)' }];
    const commandsFa = adminAccess.isOwner(adminId) ? [...adminBotCommands, ...ownerCommandsFa] : adminBotCommands;
    const commandsEn = [
      { command: 'start', description: 'Start and show the main menu' },
      { command: 'language', description: 'Change bot language' },
      { command: 'cancel', description: 'Cancel the current request' },
      { command: 'admin', description: 'Open admin panel' },
      { command: 'status', description: 'Bot service status' },
      { command: 'users', description: 'User and download statistics' },
      { command: 'user', description: 'Show user details by Telegram ID' },
      { command: 'report', description: 'Download full TXT report' },
      { command: 'providers', description: 'Show download engines and API providers' },
      { command: 'provider_add', description: 'Register a custom API provider' },
      { command: 'provider_enable', description: 'Enable a ready provider adapter' },
      { command: 'cancel_provider', description: 'Cancel provider registration' },
      { command: 'forcejoin_on', description: 'Enable forced channel membership' },
      { command: 'forcejoin_off', description: 'Disable forced channel membership' },
      { command: 'channels', description: 'List required channels' },
      { command: 'addchannel', description: 'Add a required channel' },
      { command: 'removechannel', description: 'Remove a required channel' },
      { command: 'youtube_cookies', description: 'Manage YouTube cookies' },
      { command: 'instagram_cookies', description: 'Manage Instagram session' }
    ];
    if (adminAccess.isOwner(adminId)) commandsEn.push(...ownerCommandsEn);
    await bot.telegram.setMyCommands(commandsFa, { scope: { type: 'chat', chat_id: Number(adminId) }, language_code: 'fa' });
    await bot.telegram.setMyCommands(commandsEn, { scope: { type: 'chat', chat_id: Number(adminId) }, language_code: 'en' });
  }
  await bot.telegram.setChatMenuButton({ menu_button: { type: 'commands' } });
}
Promise.all([loadSettings(), analytics.init(), providerStore.init(), adminAccess.init()]).then(() => configureBotCommandMenu().then(() => bot.launch()).then(() => console.log('YIS Downloader is running.'))).catch(error => {
  console.error('Could not initialize bot settings:',error); process.exit(1);
});
process.once('SIGINT',() => bot.stop('SIGINT'));
process.once('SIGTERM',() => bot.stop('SIGTERM'));
