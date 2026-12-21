#!/usr/bin/env bash
set -Eeuo pipefail
REPO="https://github.com/Zenvoraa/MelodyFetch.git"
APP_DIR="/opt/melodyfetch"
SERVICE="melodyfetch"
ENV_FILE="$APP_DIR/.env"
BACKUP=""
STATE_DIR="/var/lib/melodyfetch"
PACKAGE_MANIFEST="$STATE_DIR/apt-packages-installed-by-melodyfetch"
log(){ printf '\n[MelodyFetch] %s\n' "$*"; }
die(){ echo "[ERROR] $*" >&2; exit 1; }
[[ $EUID -eq 0 ]] || die "Run with sudo or as root."
command -v apt-get >/dev/null || die "This installer supports Ubuntu/Debian with apt."
# Snapshot installed packages before installing any prerequisites.
mkdir -p "$STATE_DIR"
BEFORE_PACKAGES="$(mktemp)"
AFTER_PACKAGES="$(mktemp)"
BEFORE_SOURCES="$(mktemp)"
AFTER_SOURCES="$(mktemp)"
find /etc/apt/sources.list.d /etc/apt/keyrings -maxdepth 1 -type f -print 2>/dev/null | sort -u > "$BEFORE_SOURCES" || true
dpkg-query -W -f='${db:Status-Status} ${binary:Package}\n' 2>/dev/null | awk '$1=="installed"{print $2}' | sort -u > "$BEFORE_PACKAGES"
command -v git >/dev/null || { apt-get update; DEBIAN_FRONTEND=noninteractive apt-get install -y git; }
if systemctl is-active --quiet "$SERVICE"; then systemctl stop "$SERVICE"; fi
if [[ -f "$ENV_FILE" ]]; then
  BACKUP="$(mktemp)"
  cp "$ENV_FILE" "$BACKUP"
  log "Existing configuration will be preserved."
fi
trap '[[ -n "$BACKUP" ]] && rm -f "$BACKUP"' EXIT
[[ -r /dev/tty && -w /dev/tty ]] || die "An interactive terminal is required to enter the bot token and optional settings."
export DEBIAN_FRONTEND=noninteractive
apt-get update
apt-get install -y ca-certificates curl git python3 python3-venv ffmpeg
if ! command -v node >/dev/null || [[ "$(node -p 'Number(process.versions.node.split(".")[0])')" -lt 20 ]]; then
  curl -fsSL https://deb.nodesource.com/setup_24.x | bash -
  apt-get install -y nodejs
fi

dpkg-query -W -f='${db:Status-Status} ${binary:Package}\n' 2>/dev/null | awk '$1=="installed"{print $2}' | sort -u > "$AFTER_PACKAGES"
comm -13 "$BEFORE_PACKAGES" "$AFTER_PACKAGES" >> "$PACKAGE_MANIFEST"
sort -u -o "$PACKAGE_MANIFEST" "$PACKAGE_MANIFEST"
find /etc/apt/sources.list.d /etc/apt/keyrings -maxdepth 1 -type f -print 2>/dev/null | sort -u > "$AFTER_SOURCES" || true
comm -13 "$BEFORE_SOURCES" "$AFTER_SOURCES" >> "$STATE_DIR/apt-source-files-created-by-melodyfetch"
sort -u -o "$STATE_DIR/apt-source-files-created-by-melodyfetch" "$STATE_DIR/apt-source-files-created-by-melodyfetch"
rm -f "$BEFORE_PACKAGES" "$AFTER_PACKAGES" "$BEFORE_SOURCES" "$AFTER_SOURCES"
id melodyfetch >/dev/null 2>&1 || useradd --system --home-dir "$APP_DIR" --shell /usr/sbin/nologin melodyfetch
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"; if [[ -n "$BACKUP" ]]; then rm -f "$BACKUP"; fi' EXIT
git clone --depth 1 "$REPO" "$TMP/repo"
mkdir -p "$APP_DIR"
if [[ -d "$APP_DIR" && -f "$APP_DIR/package.json" ]]; then
  find "$APP_DIR" -mindepth 1 -maxdepth 1 ! -name '.env' ! -name 'downloads' ! -name 'data' ! -name 'cookies.txt' -exec rm -rf {} +
fi
cp -a "$TMP/repo/." "$APP_DIR/"
mkdir -p "$APP_DIR/downloads"
python3 -m venv "$APP_DIR/.venv"
"$APP_DIR/.venv/bin/pip" install --upgrade pip yt-dlp
cd "$APP_DIR"
npm install --omit=dev
if [[ -n "$BACKUP" ]]; then cp "$BACKUP" "$ENV_FILE"; fi
if [[ ! -f "$ENV_FILE" ]]; then
  cat > "$ENV_FILE" <<EOF
DEFAULT_LANGUAGE=fa
MAX_FILE_SIZE_MB=49
MAX_CONCURRENT_JOBS=2
DOWNLOAD_DIR=$APP_DIR/downloads
YTDLP_PATH=$APP_DIR/.venv/bin/yt-dlp
YOUTUBE_COOKIES_PATH=
SOUNDCLOUD_CLIENT_ID=
EOF
fi
if ! grep -q '^BOT_TOKEN=.' "$ENV_FILE"; then
  read -r -s -p "Telegram Bot Token (from @BotFather): " BOT_TOKEN </dev/tty; echo
  [[ -n "$BOT_TOKEN" ]] || die "BOT_TOKEN cannot be empty."
  if grep -q '^BOT_TOKEN=' "$ENV_FILE"; then
    sed -i '/^BOT_TOKEN=/d' "$ENV_FILE"
  fi
  printf 'BOT_TOKEN=%s\n' "$BOT_TOKEN" >> "$ENV_FILE"
fi
if ! grep -q '^ADMIN_CHAT_IDS=' "$ENV_FILE"; then
  read -r -p "Admin Chat ID(s), comma-separated (optional): " ADMIN_CHAT_IDS </dev/tty
  printf 'ADMIN_CHAT_IDS=%s\n' "$ADMIN_CHAT_IDS" >> "$ENV_FILE"
fi
if ! grep -q '^YOUTUBE_COOKIES_PATH=' "$ENV_FILE"; then
  printf 'YOUTUBE_COOKIES_PATH=\n' >> "$ENV_FILE"
fi

# YouTube may require an authenticated cookie file on datacenter VPS IPs.
# Read it directly in this installer; never put cookie contents in command arguments or logs.
read -r -p "Configure YouTube cookies now? [Y/n]: " COOKIE_CHOICE </dev/tty
COOKIE_CHOICE="${COOKIE_CHOICE,,}"
if [[ -z "$COOKIE_CHOICE" || "$COOKIE_CHOICE" == "y" || "$COOKIE_CHOICE" == "yes" ]]; then
  COOKIE_TMP="$(mktemp)"
  trap 'rm -rf "$TMP"; rm -f "${COOKIE_TMP:-}"; if [[ -n "$BACKUP" ]]; then rm -f "$BACKUP"; fi' EXIT
  echo "Paste the complete Netscape cookies.txt content. Finish by entering END_COOKIES on its own line."
  echo "Input is hidden while you paste. Do not paste your Telegram bot token here."
  while IFS= read -r -s COOKIE_LINE </dev/tty; do
    if [[ "$COOKIE_LINE" == "END_COOKIES" ]]; then break; fi
    printf '%s\n' "$COOKIE_LINE" >> "$COOKIE_TMP"
  done
  if [[ -s "$COOKIE_TMP" ]] && awk -F '\\t' 'NF >= 7 && index($1, "youtube.com") > 0 {ok=1} END {exit !ok}' "$COOKIE_TMP"; then
    install -o melodyfetch -g melodyfetch -m 600 "$COOKIE_TMP" "$APP_DIR/cookies.txt"
    sed -i '/^YOUTUBE_COOKIES_PATH=/d' "$ENV_FILE"
    printf 'YOUTUBE_COOKIES_PATH=%s/cookies.txt\n' "$APP_DIR" >> "$ENV_FILE"
    log "YouTube cookies saved with restricted permissions."
  else
    rm -f "$COOKIE_TMP"
    die "Cookie file was empty or did not contain a valid YouTube Netscape cookie row. Re-run the installer and paste a valid cookies.txt export."
  fi
else
  if [[ -f "$APP_DIR/cookies.txt" ]]; then
    sed -i '/^YOUTUBE_COOKIES_PATH=/d' "$ENV_FILE"
    printf 'YOUTUBE_COOKIES_PATH=%s/cookies.txt\n' "$APP_DIR" >> "$ENV_FILE"
    chown melodyfetch:melodyfetch "$APP_DIR/cookies.txt"
    chmod 600 "$APP_DIR/cookies.txt"
  else
    sed -i '/^YOUTUBE_COOKIES_PATH=/d' "$ENV_FILE"
    printf 'YOUTUBE_COOKIES_PATH=\n' >> "$ENV_FILE"
  fi
fi
if ! grep -q '^SOUNDCLOUD_CLIENT_ID=' "$ENV_FILE"; then
  printf 'SOUNDCLOUD_CLIENT_ID=\n' >> "$ENV_FILE"
fi
chmod 600 "$ENV_FILE"
chown -R melodyfetch:melodyfetch "$APP_DIR"
chmod 600 "$ENV_FILE"
cat > "/etc/systemd/system/$SERVICE.service" <<EOF
[Unit]
Description=MelodyFetch Telegram Bot
After=network-online.target
Wants=network-online.target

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
systemctl daemon-reload
systemctl enable --now "$SERVICE"
log "Installed successfully."
systemctl --no-pager --full status "$SERVICE" || true
echo "Logs: journalctl -u $SERVICE -f"
echo "Config: $ENV_FILE"
