#!/usr/bin/env bash

set -euo pipefail

if [[ ${EUID:-$(id -u)} -ne 0 ]]; then
  echo "[ERROR] Please run this script as root or with sudo so it can install dependencies and configure systemd." >&2
  exit 1
fi

REPO_DIR=$(cd "$(dirname "$0")" && pwd)
APP_DIR=${APP_DIR:-/opt/ai-galgame-backend}
APP_USER=${APP_USER:-aigalgame}
SERVICE_NAME=${SERVICE_NAME:-ai-galgame-backend}
ENV_FILE=${ENV_FILE:-$APP_DIR/.env}
LOG_DIR="$APP_DIR/logs"

echo "[INFO] Deploying AI Galgame backend from $REPO_DIR to $APP_DIR"

if ! command -v node >/dev/null 2>&1 || ! command -v npm >/dev/null 2>&1; then
  echo "[ERROR] Node.js and npm must be installed before running this script. Install Node.js 18+ and rerun." >&2
  exit 1
fi

NPM_BIN=$(command -v npm)

if ! id -u "$APP_USER" >/dev/null 2>&1; then
  echo "[INFO] Creating system user $APP_USER"
  useradd --system --create-home --shell /usr/sbin/nologin "$APP_USER"
fi

echo "[INFO] Syncing project files"
mkdir -p "$APP_DIR"
rsync -a --delete \
  --exclude node_modules \
  --exclude .git \
  --exclude logs \
  "$REPO_DIR/" "$APP_DIR/"

echo "[INFO] Installing production dependencies"
cd "$APP_DIR"
npm install --production

echo "[INFO] Preparing runtime directories"
mkdir -p "$LOG_DIR"
chown -R "$APP_USER":"$APP_USER" "$APP_DIR"

if [[ ! -f "$ENV_FILE" ]]; then
  cat >"$ENV_FILE" <<'EOF'
GOOGLE_API_KEY=REPLACE_WITH_YOUR_KEY
PORT=3000
EOF
  chown "$APP_USER":"$APP_USER" "$ENV_FILE"
  chmod 600 "$ENV_FILE"
  echo "[WARN] $ENV_FILE created with placeholder values. Update it with real secrets before starting the service."
fi

SERVICE_FILE="/etc/systemd/system/${SERVICE_NAME}.service"
echo "[INFO] Writing systemd unit $SERVICE_FILE"
cat >"$SERVICE_FILE" <<EOF
[Unit]
Description=AI Galgame Backend
After=network.target

[Service]
Type=simple
User=$APP_USER
WorkingDirectory=$APP_DIR
EnvironmentFile=$ENV_FILE
ExecStart=$NPM_BIN start
Restart=on-failure
RestartSec=5
StandardOutput=append:$LOG_DIR/out.log
StandardError=append:$LOG_DIR/err.log

[Install]
WantedBy=multi-user.target
EOF

echo "[INFO] Reloading systemd and starting service"
systemctl daemon-reload
systemctl enable --now "$SERVICE_NAME"

echo "[INFO] Deployment complete. Use 'systemctl status ${SERVICE_NAME}' to inspect the service."
