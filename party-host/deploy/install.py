from pathlib import Path
import shutil,subprocess,time,urllib.request
app=Path('/opt/party-host');stage=Path('/opt/party-host-stage-20261118');site=Path('/etc/nginx/sites-enabled/hotpursuit').resolve()
assert not app.exists(),'Existing party-host installation; aborting first install'
original=site.read_text();backup=Path('/opt/party-host-backups')/time.strftime('%Y%m%d-%H%M%S');backup.mkdir(parents=True,mode=0o700);(backup/'nginx.conf').write_text(original)
for kind in ['proxy','redirect']:assert f'include /etc/nginx/snippets/manila-{kind}.conf;' in original
subprocess.run(['id','party-host'],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL).returncode==0 or subprocess.run(['useradd','--system','--home-dir','/opt/party-host','--shell','/usr/sbin/nologin','party-host'],check=True)
shutil.copytree(stage,app);(app/'data').mkdir(mode=0o700);subprocess.run(['chown','party-host:party-host',str(app/'data')],check=True)
try:
 shutil.copy2(app/'deploy/party-host.service','/etc/systemd/system/party-host.service')
 for kind in ['proxy','redirect']:shutil.copy2(app/f'deploy/party-{kind}.conf',f'/etc/nginx/snippets/party-{kind}.conf')
 updated=original
 for kind in ['proxy','redirect']:updated=updated.replace(f'include /etc/nginx/snippets/manila-{kind}.conf;',f'include /etc/nginx/snippets/manila-{kind}.conf;\n    include /etc/nginx/snippets/party-{kind}.conf;')
 site.write_text(updated)
 subprocess.run(['nginx','-t'],check=True)
 subprocess.run(['systemctl','daemon-reload'],check=True);subprocess.run(['systemctl','enable','--now','party-host'],check=True)
 for i in range(30):
  try:
   assert urllib.request.urlopen('http://127.0.0.1:3020/party/health',timeout=2).status==200
   break
  except Exception:
   if i==29:raise
   time.sleep(.2)
 subprocess.run(['systemctl','reload','nginx'],check=True)
 assert urllib.request.urlopen('https://aufer.space/party/health',timeout=15).status==200
 print('Party deployed. Proxy backup:',backup)
except Exception:
 site.write_text(original);subprocess.run(['systemctl','disable','--now','party-host']);subprocess.run(['nginx','-t'],check=True);subprocess.run(['systemctl','reload','nginx']);raise
