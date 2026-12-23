# MelodyFetch | ملودی‌فچ

ربات تلگرام برای دریافت محتوای مجاز از YouTube، SoundCloud و Instagram با رابط فارسی و انگلیسی. نسخهٔ 2.4.0.

> **توجه:** فقط محتوایی را دریافت کنید که مالک آن هستید یا اجازهٔ قانونی و صریح برای دریافت آن دارید. این پروژه محدودیت‌های دسترسی، DRM، پرداخت یا ورود به حساب را دور نمی‌زند.

## امکانات

**نسخهٔ 2.1.0:** Instagram چندموتوره با Instaloader، gallery-dl و yt-dlp؛ دریافت اطلاعات پروفایل؛ پشتیبانی تلاش‌محور از Post، Reel، Carousel و Story با Session مجاز.

> **محدودیت Instagram:** نسخهٔ 2.1.0 از Instaloader، gallery-dl و yt-dlp به‌صورت زنجیره‌ای استفاده می‌کند. قابلیت‌های نیازمند ورود، از جمله Story، به فایل Session معتبر حسابی نیاز دارند که مجاز به مشاهدهٔ آن محتواست. این ابزارها محدودیت حساب خصوصی، محتوای حذف‌شده یا کنترل‌های دسترسی را دور نمی‌زنند. Instagram مرتب روش‌های دسترسی را تغییر می‌دهد؛ بنابراین هیچ موتور ثالثی تضمین دائمی ندارد و ممکن است استخراج در بعضی زمان‌ها شکست بخورد.

- رابط کاربری فارسی و انگلیسی
- انتخاب کیفیت ویدیوی یوتیوب از 240p تا 1080p
- دریافت ترک‌های عمومی SoundCloud با yt-dlp؛ بدون API Key، Client ID یا کوکی SoundCloud
- دریافت پروفایل Instagram با اطلاعاتی مانند نام، بیوگرافی، تعداد دنبال‌کننده‌ها و پست‌ها (در صورت ارائه توسط Instagram)
- دانلود پست، Reel، ویدیو، Carousel و Storyهای قابل دسترس
- چند موتور استخراج Instagram: Instaloader، gallery-dl و yt-dlp با fallback خودکار
- مدیریت امن فایل Netscape Session Cookie اینستاگرام از پنل ادمین
- تشخیص خودکار پلتفرم از روی لینک ارسالی؛ کاربر نیازی به انتخاب YouTube، SoundCloud یا Instagram ندارد
- پس از لینک YouTube، انتخاب کیفیت ویدیو از 240p تا 1080p (به‌همراه گزینهٔ دریافت فقط صدا)؛ پس از لینک SoundCloud، انتخاب MP3 با 128 یا 320 kbps؛ لینک Reel یا Post اینستاگرام مستقیماً پردازش می‌شود
- ارسال مستقیم فایل‌های کوچک‌تر از حدود ۴۹ مگابایت به تلگرام
- ارسال مستقیم فایل‌های حجیم تا سقف ۱۹۰۰ مگابایت با Local Telegram Bot API (سقف رسمی ۲۰۰۰ مگابایت)
- ارسال مستقیم فایل دانلودشده در همان گفت‌وگو؛ بدون آرشیو جداگانه یا فرمان `/myfiles`
- فایل دانلودشده فقط تا پایان آپلود روی VPS می‌ماند و پس از تحویل موفق، پاک می‌شود
- پس از تحویل فایل، پیام متنی اضافه‌ای برای اعلام موفقیت یا وضعیت پردازش ارسال نمی‌شود.
- پاک‌سازی فایل‌های موقت VPS پس از تکمیل تحویل؛ صف FIFO با حداکثر یک دانلود هم‌زمان به‌صورت پیش‌فرض و حداکثر ۲۰ درخواست منتظر برای کنترل مصرف منابع
- محدودیت حجم فایل و تعداد پردازش‌های هم‌زمان
- عضویت اجباری در کانال‌ها به‌صورت اختیاری؛ این قابلیت در حالت پیش‌فرض خاموش است
- نصب‌کننده، حذف‌کننده و به‌روزرسان مخصوص Ubuntu و Debian

نصب‌کننده قبل از تغییر سیستم، فهرست بسته‌های نصب‌شده را ثبت می‌کند و پس از هر تراکنش APT دوباره وضعیت را می‌سنجد؛ فقط بسته‌هایی که در مقایسه با وضعیت اولیه واقعاً تازه نصب شده‌اند در manifest مالکیت پروژه ثبت می‌شوند. بنابراین Node.js، Python، FFmpeg یا هر بسته‌ای که از قبل وجود داشته باشد، صرفاً به‌دلیل استفاده پروژه از آن حذف نمی‌شود. در نصب مجدد نیز manifest قبلی حفظ می‌شود. حذف‌کننده فقط بسته‌های ثبت‌شده را برای پاک‌سازی بررسی می‌کند؛ بسته‌هایی که پیش از نصب وجود داشته‌اند هدف حذف نیستند. حذف با APT و بدون اجرای `autoremove` انجام می‌شود تا بسته‌های نامرتبط سیستم ناخواسته حذف نشوند. اگر APT حذف بسته‌ای را نپذیرد، آن بسته نگه داشته می‌شود و manifest برای تلاش بعدی حفظ می‌شود. وابستگی‌های Node.js، محیط مجزای Python و yt-dlp با حذف پوشه پروژه پاک می‌شوند. گزارش حذف، موارد حذف‌شده/باقی‌مانده و فضای آزاد دیسک قبل و بعد را نشان می‌دهد. توجه کنید نصب‌های قدیمی که پیش از فعال شدن manifest انجام شده‌اند، قابل شناسایی قطعی نیستند.

---

## روش‌های نصب

سه روش برای راه‌اندازی وجود دارد. اگر VPS اوبونتو یا دبیان دارید، روش اول ساده‌ترین گزینه است.

### روش اول: نصب خودکار با یک دستور (پیشنهادی)

با SSH به سرور متصل شوید و دستور زیر را اجرا کنید:

~~~bash
curl -fsSL https://raw.githubusercontent.com/Zenvoraa/MelodyFetch/main/scripts/install.sh | sudo bash

**انتخاب نسخه هنگام نصب:** برای نصب یک Release مشخص، نام تگ آن را به‌عنوان آرگومان بدهید. برای نمونه نسخهٔ ۲:
```bash
curl -fsSL https://raw.githubusercontent.com/Zenvoraa/MelodyFetch/main/scripts/install.sh | sudo bash -s -- v2.0.0
```
برای نصب شاخهٔ اصلی (main) همان دستور را بدون آرگومان اجرا کنید. نام نسخه باید دقیقاً با یک تگ Release یا شاخهٔ موجود در GitHub مطابقت داشته باشد؛ شاخهٔ ثابت `v1.0.0` برای کد نسخهٔ ۱ نیز در مخزن موجود است؛ بنابراین همین مقدار را می‌توانید برای نصب یا آپدیت نسخهٔ ۱ استفاده کنید.
~~~

نصب‌کننده به‌صورت خودکار:
1. پیش‌نیازهای سیستم و Node.js را نصب یا بررسی می‌کند. قبل از نصب، فهرست بسته‌های موجود را ثبت می‌کند و بعد از هر مرحله نصب APT، اختلاف را محاسبه می‌کند. فقط بسته‌هایی که واقعاً در همین فرایند برای اولین بار نصب شده‌اند در `/var/lib/melodyfetch/` ثبت می‌شوند؛ بسته‌هایی که از قبل روی سرور بوده‌اند ثبت نمی‌شوند و هنگام حذف باقی می‌مانند.
2. کاربر سیستمی جداگانه‌ای به نام \`melodyfetch\` ایجاد می‌کند.
3. پروژه را در مسیر \`/opt/melodyfetch\` قرار می‌دهد.
4. محیط مجزای Python، yt-dlp و افزونهٔ PO Token را نصب می‌کند.
5. سرویس محلی تولید PO Token را از منبع رسمی می‌سازد و فقط روی `127.0.0.1:4416` در دسترس قرار می‌دهد.
6. وابستگی‌های Node.js را نصب می‌کند.
7. توکن ربات، شناسهٔ مدیر و `API ID` و `API Hash` را می‌پرسد؛ کوکی YouTube اختیاری است.
8. Local Telegram Bot API رسمی را از منبع اصلی کامپایل می‌کند و روی `127.0.0.1:8081` اجرا می‌کند.
9. سرویس‌های systemd مربوط به Provider، Local Bot API و ربات را ایجاد و اجرا می‌کند.

اطلاعاتی که هنگام نصب پرسیده می‌شوند:

| اطلاعات | ضروری؟ | توضیح |
|---|---|---|
| توکن ربات تلگرام | بله | از ربات [@BotFather](https://t.me/BotFather) دریافت کنید. |
| شناسه عددی مالک اصلی تلگرام | خیر | اولین شناسه در `ADMIN_CHAT_IDS` مالک اصلی است؛ شناسه‌های بعدی ادمین فرعی اولیه هستند. |
| API ID تلگرام | بله | از [my.telegram.org/apps](https://my.telegram.org/apps) دریافت کنید. |
| API Hash تلگرام | بله | از همان صفحه دریافت می‌شود؛ هنگام نصب به‌صورت مخفی وارد کنید و منتشر نکنید. |

**نحوه تحویل فایل‌های حجیم:** فایل‌های تا سقف ۱۹۰۰ مگابایت به‌صورت یک فایل کامل از طریق Local Telegram Bot API رسمی ارسال می‌شوند. فایل روی VPS فقط تا پایان دانلود و آپلود موقت می‌ماند؛ پس از تأیید موفقیت ارسال و ذخیره `file_id`، نسخهٔ موقت سرور پاک می‌شود. کاربر نیازی به اتصال قطعات یا دریافت لینک خارجی ندارد.

نصب‌کننده هیچ کوکی YouTube از شما نمی‌خواهد. کوکی به‌صورت پیش‌فرض در دانلودها استفاده نمی‌شود؛ به‌جای آن افزونهٔ PO Token و سرویس محلی BgUtils نصب و اجرا می‌شوند. سرویس تولید توکن فقط روی آدرس محلی `127.0.0.1:4416` گوش می‌دهد و از اینترنت عمومی قابل دسترسی نیست.

**محدودیت Local Bot API:** برای ساخت سرور رسمی تلگرام، نصب‌کننده به CMake و کامپایلر C++ نیاز دارد و ساخت آن روی VPS ممکن است چند دقیقه زمان و RAM/فضای آزاد قابل‌توجه مصرف کند. API ID و API Hash فقط در فایل `.env` با مجوز محدود نگهداری می‌شوند. سرور فقط روی `127.0.0.1:8081` گوش می‌دهد و از اینترنت عمومی در دسترس نیست. پیش از تغییر endpoint، اسکریپت `logOut` رسمی تلگرام را اجرا می‌کند.

**محدودیت مهم:** PO Token هم توکن دائمی و تضمین‌شده‌ای نیست و تضمین نمی‌کند همهٔ درخواست‌ها پذیرفته شوند. اگر YouTube IP دیتاسنتری سرور را به ورود یا محدودیت دسترسی مشروط کند، ممکن است دانلود همچنان ناموفق باشد. این روش فقط وابستگی معمول پروژه به کوکی‌های نشست‌دار را حذف می‌کند؛ محدودیت‌های خود YouTube را حذف نمی‌کند.
توکن ربات را فقط در ترمینال امن سرور وارد کنید؛ آن را در چت، Issue یا فایل عمومی GitHub قرار ندهید.

**نصب مجدد:** نصب‌کننده در صورت وجود، فایل \`.env\` و پوشه‌های دانلود و تنظیمات را حفظ می‌کند. سرویس قبلی را متوقف و نسخهٔ جدید فایل‌های پروژه را جایگزین می‌کند. کش npm درون پوشهٔ پروژه نگهداری می‌شود، نصب yt-dlp از کش سراسری pip استفاده نمی‌کند و فایل‌های بستهٔ APT که در همین نصب دریافت شوند در مسیر موقت قرار می‌گیرند.

### روش دوم: نصب دستی از فایل‌های مخزن

اگر نمی‌خواهید از نصب‌کننده استفاده کنید، مراحل زیر را روی VPS دارای Ubuntu یا Debian اجرا کنید. به دسترسی sudo یا root نیاز دارید.

**۱. نصب پیش‌نیازها**

~~~bash
sudo apt update
sudo apt install -y git curl ca-certificates python3 python3-venv ffmpeg
~~~

Node.js نسخهٔ 22 یا بالاتر (ترجیحاً نسخهٔ 24) را از یک منبع معتبر نصب کنید و نسخه‌ها را بررسی کنید:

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
.venv/bin/pip install --upgrade pip yt-dlp instaloader gallery-dl bgutil-ytdlp-pot-provider==2.0.2
git clone --depth 1 --branch 2.0.2 https://github.com/Brainicism/bgutil-ytdlp-pot-provider.git .pot-provider-src
(cd .pot-provider-src/server && npm ci && npx tsc)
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

برای تست روی کامپیوتر شخصی، Node.js نسخهٔ 22 یا بالاتر، Python و FFmpeg را نصب داشته باشید. سپس PowerShell را در پوشهٔ پروژه باز کنید:

~~~powershell
git clone https://github.com/Zenvoraa/MelodyFetch.git
cd MelodyFetch
npm install
py -3 -m venv .venv
.\.venv\Scripts\python.exe -m pip install --upgrade pip yt-dlp instaloader gallery-dl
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

#### YouTube بدون وابستگی پیش‌فرض به کوکی

MelodyFetch از افزونهٔ `bgutil-ytdlp-pot-provider` برای تولید خودکار PO Token استفاده می‌کند. علاوه بر آن، نصب‌کننده و به‌روزرسان خودکار در پایان مراحل اصلی از شما می‌پرسند آیا می‌خواهید کوکی YouTube را وارد کنید یا نه. با پاسخ `y`، محتوای کامل فایل Netscape را در ترمینال Paste کنید (ورودی مخفی است) و در پایان `END_COOKIES` را در یک خط جدا وارد کنید. کوکی با دسترسی محدود در `data/youtube-cookies.txt` ذخیره و استفاده از آن فعال می‌شود؛ با پاسخ `n`، کوکی فعلی و تنظیمات قبلی دست‌نخورده می‌مانند. سرویس Provider به‌صورت systemd اجرا می‌شود و فقط روی localhost گوش می‌دهد.

PO Token راه‌حل قطعی برای همهٔ محدودیت‌ها نیست. اگر YouTube به‌دلیل IP سرور یا بررسی ضدربات درخواست را رد کند، ممکن است حتی با کوکی هم دانلود انجام نشود؛ این موضوع به معتبر بودن کوکی، نوع محدودیت و سیاست‌های YouTube بستگی دارد. برای جزئیات فنی به [راهنمای PO Token در yt-dlp](https://github.com/yt-dlp/yt-dlp/wiki/PO-Token-Guide) و [مستندات BgUtils Provider](https://github.com/Brainicism/bgutil-ytdlp-pot-provider) مراجعه کنید.

برای مدیریت کوکی نیازی به ورود SSH یا ویرایش `.env` نیست. مدیر مجاز در گفت‌وگوی خصوصی با ربات دستور `/youtube_cookies` و `/instagram_cookies` را اجرا می‌کند و فایل `cookies.txt` با قالب Netscape را به‌صورت Document می‌فرستد. ربات قالب فایل و وجود کوکی‌های دامنه YouTube/Google را بررسی می‌کند، آن را با دسترسی محدود در `data/youtube-cookies.txt` ذخیره می‌کند و استفاده از آن را فعال می‌کند. از همان پنل می‌توان کوکی را فعال، غیرفعال یا حذف کرد. فایل کوکی در Git و لاگ‌ها قرار نمی‌گیرد و در به‌روزرسانی حفظ می‌شود. کوکی مانند رمز ورود حساب است؛ فقط فایل خودتان را در گفت‌وگوی خصوصی با ربات ارسال کنید. اگر YouTube کوکی را نپذیرد، ربات یک بار بدون کوکی هم تلاش می‌کند. کوکی معتبر نیز محدودیت IP دیتاسنتر یا بررسی ضدربات YouTube را تضمین‌شده برطرف نمی‌کند.


### مدیریت Session اینستاگرام

برای مشاهدهٔ اطلاعات پروفایل و دانلود رسانه‌های عمومی، می‌توانید بدون کوکی هم امتحان کنید؛ اما Instagram ممکن است درخواست‌های بدون ورود را محدود کند. برای قابلیت‌هایی مانند Story، مدیر ربات باید در گفت‌وگوی خصوصی دستور `/instagram_cookies` را اجرا کند، Upload را بزند و فایل Netscape `cookies.txt` حسابی را که اجازهٔ مشاهدهٔ محتوا را دارد به‌صورت Document ارسال کند. فایل فقط در `data/instagram-cookies.txt` با مجوز `0600` ذخیره می‌شود. از پنل می‌توان آن را حذف یا جایگزین کرد. هرگز رمز عبور Instagram را به ربات ندهید و فایل Session را در چت عمومی نفرستید.

موتورها به‌ترتیب Instaloader، gallery-dl و yt-dlp را امتحان می‌کنند. برای پست‌های Carousel و Storyهای چندبخشی، ربات تلاش می‌کند همهٔ فایل‌های رسانه‌ای قابل دریافت را جداگانه ارسال کند. محدودیت‌های Instagram، انقضای Story، وضعیت حساب و محدودیت‌های ضدربات همچنان اعمال می‌شوند؛ دانلود همهٔ لینک‌ها تضمین‌شده نیست. Highlights فقط در صورت پشتیبانی extractor و قابل شناسایی بودن لینک در دسترس است.

### روش سوم: نصب روی هاست یا هاست اشتراکی

این ربات یک برنامهٔ دائمی Node.js است؛ بنابراین روی هاست معمولی PHP یا هاستی که فقط فایل‌های PHP و HTML اجرا می‌کند قابل راه‌اندازی نیست.

هاست شما باید تمام موارد زیر را پشتیبانی کند:

- Node.js نسخهٔ 22 یا بالاتر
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

### مدیریت مالک و ادمین‌های فرعی

اولین شناسه در `ADMIN_CHAT_IDS` مالک اصلی ربات است و دسترسی او در فایل `data/admin-access.json` نگهداری می‌شود. مالک اصلی می‌تواند ادمین فرعی اضافه یا حذف کند؛ ادمین فرعی به پنل و ابزارهای مدیریتی عادی دسترسی دارد، اما اجازهٔ افزودن/حذف ادمین یا تغییر مالک را ندارد. مالک اصلی قابل حذف از طریق ربات نیست. این فهرست بعد از ری‌استارت و آپدیت باقی می‌ماند.

| دستور | دسترسی | عملکرد |
|---|---|---|
| `/admins` | فقط مالک اصلی | نمایش مالک و ادمین‌های فرعی |
| `/addadmin <telegram_id>` | فقط مالک اصلی | افزودن ادمین فرعی |
| `/removeadmin <telegram_id>` | فقط مالک اصلی | حذف دسترسی ادمین فرعی |

شناسه عددی تلگرام شخص موردنظر را می‌توان از خود او دریافت کرد. مدیریت ادمین‌ها فقط در گفت‌وگوی خصوصی با ربات انجام می‌شود.

### دستورات مدیریتی

| دستور | عملکرد |
|---|---|
| \`/admin\` | نمایش پنل مدیریت و وضعیت عضویت اجباری |
| \`/youtube_cookies\` | مدیریت امن فایل کوکی YouTube از داخل ربات |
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

برای تأیید حذف باید دقیقاً عبارت `REMOVE` را در ترمینال وارد کنید. حذف‌کننده در پایان گزارش می‌دهد کدام بخش‌ها و بسته‌ها حذف شده‌اند، کدام بسته‌ها به دلیل وابستگی باقی مانده‌اند و فضای آزاد دیسک قبل و بعد چقدر بوده است. پیام موفقیت فقط وقتی نمایش داده می‌شود که مراحل اصلی حذف بدون خطا تمام شده باشند. این اسکریپت عمداً `apt autoremove` اجرا نمی‌کند. فایل‌های آرشیو APT فقط در صورتی پاک می‌شوند که در زمان نصب MelodyFetch ایجاد و در manifest اختصاصی ثبت شده باشند؛ کش سراسری نامرتبط دست‌نخورده می‌ماند. کش npm داخل پوشه پروژه است و همراه آن حذف می‌شود، و نصب pip با غیرفعال‌کردن cache انجام می‌شود.

این اسکریپت موارد زیر را حذف می‌کند:
- سرویس systemd مربوط به MelodyFetch
- پوشهٔ پروژه در \`/opt/melodyfetch\`
- فایل تنظیمات و توکن ربات یعنی \`.env\`
- تنظیمات عضویت اجباری
- محیط مجزای Python و وابستگی‌های پروژه
- فایل‌های دانلودشده
- کاربر سیستمی اختصاصی MelodyFetch

برای جلوگیری از حذف وابستگی‌های برنامه‌های دیگر، نسخهٔ فعلی حذف‌کننده تمام بسته‌های APT سیستم را حفظ می‌کند؛ از جمله Node.js/NPM، Python، FFmpeg، Git و ابزارهای کامپایل. حذف‌کننده فقط سرویس‌ها، فایل‌های تنظیمات، پوشهٔ پروژه، محیط مجزای Python، وابستگی‌های Node.js داخل پروژه، دانلودها، کوکی‌ها و فایل‌های موقت اختصاصی MelodyFetch را پاک می‌کند. دستور `apt autoremove` اجرا نمی‌شود و هیچ بستهٔ سیستمی به‌صورت خودکار purge نخواهد شد.\n\nاین پروژه از systemd استفاده می‌کند و PM2 نصب نمی‌کند؛ بنابراین PM2 در گزارش حذف نخواهد آمد، مگر اینکه نسخه‌ای دیگر واقعاً آن را نصب کرده باشد.

---

## به‌روزرسانی

برای دریافت آخرین نسخه و راه‌اندازی مجدد سرویس (بدون حذف تنظیمات یا نصب مجدد پروژه):

~~~bash
curl -fsSL https://raw.githubusercontent.com/Zenvoraa/MelodyFetch/main/scripts/update.sh | sudo bash
~~~

برای انتخاب نسخهٔ مشخص، نام دقیق Tag یا Branch را به‌عنوان آرگومان بدهید؛ برای نمونه:

~~~bash
curl -fsSL https://raw.githubusercontent.com/Zenvoraa/MelodyFetch/main/scripts/update.sh | sudo bash -s -- v2.1.0
~~~

برای برگشت به نسخهٔ ۲.۰.۰ از `v2.0.0` و برای نسخهٔ ۱ از `v1.0.0` استفاده کنید. فایل `.env`، تنظیمات `data`، دانلودها و کوکی‌ها حفظ می‌شوند.

این دستور اسکریپت به‌روزرسانی را اجرا می‌کند. کد برنامه و وابستگی‌ها به‌روز می‌شوند؛ فایل `.env`، تنظیمات `data`، پوشه `downloads` و فایل کوکی موجود حفظ می‌شوند. در پایان آپدیت نیز امکان وارد کردن یا جایگزینی کوکی با همان روش Paste و `END_COOKIES` وجود دارد؛ اگر از این مرحله صرف‌نظر کنید، کوکی و وضعیت فعال/غیرفعال قبلی حفظ می‌شوند.

این اسکریپت مخزن را به‌روزرسانی می‌کند، وابستگی‌های Node.js و yt-dlp را ارتقا می‌دهد، PO Token Provider را می‌سازد و سرویس‌های Provider و ربات را Restart می‌کند و فعال بودن هر دو را بررسی می‌کند. در صورت شکست، پیام خطا می‌دهد و اگر سرویس پیش از به‌روزرسانی فعال بوده، تلاش می‌کند آن را دوباره بالا بیاورد. پیام موفقیت فقط پس از فعال شدن سرویس نمایش داده می‌شود.

پیشنهاد می‌شود پیش از تغییرات دستی، از فایل \`.env\` و پوشهٔ \`data\` نسخهٔ پشتیبان تهیه کنید.

## فایل‌های حجیم و نگهداری موقت روی VPS

ربات از Local Telegram Bot API رسمی استفاده می‌کند. در حالت Local، تلگرام آپلود فایل تا ۲۰۰۰ مگابایت را پشتیبانی می‌کند؛ سقف پیش‌فرض MelodyFetch برای داشتن حاشیهٔ امن ۱۹۰۰ مگابایت است. فایل کامل روی VPS دانلود می‌شود، سپس به‌صورت یک فایل واحد در تلگرام ارسال می‌شود. پس از تأیید موفقیت آپلود و ثبت `file_id`، نسخهٔ موقت روی VPS حذف می‌شود. بنابراین کاربر فایل را به شکل یک ویدیوی کامل دریافت می‌کند و نیازی به اتصال قطعات روی رایانه ندارد.

برای این قابلیت، هنگام نصب `API ID` و `API Hash` را از [my.telegram.org](https://my.telegram.org) وارد کنید. نصب‌کننده نسخهٔ ازپیش‌کامپایل‌شدهٔ سرور رسمی تلگرام را از GitHub Release دانلود می‌کند و روی localhost اجرا می‌کند؛ کامپایل سنگین فقط در GitHub Actions انجام می‌شود، نه روی VPS. این دو مقدار با Bot Token متفاوت‌اند. فایل‌ها در چت تلگرام باقی می‌مانند تا وقتی پیام حاوی فایل توسط کاربر/مدیر حذف شود؛ `file_id` به‌تنهایی فایل نیست و برای ارسال مجدد به وجود پیام رسانه‌ای در تلگرام وابسته است.

فضای آزاد VPS باید برای فایل موقت کامل کافی باشد؛ هنگام پردازش ممکن است فضای بیشتری برای فایل‌های موقت FFmpeg لازم شود. محدودیت‌های خود YouTube و محدودیت حداکثر ۲۰۰۰ مگابایتی Telegram همچنان اعمال می‌شوند.

## مدیریت سرویس

بررسی Local Telegram Bot API: `sudo systemctl status melodyfetch-telegram-api --no-pager` و مشاهدهٔ گزارش: `sudo journalctl -u melodyfetch-telegram-api -f`.

Local Telegram Bot API: بررسی وضعیت `sudo systemctl status melodyfetch-telegram-api --no-pager` و گزارش `sudo journalctl -u melodyfetch-telegram-api -f`.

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
sudo journalctl -u melodyfetch-pot-provider -f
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
| `MAX_DOWNLOAD_SIZE_MB` | حداکثر حجم فایل قابل دریافت و ارسال؛ پیش‌فرض ۱۹۰۰ مگابایت |
| `TELEGRAM_API_ID` | API ID تلگرام؛ ضروری برای Local Bot API |
| `TELEGRAM_API_HASH` | API Hash تلگرام؛ محرمانه و ضروری |
| `TELEGRAM_API_ROOT` | آدرس محلی Bot API؛ پیش‌فرض `http://127.0.0.1:8081` |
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
- برای SoundCloud به API Key، Client ID یا کوکی نیاز نیست؛ yt-dlp در محیط مجزای پروژه نصب می‌شود
- برای YouTube، افزونهٔ PO Token و Provider محلی لازم‌اند؛ نصب‌کنندهٔ خودکار آن‌ها را تنظیم می‌کند. برای ارسال فایل‌های حجیم نیز Local Telegram Bot API رسمی با `API ID` و `API Hash` اجرا می‌شود

## محدودیت‌های سرویس‌ها و حقوق محتوا

- API رسمی YouTube یک API عمومی برای دانلود فایل رسانه‌ای نیست. این پروژه برای بخش یوتیوب از ابزار شخص ثالث yt-dlp استفاده می‌کند. فقط محتوایی را دریافت کنید که مالک آن هستید یا مجوز صریح دریافت آن را دارید و قوانین پلتفرم و قوانین محل زندگی خود را رعایت کنید.
- بخش SoundCloud مستقیماً از yt-dlp استفاده می‌کند و به API Key، Client ID یا کوکی SoundCloud نیاز ندارد. فقط لینک‌هایی که از طریق دسترسی عمومی قابل دریافت باشند کار می‌کنند؛ ترک خصوصی، حذف‌شده، دارای محدودیت دسترسی یا مسدودشده ممکن است دانلود نشود.
- این پروژه برای دور زدن DRM، ورود به حساب، پرداخت، محدودیت جغرافیایی یا سایر کنترل‌های دسترسی طراحی نشده است.
- yt-dlp رایگان و متن‌باز است؛ بااین‌حال دسترسی به ترک‌ها، محدودیت‌های SoundCloud و قوانین پلتفرم همچنان اعمال می‌شوند.

## امنیت

- توکن ربات، فایل `.env` و کوکی YouTube را در GitHub عمومی منتشر نکنید. فایل کوکی معادل اطلاعات ورود حساب است.
- فایل \`.env\` باید فقط در اختیار کاربر سیستمی مجاز باشد.
- دسترسی فایل \`data/settings.json\` را محدود نگه دارید.
- توکن‌ها را در تصویر صفحه، گزارش خطا یا پیام پشتیبانی ارسال نکنید.

## مجوز

پیش از بازنشر یا استفادهٔ مجدد از این پروژه، مجوز متن‌باز مناسب را به مخزن اضافه کنید.


## Admin analytics and future API providers

### User reports (admin only)

- `/users` — aggregate users, link counts, successful/failed downloads and platform totals.
- `/user <telegram_id>` — activity summary for one Telegram user.
- `/report` — sends a UTF-8 TXT report with registered users and the latest activity events.

User and activity data are stored under `data/` with restrictive file permissions. Activity events are capped at approximately 5 MB (the latest 5,000 events are retained); aggregate user counters remain available. Existing settings and Telegram file-cache data are not migrated or deleted.

### Registering a future API provider

- `/providers` — list registered provider metadata.
- `/provider_add <youtube|soundcloud|instagram> <id> <name> <https_endpoint>` — start registration in the admin's private chat, then send the API key when prompted.
- `/provider_enable <id>` — intentionally refuses activation until an adapter for that API has been implemented and tested.

API keys are encrypted at rest using AES-256-GCM. The encryption key is generated locally in `data/provider-master.key` and protected with mode 0600. Back up this key securely with the encrypted provider registry; losing it makes stored provider secrets unrecoverable. Do not commit `data/` or share API keys in public chats. The bot attempts to delete the incoming API-key message after receipt, but Telegram may retain message data on its infrastructure.

**Important:** registering a provider stores its metadata and encrypted key; it does not magically make an arbitrary API compatible. A small platform-specific adapter must map that provider's authentication, response format, media URL, and errors into MelodyFetch's existing download result contract before it can be enabled. The existing yt-dlp / Instagram engines remain the active defaults.


## SoundCloud audio quality

When a SoundCloud track URL is submitted, the bot offers MP3 output at **128 kbps** or **320 kbps**. The selected bitrate is produced with FFmpeg after retrieving the best audio stream available to the account/network. A 320 kbps output setting cannot restore detail that was absent from a lower-quality source stream; it changes the encoded output bitrate, not the original recording quality.

## Built-in download engines and custom API providers

The admin **API Providers** panel now separates the built-in engines currently used by the bot from optional custom API registrations. A count of zero under custom providers means no external API has been registered; it does not mean YouTube, SoundCloud, or Instagram download engines are inactive.
