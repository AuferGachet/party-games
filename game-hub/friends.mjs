import {randomBytes,createHash} from 'node:crypto';
import {readFileSync,existsSync,writeFileSync,renameSync} from 'node:fs';
import {USERS} from './profiles.mjs';
const fail=(status,message)=>{throw Object.assign(Error(message),{status})};
export function friendsStore(file,clock=Date.now){
 let invites=existsSync(file)?JSON.parse(readFileSync(file,'utf8')):[];const presence=new Map();
 const session=req=>createHash('sha256').update((req.headers.cookie||'').split(';').map(s=>s.trim()).find(s=>s.startsWith('game_hub='))||'').digest('hex');
 const save=()=>{writeFileSync(file+'.tmp',JSON.stringify(invites),{mode:0o600});renameSync(file+'.tmp',file)};
 const prune=()=>{const now=clock();for(const [k,p]of presence)if(now-p.at>65000)presence.delete(k);invites=invites.filter(i=>i.expires>now)};
 return {
 heartbeat(p,req,a){prune();if(typeof a.tab!=='string'||!/^[a-zA-Z0-9-]{8,80}$/.test(a.tab))fail(400,'页面标识无效');const key=session(req)+':'+a.tab;if(a.leave){presence.delete(key);return}if(presence.size>=256&&!presence.has(key))fail(429,'打开的页面过多');presence.set(key,{username:p.username,session:session(req),at:clock(),game:['manila','party'].includes(a.game)?a.game:null,room:/^\d{6}$/.test(a.room||'')?a.room:null,playing:a.playing===true})},
 logout(req){for(const [k,p]of presence)if(p.session===session(req))presence.delete(k)},
 snapshot(p,profiles){prune();return {friends:profiles.map(f=>{const sessions=[...presence.values()].filter(x=>x.username===f.username).sort((a,b)=>b.at-a.at),active=sessions[0],rooms=[...new Map(sessions.filter(x=>x.game&&x.room).map(x=>[x.game+':'+x.room,{game:x.game,room:x.room,playing:x.playing}])).values()];return {...f,self:f.username===p.username,online:!!active,game:active?.game||null,rooms}}),invitations:invites.filter(i=>i.to===p.username&&i.status==='pending').map(i=>({...i})),sent:invites.filter(i=>i.from===p.username).map(i=>({...i}))}},
 send(p,a){prune();if(!USERS.includes(a.to)||a.to===p.username)fail(400,'请选择另一位好友');if(!['manila','party'].includes(a.game)||!/^\d{6}$/.test(a.room||''))fail(400,'请选择有效游戏房间');const old=invites.find(i=>i.from===p.username&&i.to===a.to&&i.game===a.game&&i.room===a.room&&i.status==='pending');if(old)return old;if(invites.some(i=>i.from===p.username&&i.to===a.to&&clock()-i.created<15000))fail(429,'刚刚邀请过这位好友，请稍等');const i={id:randomBytes(12).toString('hex'),from:p.username,to:a.to,game:a.game,room:a.room,created:clock(),expires:clock()+10*60000,status:'pending'};invites.push(i);save();return i},
 get(p,id){prune();const i=invites.find(i=>i.id===id&&i.to===p.username&&i.status==='pending');if(!i)fail(404,'邀请已失效或已处理');return i},
 respond(p,id,status){const i=this.get(p,id);if(!['accepted','declined'].includes(status))fail(400,'操作无效');i.status=status;save();return i}
 };
}
