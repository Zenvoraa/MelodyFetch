#!/usr/bin/env bash
set -Eeuo pipefail
umask 077

REPO="https://github.com/Zenvoraa/MelodyFetch.git"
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
  local answer
  IFS= read -r answer < /dev/tty || answer=""
  [[ "$answer" =~ ^[Yy]$ ]] || { log "YouTube cookie entry skipped. You can upload/manage cookies later in the Telegram admin panel."; return 0; }

  while true; do
    COOKIE_TMP="$(mktemp /var/tmp/melodyfetch-cookies.XXXXXX)"
    chmod 600 "$COOKIE_TMP"
    printf '\nPaste the complete Netscape cookies.txt content. Finish with END_COOKIES on its own line.\nDo not paste your Telegram bot token here.\n' > /dev/tty
    local line first_line
    while IFS= read -r line < /dev/tty; do
      line="${line%die(){ printf '\n[MelodyFetch][FAIL] %s\n' "$*" >&2; exit 1; }
cleanup(){
  [[ -n "$TMP" ]] && rm -rf "$TMP"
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
apt-get -o "Dir::Cache::archives=$APT_CACHE_TMP" -o "Dir::Cache::archives::partial=$APT_CACHE_TMP/partial" install -y ca-certificates curl git python3 python3-venv ffmpeg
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
log "Downloading the latest GitHub source."
git clone --depth 1 "$REPO" "$TMP/repo"
mkdir -p "$APP_DIR"
if [[ -f "$APP_DIR/package.json" ]]; then
  find "$APP_DIR" -mindepth 1 -maxdepth 1 ! -name '.env' ! -name 'downloads' ! -name 'data' ! -name 'cookies.txt' -exec rm -rf {} +
fi
cp -a "$TMP/repo/." "$APP_DIR/"
mkdir -p "$APP_DIR/downloads" "$APP_DIR/data"

log "Creating the isolated Python environment and installing yt-dlp plus the PO Token plugin."
python3 -m venv "$APP_DIR/.venv"
"$APP_DIR/.venv/bin/pip" install --no-cache-dir --upgrade pip yt-dlp "bgutil-ytdlp-pot-provider==$POT_VERSION"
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
MAX_FILE_SIZE_MB=49
MAX_CONCURRENT_JOBS=2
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
prompt_youtube_cookies

chmod 600 "$ENV_FILE"
chown -R melodyfetch:melodyfetch "$APP_DIR"
chmod 600 "$ENV_FILE"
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

cat > "/etc/systemd/system/$SERVICE.service" <<EOF
[Unit]
Description=MelodyFetch Telegram Bot
After=network-online.target $POT_SERVICE.service
Wants=network-online.target $POT_SERVICE.service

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
systemctl enable --now "$SERVICE"
systemctl is-active --quiet "$SERVICE" || die "Service did not become active. Check: journalctl -u $SERVICE -n 80"
ok "systemd service is active."
ok "Configuration file permissions: $(stat -c '%a %U:%G' "$ENV_FILE")."
log "Installation summary:"
printf '  App directory: %s\n  Service: %s\n  PO Token provider: %s (localhost:4416)\n  Newly installed APT packages tracked: %s\n  Tracked package total: %s\n' "$APP_DIR" "$SERVICE" "$POT_SERVICE" "$NEW_APT_COUNT" "$(wc -l < "$PACKAGE_MANIFEST" | tr -d ' ')"
df -h /
printf '\n'
ok "MELODYFETCH INSTALLATION COMPLETED SUCCESSFULLY."
echo "Service status: systemctl status $SERVICE --no-pager"
echo "Logs: journalctl -u $SERVICE -f"
echo "PO Token provider: systemctl status $POT_SERVICE --no-pager"
echo "Config: $ENV_FILE"
\\r'}"
      [[ "$line" == "END_COOKIES" ]] && break
      printf '%s\\n' "$line" >> "$COOKIE_TMP"
    done
    first_line="$(head -n 1 "$COOKIE_TMP" | tr -d '\\r' | sed 's/^\\xEF\\xBB\\xBF//')"
    if { [[ "$first_line" == "# Netscape HTTP Cookie File" ]] || [[ "$first_line" == "# HTTP Cookie File" ]]; } &&
      awk -F '\\t' 'BEGIN{IGNORECASE=1} !/^#/ && NF>=7 {d=$1; sub(/^#HttpOnly_/, "", d); sub(/^\\./, "", d); d=tolower(d); if(d=="youtube.com" || d ~ /\\.youtube\\.com$/ || d=="google.com" || d ~ /\\.google\\.com$/) n++} END{exit(n==0)}' "$COOKIE_TMP"; then
      install -d -m 700 "$APP_DIR/data"
      install -m 600 "$COOKIE_TMP" "$APP_DIR/data/youtube-cookies.txt"
      node - "$APP_DIR/data/settings.json" <<'NODE'
const fs = require('node:fs');
const file = process.argv[2];
let settings = {};
try { settings = JSON.parse(fs.readFileSync(file, 'utf8')); } catch {}
settings.youtubeCookiesEnabled = true;
settings.youtubeCookiesUpdatedAt = new Date().toISOString();
fs.writeFileSync(file, JSON.stringify(settings, null, 2) + '\\n', { mode: 0o600 });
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
die(){ printf '\n[MelodyFetch][FAIL] %s\n' "$*" >&2; exit 1; }
cleanup(){
  [[ -n "$TMP" ]] && rm -rf "$TMP"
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
apt-get -o "Dir::Cache::archives=$APT_CACHE_TMP" -o "Dir::Cache::archives::partial=$APT_CACHE_TMP/partial" install -y ca-certificates curl git python3 python3-venv ffmpeg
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
log "Downloading the latest GitHub source."
git clone --depth 1 "$REPO" "$TMP/repo"
mkdir -p "$APP_DIR"
if [[ -f "$APP_DIR/package.json" ]]; then
  find "$APP_DIR" -mindepth 1 -maxdepth 1 ! -name '.env' ! -name 'downloads' ! -name 'data' ! -name 'cookies.txt' -exec rm -rf {} +
fi
cp -a "$TMP/repo/." "$APP_DIR/"
mkdir -p "$APP_DIR/downloads" "$APP_DIR/data"

log "Creating the isolated Python environment and installing yt-dlp plus the PO Token plugin."
python3 -m venv "$APP_DIR/.venv"
"$APP_DIR/.venv/bin/pip" install --no-cache-dir --upgrade pip yt-dlp "bgutil-ytdlp-pot-provider==$POT_VERSION"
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
MAX_FILE_SIZE_MB=49
MAX_CONCURRENT_JOBS=2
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

# Cookie authentication is deliberately disabled by default. Keep any existing
# cookie file untouched, but do not make downloads depend on a renewable session.
sed -i '/^YOUTUBE_USE_COOKIES=/d' "$ENV_FILE"
printf 'YOUTUBE_USE_COOKIES=false\n' >> "$ENV_FILE"
log "YouTube cookies are disabled by default. The local PO Token provider will be used automatically."

chmod 600 "$ENV_FILE"
chown -R melodyfetch:melodyfetch "$APP_DIR"
chmod 600 "$ENV_FILE"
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

cat > "/etc/systemd/system/$SERVICE.service" <<EOF
[Unit]
Description=MelodyFetch Telegram Bot
After=network-online.target $POT_SERVICE.service
Wants=network-online.target $POT_SERVICE.service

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
systemctl enable --now "$SERVICE"
systemctl is-active --quiet "$SERVICE" || die "Service did not become active. Check: journalctl -u $SERVICE -n 80"
ok "systemd service is active."
ok "Configuration file permissions: $(stat -c '%a %U:%G' "$ENV_FILE")."
log "Installation summary:"
printf '  App directory: %s\n  Service: %s\n  PO Token provider: %s (localhost:4416)\n  Newly installed APT packages tracked: %s\n  Tracked package total: %s\n' "$APP_DIR" "$SERVICE" "$POT_SERVICE" "$NEW_APT_COUNT" "$(wc -l < "$PACKAGE_MANIFEST" | tr -d ' ')"
df -h /
printf '\n'
ok "MELODYFETCH INSTALLATION COMPLETED SUCCESSFULLY."
echo "Service status: systemctl status $SERVICE --no-pager"
echo "Logs: journalctl -u $SERVICE -f"
echo "PO Token provider: systemctl status $POT_SERVICE --no-pager"
echo "Config: $ENV_FILE"
