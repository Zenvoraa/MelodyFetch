#!/usr/bin/env bash
set -Eeuo pipefail
umask 077

REPO="https://github.com/Zenvoraa/MelodyFetch.git"
VERSION="${1:-main}"
[[ "$VERSION" == "latest" ]] && VERSION="main"
APP_DIR="/opt/melodyfetch"
SERVICE="melodyfetch"
POT_SERVICE="melodyfetch-pot-provider"
POT_VERSION="2.0.2"
ENV_FILE="$APP_DIR/.env"
STATE_DIR="/var/lib/melodyfetch"
PACKAGE_MANIFEST="$STATE_DIR/apt-packages-installed-by-melodyfetch"
SOURCE_MANIFEST="$STATE_DIR/apt-source-files-created-by-melodyfetch"
ARCHIVE_MANIFEST="$STATE_DIR/apt-archive-files-created-by-melodyfetch"
TMP=""
BOT_API_BUILD_DIR=""
BACKUP=""
COOKIE_TMP=""
COOKIE_FILTERED=""
APT_CACHE_TMP=""
BEFORE_ARCHIVES=""
AFTER_ARCHIVES=""

log(){ printf '\n[MelodyFetch][INFO] %s\n' "$*"; }
ok(){ printf '[MelodyFetch][ OK ] %s\n' "$*"; }
warn(){ printf '[MelodyFetch][WARN] %s\n' "$*" >&2; }

prompt_youtube_cookies() {
  printf '\n[MelodyFetch] Do you want to add/replace YouTube cookies now? [y/N]: ' > /dev/tty
  local answer line first_line
  IFS= read -r answer < /dev/tty || answer=""
  [[ "$answer" =~ ^[Yy]$ ]] || { log "YouTube cookie entry skipped. You can upload/manage cookies later in the Telegram admin panel."; return 0; }

  while true; do
    COOKIE_TMP="$(mktemp /var/tmp/melodyfetch-cookies.XXXXXX)"
    chmod 600 "$COOKIE_TMP"
    printf '\nPaste the complete Netscape cookies.txt content. Input is hidden. Finish with END_COOKIES on its own line.\nDo not paste your Telegram bot token here.\n' > /dev/tty
    while IFS= read -r -s line; do
      printf '\n' > /dev/tty
      line="$(printf '%s' "$line" | tr -d '\r')"
      [[ "$line" == "END_COOKIES" ]] && break
      printf '%s\n' "$line" >> "$COOKIE_TMP"
    done < /dev/tty
    first_line="$(head -n 1 "$COOKIE_TMP" | tr -d '\r' | sed 's/^\xEF\xBB\xBF//')"
    if [[ "$(wc -c < "$COOKIE_TMP")" -le 1048576 ]] && { [[ "$first_line" == "# Netscape HTTP Cookie File" ]] || [[ "$first_line" == "# HTTP Cookie File" ]]; } &&
      awk -F '\t' 'NF>=7 {d=$1; sub(/^#HttpOnly_/, "", d); if(d ~ /^#/) next; sub(/^\./, "", d); d=tolower(d); if(d=="youtube.com" || d ~ /\.youtube\.com$/ || d=="google.com" || d ~ /\.google\.com$/) n++} END{exit(n==0)}' "$COOKIE_TMP"; then
      install -d -m 700 "$APP_DIR/data"
      install -m 600 "$COOKIE_TMP" "$APP_DIR/data/youtube-cookies.txt"
      node - "$APP_DIR/data/settings.json" <<'NODE'
const fs = require('node:fs');
const file = process.argv[2];
let settings = {};
try { settings = JSON.parse(fs.readFileSync(file, 'utf8')); } catch {}
settings.youtubeCookiesEnabled = true;
settings.youtubeCookiesUpdatedAt = new Date().toISOString();
fs.writeFileSync(file, JSON.stringify(settings, null, 2) + '\n', { mode: 0o600 });
fs.chmodSync(file, 0o600);
NODE
      rm -f "$COOKIE_TMP"; COOKIE_TMP=""
      ok "YouTube cookies saved securely and enabled."
      return 0
    fi
    rm -f "$COOKIE_TMP"; COOKIE_TMP=""
    warn "Invalid Netscape cookies file or no YouTube/Google cookie entries were found."
    printf 'Try again? [y/N]: ' > /dev/tty
    IFS= read -r answer < /dev/tty || answer=""
    [[ "$answer" =~ ^[Yy]$ ]] || return 0
  done
}

prompt_telegram_api_credentials() {
  local api_id api_hash tmp
  api_id="$(sed -n 's/^TELEGRAM_API_ID=//p' "$ENV_FILE" | tail -n 1)"
  api_hash="$(sed -n 's/^TELEGRAM_API_HASH=//p' "$ENV_FILE" | tail -n 1)"
  if [[ "$api_id" =~ ^[0-9]+$ && "$api_id" -gt 0 && "$api_hash" =~ ^[A-Fa-f0-9]{32}$ ]]; then
    ok "Existing Telegram API ID/Hash found and preserved."
  else
    printf '\n[MelodyFetch] Local Telegram Bot API is required for complete files up to 1900 MB.\n' > /dev/tty
    printf 'Get API ID and API Hash at https://my.telegram.org/apps\n' > /dev/tty
    while true; do
      printf 'Telegram API ID: ' > /dev/tty
      IFS= read -r api_id < /dev/tty || api_id=""
      printf 'Telegram API Hash (hidden): ' > /dev/tty
      IFS= read -r -s api_hash < /dev/tty || api_hash=""
      printf '\n' > /dev/tty
      [[ "$api_id" =~ ^[0-9]+$ && "$api_id" -gt 0 ]] || { warn "API ID must be a positive number."; continue; }
      [[ "$api_hash" =~ ^[A-Fa-f0-9]{32}$ ]] || { warn "API Hash must contain 32 hexadecimal characters."; continue; }
      break
    done
  fi
  tmp="$(mktemp)"
  awk '!/^TELEGRAM_API_ID=/ && !/^TELEGRAM_API_HASH=/ && !/^TELEGRAM_API_ROOT=/ && !/^R2_/' "$ENV_FILE" > "$tmp"
  printf '\nTELEGRAM_API_ID=%s\nTELEGRAM_API_HASH=%s\nTELEGRAM_API_ROOT=http://127.0.0.1:8081\nMAX_DOWNLOAD_SIZE_MB=1900\n' "$api_id" "$api_hash" >> "$tmp"
  install -m 600 "$tmp" "$ENV_FILE"
  rm -f "$tmp"
  unset api_hash
  ok "Telegram API credentials saved securely in .env."
}

die(){ printf '\n[MelodyFetch][FAIL] %s\n' "$*" >&2; exit 1; }
cleanup(){
  [[ -n "$TMP" ]] && rm -rf "$TMP"
  [[ -n "$BOT_API_BUILD_DIR" ]] && rm -rf "$BOT_API_BUILD_DIR"
  [[ -n "$BACKUP" ]] && rm -f "$BACKUP"
  [[ -n "$COOKIE_TMP" ]] && rm -f "$COOKIE_TMP"
  [[ -n "$COOKIE_FILTERED" ]] && rm -f "$COOKIE_FILTERED" "$COOKIE_FILTERED.stats"
  [[ -n "$APT_CACHE_TMP" ]] && rm -rf "$APT_CACHE_TMP"
  [[ -n "$BEFORE_ARCHIVES" ]] && rm -f "$BEFORE_ARCHIVES"
  [[ -n "$AFTER_ARCHIVES" ]] && rm -f "$AFTER_ARCHIVES"
}
on_error(){
  local code=$?
  printf '\n[MelodyFetch][FAIL] Installation stopped at line %s (exit %s). The installation is NOT marked successful.\n' "${BASH_LINENO[0]:-unknown}" "$code" >&2
  exit "$code"
}
trap cleanup EXIT
trap on_error ERR

[[ $EUID -eq 0 ]] || die "Run this installer with sudo or as root."
command -v apt-get >/dev/null 2>&1 || die "Only Ubuntu/Debian systems with apt are supported."
[[ -r /dev/tty && -w /dev/tty ]] || die "An interactive terminal is required."
[[ "$VERSION" =~ ^[A-Za-z0-9._-]+$ ]] || die "Invalid version/ref: $VERSION"

log "Starting installation. Current root filesystem usage:"
df -h / || true

mkdir -p "$STATE_DIR"
BEFORE_PACKAGES="$(mktemp)"
AFTER_PACKAGES="$(mktemp)"
BEFORE_SOURCES="$(mktemp)"
AFTER_SOURCES="$(mktemp)"
BEFORE_ARCHIVES="$(mktemp)"
AFTER_ARCHIVES="$(mktemp)"
APT_CACHE_TMP="$(mktemp -d /var/tmp/melodyfetch-apt-cache.XXXXXX)"
mkdir -p "$APT_CACHE_TMP/partial"
find /etc/apt/sources.list.d /etc/apt/keyrings /etc/apt/trusted.gpg.d /usr/share/keyrings -maxdepth 1 -type f -print 2>/dev/null | sort -u > "$BEFORE_SOURCES" || true
find /var/cache/apt/archives -maxdepth 1 -type f -name "*.deb" -print 2>/dev/null | sort -u > "$BEFORE_ARCHIVES" || true
dpkg-query -W -f='${db:Status-Status} ${binary:Package}\n' 2>/dev/null | awk '$1=="installed"{print $2}' | sort -u > "$BEFORE_PACKAGES"

record_new_apt_packages(){
  dpkg-query -W -f='${db:Status-Status} ${binary:Package}\n' 2>/dev/null | awk '$1=="installed"{print $2}' | sort -u > "$AFTER_PACKAGES"
  comm -13 "$BEFORE_PACKAGES" "$AFTER_PACKAGES" >> "$PACKAGE_MANIFEST"
  touch "$PACKAGE_MANIFEST"
  sort -u -o "$PACKAGE_MANIFEST" "$PACKAGE_MANIFEST"
}

record_new_apt_files(){
  find /etc/apt/sources.list.d /etc/apt/keyrings /etc/apt/trusted.gpg.d /usr/share/keyrings -maxdepth 1 -type f -print 2>/dev/null | sort -u > "$AFTER_SOURCES" || true
  comm -13 "$BEFORE_SOURCES" "$AFTER_SOURCES" >> "$SOURCE_MANIFEST"
  touch "$SOURCE_MANIFEST"
  sort -u -o "$SOURCE_MANIFEST" "$SOURCE_MANIFEST"
  find /var/cache/apt/archives -maxdepth 1 -type f -name "*.deb" -print 2>/dev/null | sort -u > "$AFTER_ARCHIVES" || true
  comm -13 "$BEFORE_ARCHIVES" "$AFTER_ARCHIVES" >> "$ARCHIVE_MANIFEST"
  touch "$ARCHIVE_MANIFEST"
  sort -u -o "$ARCHIVE_MANIFEST" "$ARCHIVE_MANIFEST"
}

export DEBIAN_FRONTEND=noninteractive
log "Installing/checking system prerequisites (APT, Node.js 22+, Python, FFmpeg, Git)."
apt-get update
apt-get -o "Dir::Cache::archives=$APT_CACHE_TMP" -o "Dir::Cache::archives::partial=$APT_CACHE_TMP/partial" install -y ca-certificates curl git python3 python3-venv ffmpeg build-essential cmake gperf libssl-dev zlib1g-dev
record_new_apt_packages
record_new_apt_files
if ! command -v node >/dev/null 2>&1 || [[ "$(node -p 'Number(process.versions.node.split(".")[0])')" -lt 22 ]]; then
  curl -fsSL https://deb.nodesource.com/setup_24.x | bash -
  apt-get -o "Dir::Cache::archives=$APT_CACHE_TMP" -o "Dir::Cache::archives::partial=$APT_CACHE_TMP/partial" install -y nodejs
  record_new_apt_packages
  record_new_apt_files
fi
rm -rf "$APT_CACHE_TMP"
APT_CACHE_TMP=""
node --version
npm --version
python3 --version
ffmpeg -version | sed -n '1p'

record_new_apt_packages
record_new_apt_files
NEW_APT_PACKAGES="$(comm -13 "$BEFORE_PACKAGES" "$AFTER_PACKAGES" || true)"
NEW_APT_COUNT="$(printf '%s\n' "$NEW_APT_PACKAGES" | awk 'NF{n++} END{print n+0}')"
rm -f "$BEFORE_PACKAGES" "$AFTER_PACKAGES" "$BEFORE_SOURCES" "$AFTER_SOURCES" "$BEFORE_ARCHIVES" "$AFTER_ARCHIVES"
ok "System prerequisites checked. Newly installed APT packages recorded this run: $NEW_APT_COUNT."
if [[ -n "$NEW_APT_PACKAGES" ]]; then
  while IFS= read -r pkg; do [[ -n "$pkg" ]] && printf '  [TRACKED FOR POSSIBLE UNINSTALL] %s\n' "$pkg"; done <<< "$NEW_APT_PACKAGES"
fi

git ls-remote --exit-code "$REPO" "refs/heads/$VERSION" "refs/tags/$VERSION" >/dev/null 2>&1 || die "Version/ref '$VERSION' was not found on GitHub."

if systemctl is-active --quiet "$SERVICE"; then
  log "Stopping the existing MelodyFetch service."
  systemctl stop "$SERVICE"
fi
if systemctl is-active --quiet "$POT_SERVICE"; then
  log "Stopping the existing PO Token provider service."
  systemctl stop "$POT_SERVICE"
fi
if [[ -f "$ENV_FILE" ]]; then
  BACKUP="$(mktemp)"
  cp "$ENV_FILE" "$BACKUP"
  ok "Existing .env configuration will be preserved."
fi

id melodyfetch >/dev/null 2>&1 || useradd --system --home-dir "$APP_DIR" --shell /usr/sbin/nologin melodyfetch
TMP="$(mktemp -d)"
log "Downloading GitHub source ref: $VERSION"
git clone --depth 1 --single-branch --branch "$VERSION" "$REPO" "$TMP/repo"
mkdir -p "$APP_DIR"
if [[ -f "$APP_DIR/package.json" ]]; then
  find "$APP_DIR" -mindepth 1 -maxdepth 1 ! -name '.env' ! -name 'downloads' ! -name 'data' ! -name 'cookies.txt' -exec rm -rf {} +
fi
cp -a "$TMP/repo/." "$APP_DIR/"
printf '%s\n' "$VERSION" > "$APP_DIR/.melodyfetch-ref"
mkdir -p "$APP_DIR/downloads" "$APP_DIR/data"

log "Creating the isolated Python environment and installing yt-dlp plus the PO Token plugin."
python3 -m venv "$APP_DIR/.venv"
"$APP_DIR/.venv/bin/pip" install --no-cache-dir --upgrade pip yt-dlp instaloader gallery-dl "bgutil-ytdlp-pot-provider==$POT_VERSION"
ok "yt-dlp and bgutil PO Token plugin installed."

log "Building the local PO Token provider (bound to localhost only)."
git clone --depth 1 --branch "$POT_VERSION" https://github.com/Brainicism/bgutil-ytdlp-pot-provider.git "$APP_DIR/.pot-provider-src"
(
  cd "$APP_DIR/.pot-provider-src/server"
  npm ci
  npx tsc
)
ok "PO Token provider source built."

log "Installing Node.js project dependencies."
cd "$APP_DIR"
npm install --omit=dev --cache "$APP_DIR/.npm-cache"
ok "Node.js dependencies installed."

if [[ -n "$BACKUP" ]]; then
  cp "$BACKUP" "$ENV_FILE"
else
  cat > "$ENV_FILE" <<EOF
DEFAULT_LANGUAGE=fa
MAX_DOWNLOAD_SIZE_MB=1900
MAX_CONCURRENT_JOBS=1
MAX_QUEUED_JOBS=20
DOWNLOAD_DIR=$APP_DIR/downloads
YTDLP_PATH=$APP_DIR/.venv/bin/yt-dlp
YOUTUBE_COOKIES_PATH=
EOF
fi

if ! grep -q '^BOT_TOKEN=.' "$ENV_FILE"; then
  read -r -s -p "Telegram Bot Token (from @BotFather): " BOT_TOKEN </dev/tty; echo
  [[ -n "$BOT_TOKEN" ]] || die "BOT_TOKEN cannot be empty."
  sed -i '/^BOT_TOKEN=/d' "$ENV_FILE"
  printf 'BOT_TOKEN=%s\n' "$BOT_TOKEN" >> "$ENV_FILE"
fi
if ! grep -q '^ADMIN_CHAT_IDS=' "$ENV_FILE"; then
  read -r -p "Admin Chat ID(s), comma-separated (optional): " ADMIN_CHAT_IDS </dev/tty
  printf 'ADMIN_CHAT_IDS=%s\n' "$ADMIN_CHAT_IDS" >> "$ENV_FILE"
fi
if ! grep -q '^YOUTUBE_COOKIES_PATH=' "$ENV_FILE"; then
  printf 'YOUTUBE_COOKIES_PATH=\n' >> "$ENV_FILE"
fi

# Cookie entry is optional during installation; the Telegram admin panel remains available.
sed -i '/^YOUTUBE_USE_COOKIES=/d' "$ENV_FILE"
printf 'YOUTUBE_USE_COOKIES=false\n' >> "$ENV_FILE"
# Capture the previous endpoint before the credential helper writes the Local API URL.
OLD_ROOT_BEFORE="$(sed -n 's/^TELEGRAM_API_ROOT=//p' "$ENV_FILE" | tail -n 1)"
OLD_TOKEN_BEFORE="$(sed -n 's/^BOT_TOKEN=//p' "$ENV_FILE" | tail -n 1)"
prompt_telegram_api_credentials
prompt_youtube_cookies

# The official Bot API requires logOut before a bot is moved to a local Bot API server.
if [[ "$OLD_ROOT_BEFORE" != "http://127.0.0.1:8081" && -n "$OLD_TOKEN_BEFORE" ]]; then
  LOGOUT_RESULT="$(curl -fsS --max-time 30 -X POST "https://api.telegram.org/bot$OLD_TOKEN_BEFORE/logOut")" || die "Could not log out the bot from the hosted Bot API. Check network access and try again."
  grep -q '"ok"[[:space:]]*:[[:space:]]*true' <<< "$LOGOUT_RESULT" || die "Telegram did not confirm logOut. Response: $LOGOUT_RESULT"
  ok "Bot successfully logged out from Telegram's hosted Bot API."
fi

log "Building the official Telegram Bot API server in local mode (up to 2000 MB uploads)."
BOT_API_BUILD_DIR="$(mktemp -d /var/tmp/melodyfetch-bot-api.XXXXXX)"
git clone --depth 1 --recursive https://github.com/tdlib/telegram-bot-api.git "$BOT_API_BUILD_DIR/source"
cmake -S "$BOT_API_BUILD_DIR/source" -B "$BOT_API_BUILD_DIR/build" -DCMAKE_BUILD_TYPE=Release -DCMAKE_INSTALL_PREFIX=/usr/local
cmake --build "$BOT_API_BUILD_DIR/build" --target install -- -j1
rm -rf "$BOT_API_BUILD_DIR"
BOT_API_BUILD_DIR=""
command -v telegram-bot-api >/dev/null 2>&1 || die "telegram-bot-api binary was not installed."
install -d -o melodyfetch -g melodyfetch -m 700 /var/lib/melodyfetch/telegram-bot-api
chmod 600 "$ENV_FILE"
chown -R melodyfetch:melodyfetch "$APP_DIR"
chmod 600 "$ENV_FILE"
ok "Local Telegram Bot API compiled and configured."
cat > "/etc/systemd/system/$POT_SERVICE.service" <<EOF
[Unit]
Description=MelodyFetch YouTube PO Token Provider
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
User=melodyfetch
Group=melodyfetch
WorkingDirectory=$APP_DIR/.pot-provider-src/server
ExecStart=/usr/bin/node $APP_DIR/.pot-provider-src/server/build/main.js --host 127.0.0.1 --port 4416
Restart=always
RestartSec=5
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=full
ProtectHome=true
ReadWritePaths=$APP_DIR/.pot-provider-src/server
UMask=0077

[Install]
WantedBy=multi-user.target
EOF

cat > "/etc/systemd/system/melodyfetch-telegram-api.service" <<EOF
[Unit]
Description=Official Telegram Bot API Server (Local Mode)
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
User=melodyfetch
Group=melodyfetch
EnvironmentFile=$ENV_FILE
ExecStart=/usr/local/bin/telegram-bot-api --api-id=${TELEGRAM_API_ID} --api-hash=${TELEGRAM_API_HASH} --local --http-ip-address=127.0.0.1 --http-port=8081 --dir=/var/lib/melodyfetch/telegram-bot-api
Restart=always
RestartSec=5
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=full
ProtectHome=true
ReadWritePaths=/var/lib/melodyfetch/telegram-bot-api
UMask=0077

[Install]
WantedBy=multi-user.target
EOF

cat > "/etc/systemd/system/$SERVICE.service" <<EOF
[Unit]
Description=MelodyFetch Telegram Bot
After=network-online.target $POT_SERVICE.service melodyfetch-telegram-api.service
Wants=network-online.target $POT_SERVICE.service melodyfetch-telegram-api.service

[Service]
Type=simple
User=melodyfetch
Group=melodyfetch
WorkingDirectory=$APP_DIR
Environment=NODE_ENV=production
ExecStart=/usr/bin/node $APP_DIR/src/index.js
Restart=always
RestartSec=5
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=full
ProtectHome=true
ReadWritePaths=$APP_DIR
UMask=0077

[Install]
WantedBy=multi-user.target
EOF

log "Enabling and starting the service."
systemctl daemon-reload
systemctl enable --now "$POT_SERVICE"
systemctl is-active --quiet "$POT_SERVICE" || die "PO Token provider did not become active. Check: journalctl -u $POT_SERVICE -n 80"
systemctl enable --now melodyfetch-telegram-api
systemctl is-active --quiet melodyfetch-telegram-api || die "Local Telegram Bot API did not become active. Check: journalctl -u melodyfetch-telegram-api -n 80"
systemctl enable --now "$SERVICE"
systemctl is-active --quiet "$SERVICE" || die "Service did not become active. Check: journalctl -u $SERVICE -n 80"
ok "systemd service is active."
ok "Configuration file permissions: $(stat -c '%a %U:%G' "$ENV_FILE")."
log "Installation summary:"
printf '  App directory: %s\n  Service: %s\n  PO Token provider: %s (localhost:4416)\n  Local Telegram Bot API: localhost:8081 (2000 MB API limit)\n  Newly installed APT packages tracked: %s\n  Tracked package total: %s\n' "$APP_DIR" "$SERVICE" "$POT_SERVICE" "$NEW_APT_COUNT" "$(wc -l < "$PACKAGE_MANIFEST" | tr -d ' ')"
df -h /
printf '\n'
ok "MELODYFETCH INSTALLATION COMPLETED SUCCESSFULLY."
echo "Service status: systemctl status $SERVICE --no-pager"
echo "Logs: journalctl -u $SERVICE -f"
echo "PO Token provider: systemctl status $POT_SERVICE --no-pager"
echo "Local Telegram API: systemctl status melodyfetch-telegram-api --no-pager"
echo "Config: $ENV_FILE"
