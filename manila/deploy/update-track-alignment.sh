#!/bin/sh
set -eu
STAGE=/opt/manila-track-alignment-stage-20261113
[ ! -e "$STAGE" ]
mkdir "$STAGE"
tar -xzf /tmp/manila-track-alignment.tar.gz -C "$STAGE" --no-same-owner
chmod -R a+rX "$STAGE"
cd "$STAGE"
runuser -u manila -- env TMPDIR=/opt/manila/data/test-tmp /usr/bin/node --test --test-reporter=spec
python3 - <<'PY'
import shutil,subprocess,time,urllib.request
from pathlib import Path
app=Path('/opt/manila');stage=Path('/opt/manila-track-alignment-stage-20261113')
backup=Path('/opt/manila-backups')/('before-track-alignment-'+time.strftime('%Y%m%d-%H%M%S'))
backup.parent.mkdir(exist_ok=True,mode=0o700)
subprocess.run(['systemctl','stop','manila'],check=True)
try:
 shutil.copytree(app,backup)
 for item in stage.iterdir():
  if item.name=='data':continue
  target=app/item.name
  if item.is_dir():shutil.copytree(item,target,dirs_exist_ok=True)
  else:shutil.copy2(item,target)
 subprocess.run(['systemctl','start','manila'],check=True)
 for attempt in range(30):
  try:
   assert urllib.request.urlopen('http://127.0.0.1:3011/manila/health',timeout=2).status==200
   break
  except Exception:
   if attempt==29:raise
   time.sleep(.2)
except Exception:
 subprocess.run(['systemctl','stop','manila'])
 if backup.exists():
  for item in backup.iterdir():
   if item.name=='data':continue
   target=app/item.name
   if item.is_dir():shutil.copytree(item,target,dirs_exist_ok=True)
   else:shutil.copy2(item,target)
 subprocess.run(['systemctl','start','manila'])
 raise
print('DEPLOYED. Previous code and room snapshot:',backup)
PY
curl --fail --silent --show-error --max-time 15 https://aufer.space/manila/health
systemctl is-active manila nginx
