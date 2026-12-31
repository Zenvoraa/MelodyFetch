#!/usr/bin/env bash
set -Eeuo pipefail

APP_DIR="/opt/melodyfetch"
DATA_DIR="$APP_DIR/data"
PROFILE="$DATA_DIR/chrome-profile"
VNC_PASS="$DATA_DIR/chrome-vnc.pass"

log(){ printf '\n[MelodyFetch][Chrome] %s\n' "$*"; }
die(){ printf '[MelodyFetch][Chrome][ERROR] %s\n' "$*" >&2; exit 1; }

[[ $EUID -eq 0 ]] || die "Run as root: sudo bash scripts/setup-chrome.sh"
[[ -r /dev/tty && -w /dev/tty ]] || die "An interactive terminal is required to set the VNC password."
id melodyfetch >/dev/null 2>&1 || die "MelodyFetch system user not found. Install the bot first."
[[ "$(dpkg --print-architecture)" == "amd64" ]] || die "Google Chrome automatic-cookie mode currently requires an amd64/x86_64 Ubuntu or Debian server."

export DEBIAN_FRONTEND=noninteractive
log "Installing Chrome display and secure local VNC components."
apt-get update
apt-get install -y curl gnupg ca-certificates util-linux xvfb x11vnc novnc websockify

if ! command -v google-chrome >/dev/null 2>&1; then
  install -d -m 0755 /etc/apt/keyrings
  curl -fsSL https://dl.google.com/linux/linux_signing_key.pub | gpg --dearmor --yes -o /etc/apt/keyrings/google-chrome.gpg
  chmod 644 /etc/apt/keyrings/google-chrome.gpg
  cat >/etc/apt/sources.list.d/google-chrome.list <<'SOURCE'
deb [arch=amd64 signed-by=/etc/apt/keyrings/google-chrome.gpg] https://dl.google.com/linux/chrome/deb/ stable main
SOURCE
  apt-get update
  apt-get install -y google-chrome-stable
fi

install -d -o melodyfetch -g melodyfetch -m 700 "$DATA_DIR" "$PROFILE"
cat >/usr/local/bin/melodyfetch-chrome.sh <<'CHROME'
#!/usr/bin/env bash
set -Eeuo pipefail
export HOME=/opt/melodyfetch
export DISPLAY=:99
exec /usr/bin/google-chrome \
  --user-data-dir=/opt/melodyfetch/data/chrome-profile \
  --password-store=basic \
  --no-first-run \
  --no-default-browser-check \
  --disable-dev-shm-usage \
  --disable-background-mode \
  --window-size=1500,850
CHROME
chmod 755 /usr/local/bin/melodyfetch-chrome.sh

# Remove the obsolete privileged cookie helper. The bot now asks yt-dlp to
# read the Chrome profile directly as the unprivileged melodyfetch user.
rm -f /usr/local/sbin/melodyfetch-ytdlp-chrome /etc/sudoers.d/melodyfetch-chrome

cat >/etc/systemd/system/melodyfetch-xvfb.service <<'UNIT'
[Unit]
Description=MelodyFetch Virtual X Display
After=network.target
[Service]
Type=simple
ExecStart=/usr/bin/Xvfb :99 -screen 0 1600x900x24 -nolisten tcp
Restart=always
RestartSec=3
[Install]
WantedBy=multi-user.target
UNIT

cat >/etc/systemd/system/melodyfetch-chrome.service <<'UNIT'
[Unit]
Description=MelodyFetch Persistent Chrome Profile
After=melodyfetch-xvfb.service
Requires=melodyfetch-xvfb.service
[Service]
Type=simple
User=melodyfetch
Group=melodyfetch
Environment=HOME=/opt/melodyfetch
Environment=DISPLAY=:99
ExecStart=/usr/local/bin/melodyfetch-chrome.sh
Restart=always
RestartSec=5
[Install]
WantedBy=multi-user.target
UNIT

cat >/etc/systemd/system/melodyfetch-vnc.service <<'UNIT'
[Unit]
Description=MelodyFetch Secure VNC
After=melodyfetch-chrome.service
Requires=melodyfetch-chrome.service
[Service]
Type=simple
ExecStart=/usr/bin/x11vnc -display :99 -localhost -rfbport 5900 -rfbauth /opt/melodyfetch/data/chrome-vnc.pass -forever -shared -noxdamage
Restart=always
RestartSec=3
[Install]
WantedBy=multi-user.target
UNIT

cat >/etc/systemd/system/melodyfetch-novnc.service <<'UNIT'
[Unit]
Description=MelodyFetch noVNC Web Access
After=melodyfetch-vnc.service
Requires=melodyfetch-vnc.service
[Service]
Type=simple
ExecStart=/usr/bin/websockify --web=/usr/share/novnc 127.0.0.1:6080 127.0.0.1:5900
Restart=always
RestartSec=3
[Install]
WantedBy=multi-user.target
UNIT

if [[ ! -s "$VNC_PASS" ]]; then
  log "Create a private VNC password. It will not be printed or uploaded."
  x11vnc -storepasswd "$VNC_PASS" </dev/tty
fi
chown melodyfetch:melodyfetch "$VNC_PASS"
chmod 600 "$VNC_PASS"
chown -R melodyfetch:melodyfetch "$DATA_DIR"
chmod 700 "$DATA_DIR" "$PROFILE"

# On a fresh setup, make Chrome the initial YouTube cookie source.
# Preserve an explicit choice already made by the administrator.
node - "$DATA_DIR/settings.json" <<'NODE'
const fs = require('node:fs');
const file = process.argv[2];
let settings = {};
try { settings = JSON.parse(fs.readFileSync(file, 'utf8')); } catch {}
if (!['manual', 'chrome', 'auto'].includes(settings.youtubeCookieMode)) {
  settings.youtubeCookieMode = 'chrome';
}
fs.mkdirSync(require('node:path').dirname(file), { recursive: true, mode: 0o700 });
fs.writeFileSync(file, JSON.stringify(settings, null, 2) + '\n', { mode: 0o600 });
fs.chmodSync(file, 0o600);
NODE
chown melodyfetch:melodyfetch "$DATA_DIR/settings.json"
chmod 600 "$DATA_DIR/settings.json"

systemctl stop melodyfetch-novnc melodyfetch-vnc melodyfetch-chrome melodyfetch-xvfb 2>/dev/null || true
systemctl daemon-reload
systemctl enable melodyfetch-xvfb melodyfetch-chrome melodyfetch-vnc melodyfetch-novnc
systemctl restart melodyfetch-xvfb
systemctl restart melodyfetch-chrome
systemctl restart melodyfetch-vnc
systemctl restart melodyfetch-novnc

for unit in melodyfetch-xvfb melodyfetch-chrome melodyfetch-vnc melodyfetch-novnc; do
  systemctl is-active --quiet "$unit" || die "$unit did not start. Check: journalctl -u $unit -n 60 --no-pager"
done

log "Chrome profile is ready at: $PROFILE"
log "noVNC listens on 127.0.0.1:6080 only. Never expose ports 5900/6080 publicly."
log "Create an SSH local tunnel to remote 127.0.0.1:6080, then open http://127.0.0.1:6080/vnc.html."
log "Sign in to YouTube in Chrome, then select Chrome mode in Telegram /youtube_cookies."
