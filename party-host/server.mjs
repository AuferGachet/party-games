import {archives,historySummary,publicHistory,rememberFinishedGame} from './archives.mjs';
import {normalizeSeats,seatAction,clearSeatRequests} from './seats.mjs';
import {recommendedWolfRoles,validateWolfRoles,validateWolfVictory} from './wolf-config.mjs';
import http from 'node:http';
import {hubProfile,applyHub,requireHub} from './identity.mjs';
import {randomBytes,randomInt} from 'node:crypto';
import {readFileSync,writeFileSync,renameSync,mkdirSync,existsSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {libraries} from './library.mjs';
import {MODES,startGame,apply,view,must} from './engine.mjs';
const root=path.dirname(fileURLToPath(import.meta.url)),base=(process.env.BASE_PATH||'').replace(/\/$/,''),data=process.env.DATA_DIR||path.join(root,'data');mkdirSync(data,{recursive:true,mode:0o700});const file=path.join(data,'rooms.json'),rooms=new Map(existsSync(file)?JSON.parse(readFileSync(file,'utf8')):[]),streams=new Map();
const archive=archives(path.join(data,'archives.json'));
const library=libraries(path.join(data,'library.json'),base);
for(const room of rooms.values()){if(archive.has(room.code))rooms.delete(room.code);else normalizeSeats(room);}
function save(){writeFileSync(file+'.tmp',JSON.stringify([...rooms]),{mode:0o600});renameSync(file+'.tmp',file)}
function fail(status,message){throw Object.assign(Error(message),{status})}
function json(res,status,value){res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(value))}
function member(req,r){if(req.hubIdentity)return r.players.find(p=>p.hubId===req.hubIdentity.id)||null;const token=(req.headers.cookie||'').split(';').map(s=>s.trim()).find(s=>s.startsWith(`party_${r.code}=`))?.split('=')[1];return token?r.players.find(p=>p.token===token):null}
function state(r,id){return {code:r.code,host:r.host,you:id,version:r.version,mode:r.mode,settings:{duration:r.settings.duration,sheriff:r.settings.sheriff===true,mordred:r.settings.mordred===true,wolfVictory:r.settings.wolfVictory||'city',wolfRoles:r.settings.wolfRoles||r.topic?.roles||recommendedWolfRoles(Math.max(6,r.players.length-(r.moderator?1:0)))},moderator:r.moderator||null,election:r.election?{phase:r.election.phase,candidates:r.election.candidates,submitted:Object.keys(r.election.votes||{}),round:r.election.round||1}:null,selectedTopic:r.topic?(id===r.moderator?r.topic:{selected:true}):null,serverNow:Date.now(),seatRequests:r.seatRequests||[],players:r.players.map(({id,name,seat,hubAvatarUrl,frame})=>({id,name,seat,avatarUrl:hubAvatarUrl||null,frame:frame||'none',online:[...(streams.get(r.code)||[])].some(s=>s.id===id)})),game:view(r.game,id),modes:MODES}}
function broadcast(r){if(!r)return;for(const s of streams.get(r.code)||[]){if(!r.players.some(p=>p.id===s.id)){s.res.end();continue}s.res.write('data: '+JSON.stringify(state(r,s.id))+'\n\n')}}
function cookie(res,r,p){res.setHeader('Set-Cookie',`party_${r.code}=${p.token}; HttpOnly; SameSite=Strict; Path=${base}/api/rooms/${r.code}; Max-Age=2592000${process.env.COOKIE_SECURE==='1'?'; Secure':''}`)}
async function body(req,limit=8192){let size=0,s='';for await(const b of req){size+=b.length;if(size>limit)fail(413,'请求太大');s+=b}try{return JSON.parse(s)}catch{fail(400,'请求格式无效')}}
function player(name){must(typeof name==='string'&&name.trim().length>0&&[...name.trim()].length<=16,'昵称需要 1–16 个字');return {id:randomBytes(8).toString('hex'),token:randomBytes(24).toString('hex'),name:name.trim()}}
const attempts=new Map();function rate(req){const ip=req.headers['x-real-ip']||req.socket.remoteAddress;const now=Date.now();let r=attempts.get(ip);if(!r||r.until<now){r={n:0,until:now+60000};attempts.set(ip,r)}if(++r.n>120)fail(429,'操作太频繁，请稍后再试')}
const server=http.createServer(async(req,res)=>{try{
 res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','same-origin');res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'self'; base-uri 'self'");
 const url=new URL(req.url,'http://local');if(base&&url.pathname!==base&&!url.pathname.startsWith(base+'/'))fail(404,'未找到');const route=url.pathname.slice(base.length)||'/';
 if(req.method==='POST'){rate(req);const origin=req.headers.origin;if(origin&&new URL(origin).host!==req.headers.host)fail(403,'请求来源无效')}
 if(route==='/health'){json(res,200,{ok:true});return}
 if(await requireHub(req,res,route))return;
 const parts=route.split('/').filter(Boolean);
 if(parts[0]==='api'){
  if(parts[1]==='library'&&parts.length===2){if(req.method==='GET'){json(res,200,{topics:library.get(req,res)});return}if(req.method==='POST'){json(res,200,{topics:library.update(req,res,await body(req,256*1024))});return}}
  if(parts[1]==='history'&&req.method==='GET'){json(res,200,{rooms:[...archive.values(),...rooms.values()].filter(r=>member(req,r)).sort((a,b)=>(b.closedAt||b.createdAt||0)-(a.closedAt||a.createdAt||0)).map(historySummary)});return}
  if(parts[1]!=='rooms')fail(404,'未找到');
  if(parts.length===2&&req.method==='POST'){const a=await body(req),profile=await hubProfile(req),p=player(profile?.name||a.name);applyHub(p,profile);let code;do{code=String(randomInt(100000,1000000))}while(rooms.has(code)||archive.has(code));const r={code,createdAt:Date.now(),historyVersion:1,host:p.id,version:0,mode:'word',settings:{duration:180},players:[p],game:null};normalizeSeats(r);rooms.set(code,r);save();cookie(res,r,p);json(res,201,state(r,p.id));return}
  const r=rooms.get(parts[2]);if(!r&&archive.has(parts[2])){const old=archive.get(parts[2]);if(!member(req,old))fail(410,'房间已结束，无法加入');if(req.method==='GET'&&parts[3]==='history'){json(res,200,publicHistory(old));return}if(req.method==='GET'&&parts.length===3){json(res,200,{code:old.code,closed:true});return}fail(410,'房间已结束，无法加入')}if(!r)fail(404,'房间不存在，请检查房间码');let p=member(req,r);
  if(parts[3]==='join'&&req.method==='POST'){const a=await body(req);if(!p){must(!r.game,'这局已经开始，暂时不能加入');must(r.players.length<13,'房间已满');must(r.election?.phase!=='vote','主持人投票期间暂不能加入');const profile=await hubProfile(req);p=player(profile?.name||a.name);applyHub(p,profile);must(!r.players.some(x=>x.name===p.name),'这个昵称已有人使用');r.players.push(p);normalizeSeats(r);r.version++;save();broadcast(r)}cookie(res,r,p);json(res,200,state(r,p.id));return}
  if(!p)fail(401,'请先加入房间');
  if(req.method==='GET'&&parts[3]==='history'){json(res,200,publicHistory(r));return;}
  if(req.method==='POST'&&parts[3]==='profile-sync'){await body(req);const profile=await hubProfile(req);must(profile,'请先设置大厅资料');must(!r.players.some(x=>x.id!==p.id&&x.name===profile.name),'此昵称在房间中已被占用，请到大厅修改');if(applyHub(p,profile,r.game)){r.version++;save();broadcast(r)}json(res,200,state(r,p.id));return;}
  if(parts.length===3&&req.method==='GET'){json(res,200,state(r,p.id));return}
  if(parts[3]==='events'&&req.method==='GET'){
   res.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-cache','Connection':'keep-alive','X-Accel-Buffering':'no'});let group=streams.get(r.code);if(!group){group=new Set();streams.set(r.code,group)}const s={id:p.id,res};group.add(s);broadcast(rooms.get(r.code));const timer=setInterval(()=>res.write(': keepalive\n\n'),20000);req.on('close',()=>{clearInterval(timer);group.delete(s);broadcast(rooms.get(r.code))});return;
  }
  if(parts[3]==='action'&&req.method==='POST'){
   const a=await body(req),next=structuredClone(r),host=p.id===r.host,controller=p.id===(r.moderator||r.host);
   if(a.version!==r.version)fail(409,'房间已更新，请再试一次');
   if(a.type==='close-room'){must(host,'只有房主可以结束房间');must(a.confirm===true,'请再次确认结束房间');archive.store(r);rooms.delete(r.code);save();const closed={code:r.code,closed:true};for(const stream of streams.get(r.code)||[]){stream.res.write('data: '+JSON.stringify(closed)+'\n\n');stream.res.end()}streams.delete(r.code);json(res,200,closed);return;}
   if(['seat-select','seat-accept','seat-reject','seat-cancel'].includes(a.type)){seatAction(next,p.id,a);}
   else if(['nominate','withdraw','elect','elect-vote','auto-host'].includes(a.type)){
    must(!r.game,'开局后不能变更主持人');
    if(a.type==='auto-host'){must(host,'由房主切换主持方式');next.moderator=null;next.election=null;next.topic=null;}
    else if(a.type==='nominate'){must(!r.moderator,'已有主持人，可由房主切回自动主持后重新选举');must(!r.election||r.election.phase==='nominate','报名已结束');next.election||={phase:'nominate',candidates:[],votes:{},round:1};must(!next.election.candidates.includes(p.id),'已经报名');next.election.candidates.push(p.id);}
    else if(a.type==='withdraw'){must(r.election?.phase==='nominate','现在不能退出报名');next.election.candidates=next.election.candidates.filter(id=>id!==p.id);if(!next.election.candidates.length)next.election=null;}
    else if(a.type==='elect'){must(host&&r.election?.phase==='nominate'&&r.election.candidates.length,'房主可以在有人报名后开启投票');next.election.phase='vote';next.election.votes={};}
    else{must(r.election?.phase==='vote','尚未开始选举投票');must(!Object.hasOwn(r.election.votes,p.id),'已经投票');must(r.election.candidates.includes(a.target),'请选择候选人');next.election.votes[p.id]=a.target;if(next.players.every(p=>Object.hasOwn(next.election.votes,p.id))){const count={};Object.values(next.election.votes).forEach(id=>count[id]=(count[id]||0)+1);const max=Math.max(...Object.values(count)),winners=Object.keys(count).filter(id=>count[id]===max);if(winners.length===1){next.moderator=winners[0];next.election=null;next.topic=null;}else{next.election.candidates=winners;next.election.votes={};next.election.round++;}}}
   }
   else if(a.type==='topic'){must(p.id===r.moderator&&!r.game,'只有当选主持人可以选题');next.topic=a.id?library.choose(req,a.id):null;must(!next.topic||next.topic.mode===r.mode,'题目与游戏类型不一致');if(r.mode==='wolf')delete next.settings.wolfRoles;}
   else if(a.type==='wolf-config'){must((host||controller)&&!r.game&&!r.election&&r.mode==='wolf','仅房主或主持人可在开局前设置阵容');next.settings.wolfRoles=validateWolfRoles(a.roles);next.settings.wolfVictory=validateWolfVictory(a.victory,next.settings.wolfRoles);next.topic=null;}
   else if(a.type==='sheriff-config'){must(host&&!r.game&&r.mode==='wolf','仅房主可在狼人杀开局前设置警长模式');must(typeof a.enabled==='boolean','设置无效');next.settings.sheriff=a.enabled;}
   else if(a.type==='avalon-config'){must(host&&!r.game&&r.mode==='avalon','仅房主可在阿瓦隆开局前设置莫德雷德');must(typeof a.enabled==='boolean','设置无效');next.settings.mordred=a.enabled;}
   else if(a.type==='config'){must(controller&&!r.game&&!r.election,'请在选举完成后由主持人或房主设置');must(MODES[a.mode],'游戏不存在');if(next.mode!==a.mode)next.topic=null;next.mode=a.mode;next.settings.duration=[120,180,300,600].includes(a.duration)?a.duration:180;}
   else if(a.type==='remove'){must(host&&!r.game&&a.player!==r.host&&r.election?.phase!=='vote','投票期间或开局后不可移除玩家');next.players=next.players.filter(p=>p.id!==a.player);clearSeatRequests(next,[a.player]);if(next.moderator===a.player){next.moderator=null;next.topic=null;}if(next.election){next.election.candidates=next.election.candidates.filter(id=>id!==a.player);if(!next.election.candidates.length)next.election=null;}}
   else if(a.type==='start'){must(controller&&!r.game&&!r.election,'请先完成主持人选举，由主持人或房主开始游戏');next.seatRequests=[];next.game=startGame(r.players.filter(p=>p.id!==r.moderator),r.mode,{...r.settings,moderator:r.moderator,topic:r.topic});next.game.historyId=randomBytes(12).toString('hex');next.game.startedAt=Date.now();}
   else if(a.type==='lobby'){must(controller&&r.game?.phase==='finished','结束后由主持人或房主返回大厅');rememberFinishedGame(next);next.game=null;}
   else{must(next.game,'请先开始游戏');apply(next.game,p.id,a,controller)}
   rememberFinishedGame(next);next.version++;rooms.set(r.code,next);save();broadcast(next);json(res,200,state(next,p.id));return;
  }
  fail(404,'未找到');
 }
 const files={'/identity.css':'identity.css','/identity-bridge.js':'identity-bridge.js','/':'index.html','/app.js':'app.js','/style.css':'style.css','/icon.svg':'icon.svg'};if(!files[route]||req.method!=='GET')fail(404,'未找到');const f=files[route];res.writeHead(200,{'Content-Type':f.endsWith('.html')?'text/html; charset=utf-8':f.endsWith('.js')?'text/javascript; charset=utf-8':f.endsWith('.css')?'text/css; charset=utf-8':'image/svg+xml','Cache-Control':'no-cache'});res.end(readFileSync(path.join(root,'public',f)));
 }catch(e){if(!res.headersSent)json(res,e.status||400,{error:e.message});else res.end()}});
server.listen(Number(process.env.PORT||3020),process.env.HOST||'127.0.0.1',()=>console.log('Party host at http://localhost:'+server.address().port+base));
function shutdown(){save();for(const group of streams.values())for(const s of group)s.res.end();server.close(()=>process.exit(0))}process.on('SIGTERM',shutdown);process.on('SIGINT',shutdown);
