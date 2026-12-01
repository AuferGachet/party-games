import {spawn} from 'node:child_process';
import {mkdirSync,existsSync,readFileSync,writeFileSync} from 'node:fs';
import {randomBytes} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {USERS,passwordRecord} from '../game-hub/profiles.mjs';
const root=fileURLToPath(new URL('../',import.meta.url)),local=path.join(root,'.local');
mkdirSync(local,{recursive:true,mode:0o700});
const seed=path.join(local,'account-seed.json'),credentials=path.join(local,'credentials.json');
if(!existsSync(seed)){
  const accounts=Object.fromEntries(USERS.map(name=>[name,randomBytes(15).toString('base64url')]));
  writeFileSync(credentials,JSON.stringify(accounts,null,2)+'\n',{mode:0o600});
  writeFileSync(seed,JSON.stringify(Object.fromEntries(Object.entries(accounts).map(([name,password])=>[name,passwordRecord(password)])),null,2)+'\n',{mode:0o600});
}
const configured=JSON.parse(readFileSync(seed,'utf8'));
if(USERS.some(name=>!configured[name]))throw Error('Local seed does not match GAME_USERS. Use a matching seed or a separate development checkout.');
const children=[];let stopping=false;
function stop(code=0){if(stopping)return;stopping=true;process.exitCode=code;for(const child of children)if(child.exitCode===null)child.kill('SIGTERM');}
const services=[
  ['manila',{PORT:'3013',BASE_PATH:'/manila',HUB_ORIGIN:'http://127.0.0.1:3021',HUB_REQUIRE_LOGIN:'1'}],
  ['party-host',{PORT:'3022',BASE_PATH:'/party',HUB_ORIGIN:'http://127.0.0.1:3021',HUB_REQUIRE_LOGIN:'1'}],
  ['game-hub',{PORT:'3021',DEV_PROXY:'1',MANILA_ORIGIN:'http://127.0.0.1:3013',PARTY_ORIGIN:'http://127.0.0.1:3022',ACCOUNT_SEED:seed}]
];
for(const [name,env] of services){
 const child=spawn(process.execPath,['server.mjs'],{cwd:path.join(root,name),stdio:'inherit',env:{...process.env,HOST:'127.0.0.1',COOKIE_SECURE:'0',DATA_DIR:path.join(local,name),...env}});children.push(child);
 child.on('error',error=>{console.error(error.message);stop(1)});
 child.on('exit',(code,signal)=>{if(!stopping){console.error(`${name} exited (${code??signal})`);stop(code||1)}});
}
for(const signal of ['SIGINT','SIGTERM'])process.on(signal,()=>stop());
console.log('Open http://localhost:3021/games/');
console.log('Development account passwords are stored locally in .local/credentials.json (git-ignored).');
