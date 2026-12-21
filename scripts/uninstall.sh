#!/usr/bin/env bash
set -Eeuo pipefail
APP_DIR="/opt/melodyfetch"
SERVICE="melodyfetch"
[[ $EUID -eq 0 ]] || { echo "Run with sudo or as root."; exit 1; }
echo "This removes the MelodyFetch service, application, config, virtualenv and downloaded files."
[[ -r /dev/tty && -w /dev/tty ]] || { echo "An interactive terminal is required."; exit 1; }
read -r -p "Type REMOVE to continue: " confirm </dev/tty
[[ "$confirm" == "REMOVE" ]] || { echo "Cancelled."; exit 0; }
systemctl disable --now "$SERVICE" 2>/dev/null || true
rm -f "/etc/systemd/system/$SERVICE.service"
systemctl daemon-reload
systemctl reset-failed "$SERVICE" 2>/dev/null || true
rm -rf "$APP_DIR"
if id melodyfetch >/dev/null 2>&1; then userdel melodyfetch 2>/dev/null || true; fi
echo "MelodyFetch application, configuration, virtual environment and downloads removed."
echo "Shared system packages (Node.js, Python, FFmpeg, Git, curl) were intentionally left installed to avoid breaking other applications on this VPS."
