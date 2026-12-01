import {serveStatic} from './static.mjs';
import {friendsStore} from './friends.mjs';
import http from 'node:http';import path from 'node:path';import {fileURLToPath} from 'node:url';import {mkdirSync,readFileSync} from 'node:fs';import {profileStore} from './profiles.mjs';
const root=path.dirname(fileURLToPath(import.meta.url)),data=process.env.DATA_DIR||path.join(root,'data');mkdirSync(data,{recursive:true,mode:0o700});const store=profileStore(path.join(data,'profiles.json')),base='/games';
const social=friendsStore(path.join(data,'friends.json'));
async function gameRequest(req,game,room,join=false){const origin=game==='manila'?(process.env.MANILA_ORIGIN||'http://127.0.0.1:3011'):(process.env.PARTY_ORIGIN||'http://127.0.0.1:3020');const r=await fetch(`${origin}/${game}/api/rooms/${room}${join?'/join':''}`,{method:join?'POST':'GET',headers:{cookie:req.headers.cookie||'','Content-Type':'application/json'},body:join?'{}':undefined,signal:AbortSignal.timeout(5000)});const value=await r.json();if(!r.ok)fail(r.status,value.error||'房间暂不可用');if(value.archived||value.closed)fail(410,'这场游戏已结束');return value}
function fail(status,msg){throw Object.assign(Error(msg),{status})}function json(res,status,value){res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(value))}
async function body(req){let text='',size=0;for await(const chunk of req){size+=chunk.length;if(size>72*1024)fail(413,'图片过大，请重新选择');text+=chunk}try{return JSON.parse(text)}catch{fail(400,'请求格式错误')}}
const seed=path.join(data,'account-seed.json');if(process.env.ACCOUNT_SEED)store.provision(JSON.parse(readFileSync(process.env.ACCOUNT_SEED,'utf8')));else if((await import('node:fs')).existsSync(seed))store.provision(JSON.parse(readFileSync(seed,'utf8')));
const attempts=new Map();function loginRate(req){const key=req.headers['x-real-ip']||req.socket.remoteAddress,now=Date.now();for(const [ip,b]of attempts)if(b.until<=now)attempts.delete(ip);let b=attempts.get(key);if(!b){if(attempts.size>=10000)fail(429,'请稍后重试');b={count:0,until:now+15*60000};attempts.set(key,b)}if(++b.count>12)fail(429,'尝试次数过多，请 15 分钟后重试')}
const sessionCookie=(token,age=2592000)=>`game_hub=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${age}${process.env.COOKIE_SECURE==='1'?'; Secure':''}`;
const server=http.createServer(async(req,res)=>{try{
 res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','same-origin');res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; frame-src 'self'; frame-ancestors 'self'; base-uri 'self'; form-action 'self'");
 const u=new URL(req.url,'http://local');
 // Development-only reverse proxy provides the same-origin embedding used in production.
 if(process.env.DEV_PROXY==='1'&&(u.pathname.startsWith('/manila/')||u.pathname.startsWith('/party/'))){const port=u.pathname.startsWith('/manila/')?3013:3022;const headers={...req.headers,host:req.headers.host};const upstream=http.request({hostname:'127.0.0.1',port,path:req.url,method:req.method,headers},up=>{res.writeHead(up.statusCode,up.headers);up.pipe(res)});upstream.on('error',()=>{if(!res.headersSent)json(res,502,{error:'测试游戏服务未启动'});else res.end()});req.pipe(upstream);return}
 if(u.pathname===base){res.writeHead(308,{Location:base+'/'+u.search});res.end();return}if(!u.pathname.startsWith(base+'/'))fail(404,'页面不存在');const route=u.pathname.slice(base.length);
 if(route==='/health'){json(res,200,{ok:true});return}
 if(req.method==='POST'&&req.headers.origin&&new URL(req.headers.origin).host!==req.headers.host)fail(403,'请求来源无效');
 if(route==='/api/login'&&req.method==='POST'){loginRate(req);const a=await body(req),signed=store.login(a.username,a.password,req);res.setHeader('Set-Cookie',sessionCookie(signed.token));json(res,200,store.publicProfile(signed.profile));return}
 if(route==='/api/logout'&&req.method==='POST'){await body(req);social.logout(req);store.logout(req);res.setHeader('Set-Cookie',sessionCookie('',0));json(res,200,{ok:true});return}
 if(route.startsWith('/api/')){const p=store.find(req);if(!p)fail(401,'请使用受邀账号登录');
 if(route==='/api/friends'&&req.method==='GET'){json(res,200,social.snapshot(p,store.friends()));return}
 if(route==='/api/presence'&&req.method==='POST'){const a=await body(req);let verified={...a,room:null,playing:false};if(!a.leave&&['manila','party'].includes(a.game)&&/^\d{6}$/.test(a.room||'')){try{const r=await gameRequest(req,a.game,a.room);if(r.players?.some(x=>x.id===r.you)||r.spectators?.some(x=>x.id===r.you))verified={...a,room:a.room,playing:!!r.game};}catch{}}social.heartbeat(p,req,verified);json(res,200,{ok:true});return}
 if(route==='/api/friends/join'&&req.method==='POST'){const a=await body(req),friend=social.snapshot(p,store.friends()).friends.find(f=>f.username===a.username&&!f.self);if(!friend?.rooms.some(r=>r.game===a.game&&r.room===a.room))fail(409,'好友已离开该房间，请刷新列表');await gameRequest(req,a.game,a.room,true);json(res,200,{game:a.game,room:a.room});return}
 if(route==='/api/invitations'&&req.method==='POST'){const a=await body(req);if(!['manila','party'].includes(a.game)||!/^\d{6}$/.test(a.room||''))fail(400,'请选择有效游戏房间');const room=await gameRequest(req,a.game,a.room);if(!room.players?.some(x=>x.id===room.you)&&!room.spectators?.some(x=>x.id===room.you))fail(403,'只能邀请好友进入自己所在的房间');if(room.game)fail(409,'本局已经开始，请下局再邀请');json(res,200,social.send(p,a));return}
 if(route==='/api/invitations/respond'&&req.method==='POST'){const a=await body(req),invitation=social.get(p,a.id);if(a.status==='accepted')await gameRequest(req,invitation.game,invitation.room,true);json(res,200,social.respond(p,a.id,a.status));return}
 if(route.startsWith('/api/avatars/')&&req.method==='GET'){const id=route.split('/').at(-1);if(!/^[a-f0-9]{24}$/.test(id))fail(404,'头像不存在');const bytes=store.avatar(id);if(!bytes)fail(404,'头像不存在');res.writeHead(200,{'Content-Type':'image/jpeg','Cache-Control':'private, no-store'});res.end(Buffer.from(bytes,'base64'));return}
 if(['/api/me','/api/session'].includes(route)&&req.method==='GET'){json(res,200,store.publicProfile(p));return}
 if(route==='/api/me'&&req.method==='POST'){json(res,200,store.update(p,await body(req)));return}
 if(route==='/api/checkin'&&req.method==='POST'){await body(req);json(res,200,store.checkin(p));return}
 fail(404,'接口不存在')}
 if(serveStatic(req,res,route,path.join(root,'public')))return;
 fail(404,'页面不存在');
 }catch(e){if(!res.headersSent)json(res,e.status||400,{error:e.message});else res.end()}});
server.listen(Number(process.env.PORT||3021),process.env.HOST||'127.0.0.1',()=>console.log('Game hub at http://localhost:'+server.address().port+'/games/'));for(const signal of ['SIGTERM','SIGINT'])process.on(signal,()=>server.close(()=>process.exit(0)));
