#!/usr/bin/env bash
set -Eeuo pipefail

APP_DIR="/opt/melodyfetch"
SERVICE="melodyfetch"
POT_SERVICE="melodyfetch-pot-provider"
LOCAL_API_SERVICE="melodyfetch-telegram-api"
STATE_DIR="/var/lib/melodyfetch"
PACKAGE_MANIFEST="$STATE_DIR/apt-packages-installed-by-melodyfetch"
SOURCE_MANIFEST="$STATE_DIR/apt-source-files-created-by-melodyfetch"
ARCHIVE_MANIFEST="$STATE_DIR/apt-archive-files-created-by-melodyfetch"
REMOVED_PACKAGES=()
KEPT_PACKAGES=()
FAILED_STEPS=()
NODE_DEPENDENCIES=()
PYTHON_DEPENDENCIES=()
DISK_BEFORE="$(df -B1 / | awk 'NR==2{print $4}')"

log(){ printf '\n[MelodyFetch][INFO] %s\n' "$*"; }
ok(){ printf '[MelodyFetch][ OK ] %s\n' "$*"; }
warn(){ printf '[MelodyFetch][WARN] %s\n' "$*" >&2; }
step_fail(){ FAILED_STEPS+=("$1"); warn "$1"; }

[[ $EUID -eq 0 ]] || { echo "Run with sudo or as root."; exit 1; }
[[ -r /dev/tty && -w /dev/tty ]] || { echo "An interactive terminal is required."; exit 1; }

echo "============================================================"
echo " MelodyFetch complete uninstaller"
echo " - Removes the app, .env, cookies, downloads, Python venv"
echo " - Removes the bot, PO Token provider and Local Telegram Bot API services"
echo " - Attempts to purge only APT packages tracked as newly"
echo "   installed by the MelodyFetch installer"
echo " - Removes project-scoped npm/Python caches and tracked APT archives"
echo " - Does NOT run apt autoremove (to avoid removing unrelated apps)"
echo "============================================================"
echo
echo "Current free disk space:"
df -h /
echo
read -r -p "Type REMOVE to continue: " confirm </dev/tty
[[ "$confirm" == "REMOVE" ]] || { echo "Cancelled. Nothing was removed."; exit 0; }

log "Stopping and removing systemd service."
if systemctl disable --now "$SERVICE" >/dev/null 2>&1; then
  ok "Service stopped and disabled (or was already stopped)."
else
  if systemctl is-active --quiet "$SERVICE" 2>/dev/null; then
    step_fail "Could not stop service $SERVICE."
  else
    ok "Service was not running."
  fi
fi
if rm -f "/etc/systemd/system/$SERVICE.service"; then ok "Service unit file removed."; else step_fail "Could not remove systemd unit file."; fi

log "Stopping and removing the local YouTube PO Token provider service."
if systemctl disable --now "$POT_SERVICE" >/dev/null 2>&1; then
  ok "PO Token provider stopped and disabled (or was already stopped)."
else
  if systemctl is-active --quiet "$POT_SERVICE" 2>/dev/null; then
    step_fail "Could not stop PO Token provider service $POT_SERVICE."
  else
    ok "PO Token provider was not running."
  fi
fi
if rm -f "/etc/systemd/system/$POT_SERVICE.service"; then ok "PO Token provider unit file removed."; else step_fail "Could not remove PO Token provider unit file."; fi

log "Stopping and removing Local Telegram Bot API."
if systemctl disable --now "$LOCAL_API_SERVICE" >/dev/null 2>&1; then
  ok "Local Telegram Bot API stopped and disabled."
else
  if systemctl is-active --quiet "$LOCAL_API_SERVICE" 2>/dev/null; then step_fail "Could not stop Local Telegram Bot API."; else ok "Local Telegram Bot API was not running."; fi
fi
if rm -f "/etc/systemd/system/$LOCAL_API_SERVICE.service"; then ok "Local Telegram Bot API unit file removed."; else step_fail "Could not remove Local Telegram Bot API unit file."; fi

log "Removing Local Telegram Bot API binary and its project-owned data."
if rm -f /usr/local/bin/telegram-bot-api; then ok "Local Telegram Bot API binary removed (or already absent)."; else step_fail "Could not remove /usr/local/bin/telegram-bot-api."; fi
if rm -rf /var/lib/melodyfetch/telegram-bot-api; then ok "Local Telegram Bot API data directory removed."; else step_fail "Could not remove Local Telegram Bot API data directory."; fi


if systemctl daemon-reload; then
  ok "systemd daemon reloaded."
else
  step_fail "systemctl daemon-reload failed."
fi
# reset-failed returns non-zero on some systemd versions when the unit has
# no recorded failed state. That is not an uninstall failure.
if systemctl reset-failed "$SERVICE" "$POT_SERVICE" "$LOCAL_API_SERVICE" >/dev/null 2>&1; then
  ok "systemd failure state cleared."
else
  ok "No systemd failure state to clear (or unit was already unknown)."
fi

log "Inventorying project-managed dependencies before removing the application."
if [[ -x "$APP_DIR/.venv/bin/pip" ]]; then
  while IFS= read -r dep; do [[ -n "$dep" ]] && PYTHON_DEPENDENCIES+=("$dep"); done < <("$APP_DIR/.venv/bin/pip" list --format=freeze 2>/dev/null || true)
fi
if command -v npm >/dev/null 2>&1 && [[ -f "$APP_DIR/package.json" && -d "$APP_DIR/node_modules" ]]; then
  while IFS= read -r dep; do [[ -n "$dep" ]] && NODE_DEPENDENCIES+=("$dep"); done < <(cd "$APP_DIR" && npm ls --omit=dev --depth=0 --parseable 2>/dev/null | tail -n +2 | sed 's#^.*/node_modules/##' || true)
fi
if (("${#PYTHON_DEPENDENCIES[@]}" > 0)); then
  printf '  Python packages in project venv (%s):\n' "${#PYTHON_DEPENDENCIES[@]}"
  for dep in "${PYTHON_DEPENDENCIES[@]}"; do printf '    [WILL REMOVE WITH VENV] %s\n' "$dep"; done
fi
if (("${#NODE_DEPENDENCIES[@]}" > 0)); then
  printf '  Node.js packages in node_modules (%s):\n' "${#NODE_DEPENDENCIES[@]}"
  for dep in "${NODE_DEPENDENCIES[@]}"; do printf '    [WILL REMOVE WITH PROJECT] %s\n' "$dep"; done
fi

log "Removing application files, configuration, downloads, cookies and Python virtual environment."
if [[ -d "$APP_DIR" ]]; then
  if rm -rf -- "$APP_DIR"; then
    ok "Removed $APP_DIR (including .env, cookies, node_modules, .venv, downloads and data)."
    for dep in "${NODE_DEPENDENCIES[@]}"; do printf '  [REMOVED NODE DEPENDENCY] %s\n' "$dep"; done
    for dep in "${PYTHON_DEPENDENCIES[@]}"; do printf '  [REMOVED PYTHON DEPENDENCY] %s\n' "$dep"; done
  else
    step_fail "Could not completely remove $APP_DIR."
  fi
else
  ok "Application directory was already absent."
fi

log "Removing the dedicated system user."
if id melodyfetch >/dev/null 2>&1; then
  if userdel melodyfetch 2>/dev/null; then ok "System user melodyfetch removed."; else step_fail "Could not remove system user melodyfetch."; fi
else
  ok "System user melodyfetch was already absent."
fi

log "Removing only APT package archives created during MelodyFetch installation."
if [[ -f "$ARCHIVE_MANIFEST" ]]; then
  while IFS= read -r archive_file; do
    [[ -n "$archive_file" ]] || continue
    case "$archive_file" in /var/cache/apt/archives/*.deb) ;; *) warn "Ignoring unexpected archive path in manifest: $archive_file"; continue ;; esac
    if [[ -f "$archive_file" ]]; then
      if rm -f -- "$archive_file"; then ok "Removed tracked APT archive: $(basename "$archive_file")"; else step_fail "Could not remove APT archive: $archive_file"; fi
    fi
  done < "$ARCHIVE_MANIFEST"
else
  warn "No APT archive manifest found; no global APT cache files will be removed."
fi

log "Removing APT source/key files created by the installer."
if [[ -f "$SOURCE_MANIFEST" ]]; then
  while IFS= read -r source_file; do
    [[ -n "$source_file" ]] || continue
    if [[ -e "$source_file" ]]; then
      if rm -f -- "$source_file"; then ok "Removed APT source/key: $source_file"; else step_fail "Could not remove APT source/key: $source_file"; fi
    else
      ok "APT source/key already absent: $source_file"
    fi
  done < "$SOURCE_MANIFEST"
else
  warn "No APT source/key manifest found; no untracked source files will be removed."
fi

log "Purging only packages recorded by the MelodyFetch installer."
packages=()
if [[ -s "$PACKAGE_MANIFEST" ]]; then
  mapfile -t packages < "$PACKAGE_MANIFEST"
  ok "Found ${#packages[@]} tracked APT package(s)."
  # Multiple passes allow packages that depend on one another to be removed safely.
  for pass in 1 2 3; do
    (("${#packages[@]}" == 0)) && break
    log "APT cleanup pass $pass: ${#packages[@]} package(s) remain."
    remaining=()
    for pkg in "${packages[@]}"; do
      status="$(dpkg-query -W -f='${db:Status-Status}' "$pkg" 2>/dev/null || true)"
      if [[ "$status" != "installed" ]]; then
        ok "Already absent: $pkg"
        continue
      fi
      # Never use autoremove. APT decides whether this package can be purged
      # without breaking declared dependencies of other installed packages.
      if apt-get purge -y --no-auto-remove "$pkg"; then
        status_after="$(dpkg-query -W -f='${db:Status-Status}' "$pkg" 2>/dev/null || true)"
        if [[ "$status_after" != "installed" ]]; then
          REMOVED_PACKAGES+=("$pkg")
          ok "Dependency removed: $pkg"
        else
          remaining+=("$pkg")
          warn "APT command completed but package remains installed: $pkg"
        fi
      else
        remaining+=("$pkg")
        warn "Kept package: $pkg (APT refused/failed; it may still be required by another package)."
      fi
    done
    packages=("${remaining[@]}")
  done
else
  warn "No APT package manifest found. System packages will be left untouched."
fi

for pkg in "${packages[@]}"; do
  KEPT_PACKAGES+=("$pkg")
done

log "Finalizing dependency tracking metadata."
if (("${#packages[@]}" == 0)); then
  if rm -rf -- "$STATE_DIR"; then ok "Tracking metadata removed."; else step_fail "Could not remove $STATE_DIR."; fi
else
  warn "Keeping $STATE_DIR because some tracked packages remain. Their manifest is preserved so cleanup can be retried later."
fi

log "Uninstallation report"
printf '  Application directory: %s\n' "$([[ ! -e "$APP_DIR" ]] && echo "REMOVED" || echo "STILL EXISTS")"
printf '  systemd unit: %s\n' "$([[ ! -e "/etc/systemd/system/$SERVICE.service" && ! -e "/etc/systemd/system/$POT_SERVICE.service" && ! -e "/etc/systemd/system/$LOCAL_API_SERVICE.service" ]] && echo "REMOVED" || echo "STILL EXISTS")"
printf '  Python venv / Node dependencies: %s\n' "$([[ ! -e "$APP_DIR/.venv" && ! -e "$APP_DIR/node_modules" ]] && echo "REMOVED with app directory" || echo "STILL EXISTS")"
printf '  Node.js dependencies removed with project: %s\n' "${#NODE_DEPENDENCIES[@]}"
printf '  Python packages removed with virtualenv: %s\n' "${#PYTHON_DEPENDENCIES[@]}"
printf '  APT packages purged: %s\n' "${#REMOVED_PACKAGES[@]}"
for pkg in "${REMOVED_PACKAGES[@]}"; do printf '    [REMOVED] %s\n' "$pkg"; done
printf '  APT packages kept: %s\n' "${#KEPT_PACKAGES[@]}"
for pkg in "${KEPT_PACKAGES[@]}"; do printf '    [KEPT] %s (not safe/possible to remove)\n' "$pkg"; done

if (("${#FAILED_STEPS[@]}" > 0)); then
  printf '  Failed steps: %s\n' "${#FAILED_STEPS[@]}"
  for item in "${FAILED_STEPS[@]}"; do printf '    [FAILED] %s\n' "$item"; done
fi

DISK_AFTER="$(df -B1 / | awk 'NR==2{print $4}')"
DISK_DELTA=$((DISK_AFTER - DISK_BEFORE))
printf '\nDisk space before: '; numfmt --to=iec "$DISK_BEFORE"
printf 'Disk space after:  '; numfmt --to=iec "$DISK_AFTER"
if (( DISK_DELTA >= 0 )); then
  printf 'Space freed on /:  '; numfmt --to=iec "$DISK_DELTA"
else
  printf 'Free space change: -'; numfmt --to=iec "$((-DISK_DELTA))"
fi
df -h /

if [[ ${#FAILED_STEPS[@]} -eq 0 && ${#KEPT_PACKAGES[@]} -eq 0 && ! -e "$APP_DIR" && ! -e "/etc/systemd/system/$SERVICE.service" && ! -e "/etc/systemd/system/$POT_SERVICE.service" && ! -e "/etc/systemd/system/$LOCAL_API_SERVICE.service" ]]; then
  echo
  ok "MELODYFETCH UNINSTALLED SUCCESSFULLY."
  if (("${#REMOVED_PACKAGES[@]}" == 0)); then
    echo "No tracked APT packages needed purging (they may have existed before installation or were already absent)."
  fi
else
  echo
  warn "UNINSTALL FINISHED WITH WARNINGS. Review the [KEPT]/[FAILED] items above; success is NOT claimed."
  exit 1
fi
