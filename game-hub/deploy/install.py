import pathlib, shutil, subprocess, hashlib, json, time, os
P=pathlib.Path; stage=P(__file__).resolve().parents[2]; hub=stage/'game-hub'; stamp=time.strftime('%Y%m%d-%H%M%S'); backup=P('/opt/backups/game-hub-'+stamp); backup.mkdir(parents=True)
def run(*args,**kw):return subprocess.run(args,check=True,**kw)
baseline=json.loads((hub/'deploy/baseline.json').read_text()); files=list(baseline)
for rel,digest in baseline.items():
 assert hashlib.sha256((P('/opt')/rel).read_bytes()).hexdigest()==digest, 'Version changed: '+rel
for game in ['manila','party-host']:
 files += [game+'/identity.mjs',game+'/public/identity.css',game+'/public/identity-bridge.js']
 for suffix in ['identity.mjs','public/identity.css','public/identity-bridge.js']:
  assert not (P('/opt')/game/suffix).exists(), 'Identity already installed; inspect before update'
for rel in baseline:
 dest=backup/rel;dest.parent.mkdir(parents=True,exist_ok=True);shutil.copy2(P('/opt')/rel,dest)
site=P('/etc/nginx/sites-enabled/hotpursuit').resolve();shutil.copy2(site,backup/'nginx-site')
# Validate an overlay of the live applications before modifying them.
for game in ['manila','party-host']:
 check=stage/('verify-'+game);shutil.copytree(P('/opt')/game,check,ignore=shutil.ignore_patterns('data','node_modules','.git'))
 for rel in files:
  if rel.startswith(game+'/'): shutil.copy2(stage/rel,check/P(rel).relative_to(game))
 run('node','--test',cwd=check,stdout=subprocess.DEVNULL)
run('node','--test','test/profiles.test.mjs',cwd=hub,stdout=subprocess.DEVNULL)
if subprocess.run(['id','game-hub'],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL).returncode:run('useradd','--system','--home','/opt/game-hub','--shell','/usr/sbin/nologin','game-hub')
assert not P('/opt/game-hub').exists(),'Hub already exists'
shutil.copytree(hub,'/opt/game-hub');P('/opt/game-hub/data').mkdir(mode=0o700);run('chown','-R','game-hub:game-hub','/opt/game-hub')
unit='''[Unit]
Description=Together game hub
After=network.target
[Service]
User=game-hub
Group=game-hub
WorkingDirectory=/opt/game-hub
ExecStart=/usr/bin/node /opt/game-hub/server.mjs
Environment=HOST=127.0.0.1 PORT=3021 DATA_DIR=/opt/game-hub/data COOKIE_SECURE=1
Restart=on-failure
NoNewPrivileges=true
ProtectSystem=strict
ProtectHome=true
ReadWritePaths=/opt/game-hub/data
PrivateTmp=true
[Install]
WantedBy=multi-user.target
'''
P('/etc/systemd/system/game-hub.service').write_text(unit)
try:
 run('systemctl','daemon-reload');run('systemctl','enable','--now','game-hub')
 run('systemctl','stop','manila','party-host')
 for rel in files:shutil.copy2(stage/rel,P('/opt')/rel)
 for game in ['manila','party-host']:
  drop=P('/etc/systemd/system')/(game+'.service.d');drop.mkdir(exist_ok=True)
  (drop/'game-hub.conf').write_text('[Service]\nEnvironment=HUB_ORIGIN=http://127.0.0.1:3021\n')
 run('systemctl','daemon-reload');run('systemctl','start','manila','party-host')
 P('/etc/nginx/snippets/games-proxy.conf').write_text('''location = /games { return 308 /games/; }
location /games/ {
 proxy_pass http://127.0.0.1:3021;
 proxy_http_version 1.1;
 proxy_set_header Host $host;
 proxy_set_header X-Forwarded-Proto $scheme;
 client_max_body_size 100k;
}
''')
 s=site.read_text().replace('include /etc/nginx/snippets/party-proxy.conf;','include /etc/nginx/snippets/party-proxy.conf;\n    include /etc/nginx/snippets/games-proxy.conf;');site.write_text(s)
 run('nginx','-t');run('systemctl','reload','nginx')
 import urllib.request
 for port,path in [(3021,'/games/health'),(3011,'/manila/health'),(3020,'/party/health')]:
  for attempt in range(20):
   try:
    assert urllib.request.urlopen('http://127.0.0.1:'+str(port)+path).status==200;break
   except Exception:
    if attempt==19:raise
    time.sleep(.3)
 print('DEPLOYED; backup='+str(backup))
except Exception:
 for rel in files:
  dest=P('/opt')/rel
  if (backup/rel).exists():shutil.copy2(backup/rel,dest)
  elif dest.exists():dest.unlink()
 for game in ['manila','party-host']:(P('/etc/systemd/system')/(game+'.service.d')/'game-hub.conf').unlink(missing_ok=True)
 shutil.copy2(backup/'nginx-site',site);run('systemctl','daemon-reload');run('systemctl','restart','manila','party-host');run('nginx','-t');run('systemctl','reload','nginx');run('systemctl','disable','--now','game-hub');raise
