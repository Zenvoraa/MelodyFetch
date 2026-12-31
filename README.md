# YIS Downloader

ربات تلگرام برای دریافت محتوای عمومی و مجاز از YouTube، SoundCloud و Instagram با رابط فارسی و انگلیسی.

**شاخه رسمی پروژه: `main`**

> فقط محتوایی را دریافت کنید که مالک آن هستید یا اجازه قانونی و صریح برای دریافت آن را دارید. این پروژه DRM یا کنترل‌های دسترسی پلتفرم‌ها را دور نمی‌زند.

## شروع سریع روی Ubuntu / Debian

برای نصب خودکار روی سرور Ubuntu یا Debian، دسترسی root یا sudo و یک ترمینال تعاملی SSH لازم است.

### نصب خودکار

کد زیر را کامل کپی و در ترمینال سرور اجرا کنید:

```bash
curl -fsSL https://raw.githubusercontent.com/Zenvoraa/MelodyFetch/main/scripts/install.sh | sudo bash
```

نصب‌کننده پیش‌نیازها و سرویس‌ها را نصب و راه‌اندازی می‌کند و اطلاعات اولیه را در ترمینال می‌پرسد:
- Telegram Bot Token از @BotFather
- شناسه عددی مالک اصلی (اختیاری؛ قابل تنظیم در ادامه)
- Telegram API ID و API Hash از https://my.telegram.org/apps برای ارسال فایل‌های بزرگ از طریق Local Bot API

**امنیت:** توکن ربات، API Hash و کوکی‌ها را فقط در ترمینال امن سرور وارد کنید؛ آن‌ها را در چت، Issue یا مخزن عمومی منتشر نکنید.

### به‌روزرسانی

```bash
curl -fsSL "https://raw.githubusercontent.com/Zenvoraa/MelodyFetch/main/scripts/update.sh?nocache=$(date +%s)" | sudo bash
```

به‌روزرسانی آخرین کد شاخه `main` را دریافت می‌کند. فایل `.env`، تنظیمات `data/`، کوکی‌ها و داده‌های کاربر حفظ می‌شوند.

### حذف پروژه

```bash
curl -fsSL https://raw.githubusercontent.com/Zenvoraa/MelodyFetch/main/scripts/uninstall.sh | sudo bash
```

برای تأیید حذف باید عبارت `REMOVE` را وارد کنید. سرویس‌ها، فایل‌های پروژه، تنظیمات و وابستگی‌های اختصاصی پروژه حذف می‌شوند. بسته‌های عمومی سیستم‌عامل مانند Node.js، Python، FFmpeg و Git برای جلوگیری از آسیب به برنامه‌های دیگر سرور حفظ می‌شوند.

---

## نصب دستی (بدون اسکریپت نصب)

اگر نمی‌خواهید `install.sh` را اجرا کنید، می‌توانید سورس پروژه را خودتان دانلود و مراحل نصب را دستی انجام دهید. این راهنما برای Ubuntu / Debian و معماری x86_64 نوشته شده است.

**توجه:** «بدون اسکریپت نصب» به معنی نصب دستی است، نه نصب کاملاً بدون اینترنت. دریافت وابستگی‌های npm و Python و فایل اجرایی Local Telegram Bot API در این روش همچنان به اینترنت نیاز دارد.

### ۱. نصب پیش‌نیازهای سیستم

```bash
sudo apt update
sudo apt install -y git curl ca-certificates python3 python3-venv ffmpeg
```

Node.js نسخه 22 یا بالاتر و npm نیز باید نصب باشند:

```bash
node --version
npm --version
```

اگر Node.js نصب نیست یا نسخه آن کمتر از 22 است، ابتدا نسخه جدید Node.js را نصب کنید.

### ۲. دانلود سورس پروژه

می‌توانید از صفحه اصلی GitHub گزینه **Code → Download ZIP** را انتخاب کنید و فایل ZIP شاخه `main` را روی سرور منتقل و Extract کنید؛ یا با Git دستورهای زیر را اجرا کنید:

```bash
git clone --depth 1 --branch main https://github.com/Zenvoraa/MelodyFetch.git
cd MelodyFetch
```

اگر ZIP دانلود کرده‌اید، وارد پوشه‌ای شوید که فایل `package.json` داخل آن قرار دارد.

### ۳. نصب وابستگی‌های Python

```bash
python3 -m venv .venv
source .venv/bin/activate
python -m pip install --upgrade pip
python -m pip install --upgrade yt-dlp instaloader gallery-dl "bgutil-ytdlp-pot-provider==2.0.2"
```

### ۴. راه‌اندازی PO Token Provider

برای آماده‌سازی Provider محلی YouTube:

```bash
git clone --depth 1 --branch 2.0.2 https://github.com/Brainicism/bgutil-ytdlp-pot-provider.git .pot-provider-src
cd .pot-provider-src/server
npm ci
npx tsc
cd ../..
```

در حالت اجرای دستی، Provider را در ترمینال جداگانه اجرا کنید:

```bash
node .pot-provider-src/server/build/main.js --host 127.0.0.1 --port 4416
```

این ترمینال باید هنگام استفاده از ربات باز بماند.

### ۵. نصب وابستگی‌های Node.js و ساخت تنظیمات

```bash
npm install --omit=dev
cp .env.example .env
```

فایل `.env` را با ویرایشگر متنی باز کنید و مقادیر لازم را وارد کنید:

- `BOT_TOKEN`: توکن ربات از BotFather
- `ADMIN_CHAT_IDS`: شناسه عددی مالک اصلی؛ می‌تواند فعلاً خالی بماند و بعداً تنظیم شود.
- `TELEGRAM_API_ID` و `TELEGRAM_API_HASH`: اطلاعات https://my.telegram.org/apps برای Local Bot API.
- `YTDLP_PATH`: مسیر yt-dlp داخل محیط مجازی؛ در Ubuntu مقدار `.venv/bin/yt-dlp` است.
- `DOWNLOAD_DIR`: مسیر فایل‌های موقت دانلود؛ مقدار پیش‌فرض قابل استفاده است.

از فایل `.env` و مقادیر محرمانه آن محافظت کنید:

```bash
chmod 600 .env
```

### ۶. راه‌اندازی Local Telegram Bot API برای فایل‌های بزرگ

پروژه برای ارسال فایل‌های بزرگ از Local Telegram Bot API روی `127.0.0.1:8081` استفاده می‌کند. نسخه آماده این فایل اجرایی فعلاً برای Linux x86_64 منتشر شده است.

برای نصب و پیکربندی این جزء، پس از تکمیل مراحل بالا، دستور زیر را از پوشه اصلی پروژه اجرا کنید:

```bash
sudo bash scripts/setup-local-bot-api.sh
```

این اسکریپت فقط Local Telegram Bot API را نصب و بررسی می‌کند؛ نصب اصلی پروژه در مراحل بالا به‌صورت دستی انجام شده است. اطلاعات API ID و API Hash باید در فایل `.env` وارد شده باشند یا هنگام اجرای این مرحله در ترمینال پرسیده می‌شوند.

**نکته مهم:** Local Bot API را فقط روی localhost نگه دارید و پورت 8081 را روی اینترنت عمومی باز نکنید.

### ۷. بررسی و اجرای ربات

در پوشه اصلی پروژه:

```bash
npm run check
npm test
npm start
```

برای اجرای دستی، فرایند ربات و فرایند PO Token Provider باید فعال بمانند. با بستن ترمینال یا توقف فرایندها، ربات از دسترس خارج می‌شود. برای اجرای دائمی روی سرور، نصب خودکار توصیه می‌شود؛ چون سرویس‌های systemd و راه‌اندازی خودکار پس از Restart را نیز تنظیم می‌کند.

---

## اجرای محلی برای توسعه

برای توسعه و تست سورس، Node.js 22 یا بالاتر، npm، Python 3، FFmpeg و Git لازم است. سورس را دانلود کنید و مراحل نصب وابستگی‌های Node.js و Python و PO Token Provider را مطابق بخش نصب دستی انجام دهید.

در حال حاضر فایل اجرایی آماده Local Telegram Bot API این مخزن برای Linux x86_64 منتشر شده است؛ بنابراین اجرای کامل قابلیت ارسال فایل‌های بزرگ روی Windows به نصب جداگانه و سازگار Local Bot API نیاز دارد. تست‌های کد و بررسی سینتکس را می‌توانید بدون راه‌اندازی ربات تلگرام اجرا کنید:

```bash
npm run check
npm test
```

## استفاده از ربات

1. ربات را در تلگرام باز کنید و Start را بزنید.
2. لینک ویدیو یا آهنگ را مستقیماً در چت بفرستید؛ پلتفرم خودکار تشخیص داده می‌شود.
3. برای YouTube کیفیت ویدیو را انتخاب کنید (از 240p تا 1080p) یا گزینه فقط صدا را بزنید.
4. برای SoundCloud کیفیت خروجی MP3 را انتخاب کنید (128 یا 320 kbps).
5. لینک‌های عمومی و قابل‌دسترسی Instagram مانند Reel و Post پردازش می‌شوند.
6. فایل نهایی در همان گفت‌وگو ارسال می‌شود.

زبان رابط را با دستور `/language` تغییر دهید.

### محدودیت‌ها و نکات دانلود

- کیفیت‌های YouTube به ویدیو و فرمت‌های در دسترس بستگی دارند؛ وجود گزینه 1080p تضمین نمی‌کند هر ویدیو نسخه 1080p داشته باشد.
- SoundCloud فقط ترک‌های عمومی و قابل‌دسترسی را دریافت می‌کند. خروجی 320 kbps کیفیتی فراتر از منبع اصلی ایجاد نمی‌کند.
- بعضی محتواهای Instagram ممکن است به Session معتبر و مجاز نیاز داشته باشند؛ محتوای خصوصی یا غیرقابل‌دسترسی قابل دریافت نیست.
- PO Token و کوکی معتبر تضمین موفقیت همه دانلودهای YouTube نیستند.
- فایل‌های بزرگ از Local Telegram Bot API ارسال می‌شوند. سقف پیش‌فرض برنامه ۱۹۰۰ مگابایت است.
- فایل دانلودشده روی VPS موقتاً برای پردازش و آپلود نگهداری و پس از تحویل موفق پاک می‌شود.

## صف دانلود و پاسخ‌گویی

در تنظیم پیش‌فرض، حداکثر **۳ دانلود هم‌زمان برای کل ربات** اجرا می‌شود و حداکثر **۵۰ درخواست دیگر** در صف مشترک منتظر می‌مانند. این محدودیت بین همه کاربران مشترک است؛ هر کاربر می‌تواند حتی هنگام دانلود یا انتظار درخواست قبلی، لینک جدید بفرستد و انتخاب کیفیت هر لینک مستقل نگهداری می‌شود. درخواست‌ها به ترتیب ورود وارد صف می‌شوند و نتیجه هر درخواست فقط در گفت‌وگوی همان کاربر ارسال می‌شود. دریافت لینک و پاسخ به فرمان‌های ربات هنگام دانلودهای فعال مسدود نمی‌شود. سقف‌ها با `MAX_CONCURRENT_JOBS` و `MAX_QUEUED_JOBS` در `.env` قابل تنظیم هستند.

صف در حافظه فرایند نگهداری می‌شود؛ بنابراین با Restart سرویس، درخواست‌های منتظر ممکن است از دست بروند.

## پنل مدیریت

مالک اصلی در گفت‌وگوی خصوصی با ربات دستور `/admin` را اجرا کند.

### دستورات عمومی مدیریت

| دستور | توضیح |
|---|---|
| `/admin` | نمایش پنل مدیریت |
| `/status` | وضعیت ربات و صف دانلود |
| `/users` | آمار کلی کاربران و دانلودها |
| `/user <telegram_id>` | خلاصه فعالیت یک کاربر |
| `/report` | دریافت گزارش متنی کاربران و رویدادها |
| `/youtube_cookies` | مدیریت کوکی YouTube |
| `/instagram_cookies` | مدیریت Session اینستاگرام |
| `/channels` | نمایش کانال‌های عضویت اجباری |
| `/addchannel @username` | افزودن کانال |
| `/removechannel @username` | حذف کانال |
| `/forcejoin_on` | فعال کردن عضویت اجباری |
| `/forcejoin_off` | غیرفعال کردن عضویت اجباری |

برای فعال کردن عضویت اجباری، ربات باید در کانال‌های موردنظر ادمین باشد. این قابلیت به‌صورت پیش‌فرض خاموش است.

### انتخاب روش کوکی YouTube (Chrome یا دستی)

از دستور `/youtube_cookies` در گفت‌وگوی خصوصی با ربات، روش دریافت کوکی را انتخاب کن. هر سه حالت در پنل دکمه دارند:

| حالت | رفتار |
|---|---|
| **کوکی دستی (Manual)** | همان روش قبلی؛ فایل Netscape `cookies.txt` را در تلگرام ارسال کن یا متن آن را Paste کن. |
| **Chrome خودکار (Chrome)** | yt-dlp کوکی را مستقیماً از پروفایل دائمی Chrome روی VPS می‌خواند؛ نیازی به Export و ارسال کوکی در تلگرام نیست. |
| **ترکیبی (Auto)** | ابتدا Chrome را امتحان می‌کند و اگر خواندن/دانلود از Chrome ناموفق بود، فایل کوکی دستی ذخیره‌شده را امتحان می‌کند. برای این حالت باید هر دو روش آماده باشند. |

#### راه‌اندازی Chrome روی Ubuntu / Debian

این مرحله فقط یک‌بار و با دسترسی root اجرا می‌شود:

```bash
cd /opt/melodyfetch
sudo bash scripts/setup-chrome.sh
```

اسکریپت Google Chrome، پروفایل دائمی و سرویس‌های systemd را می‌سازد. رابط VNC/noVNC فقط روی `127.0.0.1` گوش می‌دهد و نباید پورت‌های 5900 یا 6080 را روی اینترنت عمومی باز کنی. برای خواندن مطمئن دیتابیس کوکی، helper محدود و قفل‌دار نصب می‌شود: هنگام هر دانلود YouTube در حالت Chrome، فقط سرویس Chrome موقتاً متوقف می‌شود، yt-dlp کوکی را استخراج می‌کند و سپس Chrome خودکار دوباره بالا می‌آید. خواندن هم‌زمان چند پروفایل Chrome با قفل سیستم‌عامل سریالی می‌شود؛ بقیه دانلودها و ربات متوقف نمی‌شوند.

برای ورود اولیه، روی کامپیوتر یک SSH Local Port Forward بساز:
- Local port: `6080`
- Remote host: `127.0.0.1`
- Remote port: `6080`
- SSH server: IP سرور، SSH port: `22`

سپس در مرورگر همان کامپیوتر آدرس `http://127.0.0.1:6080/vnc.html` را باز کن، رمز VNC را وارد کن و در Chrome به YouTube برو و وارد حساب خودت شو. اتصال SSH و تونل را تا پایان ورود باز نگه دار.

پس از ورود، روش Chrome را از پنل تلگرام انتخاب کن. مسیر پیش‌فرض پروفایل:
`/opt/melodyfetch/data/chrome-profile`

#### انتخاب روش از ترمینال (Shell)

از ریشه پروژه، با دسترسی root:

```bash
sudo bash scripts/youtube-cookie-mode.sh chrome
sudo bash scripts/youtube-cookie-mode.sh manual
sudo bash scripts/youtube-cookie-mode.sh auto
```

- `chrome`: فقط پروفایل Chrome.
- `manual`: فقط فایل دستی؛ ابتدا باید آن را از تلگرام بارگذاری کرده باشی.
- `auto`: Chrome اولویت دارد و فایل دستی جایگزین است؛ هر دو باید آماده باشند.

تنظیمات در `data/settings.json` ذخیره می‌شوند و با Restart یا Update باقی می‌مانند. متغیرهای `YOUTUBE_COOKIE_MODE` و `YOUTUBE_CHROME_PROFILE_PATH` در `.env` برای مقدار اولیه و تغییر مسیر پروفایل قابل استفاده‌اند؛ انتخاب انجام‌شده در پنل تلگرام در `settings.json` نگهداری می‌شود.

#### مدیریت سرویس‌ها

```bash
sudo systemctl status melodyfetch-chrome --no-pager
sudo systemctl status melodyfetch-vnc --no-pager
sudo systemctl status melodyfetch-novnc --no-pager
sudo journalctl -u melodyfetch-chrome -n 50 --no-pager
```

اگر نشست Google منقضی یا باطل شود، باید دوباره از طریق Chrome وارد حساب شوی؛ هیچ روش محلی نمی‌تواند ورود مجدد گوگل را تضمین کند. Chrome و کوکی‌ها را فقط روی سرور مورداعتماد خودت نگه دار. کوکی‌ها معادل اطلاعات دسترسی حساب هستند.

### مالک اصلی و ادمین‌های فرعی

اولین شناسه در `ADMIN_CHAT_IDS` مالک اصلی است. مالک اصلی می‌تواند ادمین فرعی اضافه یا حذف کند. ادمین فرعی به ابزارهای مدیریتی عادی دسترسی دارد، اما اجازه مدیریت فهرست ادمین‌ها و ریست گزارش‌ها را ندارد.

| دستور | توضیح |
|---|---|
| `/admins` | نمایش مالک و ادمین‌های فرعی (فقط مالک) |
| `/addadmin <telegram_id>` | افزودن ادمین فرعی (فقط مالک) |
| `/removeadmin <telegram_id>` | حذف ادمین فرعی (فقط مالک) |
| `/reset_reports` | پاک‌کردن آمار و شروع دوباره گزارش‌گیری (فقط مالک) |

ریست گزارش‌ها پس از تأیید، تاریخچه آماری کاربران، لینک‌ها و رویدادهای دانلود را پاک می‌کند. تنظیمات ربات، ادمین‌ها، کوکی‌ها و Providerها حذف نمی‌شوند.

### گزارش فعالیت کاربران

گزارش‌ها می‌توانند شناسه و نام کاربری، لینک ارسالی، عنوان محتوا، پلتفرم، کیفیت، زمان و وضعیت پردازش را ثبت کنند. اطلاعاتی که پیش از فعال شدن ثبت جزئیات ذخیره نشده‌اند، قابل بازسازی نیستند.

## مسیرها و سرویس‌های سرور

| مسیر | کاربرد |
|---|---|
| `/opt/melodyfetch/.env` | توکن‌ها و تنظیمات محرمانه |
| `/opt/melodyfetch/data/` | تنظیمات و داده‌های مدیریتی |
| `/opt/melodyfetch/downloads/` | فایل‌های موقت دانلود |
| `/opt/melodyfetch/.venv/` | محیط مجزای Python |
| `/opt/melodyfetch/.pot-provider-src/` | سورس PO Token Provider |

سرویس‌های نصب خودکار:
- `melodyfetch` — ربات تلگرام
- `melodyfetch-pot-provider` — تولیدکننده محلی PO Token
- `melodyfetch-telegram-api` — Local Telegram Bot API

### بررسی وضعیت و گزارش‌ها

```bash
sudo systemctl status melodyfetch --no-pager
sudo systemctl status melodyfetch-pot-provider --no-pager
sudo systemctl status melodyfetch-telegram-api --no-pager
```

مشاهده گزارش زنده:

```bash
sudo journalctl -u melodyfetch -f
```

راه‌اندازی مجدد:

```bash
sudo systemctl restart melodyfetch
```

## امنیت و حریم خصوصی

- فایل `.env`، Bot Token، API Hash و کوکی‌ها محرمانه‌اند.
- کوکی YouTube و Session اینستاگرام معادل اطلاعات دسترسی حساب هستند.
- Local Telegram Bot API و PO Token Provider باید فقط روی localhost اجرا شوند.
- فقط محتوایی را دریافت کنید که حق دریافت آن را دارید.

## مخزن رسمی

- Repository: https://github.com/Zenvoraa/MelodyFetch
- شاخه اصلی و مرجع کد: `main`
- [دانلود سورس به‌صورت ZIP](https://github.com/Zenvoraa/MelodyFetch/archive/refs/heads/main.zip)
