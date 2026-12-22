#!/usr/bin/env bash
set -Eeuo pipefail

APP_DIR="/opt/melodyfetch"
ENV_FILE="$APP_DIR/.env"
REPO="https://github.com/Zenvoraa/MelodyFetch.git"
VERSION="${1:-main}"
[[ "$VERSION" == "latest" ]] && VERSION="main"
SERVICE="melodyfetch"
POT_SERVICE="melodyfetch-pot-provider"
POT_VERSION="2.0.2"
POT_DIR="$APP_DIR/.pot-provider-src"
WAS_ACTIVE=0
POT_WAS_ACTIVE=0
ENV_BACKUP=""
COOKIE_TMP=""
BOT_API_BUILD_DIR=""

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
cleanup(){ if [[ -n "$ENV_BACKUP" ]]; then rm -f "$ENV_BACKUP"; fi; if [[ -n "$COOKIE_TMP" ]]; then rm -f "$COOKIE_TMP"; fi; if [[ -n "$BOT_API_BUILD_DIR" ]]; then rm -rf "$BOT_API_BUILD_DIR"; fi; }
on_error(){
  local code=$?
  printf '\n[MelodyFetch][FAIL] Update failed (exit %s). Success is NOT claimed.\n' "$code" >&2
  if [[ -n "$ENV_BACKUP" && -f "$ENV_BACKUP" ]]; then
    cp "$ENV_BACKUP" "$APP_DIR/.env" && chmod 600 "$APP_DIR/.env"
    echo "[MelodyFetch][INFO] Restored the previous .env configuration. If Local Bot API migration was in progress, rerun the updater after reviewing the error. "
  fi
  if [[ "$POT_WAS_ACTIVE" == "1" ]]; then
    systemctl start "$POT_SERVICE" || echo "[MelodyFetch][WARN] Could not restart PO Token provider; inspect journalctl -u $POT_SERVICE."
  fi
  if [[ "$WAS_ACTIVE" == "1" ]]; then
    systemctl start "$SERVICE" || echo "[MelodyFetch][WARN] Could not restart service; inspect journalctl -u $SERVICE."
  fi
  exit "$code"
}
trap cleanup EXIT
trap on_error ERR

[[ $EUID -eq 0 ]] || die "Run with sudo or as root."
[[ "$VERSION" =~ ^[A-Za-z0-9._-]+$ ]] || die "Invalid version/ref: $VERSION"
git ls-remote --exit-code "$REPO" "refs/heads/$VERSION" "refs/tags/$VERSION" >/dev/null 2>&1 || die "Version/ref '$VERSION' was not found on GitHub."
[[ -d "$APP_DIR/.git" ]] || die "Git checkout not found at $APP_DIR. This updater does not reinstall the project."
[[ -f "$APP_DIR/.env" ]] || die "Existing .env file is missing; refusing to update without a configuration file."
command -v git >/dev/null 2>&1 || die "git is missing."
command -v npm >/dev/null 2>&1 || die "npm is missing."
command -v node >/dev/null 2>&1 || die "Node.js is missing."
[[ "$(node -p 'Number(process.versions.node.split(".")[0])')" -ge 22 ]] || die "Node.js 22 or newer is required for the PO Token provider."
[[ -x "$APP_DIR/.venv/bin/pip" ]] || die "Project Python virtual environment is missing; refusing to reinstall it automatically."

ENV_BACKUP="$(mktemp /var/tmp/melodyfetch-env.XXXXXX)"
cp -p "$APP_DIR/.env" "$ENV_BACKUP"
systemctl is-active --quiet "$SERVICE" && WAS_ACTIVE=1 || true
systemctl is-active --quiet "$POT_SERVICE" && POT_WAS_ACTIVE=1 || true

log "Updating the existing installation in place. Project data and settings will be retained."
log "The .env file is backed up temporarily; data/, downloads/, cookies.txt and .venv are retained."
systemctl stop "$SERVICE" 2>/dev/null || true
# Move bots from the hosted Bot API to Local Bot API only once.
OLD_API_ROOT="$(sed -n 's/^TELEGRAM_API_ROOT=//p' "$ENV_BACKUP" | tail -n 1)"
OLD_BOT_TOKEN="$(sed -n 's/^BOT_TOKEN=//p' "$ENV_BACKUP" | tail -n 1)"
if [[ "$OLD_API_ROOT" != "http://127.0.0.1:8081" && -n "$OLD_BOT_TOKEN" ]]; then
  LOGOUT_RESULT="$(curl -fsS --max-time 30 -X POST "https://api.telegram.org/bot$OLD_BOT_TOKEN/logOut")" || die "Could not log out the bot from Telegram's hosted Bot API."
  grep -q '"ok"[[:space:]]*:[[:space:]]*true' <<< "$LOGOUT_RESULT" || die "Telegram did not confirm logOut. Response: $LOGOUT_RESULT"
  ok "Bot logged out from Telegram's hosted Bot API."
fi
systemctl stop "$POT_SERVICE" 2>/dev/null || true

git config --global --add safe.directory "$APP_DIR" || true
git config --global --add safe.directory "$POT_DIR" || true
cd "$APP_DIR"
if git ls-remote --exit-code "$REPO" "refs/heads/$VERSION" >/dev/null 2>&1; then
  git fetch --depth 1 origin "refs/heads/$VERSION:refs/remotes/origin/$VERSION"
  git checkout -B "$VERSION" "origin/$VERSION"
else
  git fetch --depth 1 origin "refs/tags/$VERSION:refs/tags/$VERSION"
  git checkout --detach -f "refs/tags/$VERSION"
fi
printf '%s\n' "$VERSION" > "$APP_DIR/.melodyfetch-ref"
COMMIT="$(git rev-parse --short HEAD)"
cp "$ENV_BACKUP" "$APP_DIR/.env"
chmod 600 "$APP_DIR/.env"
prompt_telegram_api_credentials
ok "Source updated to ref $VERSION (commit $COMMIT); existing settings restored and legacy Local Bot API credentials removed."

log "Updating Node.js application dependencies."
npm install --omit=dev --cache "$APP_DIR/.npm-cache"
ok "Node.js application dependencies updated."

log "Updating yt-dlp and installing the matching PO Token plugin."
"$APP_DIR/.venv/bin/pip" install --no-cache-dir --upgrade yt-dlp instaloader gallery-dl "bgutil-ytdlp-pot-provider==$POT_VERSION"
"$APP_DIR/.venv/bin/yt-dlp" --version
ok "yt-dlp and PO Token plugin installed."

log "Installing/building the local PO Token provider."
if [[ -d "$POT_DIR/.git" ]]; then
  git -C "$POT_DIR" fetch --depth 1 origin "refs/tags/$POT_VERSION:refs/tags/$POT_VERSION"
  git -C "$POT_DIR" checkout -f "$POT_VERSION"
  git -C "$POT_DIR" clean -fdx
else
  rm -rf "$POT_DIR"
  git clone --depth 1 --branch "$POT_VERSION" https://github.com/Brainicism/bgutil-ytdlp-pot-provider.git "$POT_DIR"
fi
(
  cd "$POT_DIR/server"
  npm ci
  npx tsc
)
ok "Local PO Token provider built."

if ! command -v telegram-bot-api >/dev/null 2>&1; then
  log "Installing build dependencies for the official Telegram Bot API."
  mkdir -p /var/lib/melodyfetch
  PACKAGE_MANIFEST="/var/lib/melodyfetch/apt-packages-installed-by-melodyfetch"
  BEFORE_PACKAGES="$(mktemp)"
  AFTER_PACKAGES="$(mktemp)"
  dpkg-query -W -f='${db:Status-Status} ${binary:Package}\n' 2>/dev/null | awk '$1=="installed"{print $2}' | sort -u > "$BEFORE_PACKAGES"
  apt-get update
  apt-get install -y build-essential cmake gperf libssl-dev zlib1g-dev
  dpkg-query -W -f='${db:Status-Status} ${binary:Package}\n' 2>/dev/null | awk '$1=="installed"{print $2}' | sort -u > "$AFTER_PACKAGES"
  comm -13 "$BEFORE_PACKAGES" "$AFTER_PACKAGES" >> "$PACKAGE_MANIFEST"
  touch "$PACKAGE_MANIFEST"
  sort -u -o "$PACKAGE_MANIFEST" "$PACKAGE_MANIFEST"
  rm -f "$BEFORE_PACKAGES" "$AFTER_PACKAGES"
  BOT_API_BUILD_DIR="$(mktemp -d /var/tmp/melodyfetch-bot-api.XXXXXX)"
  git clone --depth 1 --recursive https://github.com/tdlib/telegram-bot-api.git "$BOT_API_BUILD_DIR/source"
  cmake -S "$BOT_API_BUILD_DIR/source" -B "$BOT_API_BUILD_DIR/build" -DCMAKE_BUILD_TYPE=Release -DCMAKE_INSTALL_PREFIX=/usr/local
  cmake --build "$BOT_API_BUILD_DIR/build" --target install -- -j1
  rm -rf "$BOT_API_BUILD_DIR"
  BOT_API_BUILD_DIR=""
  command -v telegram-bot-api >/dev/null 2>&1 || die "telegram-bot-api binary was not installed."
  ok "Official Local Telegram Bot API compiled."
fi
install -d -o melodyfetch -g melodyfetch -m 700 /var/lib/melodyfetch/telegram-bot-api

cat > /etc/systemd/system/melodyfetch-telegram-api.service <<EOF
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

log "Writing the localhost-only PO Token provider service."
cat > "/etc/systemd/system/$POT_SERVICE.service" <<EOF
[Unit]
Description=MelodyFetch YouTube PO Token Provider
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
User=melodyfetch
Group=melodyfetch
WorkingDirectory=$POT_DIR/server
ExecStart=/usr/bin/node $POT_DIR/server/build/main.js --host 127.0.0.1 --port 4416
Restart=always
RestartSec=5
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=full
ProtectHome=true
ReadWritePaths=$POT_DIR/server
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

log "Checking application syntax and tests."
cd "$APP_DIR"
npm run check
npm test
ok "Application checks and tests passed."

log "Checking Local Telegram Bot API configuration."
chmod 600 "$APP_DIR/.env"
ok "Local Telegram Bot API configuration is ready."

prompt_youtube_cookies

log "Applying ownership and starting the provider and bot."
chown -R melodyfetch:melodyfetch "$APP_DIR"
chmod 600 "$APP_DIR/.env"
systemctl daemon-reload
systemctl enable --now "$POT_SERVICE"
systemctl is-active --quiet "$POT_SERVICE" || die "PO Token provider did not become active. Check journalctl -u $POT_SERVICE."
systemctl enable --now melodyfetch-telegram-api
systemctl restart melodyfetch-telegram-api
systemctl is-active --quiet melodyfetch-telegram-api || die "Local Telegram Bot API did not become active. Check journalctl -u melodyfetch-telegram-api."
systemctl enable --now "$SERVICE"
systemctl restart "$SERVICE"
systemctl is-active --quiet "$SERVICE" || die "Service did not become active after update."
ok "PO Token provider and MelodyFetch service are active."

echo
ok "MELODYFETCH UPDATE COMPLETED SUCCESSFULLY."
echo "Updated commit: $COMMIT"
echo "YouTube cookie preference and data/settings.json were preserved; a new cookie can be entered above."
echo "Configuration, data/, downloads/ and the existing cookies.txt file were preserved."
echo "Status: systemctl status $SERVICE --no-pager"
echo "Provider: systemctl status $POT_SERVICE --no-pager"
echo "Local Telegram API: systemctl status melodyfetch-telegram-api --no-pager"
echo "Logs: journalctl -u $SERVICE -n 50 --no-pager"
