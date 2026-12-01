import {validateWolfRoles} from './wolf-config.mjs';
import {randomBytes} from 'node:crypto';
import {readFileSync,writeFileSync,renameSync,existsSync} from 'node:fs';
import {must,MODES} from './engine.mjs';
export function validateTopic(t){
 must(t&&MODES[t.mode],'题目类型无效');const text=(v,max,required=false)=>{must(typeof v==='string'&&v.length<=max&&(!required||v.trim()),'题目内容缺失或过长');return v.trim()};
 const clean={title:text(t.title,60,true),mode:t.mode,instructions:text(t.instructions||'',1000)};
 if(t.mode==='avalon'){/* Named opening script with standard player-count role configuration. */}
 else if(t.mode==='meaning'){clean.word=text(t.word,60,true);clean.meaning=text(t.meaning,1000,true);}
 else if(t.mode==='wolf'){clean.roles=validateWolfRoles(t.roles);}
 else{clean.common=text(t.common,t.mode==='word'?60:300,true);clean.odd=text(t.odd,t.mode==='word'?60:300,true);must(clean.common!==clean.odd,'普通玩家和卧底的题目不能完全一样');}
 return clean;
}
export function libraries(file,base){
 const books=new Map(existsSync(file)?JSON.parse(readFileSync(file,'utf8')):[]);
 const save=()=>{writeFileSync(file+'.tmp',JSON.stringify([...books]),{mode:0o600});renameSync(file+'.tmp',file)};
 function find(req){if(req.hubIdentity)return books.get("account:"+req.hubIdentity.id);const token=(req.headers.cookie||'').split(';').map(s=>s.trim()).find(s=>s.startsWith('party_library='))?.slice(14);return books.get(token)}
 function ensure(req,res){if(req.hubIdentity){const key="account:"+req.hubIdentity.id;let book=books.get(key);if(!book){const legacyToken=(req.headers.cookie||'').split(';').map(x=>x.trim()).find(x=>x.startsWith('party_library='))?.slice(14);book=books.get(legacyToken)||[];books.delete(legacyToken);books.set(key,book);save()}return book;}let book=find(req);if(!book){const token=randomBytes(24).toString('hex');book=[];books.set(token,book);save();res.setHeader('Set-Cookie',`party_library=${token}; HttpOnly; SameSite=Strict; Path=${base}/api; Max-Age=31536000${process.env.COOKIE_SECURE==='1'?'; Secure':''}`)}return book}
 return {get(req,res){return ensure(req,res)},choose(req,id){const t=find(req)?.find(t=>t.id===id);must(t,'题目不在你的题库中，请使用保存题目的账号选择');return structuredClone(t)},update(req,res,a){const book=ensure(req,res);if(a.type==='save'){const clean=validateTopic(a.topic);const old=a.id?book.find(t=>t.id===a.id):null;must(!a.id||old,'题目不存在');must(old||book.length<100,'题库最多保存 100 道题');const t={...clean,id:old?.id||randomBytes(8).toString('hex'),updatedAt:Date.now()};if(old)book[book.indexOf(old)]=t;else book.push(t)}else if(a.type==='import'){must(Array.isArray(a.topics)&&a.topics.length>0&&book.length+a.topics.length<=100,'导入后题目总数需在 1–100 之间');const clean=a.topics.map(validateTopic);book.push(...clean.map(t=>({...t,id:randomBytes(8).toString('hex'),updatedAt:Date.now()})))}else must(false,'不支持的题库操作');save();return book}};
}
