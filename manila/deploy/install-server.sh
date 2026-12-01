#!/bin/sh
set -eu
ARCHIVE=/tmp/manila-release-20261111.tar.gz
APP=/opt/manila
CONFIG=/etc/nginx/sites-available/hotpursuit
BACKUP=/etc/nginx/sites-available/hotpursuit.before-manila-20261111
[ "$(id -u)" = 0 ]
[ ! -e "$APP" ] || { echo 'Application directory already exists; refusing first-install overwrite'; exit 1; }
[ ! -e "$BACKUP" ]
[ ! -e /etc/nginx/snippets/manila-proxy.conf ]
[ ! -e /etc/nginx/snippets/manila-redirect.conf ]
/usr/bin/node -e 'if(Number(process.versions.node.split(".")[0])<22) process.exit(1)'
/usr/bin/python3 - <<'PY'
from pathlib import Path
s=Path('/etc/nginx/sites-available/hotpursuit').read_text()
assert s.count('listen 443 ssl;')==1 and s.count('listen 80;')==1
assert '/manila' not in s
PY
if ! id manila >/dev/null 2>&1; then useradd --system --home /opt/manila --shell /usr/sbin/nologin manila; fi
mkdir "$APP"
tar -xzf "$ARCHIVE" -C "$APP" --no-same-owner
chown -R root:root "$APP"
chmod -R a+rX "$APP"
install -d -o manila -g manila -m 700 "$APP/data"
cd "$APP"
install -d -o manila -g manila -m 700 "$APP/data/test-tmp"
runuser -u manila -- env TMPDIR="$APP/data/test-tmp" /usr/bin/node --test
install -m 644 deploy/manila-production.service /etc/systemd/system/manila.service
systemctl daemon-reload
systemctl enable --now manila.service
/usr/bin/python3 - <<'PY'
import urllib.request,time
for attempt in range(20):
 try:
  assert urllib.request.urlopen('http://127.0.0.1:3011/manila/health',timeout=2).status==200
  break
 except Exception:
  if attempt==19:raise
  time.sleep(.25)
PY
cp -p "$CONFIG" "$BACKUP"
cat > /etc/nginx/snippets/manila-proxy.conf <<'CONF'
location = /manila { return 308 /manila/; }
location ^~ /manila/ {
    proxy_pass http://127.0.0.1:3011;
    proxy_http_version 1.1;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_buffering off;
    proxy_read_timeout 75s;
}
CONF
cat > /etc/nginx/snippets/manila-redirect.conf <<'CONF'
location = /manila { return 308 https://aufer.space/manila/; }
location ^~ /manila/ { return 308 https://aufer.space$request_uri; }
CONF
/usr/bin/python3 - <<'PY'
from pathlib import Path
p=Path('/etc/nginx/sites-available/hotpursuit')
s=p.read_text().replace('listen 443 ssl;','listen 443 ssl;\n    include /etc/nginx/snippets/manila-proxy.conf;',1).replace('listen 80;','listen 80;\n    include /etc/nginx/snippets/manila-redirect.conf;',1)
p.write_text(s)
PY
if nginx -t; then systemctl reload nginx; else cp -p "$BACKUP" "$CONFIG"; systemctl stop manila; echo 'Nginx configuration restored; application stopped'; exit 1; fi
curl --fail --silent --show-error --max-time 15 https://aufer.space/manila/health
systemctl is-active manila nginx
