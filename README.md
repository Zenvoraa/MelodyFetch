# MelodyFetch

Bilingual Persian/English Telegram bot for authorized YouTube and SoundCloud media workflows.

## Features
- Persian and English Telegram menus.
- YouTube link handling with selectable 240p–1080p quality through yt-dlp, for content you own or are explicitly authorized to download.
- SoundCloud resolution through the official API; file delivery only when the API exposes a creator-enabled `download_url`.
- Telegram document delivery, configured file-size limit, and temporary-file cleanup.
- Ubuntu/Debian installer, systemd service, updater and application uninstaller.

## One-line installation

```bash
curl -fsSL https://raw.githubusercontent.com/Zenvoraa/MelodyFetch/main/scripts/install.sh | sudo bash
```

The installer asks for:
1. **Telegram Bot Token** from [@BotFather](https://t.me/BotFather) (required).
2. **Admin Chat ID(s)**, comma-separated (optional; enables the restricted `/status` command).
3. **SoundCloud API Client ID** (optional; required for SoundCloud's official API integration).

Regular users do not need to enter a Chat ID. Telegram supplies each chat ID when a user interacts with the bot. For an admin ID, message your bot and use a trusted Telegram ID lookup method.

## Uninstall

```bash
curl -fsSL https://raw.githubusercontent.com/Zenvoraa/MelodyFetch/main/scripts/uninstall.sh | sudo bash
```

Type `REMOVE` when prompted. This removes the systemd service, dedicated system user, application directory, .env secrets, project virtual environment and downloaded files. Shared system packages (Node.js, Python, FFmpeg, Git and curl) are intentionally retained to avoid breaking other applications on the VPS. Node modules and the project's Python virtual environment are removed with the application directory.

## Update

```bash
sudo bash /opt/melodyfetch/scripts/update.sh
```

## Management

```bash
sudo systemctl status melodyfetch
sudo systemctl restart melodyfetch
sudo journalctl -u melodyfetch -f
sudo nano /opt/melodyfetch/.env
```

Restart after editing configuration:

```bash
sudo systemctl restart melodyfetch
```

## Configuration
- `BOT_TOKEN`: Telegram bot token (required).
- `ADMIN_CHAT_IDS`: optional comma-separated admin Telegram chat IDs.
- `DEFAULT_LANGUAGE`: `fa` or `en`.
- `MAX_FILE_SIZE_MB`: maximum upload size (capped at 49 MB by the app).
- `SOUNDCLOUD_CLIENT_ID`: registered SoundCloud API app client ID.
- `DOWNLOAD_DIR`, `YTDLP_PATH`: internal paths managed by the installer.

## Requirements
- Ubuntu 22.04/24.04 or compatible Debian/Ubuntu.
- Internet access and a Telegram Bot Token.
- SoundCloud API credentials for the official SoundCloud integration.

## Platform and copyright limitations
- YouTube's official Data API is not a general-purpose media download API. yt-dlp is a third-party tool. Use the YouTube workflow only for content you own or are expressly authorized to download and redistribute, and comply with platform terms and local law.
- SoundCloud files are sent only when the official API returns a downloadable asset. Non-downloadable tracks are not extracted; the bot does not bypass DRM, login, paywalls, geographic restrictions or access controls.
- No API or download method is guaranteed free, unlimited or always available.

## Security
- Never share or commit your bot token or API credentials.
- The installer stores `.env` with restricted permissions and preserves it on reinstall.
- Do not expose tokens in screenshots, logs or support requests.

## License
Choose and add a license before redistributing this project.
