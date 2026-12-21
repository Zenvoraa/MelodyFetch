#!/usr/bin/env bash
set -Eeuo pipefail
REPO="https://github.com/Zenvoraa/MelodyFetch.git"
APP_DIR="/opt/melodyfetch"
SERVICE="melodyfetch"
ENV_FILE="$APP_DIR/.env"
BACKUP=""
log(){ printf '\n[MelodyFetch] %s\n' "$*"; }
die(){ echo "[ERROR] $*" >&2; exit 1; }
[[ $EUID -eq 0 ]] || die "Run with sudo or as root."
command -v apt-get >/dev/null || die "This installer supports Ubuntu/Debian with apt."
command -v git >/dev/null || { apt-get update; DEBIAN_FRONTEND=noninteractive apt-get install -y git; }
if systemctl is-active --quiet "$SERVICE"; then systemctl stop "$SERVICE"; fi
if [[ -f "$ENV_FILE" ]]; then
  BACKUP="$(mktemp)"
  cp "$ENV_FILE" "$BACKUP"
  log "Existing configuration will be preserved."
fi
export DEBIAN_FRONTEND=noninteractive
apt-get update
apt-get install -y ca-certificates curl git python3 python3-venv ffmpeg
if ! command -v node >/dev/null || [[ "$(node -p 'Number(process.versions.node.split(".")[0])')" -lt 20 ]]; then
  curl -fsSL https://deb.nodesource.com/setup_20.x | bash -
  apt-get install -y nodejs
fi
id melodyfetch >/dev/null 2>&1 || useradd --system --home-dir "$APP_DIR" --shell /usr/sbin/nologin melodyfetch
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"; [[ -n "$BACKUP" ]] && rm -f "$BACKUP"' EXIT
git clone --depth 1 "$REPO" "$TMP/repo"
mkdir -p "$APP_DIR"
if [[ -d "$APP_DIR" && -f "$APP_DIR/package.json" ]]; then
  find "$APP_DIR" -mindepth 1 -maxdepth 1 ! -name '.env' ! -name 'downloads' -exec rm -rf {} +
fi
cp -a "$TMP/repo/." "$APP_DIR/"
mkdir -p "$APP_DIR/downloads"
python3 -m venv "$APP_DIR/.venv"
"$APP_DIR/.venv/bin/pip" install --upgrade pip yt-dlp
ln -sf "$APP_DIR/.venv/bin/yt-dlp" /usr/local/bin/yt-dlp
cd "$APP_DIR"
npm install --omit=dev
if [[ -n "$BACKUP" ]]; then cp "$BACKUP" "$ENV_FILE"; fi
if [[ ! -f "$ENV_FILE" ]]; then
  read -r -s -p "Telegram Bot Token (from @BotFather): " BOT_TOKEN; echo
  [[ -n "$BOT_TOKEN" ]] || die "BOT_TOKEN cannot be empty."
  read -r -p "Admin Chat ID(s), comma-separated (optional): " ADMIN_CHAT_IDS
  read -r -p "SoundCloud API Client ID (optional): " SOUNDCLOUD_CLIENT_ID
  cat > "$ENV_FILE" <<EOF
BOT_TOKEN=$BOT_TOKEN
ADMIN_CHAT_IDS=$ADMIN_CHAT_IDS
DEFAULT_LANGUAGE=fa
MAX_FILE_SIZE_MB=49
MAX_CONCURRENT_JOBS=2
DOWNLOAD_DIR=$APP_DIR/downloads
YTDLP_PATH=/usr/local/bin/yt-dlp
SOUNDCLOUD_CLIENT_ID=$SOUNDCLOUD_CLIENT_ID
EOF
  chmod 600 "$ENV_FILE"
fi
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
