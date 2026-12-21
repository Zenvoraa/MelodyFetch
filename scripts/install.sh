#!/usr/bin/env bash
set -Eeuo pipefail
umask 077

REPO="https://github.com/Zenvoraa/MelodyFetch.git"
APP_DIR="/opt/melodyfetch"
SERVICE="melodyfetch"
ENV_FILE="$APP_DIR/.env"
STATE_DIR="/var/lib/melodyfetch"
PACKAGE_MANIFEST="$STATE_DIR/apt-packages-installed-by-melodyfetch"
SOURCE_MANIFEST="$STATE_DIR/apt-source-files-created-by-melodyfetch"
TMP=""
BACKUP=""
COOKIE_TMP=""

log(){ printf '\n[MelodyFetch][INFO] %s\n' "$*"; }
ok(){ printf '[MelodyFetch][ OK ] %s\n' "$*"; }
warn(){ printf '[MelodyFetch][WARN] %s\n' "$*" >&2; }
die(){ printf '\n[MelodyFetch][FAIL] %s\n' "$*" >&2; exit 1; }
cleanup(){
  [[ -n "$TMP" ]] && rm -rf "$TMP"
  [[ -n "$BACKUP" ]] && rm -f "$BACKUP"
  [[ -n "$COOKIE_TMP" ]] && rm -f "$COOKIE_TMP"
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

log "Starting installation. Current root filesystem usage:"
df -h / || true

mkdir -p "$STATE_DIR"
BEFORE_PACKAGES="$(mktemp)"
AFTER_PACKAGES="$(mktemp)"
BEFORE_SOURCES="$(mktemp)"
AFTER_SOURCES="$(mktemp)"
find /etc/apt/sources.list.d /etc/apt/keyrings -maxdepth 1 -type f -print 2>/dev/null | sort -u > "$BEFORE_SOURCES" || true
dpkg-query -W -f='${db:Status-Status} ${binary:Package}\n' 2>/dev/null | awk '$1=="installed"{print $2}' | sort -u > "$BEFORE_PACKAGES"

export DEBIAN_FRONTEND=noninteractive
log "Installing/checking system prerequisites (APT, Node.js, Python, FFmpeg, Git)."
apt-get update
apt-get install -y ca-certificates curl git python3 python3-venv ffmpeg
if ! command -v node >/dev/null 2>&1 || [[ "$(node -p 'Number(process.versions.node.split(".")[0])')" -lt 20 ]]; then
  curl -fsSL https://deb.nodesource.com/setup_24.x | bash -
  apt-get install -y nodejs
fi
node --version
npm --version
python3 --version
ffmpeg -version | sed -n '1p'

dpkg-query -W -f='${db:Status-Status} ${binary:Package}\n' 2>/dev/null | awk '$1=="installed"{print $2}' | sort -u > "$AFTER_PACKAGES"
comm -13 "$BEFORE_PACKAGES" "$AFTER_PACKAGES" >> "$PACKAGE_MANIFEST"
touch "$PACKAGE_MANIFEST"
sort -u -o "$PACKAGE_MANIFEST" "$PACKAGE_MANIFEST"
find /etc/apt/sources.list.d /etc/apt/keyrings -maxdepth 1 -type f -print 2>/dev/null | sort -u > "$AFTER_SOURCES" || true
comm -13 "$BEFORE_SOURCES" "$AFTER_SOURCES" >> "$SOURCE_MANIFEST"
touch "$SOURCE_MANIFEST"
sort -u -o "$SOURCE_MANIFEST" "$SOURCE_MANIFEST"
NEW_APT_PACKAGES="$(comm -13 "$BEFORE_PACKAGES" "$AFTER_PACKAGES" || true)"
NEW_APT_COUNT="$(printf '%s\n' "$NEW_APT_PACKAGES" | awk 'NF{n++} END{print n+0}')"
rm -f "$BEFORE_PACKAGES" "$AFTER_PACKAGES" "$BEFORE_SOURCES" "$AFTER_SOURCES"
ok "System prerequisites checked. Newly installed APT packages recorded this run: $NEW_APT_COUNT."
if [[ -n "$NEW_APT_PACKAGES" ]]; then
  while IFS= read -r pkg; do [[ -n "$pkg" ]] && printf '  [TRACKED FOR POSSIBLE UNINSTALL] %s\n' "$pkg"; done <<< "$NEW_APT_PACKAGES"
fi

if systemctl is-active --quiet "$SERVICE"; then
  log "Stopping the existing MelodyFetch service."
  systemctl stop "$SERVICE"
fi
if [[ -f "$ENV_FILE" ]]; then
  BACKUP="$(mktemp)"
  cp "$ENV_FILE" "$BACKUP"
  ok "Existing .env configuration will be preserved."
fi

id melodyfetch >/dev/null 2>&1 || useradd --system --home-dir "$APP_DIR" --shell /usr/sbin/nologin melodyfetch
TMP="$(mktemp -d)"
log "Downloading the latest GitHub source."
git clone --depth 1 "$REPO" "$TMP/repo"
mkdir -p "$APP_DIR"
if [[ -f "$APP_DIR/package.json" ]]; then
  find "$APP_DIR" -mindepth 1 -maxdepth 1 ! -name '.env' ! -name 'downloads' ! -name 'data' ! -name 'cookies.txt' -exec rm -rf {} +
fi
cp -a "$TMP/repo/." "$APP_DIR/"
mkdir -p "$APP_DIR/downloads" "$APP_DIR/data"

log "Creating the isolated Python environment and installing yt-dlp."
python3 -m venv "$APP_DIR/.venv"
"$APP_DIR/.venv/bin/pip" install --upgrade pip yt-dlp
ok "Python virtual environment and yt-dlp installed."

log "Installing Node.js project dependencies."
cd "$APP_DIR"
npm install --omit=dev
ok "Node.js dependencies installed."

if [[ -n "$BACKUP" ]]; then
  cp "$BACKUP" "$ENV_FILE"
else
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

read -r -p "Configure YouTube cookies now? [Y/n]: " COOKIE_CHOICE </dev/tty
COOKIE_CHOICE="${COOKIE_CHOICE,,}"
if [[ -z "$COOKIE_CHOICE" || "$COOKIE_CHOICE" == "y" || "$COOKIE_CHOICE" == "yes" ]]; then
  COOKIE_TMP="$(mktemp)"
  echo "Paste the complete Netscape cookies.txt content. Finish with END_COOKIES on its own line."
  echo "Input is hidden. Never paste your Telegram bot token here."
  while IFS= read -r -s COOKIE_LINE </dev/tty; do
    [[ "$COOKIE_LINE" == "END_COOKIES" ]] && break
    printf '%s\n' "$COOKIE_LINE" >> "$COOKIE_TMP"
  done
  if [[ -s "$COOKIE_TMP" ]] && awk -F '\t' 'NF >= 7 && (index($1, "youtube.com") > 0 || index($1, "google.com") > 0) {ok=1} END {exit !ok}' "$COOKIE_TMP"; then
    install -o melodyfetch -g melodyfetch -m 600 "$COOKIE_TMP" "$APP_DIR/cookies.txt"
    sed -i '/^YOUTUBE_COOKIES_PATH=/d' "$ENV_FILE"
    printf 'YOUTUBE_COOKIES_PATH=%s/cookies.txt\n' "$APP_DIR" >> "$ENV_FILE"
    ok "YouTube cookie file saved with owner-only permissions."
  else
    die "Cookie input is empty or is not a valid Netscape cookie export. Re-run the installer with a valid cookies.txt."
  fi
else
  if [[ -f "$APP_DIR/cookies.txt" ]]; then
    sed -i '/^YOUTUBE_COOKIES_PATH=/d' "$ENV_FILE"
    printf 'YOUTUBE_COOKIES_PATH=%s/cookies.txt\n' "$APP_DIR" >> "$ENV_FILE"
    ok "Existing private YouTube cookie file preserved."
  else
    sed -i '/^YOUTUBE_COOKIES_PATH=/d' "$ENV_FILE"
    printf 'YOUTUBE_COOKIES_PATH=\n' >> "$ENV_FILE"
    log "Continuing without YouTube cookies. Some VPS IPs may be challenged by YouTube."
  fi
fi
grep -q '^SOUNDCLOUD_CLIENT_ID=' "$ENV_FILE" || printf 'SOUNDCLOUD_CLIENT_ID=\n' >> "$ENV_FILE"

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

log "Enabling and starting the service."
systemctl daemon-reload
systemctl enable --now "$SERVICE"
systemctl is-active --quiet "$SERVICE" || die "Service did not become active. Check: journalctl -u $SERVICE -n 80"
ok "systemd service is active."
ok "Configuration file permissions: $(stat -c '%a %U:%G' "$ENV_FILE")."
log "Installation summary:"
printf '  App directory: %s\n  Service: %s\n  Newly installed APT packages tracked: %s\n  Tracked package total: %s\n' "$APP_DIR" "$SERVICE" "$NEW_APT_COUNT" "$(wc -l < "$PACKAGE_MANIFEST" | tr -d ' ')"
df -h /
printf '\n'
ok "MELODYFETCH INSTALLATION COMPLETED SUCCESSFULLY."
echo "Service status: systemctl status $SERVICE --no-pager"
echo "Logs: journalctl -u $SERVICE -f"
echo "Config: $ENV_FILE"
