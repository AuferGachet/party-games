import {createHash} from 'node:crypto';
import {mkdirSync,existsSync,readFileSync,writeFileSync,renameSync} from 'node:fs';
import path from 'node:path';
import {GOODS} from './engine.mjs';
const hash=v=>createHash('sha256').update(v).digest('hex');
export function voteToEnd(r,id,agree=true){
 if(!r.game)throw Error('对局尚未开始');
 if(!r.players.some(p=>p.id===id&&!p.bot))throw Error('只有本局玩家可以投票');
 if(endVoteStatus(r)?.approved){if(!agree)throw Error('结束投票已通过，不能撤回');return endVoteStatus(r)}
 r.endVote??={startedAt:Date.now(),votes:{}};
 r.endVote.votes[id]=agree;
 for(const p of r.players)if(p.bot)r.endVote.votes[p.id]=true;
 return endVoteStatus(r);
}
export function endVoteStatus(r){if(!r.endVote)return null;const required=Math.floor(r.players.length/2)+1;const yes=r.players.filter(p=>r.endVote.votes[p.id]===true).length;return {...r.endVote,yes,required,total:r.players.length,approved:yes>=required}}
export function historyStore(data){
 const dir=path.join(data,'history');mkdirSync(dir,{recursive:true,mode:0o700});
 const file=code=>{if(!/^\d{6}$/.test(code))throw Error('无效房间号');return path.join(dir,code+'.json')};
 return {
 exists:code=>existsSync(file(code)),
 save(r,reason){
  if(existsSync(file(r.code)))return JSON.parse(readFileSync(file(r.code),'utf8')).record;
  const g=r.game;
  const record={code:r.code,endedAt:Date.now(),reason,round:g.round,phase:g.phase,market:g.market,vote:endVoteStatus(r),voyages:g.settlementHistory||(g.lastSettlement?[g.lastSettlement]:[]),players:g.players.map(p=>{const shares=Object.entries(GOODS).map(([good,x])=>({good,name:x.name,count:p.shares.filter(s=>s.good===good).length,mortgaged:p.shares.filter(s=>s.good===good&&s.mortgaged).length,price:g.market[good]}));const debt=p.shares.filter(s=>s.mortgaged).length*15,stockValue=p.shares.reduce((n,s)=>n+g.market[s.good],0);return {id:p.id,name:p.name,bot:!!r.players.find(x=>x.id===p.id)?.bot,cash:p.cash,shares,shareCount:p.shares.length,debt,stockValue,total:p.cash+stockValue-debt}}).sort((a,b)=>b.total-a.total)};
  const access=[...r.players,...(r.spectators||[])].filter(p=>!p.bot&&p.token).map(p=>({id:p.id,hash:hash(p.token),...(p.hubId?{hubId:p.hubId}:{})}));
  writeFileSync(file(r.code)+'.tmp',JSON.stringify({record,access}),{mode:0o600});renameSync(file(r.code)+'.tmp',file(r.code));return record;
 },
 read(code,token,hubId){if(!existsSync(file(code)))return null;const saved=JSON.parse(readFileSync(file(code),'utf8'));const member=hubId?saved.access.find(p=>p.hubId===hubId):token&&saved.access.find(p=>p.hash===hash(token));return member?{archived:true,code,you:member.id,history:saved.record}:null}
 };
}
