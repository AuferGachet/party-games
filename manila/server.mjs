import http from 'node:http';
import {hubProfile,applyHub,requireHub} from './identity.mjs';
import {readFileSync,writeFileSync,renameSync,mkdirSync,existsSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {randomBytes,randomInt} from 'node:crypto';
import {createGame,view,GOODS,SPOTS,TRACK} from './engine.mjs';
import {historyStore,voteToEnd,endVoteStatus} from './history.mjs';
import {parseAvatar} from './avatars.mjs';
import {addBot,debugScene,debugAction,gameAction,tickRoom} from './room-runtime.mjs';
const ROOT=path.dirname(fileURLToPath(import.meta.url));
const DATA=process.env.DATA_DIR||path.join(ROOT,'data');mkdirSync(DATA,{recursive:true,mode:0o700});
const BASE=(process.env.BASE_PATH||'').replace(/\/$/,'');
const FILE=path.join(DATA,'rooms.json');
const rooms=new Map(existsSync(FILE)?JSON.parse(readFileSync(FILE,'utf8')):[]);
for(const r of rooms.values()){r.spectators??=[];r.players.forEach((p,i)=>p.seat??=i)}
const members=r=>[...r.players,...(r.spectators||[])];
const streams=new Map(),rates=new Map();
const archives=historyStore(DATA);
const persist=()=>{writeFileSync(FILE+'.tmp',JSON.stringify([...rooms]),{mode:0o600});renameSync(FILE+'.tmp',FILE)};
const fail=(c,m)=>{const e=new Error(m);e.status=c;throw e};
const json=(res,status,data)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(data))};
function publicMember(r,p){return {id:p.id,name:p.name,ready:p.ready,seat:p.seat,bot:!!p.bot,frame:p.frame||'none',avatarUrl:p.hubId?p.hubAvatarUrl:p.avatar?`${BASE}/api/rooms/${r.code}/avatar/${p.id}?v=${p.avatarVersion}`:null,online:!!p.bot||[...(streams.get(r.code)||[])].some(s=>s.id===p.id)}}
function publicRoom(r,id){return {code:r.code,version:r.version,host:r.host,you:id,role:r.players.some(p=>p.id===id)?'player':'spectator',spectators:(r.spectators||[]).map(p=>publicMember(r,p)),messages:r.messages||[],serverNow:Date.now(),endVote:endVoteStatus(r),debug:!!r.debug,debugSettings:r.debug&&id===r.host?r.debugSettings:null,debugState:r.debug&&id===r.host?r.game:null,motion:r.motion||null,interlude:r.interlude||null,botError:r.botError||null,players:r.players.map(p=>publicMember(r,p)),game:r.game?view(r.game,id):null,goods:GOODS,spots:SPOTS,track:TRACK}}

function broadcast(r){for(const s of streams.get(r.code)||[])s.res.write(`data: ${JSON.stringify(publicRoom(r,s.id))}\n\n`)}
const identity=(req,r)=>{if(req.hubIdentity)return members(r).find(p=>!p.bot&&p.hubId===req.hubIdentity.id)?.id;const match=(req.headers.cookie||'').split(';').map(s=>s.trim()).find(s=>s.startsWith(`manila_${r.code}=`));const token=match?.slice(match.indexOf('=')+1);return token?members(r).find(p=>!p.bot&&p.token===token)?.id:undefined};
function roomToken(req,code){return (req.headers.cookie||'').split(';').map(x=>x.trim()).find(x=>x.startsWith(`manila_${code}=`))?.split('=')[1]}
function archiveRoom(r,reason){
 const record=archives.save(r,reason);
 rooms.delete(r.code);persist();
 const subscribers=streams.get(r.code);streams.delete(r.code);
 for(const s of subscribers||[]){s.res.write(`data: ${JSON.stringify({archived:true,code:r.code,you:s.id,history:record})}\n\n`);s.res.end()}
 return record;
}
function shouldArchive(r){return r.game&&!r.motion&&(r.game.phase==='finished'||endVoteStatus(r)?.approved)}
function finishReason(r){return r.game.phase==='finished'?'completed':'vote'}
function cookie(req,res,r,p){res.setHeader('Set-Cookie',`manila_${r.code}=${p.token}; HttpOnly; SameSite=Strict; Path=${BASE}/api/rooms/${r.code}; Max-Age=2592000${process.env.COOKIE_SECURE==='1'?'; Secure':''}`)}
const nameOf=v=>{if(typeof v!=='string'||!v.trim()||[...v.trim()].length>16)fail(400,'昵称需要 1–16 个字');return v.trim()};
async function body(req,limit=8192){let size=0,buf='';for await(const chunk of req){size+=chunk.length;if(size>limit)fail(413,'请求太大');buf+=chunk}try{return JSON.parse(buf)}catch{fail(400,'请求格式错误')}}
function rate(req){const key=req.socket.remoteAddress;const now=Date.now();let b=rates.get(key);if(!b||now>b.until){b={count:0,until:now+60000};rates.set(key,b)}if(++b.count>180)fail(429,'操作太频繁，请稍后重试')}
const server=http.createServer(async(req,res)=>{
 res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','no-referrer');res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'self'; base-uri 'none'; form-action 'self'");
 try{
 const url=new URL(req.url,'http://localhost');
 if(BASE){if(url.pathname===BASE){res.writeHead(308,{Location:BASE+'/'+url.search});res.end();return}if(!url.pathname.startsWith(BASE+'/'))fail(404,'页面不存在');url.pathname=url.pathname.slice(BASE.length)}
 const parts=url.pathname.split('/').filter(Boolean);
 if(url.pathname==='/health'){json(res,200,{ok:true});return}
 if(await requireHub(req,res,url.pathname))return;
 if(parts[0]==='api'){
  if(req.method!=='GET'){rate(req);if(req.headers.origin&&new URL(req.headers.origin).host!==req.headers.host)fail(403,'跨站请求已拒绝')}
  if(req.method==='POST'&&url.pathname==='/api/rooms'){
   const a=await body(req),profile=await hubProfile(req);const name=nameOf(profile?.name||a.name);
   if(rooms.size>=1000)fail(503,'房间已满，请联系管理员清理旧房间');
   let code;do{code=String(randomInt(100000,1000000))}while(rooms.has(code)||archives.exists(code));
   const p={id:randomBytes(12).toString('hex'),name,token:randomBytes(32).toString('hex'),ready:true,seat:0};applyHub(p,profile);
   const r={code,host:p.id,players:[p],spectators:[],game:null,version:0,updated:Date.now(),debug:a.mode==='debug'};if(r.debug){addBot(r);addBot(r);debugScene(r)}rooms.set(code,r);persist();cookie(req,res,r,p);json(res,201,publicRoom(r,p.id));return;
  }
  if(parts[1]!=='rooms'||!/^\d{6}$/.test(parts[2]||''))fail(404,'房间不存在');
  const r=rooms.get(parts[2]);if(!r){if(archives.exists(parts[2])){const saved=archives.read(parts[2],roomToken(req,parts[2]),req.hubIdentity?.id);if(!saved)fail(401,'历史记录仅限本房间成员查看，请使用原来的浏览器');if(req.method==='GET'&&parts.length===3){json(res,200,saved);return}fail(410,'对局已结束，房间已清理，请查看对局历史')}fail(404,'房间不存在')}const id=identity(req,r);
  if(req.method==='POST'&&parts[3]==='join'){
   const a=await body(req);if(id){json(res,200,publicRoom(r,id));return}if(r.debug&&!a.spectator)fail(403,'试航台只允许创建者使用，请另建普通房间与朋友联机');if(a.spectator){if((r.spectators||[]).length>=30)fail(409,'观众席已满（30 人）')}else{if(r.game)fail(409,'对局已开始，请选择观战');if(r.players.length>=5)fail(409,'房间已满，请选择观战')}
   const profile=await hubProfile(req),name=nameOf(profile?.name||a.name);if(members(r).some(p=>p.name===name))fail(409,'这个昵称已被使用');
   const p={id:randomBytes(12).toString('hex'),name,token:randomBytes(32).toString('hex'),ready:false};applyHub(p,profile);if(a.spectator){r.spectators??=[];r.spectators.push(p)}else{p.seat=[0,1,2,3,4].find(i=>!r.players.some(p=>p.seat===i));r.players.push(p)}r.version++;r.updated=Date.now();persist();cookie(req,res,r,p);broadcast(r);json(res,200,publicRoom(r,p.id));return;
  }
  if(!id)fail(401,'请加入房间；恢复座位需要使用原来的浏览器');
  if(req.method==='POST'&&parts[3]==='profile-sync'){await body(req);const profile=await hubProfile(req);if(!profile)fail(401,'请先设置大厅资料');const p=members(r).find(p=>p.id===id);if(members(r).some(x=>x.id!==id&&x.name===profile.name))fail(409,'此昵称在房间中已被占用，请到大厅修改');if(applyHub(p,profile,r.game)){r.version++;r.updated=Date.now();persist();broadcast(r)}json(res,200,publicRoom(r,id));return;}
  if(req.method==='POST'&&parts[3]==='seat'){
   const a=await body(req);if(r.game)fail(409,'对局已经开始，本局只能观战');
   if(!Number.isInteger(a.seat)||a.seat<0||a.seat>4)fail(400,'请选择有效座位');
   if(r.players.some(p=>p.id===id))fail(409,'你已入座');
   if(r.players.some(p=>p.seat===a.seat))fail(409,'这个座位已有人，请重新选择');
   const p=r.spectators.find(p=>p.id===id);p.seat=a.seat;p.ready=false;r.players.push(p);r.players.sort((a,b)=>a.seat-b.seat);r.spectators=r.spectators.filter(p=>p.id!==id);
   r.version++;r.updated=Date.now();persist();broadcast(r);json(res,200,publicRoom(r,id));return;
  }
  if(req.method==='POST'&&parts[3]==='chat'){
   const a=await body(req),p=members(r).find(p=>p.id===id),now=Date.now();
   if(a.reaction!==undefined&&!['egg','flower'].includes(a.reaction))fail(400,'请选择鸡蛋或鲜花');
   if(a.reaction&&!r.game)fail(409,'开局后才可以向棋盘投掷');
   if(a.reaction)a.text=a.reaction==='egg'?'向棋盘扔了一个鸡蛋 🥚':'向棋盘送上鲜花 🌸';
   if(typeof a.text!=='string'||!a.text.trim()||[...a.text.trim()].length>60)fail(400,'弹幕请输入 1–60 个字');
   if(now-(p.lastChat||0)<2000)fail(429,'弹幕发送太快，请稍等两秒');
   p.lastChat=now;const message={id:randomBytes(12).toString('hex'),player:id,name:p.name,text:a.text.trim(),at:now,...(a.reaction?{reaction:a.reaction,x:25+Math.floor(Math.random()*50),y:25+Math.floor(Math.random()*45)}:{})};
   r.messages=[...(r.messages||[]),message].slice(-30);persist();
   for(const s of streams.get(r.code)||[])s.res.write(`event: chat\ndata: ${JSON.stringify(message)}\n\n`);
   json(res,200,{message});return;
  }
  if(req.method==='GET'&&parts[3]==='avatar'&&parts.length===5){
   const p=members(r).find(p=>p.id===parts[4]);if(!p?.avatar)fail(404,'头像不存在');
   res.writeHead(200,{'Content-Type':'image/jpeg','Cache-Control':'private, max-age=86400'});res.end(Buffer.from(p.avatar,'base64'));return;
  }
  if(req.method==='POST'&&parts[3]==='avatar'&&parts.length===4){
   const a=await body(req,72*1024);const avatar=parseAvatar(a.image);
   const p=members(r).find(p=>p.id===id);if(p.hubId)fail(409,'请在游戏大厅更换统一头像');p.avatar=avatar;p.avatarVersion=randomBytes(6).toString('hex');
   r.version++;r.updated=Date.now();persist();broadcast(r);json(res,200,publicRoom(r,id));return;
  }
  if(req.method==='GET'&&parts[3]==='events'){
   const existing=streams.get(r.code)||new Set();if([...existing].filter(s=>s.id===id).length>=5)fail(429,'此座位打开的页面过多');
   res.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-cache, no-transform','Connection':'keep-alive','X-Accel-Buffering':'no'});
   const s={id,res};existing.add(s);streams.set(r.code,existing);broadcast(r);
   const ping=setInterval(()=>res.write(': heartbeat\n\n'),20000);req.on('close',()=>{clearInterval(ping);existing.delete(s);if(!existing.size)streams.delete(r.code);broadcast(r)});return;
  }
  if(req.method==='GET'&&parts.length===3){json(res,200,publicRoom(r,id));return}
  if(req.method==='POST'&&parts[3]==='action'){
   const a=await body(req);if(!r.players.some(p=>p.id===id))fail(403,'观众不能操作对局或参与结束投票');if(a.version!==r.version)fail(409,'棋盘已更新，请根据最新状态重试');
   if(a.type==='end-vote'){if(typeof a.agree!=='boolean')fail(400,'请选择同意或不同意');voteToEnd(r,id,a.agree)}else if(endVoteStatus(r)?.approved){fail(409,'结束投票已通过，正在等待当前动画完成并归档')}else if(a.type?.startsWith('debug-')){debugAction(r,id,a)}else if(!r.game){
    if(a.type==='add-bot'){if(id!==r.host)fail(403,'只有房主可以招募机器人');addBot(r)}
    else if(a.type==='ready'){r.players.find(p=>p.id===id).ready=!!a.ready}
    else if(a.type==='start'){if(id!==r.host)fail(403,'只有房主可以开始');if(r.players.length<3||!r.players.every(p=>p.ready))fail(400,'需要 3–5 人且全员准备');const first=r.players.findIndex(p=>p.id===a.first);if(first<0)fail(400,'请选择首轮起拍玩家');const ordered=[...r.players.slice(first),...r.players.slice(0,first)];r.game=createGame(ordered)}
    else if(a.type==='remove'){if(id!==r.host||a.player===r.host)fail(403,'只有房主可以移除其他玩家');if(!r.players.some(p=>p.id===a.player))fail(404,'玩家不存在');r.players=r.players.filter(p=>p.id!==a.player);for(const s of streams.get(r.code)||[])if(s.id===a.player)s.res.end()}
    else fail(400,'无效大厅操作');
   }else if(a.type==='rematch'){fail(409,'结束后房间自动清理，请创建新房间')}else gameAction(r,id,a);
   r.version++;r.updated=Date.now();if(shouldArchive(r)){const history=archiveRoom(r,finishReason(r));json(res,200,{archived:true,code:r.code,you:id,history});return}persist();broadcast(r);json(res,200,publicRoom(r,id));return;
  }
  fail(404,'接口不存在');
 }
 if(!['GET','HEAD'].includes(req.method))fail(405,'不支持的请求');
 const files={'/board3d.js':'board3d.js','/board3d-state.js':'board3d-state.js','/vendor/three.module.min.js':'vendor/three.module.min.js','/vendor/three.core.min.js':'vendor/three.core.min.js','/vendor/OrbitControls.js':'vendor/OrbitControls.js','/identity.css':'identity.css','/identity-bridge.js':'identity-bridge.js','/':'index.html','/app.js':'app.js','/style.css':'style.css','/icon.svg':'icon.svg','/manifest.webmanifest':'manifest.webmanifest','/pirate.css':'pirate.css','/board.css':'board.css','/screen.css':'screen.css','/sea-map.svg':'sea-map.svg'};
 const file=files[url.pathname];if(!file)fail(404,'页面不存在');
 const mime={html:'text/html; charset=utf-8',js:'text/javascript; charset=utf-8',css:'text/css; charset=utf-8',svg:'image/svg+xml',webmanifest:'application/manifest+json'};
 res.writeHead(200,{'Content-Type':mime[file.split('.').pop()],'Cache-Control':'no-cache'});res.end(req.method==='HEAD'?undefined:readFileSync(path.join(ROOT,'public',file)));
 }catch(e){if(!res.headersSent)json(res,e.status||400,{error:e.message});else res.end()}
});
setInterval(()=>{const now=Date.now();for(const r of rooms.values()){if(tickRoom(r,now,(streams.get(r.code)?.size||0)>0)){r.version++;r.updated=now;if(shouldArchive(r))archiveRoom(r,finishReason(r));else{persist();broadcast(r)}}}},100).unref();
setInterval(()=>{const now=Date.now();for(const [k,v] of rates)if(v.until<now)rates.delete(k);let changed=false;for(const [code,r] of rooms)if(now-r.updated>30*86400000&&!streams.has(code)){rooms.delete(code);changed=true}if(changed)persist()},60000).unref();
// Recover safely if a crash occurred after writing history but before removing the room.
for(const r of rooms.values())if(archives.exists(r.code)||shouldArchive(r))archiveRoom(r,finishReason(r));
server.listen(Number(process.env.PORT||3000),process.env.HOST||'0.0.0.0',()=>console.log(`Manila running at http://localhost:${server.address().port}${BASE}/`));
for(const signal of ['SIGINT','SIGTERM'])process.on(signal,()=>{for(const set of streams.values())for(const s of set)s.res.end();server.close(()=>process.exit(0))});
