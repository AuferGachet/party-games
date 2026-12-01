import {dailyAlmanac} from './almanac.mjs';
import {randomBytes,randomInt,scryptSync,timingSafeEqual} from 'node:crypto';
import {existsSync,readFileSync,writeFileSync,renameSync} from 'node:fs';
import {parseAvatar} from './avatars.mjs';
export const USERS=process.env.GAME_USERS?process.env.GAME_USERS.split(',').map(s=>s.trim()):Array.from({length:8},(_,i)=>'player'+(i+1));
if(USERS.length!==8||new Set(USERS).size!==8||USERS.some(u=>!/^[a-zA-Z0-9_-]{1,32}$/.test(u)))throw Error('GAME_USERS must contain eight distinct account names');
export const FRAMES=[{id:'none',name:'轻装上阵',price:0,days:0},{id:'sprout',name:'初见微光',price:1,days:1},{id:'tide',name:'潮汐旅人',price:2,days:3},{id:'sun',name:'金色周末',price:3,days:7},{id:'aurora',name:'极光玩家',price:4,days:14},
{id:'formula',name:'F1 · 极速方格旗',price:10,premium:true,description:'红黑赛车 · 方格终点旗 · 赛道流光'},
{id:'olaf',name:'雪宝 · 暖暖冰雪',price:10,premium:true,description:'透明雪宝 · 冰蓝雪花 · 轻摇问好'},
{id:'stellalou',name:'星黛露 · 紫星芭蕾',price:10,premium:true,description:'毛绒星黛露 · 粉色缎带 · 紫星闪烁'},
{id:'cookieann',name:'饼饼 · 奶油甜心',price:10,premium:true,description:'毛绒可琦安 · 奶油饼干 · 甜心轻摇'},
{id:'mickey',name:'米奇 · 星光招呼',price:10,premium:true,description:'经典米奇 · 红金星光 · 轻摇问好'},
{id:'stitch',name:'史迪奇 · 海岛假日',price:10,premium:true,description:'海岛蓝调 · 绿叶摇曳 · 小花微光'},
{id:'pooh',name:'维尼 · 蜂蜜时光',price:10,premium:true,description:'抱紧蜂蜜罐 · 蜜糖金环 · 悠闲轻摇'},
{id:'carrot',name:'胡萝卜橙光',price:10,premium:true,description:'橙甜胡萝卜 · 摇摆绿叶 · 暖光小花'},
{id:'linepuppy',name:'线条小狗 · 贴贴',price:10,premium:true,description:'双小狗牵手 · 轻轻摇摆 · 爱心轻跳'},
{id:'watermelon',name:'瓜田夏梦',price:10,premium:true,description:'西瓜红瓤 · 翠绿瓜皮 · 瓜籽轻跳'},
{id:'radish',name:'萝卜小院',price:10,premium:true,description:'软糯白萝卜 · 摇摆绿叶 · 小花微光'},
{id:'astral',name:'星冕漫游',price:10,premium:true,description:'双层星轨 · 钻石星冕 · 流星巡游'},
{id:'inferno',name:'绯焰龙翼',price:10,premium:true,description:'赤金龙翼 · 熔火晶核 · 余烬浮光'},
{id:'vinyl',name:'黑金声浪',price:10,premium:true,description:'鎏金唱片 · 环形声轨 · 跃动音柱'},
{id:'luna',name:'霜月蝶影',price:10,premium:true,description:'冰晶蝶翼 · 月牙吊坠 · 星尘呼吸'}];
export const SALE_START=Date.parse('2026-11-19T00:00:00+08:00'),SALE_END=Date.parse('2026-11-24T00:00:00+08:00');
export const frameCatalog=(now=Date.now())=>FRAMES.map(f=>({...f,originalPrice:f.price,price:f.premium&&now>=SALE_START&&now<SALE_END?4:f.price,onSale:!!f.premium&&now>=SALE_START&&now<SALE_END,saleEndsAt:f.premium?SALE_END:null}));
export const dayKey=(time=Date.now())=>new Date(time+8*3600000).toISOString().slice(0,10);
const cookieToken=req=>(req.headers.cookie||'').split(';').map(x=>x.trim()).find(x=>x.startsWith('game_hub='))?.slice(9);
const error=(status,message)=>{throw Object.assign(Error(message),{status})};
export function passwordRecord(password){const salt=randomBytes(16).toString('hex');return {salt,hash:scryptSync(password,salt,64).toString('hex')}}
export function profileStore(file){
 const raw=existsSync(file)?JSON.parse(readFileSync(file,'utf8')):null;
 const db=raw&&!Array.isArray(raw)?raw:{version:2,profiles:{},accounts:{},sessions:{},legacy:{}};
 // Existing browser profiles remain claimable once, on the first login to a fresh account.
 if(Array.isArray(raw))for(const [token,p]of raw){p.owned=FRAMES.filter(f=>p.days.length>=f.days).map(f=>f.id);p.coins=0;db.profiles[p.id]=p;db.legacy[token]=p.id}
 const save=()=>{writeFileSync(file+'.tmp',JSON.stringify(db),{mode:0o600});renameSync(file+'.tmp',file)};
 const publicProfile=(p,now=Date.now())=>({id:p.id,username:p.username,name:p.name,avatarUrl:p.avatar?`/games/api/avatars/${p.id}?v=${p.avatarVersion}`:null,frame:p.frame,revision:p.revision,coins:p.coins,totalDays:p.days.length,checkedToday:p.days.includes(dayKey(now)),today:dayKey(now),almanac:dailyAlmanac(dayKey(now)),recentDays:p.days.slice(-14),frames:frameCatalog(now).map(f=>({...f,unlocked:p.owned.includes(f.id)})),unlocked:[...p.owned]});
 function find(req){const s=db.sessions[cookieToken(req)];return s&&s.expires>Date.now()?db.profiles[s.id]:null}
 return {find,publicProfile,
 friends(){return USERS.map(username=>{const p=db.profiles[db.accounts[username]?.id];return p?{username,name:p.name,avatarUrl:p.avatar?`/games/api/avatars/${p.id}?v=${p.avatarVersion}`:null,frame:p.frame}:{username,name:username,avatarUrl:null,frame:"none"}})},
 provision(records){for(const username of USERS){if(db.accounts[username])continue;const record=records[username];if(!record||!/^[a-f0-9]{32}$/.test(record.salt)||!/^[a-f0-9]{128}$/.test(record.hash))throw Error('缺少账号密码配置：'+username);const p={id:randomBytes(12).toString('hex'),username,name:username,avatar:null,avatarVersion:0,frame:'none',days:[],owned:['none'],coins:0,revision:1};db.profiles[p.id]=p;db.accounts[username]={...record,id:p.id,claimed:false}}save()},
 login(username,password,req){const a=typeof username==='string'&&USERS.includes(username)?db.accounts[username]:null;const valid=typeof password==='string'&&password.length<=128;const calculated=scryptSync(valid?password:'invalid',a?.salt||'00000000000000000000000000000000',64);if(!a||!valid||!timingSafeEqual(calculated,Buffer.from(a.hash,'hex')))error(401,'用户名或密码不正确');
  let p=db.profiles[a.id];const tokenBefore=cookieToken(req),old=db.profiles[db.legacy[tokenBefore]];
  if(!a.claimed&&old&&!old.username){delete db.profiles[a.id];p=old;p.username=username;a.id=p.id;p.revision++;delete db.legacy[tokenBefore]}
  a.claimed=true;const now=Date.now();for(const [token,s]of Object.entries(db.sessions))if(s.expires<=now)delete db.sessions[token];if(tokenBefore)delete db.sessions[tokenBefore];const token=randomBytes(32).toString('hex');db.sessions[token]={id:p.id,expires:now+30*86400000};save();return {token,profile:p}},
 logout(req){delete db.sessions[cookieToken(req)];save()},
 avatar(id){return db.profiles[id]?.avatar},
 update(p,a,now=Date.now()){if(typeof a.name!=='string'||!a.name.trim()||[...a.name.trim()].length>16)error(400,'昵称需要 1–16 个字');const frame=frameCatalog(now).find(f=>f.id===(a.frame||p.frame));if(!frame)error(400,'头像框不存在');const cost=p.owned.includes(frame.id)?0:frame.price;if(cost&&a.expectedPrice!==undefined&&a.expectedPrice!==cost)error(409,'头像框价格已更新，请确认新价格后再次保存');if(p.coins<cost)error(409,`代币不足：需要 ${cost} 枚，当前 ${p.coins} 枚。试戴不会扣费`);const avatar=Object.hasOwn(a,'image')?parseAvatar(a.image):p.avatar;
  // Validate everything before charging. Repeated saves never charge for an owned frame.
  p.name=a.name.trim();p.frame=frame.id;p.coins-=cost;if(!p.owned.includes(frame.id))p.owned.push(frame.id);if(Object.hasOwn(a,'image')){p.avatar=avatar;p.avatarVersion=randomBytes(6).toString('hex')}p.revision++;save();return publicProfile(p,now)},
 checkin(p,now=Date.now()){const today=dayKey(now);let reward=0;if(!p.days.includes(today)){reward=randomInt(1,4);p.days.push(today);p.coins+=reward;p.rewards??={};p.rewards[today]=reward;p.revision++;save()}return {...publicProfile(p,now),checkinReward:reward}}
 };
}
