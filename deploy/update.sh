#!/usr/bin/env bash
# Puts the newest code from GitHub live. The database is backed up first.
#   sudo bash /opt/resqrity-crm/deploy/update.sh
set -Eeuo pipefail
umask 022

APP_DIR=/opt/resqrity-crm
APP_USER=resqrity
as_app() { runuser -u "$APP_USER" -- env HOME=/var/lib/resqrity "$@"; }
trap 'printf "\nThe update stopped at line %s. See the error above. Logs: sudo journalctl -u resqrity-crm -n 50\n" "$LINENO" >&2' ERR

# Everything is inside main() because git may replace this file while it runs.
main() {
  [[ $EUID -eq 0 ]] || { echo "Run it with sudo" >&2; exit 1; }
  cd "$APP_DIR"

  if [[ ${1:-} != --setup ]]; then
    /usr/local/bin/resqrity-backup
    echo "==> Downloading the newest code"
    as_app git pull -q --ff-only
  fi

  echo "==> Installing the backend"
  cd "$APP_DIR/backend"
  as_app npm ci --omit=dev --no-audit --no-fund --loglevel=error

  echo "==> Building the screens"
  cd "$APP_DIR/frontend"
  as_app npm ci --no-audit --no-fund --loglevel=error
  as_app npm run build -- --outDir dist.next --emptyOutDir --logLevel warn
  rm -rf dist.old
  if [[ -d dist ]]; then mv dist dist.old; fi
  mv dist.next dist
  rm -rf dist.old

  echo "==> Updating the database"
  cd "$APP_DIR/backend"
  as_app npm run -s db:migrate
  as_app npm run -s db:seed

  echo "==> Restarting"
  systemctl restart resqrity-crm
  for _ in $(seq 1 30); do
    if curl -fsS --max-time 3 http://127.0.0.1:5000/api/health >/dev/null 2>&1; then
      echo "==> The CRM is running ($(as_app git -C "$APP_DIR" log -1 --format='%h %s'))"
      return
    fi
    sleep 1
  done
  journalctl -u resqrity-crm -n 30 --no-pager >&2
  echo "The CRM did not start. The log is above." >&2
  exit 1
}
main "$@"; exit
