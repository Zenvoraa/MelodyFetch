# MelodyFetch | ملودی‌فچ

ربات تلگرام برای دریافت محتوای مجاز از YouTube و SoundCloud با رابط فارسی و انگلیسی.

> **توجه:** فقط محتوایی را دریافت کنید که مالک آن هستید یا اجازهٔ قانونی و صریح برای دریافت آن دارید. این پروژه محدودیت‌های دسترسی، DRM، پرداخت یا ورود به حساب را دور نمی‌زند.

## امکانات

- رابط کاربری فارسی و انگلیسی
- انتخاب کیفیت ویدیوی یوتیوب از 240p تا 1080p
- دریافت ترک‌های ساندکلاد فقط در صورتی که API رسمی امکان دانلود آن‌ها را ارائه کند
- ارسال فایل در تلگرام و پاک‌سازی فایل‌های موقت
- محدودیت حجم فایل و تعداد پردازش‌های هم‌زمان
- عضویت اجباری در کانال‌ها به‌صورت اختیاری؛ این قابلیت در حالت پیش‌فرض خاموش است
- نصب‌کننده، حذف‌کننده و به‌روزرسان مخصوص Ubuntu و Debian

---

## روش‌های نصب

سه روش برای راه‌اندازی وجود دارد. اگر VPS اوبونتو یا دبیان دارید، روش اول ساده‌ترین گزینه است.

### روش اول: نصب خودکار با یک دستور (پیشنهادی)

با SSH به سرور متصل شوید و دستور زیر را اجرا کنید:

~~~bash
curl -fsSL https://raw.githubusercontent.com/Zenvoraa/MelodyFetch/main/scripts/install.sh | sudo bash
~~~

نصب‌کننده به‌صورت خودکار:
1. پیش‌نیازهای سیستم و Node.js را نصب یا بررسی می‌کند.
2. کاربر سیستمی جداگانه‌ای به نام \`melodyfetch\` ایجاد می‌کند.
3. پروژه را در مسیر \`/opt/melodyfetch\` قرار می‌دهد.
4. محیط مجزای Python و ابزار yt-dlp را نصب می‌کند.
5. وابستگی‌های Node.js را نصب می‌کند.
6. اطلاعات موردنیاز را از شما می‌پرسد.
7. سرویس systemd را ایجاد و اجرا می‌کند.

اطلاعاتی که هنگام نصب پرسیده می‌شوند:

| اطلاعات | ضروری؟ | توضیح |
|---|---|---|
| توکن ربات تلگرام | بله | از ربات [@BotFather](https://t.me/BotFather) دریافت کنید. |
| شناسه عددی ادمین تلگرام | خیر | برای استفاده از دستورات مدیریتی لازم است؛ چند شناسه را با کاما جدا کنید. |
| SoundCloud API Client ID | خیر | برای اتصال به API رسمی ساندکلاد لازم است. |

توکن ربات را فقط در ترمینال امن سرور وارد کنید؛ آن را در چت، Issue یا فایل عمومی GitHub قرار ندهید.

**نصب مجدد:** نصب‌کننده در صورت وجود، فایل \`.env\` و پوشه‌های دانلود و تنظیمات را حفظ می‌کند. سرویس قبلی را متوقف و نسخهٔ جدید فایل‌های پروژه را جایگزین می‌کند.

### روش دوم: نصب دستی از فایل‌های مخزن

اگر نمی‌خواهید از نصب‌کننده استفاده کنید، مراحل زیر را روی VPS دارای Ubuntu یا Debian اجرا کنید. به دسترسی sudo یا root نیاز دارید.

**۱. نصب پیش‌نیازها**

~~~bash
sudo apt update
sudo apt install -y git curl ca-certificates python3 python3-venv ffmpeg
~~~

Node.js نسخهٔ 20 یا بالاتر (ترجیحاً نسخهٔ 24) را از یک منبع معتبر نصب کنید و نسخه‌ها را بررسی کنید:

~~~bash
node --version
npm --version
~~~

**۲. دریافت پروژه و نصب وابستگی‌ها**

~~~bash
sudo git clone https://github.com/Zenvoraa/MelodyFetch.git /opt/melodyfetch
sudo chown -R "$USER":"$USER" /opt/melodyfetch
cd /opt/melodyfetch
npm install --omit=dev
python3 -m venv .venv
.venv/bin/pip install --upgrade pip yt-dlp
mkdir -p downloads data
chmod 700 downloads data
~~~

**۳. تنظیم اطلاعات ربات**

~~~bash
cp .env.example .env
nano .env
~~~

حداقل مقدار \`BOT_TOKEN\` را وارد کنید. برای مدیریت ربات، شناسه عددی تلگرام خود را در \`ADMIN_CHAT_IDS\` قرار دهید. برای ساندکلاد نیز \`SOUNDCLOUD_CLIENT_ID\` را تنظیم کنید.

در نصب دستی، مسیرهای زیر را هم در فایل \`.env\` قرار دهید:

~~~dotenv
DOWNLOAD_DIR=/opt/melodyfetch/downloads
YTDLP_PATH=/opt/melodyfetch/.venv/bin/yt-dlp
~~~

از فایل تنظیمات محافظت کنید:

~~~bash
chmod 600 .env
~~~

**۴. بررسی و اجرای آزمایشی**

~~~bash
npm run check
npm test
npm start
~~~

برای متوقف کردن اجرای آزمایشی، کلیدهای Ctrl+C را بزنید.

**۵. اجرای دائمی با systemd (اختیاری)**

برای اجرای دائمی، کاربر سیستمی و مالکیت پوشه را تنظیم کنید:

~~~bash
sudo useradd --system --home-dir /opt/melodyfetch --shell /usr/sbin/nologin melodyfetch 2>/dev/null || true
sudo chown -R melodyfetch:melodyfetch /opt/melodyfetch
~~~

فایل سرویس را بسازید:

~~~bash
sudo nano /etc/systemd/system/melodyfetch.service
~~~

محتوای زیر را داخل آن قرار دهید:

~~~ini
[Unit]
Description=MelodyFetch Telegram Bot
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
User=melodyfetch
Group=melodyfetch
WorkingDirectory=/opt/melodyfetch
Environment=NODE_ENV=production
ExecStart=/usr/bin/node /opt/melodyfetch/src/index.js
Restart=always
RestartSec=5
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=full
ProtectHome=true
ReadWritePaths=/opt/melodyfetch
UMask=0077

[Install]
WantedBy=multi-user.target
~~~

اگر از کاربر سیستمی دیگری استفاده می‌کنید، مقادیر \`User\` و \`Group\` را متناسب با آن تغییر دهید. سپس سرویس را فعال کنید:

~~~bash
sudo systemctl daemon-reload
sudo systemctl enable --now melodyfetch
sudo systemctl status melodyfetch
~~~

مشاهدهٔ زندهٔ گزارش‌ها:

~~~bash
sudo journalctl -u melodyfetch -f
~~~

### آزمایش محلی روی ویندوز (PowerShell)

برای تست روی کامپیوتر شخصی، Node.js نسخهٔ 20 یا بالاتر، Python و FFmpeg را نصب داشته باشید. سپس PowerShell را در پوشهٔ پروژه باز کنید:

~~~powershell
git clone https://github.com/Zenvoraa/MelodyFetch.git
cd MelodyFetch
npm install
py -3 -m venv .venv
.\.venv\Scripts\python.exe -m pip install --upgrade pip yt-dlp
New-Item -ItemType Directory -Force downloads, data
Copy-Item .env.example .env
notepad .env
~~~

در فایل `.env` مقدار `BOT_TOKEN` را وارد کنید و برای ویندوز مسیر yt-dlp را این‌طور تنظیم کنید:

~~~dotenv
YTDLP_PATH=./.venv/Scripts/yt-dlp.exe
DOWNLOAD_DIR=./downloads
~~~

برای اجرای ربات:

~~~powershell
npm run check
npm test
npm start
~~~

برای توقف ربات `Ctrl+C` را بزنید. پنجرهٔ PowerShell باید هنگام کار ربات باز بماند.

#### کوکی اختیاری YouTube

اگر YouTube برای IP یا نشست شما پیام تأیید ورود/ربات نشان می‌دهد، می‌توانید کوکی حساب خودتان را با روشی امن و محلی در فایل Netscape به نام `cookies.txt` در ریشهٔ پروژه قرار دهید. در `.env` این گزینه را تنظیم کنید:

~~~dotenv
YOUTUBE_COOKIES_PATH=./cookies.txt
~~~

فایل کوکی مانند رمز ورود حساب است: آن را برای دیگران ارسال نکنید، در Issue یا چت قرار ندهید و در Git commit نکنید. فایل `cookies.txt` و فایل‌های مشابه از قبل در `.gitignore` قرار گرفته‌اند. برای استفاده بدون کوکی، مقدار `YOUTUBE_COOKIES_PATH` را خالی بگذارید.

MelodyFetch برای درخواست‌های YouTube از Node.js به‌عنوان JavaScript runtime و مؤلفهٔ EJS از مخزن رسمی `yt-dlp/ejs` استفاده می‌کند. در اولین اجرا ممکن است برای دریافت این مؤلفه به اتصال GitHub نیاز باشد.

### روش سوم: نصب روی هاست یا هاست اشتراکی

این ربات یک برنامهٔ دائمی Node.js است؛ بنابراین روی هاست معمولی PHP یا هاستی که فقط فایل‌های PHP و HTML اجرا می‌کند قابل راه‌اندازی نیست.

هاست شما باید تمام موارد زیر را پشتیبانی کند:

- Node.js نسخهٔ 20 یا بالاتر
- امکان اجرای دائمی برنامه و راه‌اندازی مجدد خودکار آن
- دسترسی SSH یا ترمینال
- Python 3 و امکان ساخت virtual environment
- نصب و اجرای FFmpeg
- اجازهٔ اجرای yt-dlp
- اتصال خروجی HTTPS به تلگرام و APIهای موردنیاز

اگر شرکت هاستینگ شما سرویس واقعی اجرای Node.js به همراه Python و FFmpeg ارائه می‌کند، می‌توانید مراحل روش دوم را با مسیرها و Process Manager همان شرکت تطبیق دهید. دستور اجرای دائمی در هر هاست ممکن است متفاوت باشد.

اگر هاست شما اجازهٔ اجرای پردازش دائمی، Python یا FFmpeg را نمی‌دهد، از VPS با Ubuntu یا Debian استفاده کنید. داشتن دامنه به‌تنهایی برای اجرای این ربات کافی نیست.

---

## عضویت اجباری در کانال‌ها (اختیاری)

این قابلیت در حالت پیش‌فرض **غیرفعال** است. مدیر ربات می‌تواند آن را فعال کند و چند کانال را به فهرست عضویت اجباری اضافه کند. پس از فعال‌سازی، کاربر باید عضو تمام کانال‌های ثبت‌شده باشد تا بتواند از ربات استفاده کند.

### راه‌اندازی

1. ربات را به کانال موردنظر اضافه کنید.
2. ربات را در آن کانال ادمین کنید.
3. برای نسخهٔ فعلی از کانال عمومی دارای نام کاربری استفاده کنید؛ مانند \`@MyUpdatesChannel\`.
4. شناسه عددی تلگرام مدیر را در متغیر \`ADMIN_CHAT_IDS\` فایل \`.env\` ثبت کنید.
5. در گفت‌وگوی خصوصی با ربات، دستور \`/admin\` را بفرستید.

### دستورات مدیریتی

| دستور | عملکرد |
|---|---|
| \`/admin\` | نمایش پنل مدیریت و وضعیت عضویت اجباری |
| \`/addchannel @username\` | اضافه کردن کانال به فهرست |
| \`/removechannel @username\` | حذف کانال از فهرست |
| \`/channels\` | نمایش کانال‌های ثبت‌شده |
| \`/forcejoin_on\` | فعال کردن عضویت اجباری |
| \`/forcejoin_off\` | غیرفعال کردن عضویت اجباری |

در پنل \`/admin\` دکمه‌هایی برای فعال‌سازی، غیرفعال‌سازی و مشاهدهٔ کانال‌ها نیز وجود دارد.

پس از فعال کردن قابلیت:
- لینک کانال‌های موردنیاز به کاربر نمایش داده می‌شود.
- کاربر باید در همهٔ کانال‌ها عضو شود.
- با زدن دکمهٔ «بررسی عضویت»، وضعیت عضویت دوباره بررسی می‌شود.
- مدیرانی که در \`ADMIN_CHAT_IDS\` ثبت شده‌اند از این محدودیت مستثنا هستند.

**نکته مهم:** ربات باید در تمام کانال‌های ثبت‌شده ادمین باقی بماند تا بتواند عضویت کاربران را بررسی کند. اگر دسترسی ادمین ربات حذف شود، بررسی عضویت آن کانال با خطا مواجه می‌شود. تنظیمات کانال‌ها در فایل \`data/settings.json\` ذخیره می‌شوند و با راه‌اندازی مجدد یا به‌روزرسانی معمولی از بین نمی‌روند.

---

## حذف کامل پروژه

برای حذف نسخه‌ای که با نصب‌کننده نصب شده است، دستور زیر را اجرا کنید:

~~~bash
curl -fsSL https://raw.githubusercontent.com/Zenvoraa/MelodyFetch/main/scripts/uninstall.sh | sudo bash
~~~

برای تأیید حذف باید عبارت \`REMOVE\` را در ترمینال وارد کنید.

این اسکریپت موارد زیر را حذف می‌کند:
- سرویس systemd مربوط به MelodyFetch
- پوشهٔ پروژه در \`/opt/melodyfetch\`
- فایل تنظیمات و توکن ربات یعنی \`.env\`
- تنظیمات عضویت اجباری
- محیط مجزای Python و وابستگی‌های پروژه
- فایل‌های دانلودشده
- کاربر سیستمی اختصاصی MelodyFetch

**برای جلوگیری از آسیب به برنامه‌های دیگر،** بسته‌های مشترک سیستم مانند Node.js، Python، FFmpeg، Git و curl حذف نمی‌شوند.

---

## به‌روزرسانی

برای دریافت آخرین نسخه و راه‌اندازی مجدد سرویس:

~~~bash
sudo bash /opt/melodyfetch/scripts/update.sh
~~~

این اسکریپت مخزن را به‌روزرسانی می‌کند، وابستگی‌های Node.js و yt-dlp را ارتقا می‌دهد و سرویس را مجدداً اجرا می‌کند.

پیشنهاد می‌شود پیش از تغییرات دستی، از فایل \`.env\` و پوشهٔ \`data\` نسخهٔ پشتیبان تهیه کنید.

## مدیریت سرویس

بررسی وضعیت:

~~~bash
sudo systemctl status melodyfetch
~~~

راه‌اندازی مجدد:

~~~bash
sudo systemctl restart melodyfetch
~~~

مشاهدهٔ گزارش‌ها:

~~~bash
sudo journalctl -u melodyfetch -f
~~~

ویرایش تنظیمات:

~~~bash
sudo nano /opt/melodyfetch/.env
~~~

پس از ویرایش فایل \`.env\`، سرویس را Restart کنید.

## متغیرهای تنظیمات

| متغیر | کاربرد |
|---|---|
| \`BOT_TOKEN\` | توکن ربات تلگرام؛ ضروری |
| \`ADMIN_CHAT_IDS\` | شناسه عددی مدیران، جداشده با کاما |
| \`DEFAULT_LANGUAGE\` | زبان پیش‌فرض: \`fa\` یا \`en\` |
| \`MAX_FILE_SIZE_MB\` | حداکثر حجم فایل؛ سقف برنامه 49 مگابایت است |
| \`MAX_CONCURRENT_JOBS\` | حداکثر تعداد پردازش هم‌زمان |
| \`SOUNDCLOUD_CLIENT_ID\` | شناسه API رسمی ساندکلاد |
| \`DOWNLOAD_DIR\` | مسیر ذخیرهٔ موقت فایل‌ها |
| \`YTDLP_PATH\` | مسیر اجرای yt-dlp |

## پیش‌نیازها

- Ubuntu 22.04 یا 24.04 و نسخه‌های سازگار Debian
- Node.js نسخهٔ 20 یا بالاتر
- Python 3 و FFmpeg
- اتصال اینترنت
- توکن ربات تلگرام
- اطلاعات API ساندکلاد برای استفاده از قابلیت SoundCloud

## محدودیت‌های سرویس‌ها و حقوق محتوا

- API رسمی YouTube یک API عمومی برای دانلود فایل رسانه‌ای نیست. این پروژه برای بخش یوتیوب از ابزار شخص ثالث yt-dlp استفاده می‌کند. فقط محتوایی را دریافت کنید که مالک آن هستید یا مجوز صریح دریافت آن را دارید و قوانین پلتفرم و قوانین محل زندگی خود را رعایت کنید.
- دریافت SoundCloud فقط زمانی انجام می‌شود که API رسمی فایل قابل دانلود را ارائه کند. ترک‌هایی که سازنده امکان دانلودشان را فعال نکرده است دریافت نمی‌شوند.
- این پروژه برای دور زدن DRM، ورود به حساب، پرداخت، محدودیت جغرافیایی یا سایر کنترل‌های دسترسی طراحی نشده است.
- رایگان یا نامحدود بودن APIها و سرویس‌های خارجی تضمین‌شده نیست.

## امنیت

- توکن ربات، فایل `.env` و کوکی YouTube را در GitHub عمومی منتشر نکنید. فایل کوکی معادل اطلاعات ورود حساب است.
- فایل \`.env\` باید فقط در اختیار کاربر سیستمی مجاز باشد.
- دسترسی فایل \`data/settings.json\` را محدود نگه دارید.
- توکن‌ها را در تصویر صفحه، گزارش خطا یا پیام پشتیبانی ارسال نکنید.

## مجوز

پیش از بازنشر یا استفادهٔ مجدد از این پروژه، مجوز متن‌باز مناسب را به مخزن اضافه کنید.
