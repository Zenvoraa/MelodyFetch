# MelodyFetch

Bilingual Persian/English Telegram bot for authorized YouTube and SoundCloud media workflows.

## Features
- Persian and English menus; YouTube quality selection from 240p to 1080p.
- SoundCloud delivery only when the official API provides a creator-enabled downloadable asset.
- Optional mandatory channel membership, OFF by default, with administrator controls.
- Ubuntu/Debian installer, manual setup instructions, updater and uninstaller.

## Installation

### 1. One-command installation (recommended for Ubuntu/Debian VPS)

Connect over SSH and run:

~~~bash
curl -fsSL https://raw.githubusercontent.com/Zenvoraa/MelodyFetch/main/scripts/install.sh | sudo bash
~~~

The installer prepares system dependencies, Node.js, a dedicated Linux user and systemd service, plus an isolated yt-dlp Python environment. It asks for:
1. Telegram Bot Token from @BotFather (required).
2. Admin Chat ID(s), comma-separated (optional; required for admin commands).
3. SoundCloud API Client ID (optional).

The installer preserves .env, downloads and settings data on reinstall. Enter the bot token only in your trusted SSH terminal.

### 2. Manual installation from repository files

For Ubuntu/Debian VPS with sudo/root access:

~~~bash
sudo apt update
sudo apt install -y git curl ca-certificates python3 python3-venv ffmpeg
~~~

Install Node.js 20 or newer from a trusted package source and verify:

~~~bash
node --version
npm --version
~~~

Clone and install:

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

Create the environment file and enter your settings:

~~~bash
cp .env.example .env
nano .env
~~~

Set at least BOT_TOKEN. Set ADMIN_CHAT_IDS to your numeric Telegram user/chat ID(s), separated by commas. For SoundCloud, set SOUNDCLOUD_CLIENT_ID. Set these paths for the manual installation:

~~~dotenv
DOWNLOAD_DIR=/opt/melodyfetch/downloads
YTDLP_PATH=/opt/melodyfetch/.venv/bin/yt-dlp
~~~

Protect the file and run checks:

~~~bash
chmod 600 .env
sudo useradd --system --home-dir /opt/melodyfetch --shell /usr/sbin/nologin melodyfetch 2>/dev/null || true
sudo chown -R melodyfetch:melodyfetch /opt/melodyfetch
npm run check
npm test
npm start
~~~

Keep the terminal open while testing; press Ctrl+C to stop. For production, create /etc/systemd/system/melodyfetch.service (adjust User and Group if you use a different Linux account):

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

Ensure the melodyfetch Linux user exists and owns /opt/melodyfetch, then run:

~~~bash
sudo systemctl daemon-reload
sudo systemctl enable --now melodyfetch
sudo systemctl status melodyfetch
sudo journalctl -u melodyfetch -f
~~~

If you do not have a dedicated service user, create one or change User and Group to an existing restricted account. Avoid running a public-facing bot as root.

### 3. Web hosting / shared hosting

A PHP-only shared hosting plan is not suitable. MelodyFetch is a persistent Node.js application and also requires:
- Node.js 20+ and permission to run a long-lived process.
- Python 3 virtual environments and permission to execute yt-dlp.
- FFmpeg installed and executable.
- Outbound HTTPS access to Telegram and supported media APIs.
- A process manager or hosting feature that keeps Node.js running and restarts it.

If your provider offers a real Node.js application service, SSH/terminal access, Python and FFmpeg, adapt Method 2 to its application directory and process manager. The exact startup procedure depends on the provider. If persistent processes, Python/FFmpeg or yt-dlp execution are unavailable, use an Ubuntu/Debian VPS instead. A domain name or ordinary PHP hosting alone is not enough.

## Mandatory channel membership (optional)

This feature is OFF by default. When enabled, users must join every configured channel before using the bot.

### Setup
1. Add your bot to each required Telegram channel.
2. Promote the bot to administrator in every channel. Telegram requires the bot to be an administrator to reliably check other users with getChatMember.
3. Use public channels with a username, for example @MyUpdatesChannel.
4. In a private chat with the bot, an administrator whose Telegram ID is listed in ADMIN_CHAT_IDS can manage the feature.

### Admin commands

| Command | Description |
|---|---|
| /admin | Open admin panel and view status |
| /addchannel @username | Add a public required-membership channel |
| /removechannel @username | Remove a channel |
| /channels | List configured channels |
| /forcejoin_on | Enable mandatory membership |
| /forcejoin_off | Disable mandatory membership |

You can also enable, disable and list channels with the buttons in /admin. Add channels first, then enable the feature. Users who are not members receive channel links and a Check membership button. Configured admins are exempt.

Channel settings are stored in data/settings.json and survive restarts and project updates. Back up this file and .env to preserve configuration. Uninstalling deletes the application directory and these files.

Important: channels are currently added by public @username. The bot must remain an administrator in each channel. If it loses admin rights, membership checks fail closed until permissions are fixed or the channel is removed.

## Uninstall

For one-command deployments:

~~~bash
curl -fsSL https://raw.githubusercontent.com/Zenvoraa/MelodyFetch/main/scripts/uninstall.sh | sudo bash
~~~

Type REMOVE when prompted. This removes the service, dedicated system user, application directory, .env, settings, project virtual environment and downloaded files. Shared system packages (Node.js, Python, FFmpeg, Git and curl) are intentionally retained to avoid breaking other applications.

## Update

~~~bash
sudo bash /opt/melodyfetch/scripts/update.sh
~~~

The updater refreshes the repository, installs Node.js dependencies, updates yt-dlp and restarts the service. Back up .env and data/settings.json before manual maintenance.

## Management

~~~bash
sudo systemctl status melodyfetch
sudo systemctl restart melodyfetch
sudo journalctl -u melodyfetch -f
sudo nano /opt/melodyfetch/.env
~~~

Restart after editing .env:

~~~bash
sudo systemctl restart melodyfetch
~~~

## Configuration
- BOT_TOKEN: Telegram bot token (required).
- ADMIN_CHAT_IDS: comma-separated administrator Telegram IDs; required for admin commands.
- DEFAULT_LANGUAGE: fa or en.
- MAX_FILE_SIZE_MB: maximum upload size (capped at 49 MB).
- MAX_CONCURRENT_JOBS: maximum simultaneous download jobs.
- SOUNDCLOUD_CLIENT_ID: registered SoundCloud API app client ID.
- DOWNLOAD_DIR and YTDLP_PATH: download and yt-dlp paths.

## Requirements
- Ubuntu 22.04/24.04 or compatible Debian/Ubuntu for automated installation.
- Node.js 20+, Python 3, FFmpeg, internet access and Telegram Bot Token.
- SoundCloud API credentials for official SoundCloud integration.

## Platform and copyright limitations
- YouTube's official Data API is not a general-purpose media download API. yt-dlp is a third-party tool. Use the YouTube workflow only for content you own or are expressly authorized to download and redistribute, and comply with platform terms and local law.
- SoundCloud files are sent only when the official API returns a downloadable asset. Non-downloadable tracks are not extracted; the bot does not bypass DRM, login, paywalls, geographic restrictions or access controls.
- No API or download method is guaranteed free, unlimited or always available.

## Security
- Never share or commit your bot token or API credentials.
- The installer stores .env with restricted permissions and preserves it on reinstall.
- Restrict access to data/settings.json; it contains channel configuration.
- Do not expose tokens in screenshots, logs or support requests.

## License
Choose and add a license before redistributing this project.
