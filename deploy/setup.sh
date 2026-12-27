#!/usr/bin/env bash
# Sets up the whole CRM on one fresh Ubuntu 24.04 server (Oracle Cloud, Hostinger VPS, ...).
#
#   sudo bash setup.sh                          # demo: free address based on the server IP
#   sudo DOMAIN=crm.res-q-rity.com bash setup.sh   # your own address (point its DNS here first)
#
# Safe to run again: existing data, passwords and settings are kept.
set -Eeuo pipefail
umask 022

APP_DIR=/opt/resqrity-crm
APP_USER=resqrity
APP_HOME=/var/lib/resqrity
ENV_FILE=$APP_DIR/backend/.env
DB=resqrity_crm
REPO_URL=${REPO_URL:-https://github.com/chellapillihemanth/res-q-rity-CRM.git}
REPO_SSH=${REPO_SSH:-git@github.com:chellapillihemanth/res-q-rity-CRM.git}
ADMIN_EMAIL=${ADMIN_EMAIL:-admin@resqrity.local}

say() { printf '\n==> %s\n' "$*"; }
die() { printf '\nERROR: %s\n' "$*" >&2; exit 1; }
trap 'printf "\nSetup stopped at line %s. Fix the error above, then run the script again.\n" "$LINENO" >&2' ERR

[[ $EUID -eq 0 ]] || die "Run it with sudo: sudo bash setup.sh"
. /etc/os-release
[[ $ID == ubuntu && $VERSION_ID == 24.04 ]] || die "This script needs Ubuntu 24.04 (this is $PRETTY_NAME)"

# Replaces KEY=... in the settings file
set_env() { sed -i "s|^$1=.*|$1=$2|" "$ENV_FILE"; }
get_env() { sed -n "s|^$1=||p" "$ENV_FILE"; }
as_app() { runuser -u "$APP_USER" -- env HOME="$APP_HOME" "$@"; }

# ---------------------------------------------------------------- packages
say "Installing system packages (a few minutes)"
export DEBIAN_FRONTEND=noninteractive NEEDRESTART_MODE=a
APT=(apt-get -y -q -o DPkg::Lock::Timeout=600)
"${APT[@]}" update
"${APT[@]}" install ca-certificates curl gnupg git openssl cron mysql-server unattended-upgrades

if ! command -v node >/dev/null || (( $(node -p 'process.versions.node.split(".")[0]') < 20 )); then
  say "Installing Node.js 22"
  curl -fsSL https://deb.nodesource.com/gpgkey/nodesource.gpg.key | gpg --dearmor --yes -o /usr/share/keyrings/nodesource.gpg
  echo "deb [signed-by=/usr/share/keyrings/nodesource.gpg] https://deb.nodesource.com/node_22.x nodistro main" > /etc/apt/sources.list.d/nodesource.list
  "${APT[@]}" update
  "${APT[@]}" install nodejs
fi

if ! command -v caddy >/dev/null; then
  say "Installing Caddy (web server, handles HTTPS)"
  curl -fsSL https://dl.cloudsmith.io/public/caddy/stable/gpg.key | gpg --dearmor --yes -o /usr/share/keyrings/caddy.gpg
  echo "deb [signed-by=/usr/share/keyrings/caddy.gpg] https://dl.cloudsmith.io/public/caddy/stable/deb/debian any-version main" > /etc/apt/sources.list.d/caddy.list
  "${APT[@]}" update
  "${APT[@]}" install caddy
fi

timedatectl set-timezone Asia/Kolkata
systemctl enable --now mysql cron

# Small servers run out of memory while building the screens
if (( $(awk '/MemTotal/ {print $2}' /proc/meminfo) < 2000000 )) && [[ -z $(swapon --noheadings --show) ]]; then
  say "Adding 2 GB swap"
  fallocate -l 2G /swapfile && chmod 600 /swapfile && mkswap /swapfile && swapon /swapfile
  grep -q '^/swapfile ' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab
fi

# Oracle's Ubuntu image blocks everything except SSH. Open web ports there (ufw breaks Oracle disks, so not used).
if iptables -S INPUT 2>/dev/null | grep -q REJECT; then
  say "Opening ports 80 and 443 in the server firewall"
  for port in 80 443; do
    iptables -C INPUT -p tcp --dport "$port" -j ACCEPT 2>/dev/null || iptables -I INPUT 1 -p tcp --dport "$port" -j ACCEPT
  done
  command -v netfilter-persistent >/dev/null || "${APT[@]}" install iptables-persistent
  netfilter-persistent save
fi

# ---------------------------------------------------------------- code
id "$APP_USER" >/dev/null 2>&1 || useradd --system --create-home --home-dir "$APP_HOME" --shell /usr/sbin/nologin "$APP_USER"
install -d -o "$APP_USER" -g "$APP_USER" "$APP_DIR"

if [[ ! -d $APP_DIR/.git ]]; then
  say "Downloading the CRM"
  if ! as_app env GIT_TERMINAL_PROMPT=0 git clone -q "$REPO_URL" "$APP_DIR" 2>/dev/null; then
    # Private repo: use a read-only key that belongs to this server only
    KEY=$APP_HOME/.ssh/id_ed25519
    as_app mkdir -p -m 700 "$APP_HOME/.ssh"
    [[ -f $KEY ]] || as_app ssh-keygen -q -t ed25519 -N '' -C resqrity-crm-server -f "$KEY"
    # GitHub's published host key, so the server can't be tricked into talking to someone else
    as_app sh -c "echo 'github.com ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIOMqqnkVzrm0SdG6UOoqKLsabgH5C9okWi0dh2l9GKJl' > '$APP_HOME/.ssh/known_hosts'"
    if ! as_app git clone -q "$REPO_SSH" "$APP_DIR"; then
      trap - ERR
      printf '\nThe GitHub repo is private. Give this server read access:\n'
      printf '  1. Open the repo on GitHub > Settings > Deploy keys > Add deploy key\n'
      printf '  2. Paste this line, and leave "Allow write access" OFF:\n\n%s\n\n' "$(cat "$KEY.pub")"
      printf '  3. Run this script again\n'
      exit 1
    fi
  fi
fi

# ---------------------------------------------------------------- address
if [[ -z ${DOMAIN:-} && -f $ENV_FILE ]]; then
  DOMAIN=$(get_env CLIENT_URL); DOMAIN=${DOMAIN#https://}
fi
if [[ -z ${DOMAIN:-} ]]; then
  IP=$(curl -4 -fsS --max-time 15 https://api.ipify.org) || die "Could not find the public IP. Run again with DOMAIN=your.address"
  [[ $IP =~ ^[0-9]+(\.[0-9]+){3}$ ]] || die "Unexpected public IP: $IP"
  DOMAIN=${IP//./-}.sslip.io   # free DNS name that points to this IP
fi
[[ $DOMAIN =~ ^[A-Za-z0-9.-]+$ ]] || die "DOMAIN must look like crm.res-q-rity.com (no https://, no slash)"

# ---------------------------------------------------------------- settings + database
if [[ ! -f $ENV_FILE ]]; then
  say "Creating the database and new passwords"
  DB_PASS=$(openssl rand -hex 24)
  # Sent through stdin so the password never appears in the process list
  mysql <<SQL
CREATE DATABASE IF NOT EXISTS $DB CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER IF NOT EXISTS '$DB'@'localhost';
ALTER USER '$DB'@'localhost' IDENTIFIED BY '$DB_PASS';
GRANT ALL PRIVILEGES ON $DB.* TO '$DB'@'localhost';
SQL
  install -m 640 -o root -g "$APP_USER" /dev/null "$ENV_FILE.new"
  cat > "$ENV_FILE.new" <<ENV
NODE_ENV=production
HOST=127.0.0.1
PORT=5000
CLIENT_URL=https://$DOMAIN
DB_HOST=localhost
DB_PORT=3306
DB_USER=$DB
DB_PASSWORD=$DB_PASS
DB_NAME=$DB
JWT_SECRET=$(openssl rand -hex 48)
SESSION_HOURS=12
SEED_ADMIN_NAME=Admin
SEED_ADMIN_EMAIL=$ADMIN_EMAIL
SEED_ADMIN_PASSWORD=$(openssl rand -hex 10)
SMTP_HOST=
SMTP_PORT=587
SMTP_SECURE=false
SMTP_USER=
SMTP_PASS=
MAIL_FROM="Res-Q-Rity CRM <crm@$DOMAIN>"
RENEWAL_REMINDER_DAYS=60,30,7
DAILY_REPORT_CRON=0 19 * * 1-6
ENV
  mv "$ENV_FILE.new" "$ENV_FILE"
fi
set_env CLIENT_URL "https://$DOMAIN"

# ---------------------------------------------------------------- service, backups, web server
say "Configuring the service, nightly backups and HTTPS"
cat > /etc/systemd/system/resqrity-crm.service <<UNIT
[Unit]
Description=Res-Q-Rity Sales CRM
After=network-online.target mysql.service
Wants=network-online.target mysql.service
StartLimitIntervalSec=0

[Service]
User=$APP_USER
WorkingDirectory=$APP_DIR/backend
Environment=TZ=Asia/Kolkata
ExecStart=/usr/bin/node server.js
Restart=always
RestartSec=5
NoNewPrivileges=true
PrivateTmp=true
ProtectHome=true
ProtectSystem=strict

[Install]
WantedBy=multi-user.target
UNIT
systemctl daemon-reload
systemctl enable -q resqrity-crm

cat > /usr/local/bin/resqrity-backup <<'BACKUP'
#!/usr/bin/env bash
# Saves a compressed copy of the CRM database and keeps the last 14 days.
set -euo pipefail
umask 077
DIR=/var/backups/resqrity-crm
mkdir -p "$DIR"
FILE=$DIR/crm-$(date +%Y%m%d-%H%M%S).sql.gz
trap 'rm -f "$FILE.part"' EXIT
mysqldump --single-transaction --no-tablespaces resqrity_crm | gzip > "$FILE.part"
mv "$FILE.part" "$FILE"
find "$DIR" -name 'crm-*.sql.gz' -mtime +14 -delete
echo "Backup saved: $FILE"
BACKUP
chmod 755 /usr/local/bin/resqrity-backup
echo '0 2 * * * root /usr/local/bin/resqrity-backup 2>&1 | logger -t resqrity-backup' > /etc/cron.d/resqrity-backup

if [[ -f /etc/caddy/Caddyfile ]] && ! grep -q resqrity-crm /etc/caddy/Caddyfile; then
  cp /etc/caddy/Caddyfile "/etc/caddy/Caddyfile.before-crm"
fi
cat > /etc/caddy/Caddyfile <<CADDY
# Written by resqrity-crm deploy/setup.sh
$DOMAIN {
	encode gzip
	header {
		Strict-Transport-Security "max-age=31536000"
		X-Content-Type-Options nosniff
		X-Frame-Options DENY
		Referrer-Policy same-origin
		X-Robots-Tag "noindex, nofollow"
	}
	handle /api/* {
		reverse_proxy 127.0.0.1:5000
	}
	handle /assets/* {
		root * $APP_DIR/frontend/dist
		header Cache-Control "public, max-age=31536000"
		file_server
	}
	handle {
		root * $APP_DIR/frontend/dist
		header Cache-Control no-cache
		try_files {path} /index.html
		file_server
	}
}
CADDY
caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile >/dev/null 2>&1 || die "The web server settings are not valid"

bash "$APP_DIR/deploy/update.sh" --setup
systemctl enable -q caddy
systemctl restart caddy

# ---------------------------------------------------------------- result
say "Checking https://$DOMAIN (the certificate can take a minute)"
LIVE=no
for _ in $(seq 1 30); do
  if curl -fsS --max-time 5 "https://$DOMAIN/api/health" >/dev/null 2>&1; then LIVE=yes; break; fi
  sleep 3
done

printf '\n------------------------------------------------------------\n'
if [[ $LIVE == yes ]]; then
  printf 'The CRM is live: https://%s\n' "$DOMAIN"
else
  printf 'The CRM is installed, but https://%s does not answer yet.\n' "$DOMAIN"
  printf 'Check that ports 80 and 443 are open in the cloud console (Oracle: VCN > Security List)\n'
  printf 'and that the address points to this server. Then run: sudo systemctl restart caddy\n'
fi
FIRST_PASSWORD=$(get_env SEED_ADMIN_PASSWORD)
if [[ -n $FIRST_PASSWORD ]]; then
  printf '\nAdmin login (shown only this once, save it now):\n  Email:    %s\n  Password: %s\n' "$(get_env SEED_ADMIN_EMAIL)" "$FIRST_PASSWORD"
  set_env SEED_ADMIN_PASSWORD ""
fi
printf -- '------------------------------------------------------------\n'
