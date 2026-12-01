import {randomUUID,randomInt} from 'node:crypto';
import {act,createGame,view,GOODS} from './engine.mjs';
import {botAction} from './bots.mjs';
export const ROLL_TIMING={lead:220,spin:1450,travel:1600,hold:3500};
const must=(v,m)=>{if(!v)throw new Error(m)};
export function addBot(r){
 must(!r.game,'对局开始后不能新增座位');must(r.players.length<5,'船上已经满员');
 const name=['独眼杰克','红帆安妮','老海狼','银钩船长','黑潮水手'].find(n=>!r.players.some(p=>p.name===n));
 r.players.push({id:randomUUID(),name,seat:[0,1,2,3,4].find(i=>!r.players.some(p=>p.seat===i)),bot:true,ready:true});
}
export function debugScene(r,scene='voyage'){
 must(r.debug&&r.players.every(p=>p.bot||p.id===r.host),'只有独立试航房间可以载入场景');
 must(['voyage','pirates','pilot','finish','auction'].includes(scene),'未知场景');
 let g=createGame(r.players);g=act(g,g.turn,{type:'bid',amount:1});while(g.phase==='auction')g=act(g,g.turn,{type:'pass'});
 g=act(g,g.turn,{type:'skip'});g=act(g,g.turn,{type:'sail',boats:[{good:'nutmeg',pos:4},{good:'silk',pos:3},{good:'jade',pos:2}]});
 const [a,b,c]=g.players.map(p=>p.id);
 g.boats[0].crew=[a];g.boats[1].crew=[b];g.boats[2].crew=[c];g.spots={port0:a,yard0:c,small:a,large:b};g.pirates=[{id:randomUUID(),player:b},{id:randomUUID(),player:c}];
 g.players.forEach(p=>{p.cash=24;p.workers=0;p.stopped=false});g.queue=[];g.placement=4;g.phase='roll';g.turn=a;
 if(scene==='pirates'||scene==='pilot'){g.roll=2;g.boats.forEach((b,i)=>b.pos=[12,11,10][i]);if(scene==='pilot'){g.phase='pilot';g.pilotQueue=['small','large']}}
 if(scene==='finish'){g.roll=2;g.market.nutmeg=20;g.boats.forEach(b=>b.pos=13);g.pirates=[]}
 if(scene==='auction')g=createGame(r.players);
 g.log=[`【开发试航】已载入${{voyage:'航行',pirates:'海盗劫掠',pilot:'领航',finish:'终局',auction:'标准开局'}[scene]}场景；预置状态仅用于调试，后续按原版规则结算。`];
 r.game=g;r.interlude=null;r.motion=null;r.pendingRoll=null;r.debugSettings={paused:true,autoHuman:false,delay:1000,dice:null};r.botError=null;
}
export function gameAction(r,id,a,now=Date.now(),rng=randomInt){
 must(!r.motion,'骰子和船只仍在移动，请稍候');
 if(a.type==='roll'){
  let i=0;const preset=r.debug?r.debugSettings?.dice:null;
  const values=preset?r.game.boats.filter(b=>!b.status).map(b=>preset[r.game.boats.indexOf(b)]):null;
  const result=act(r.game,id,a,values?()=>values[i++]-1:rng);
  r.motion={id:randomUUID(),startAt:now+ROLL_TIMING.lead,revealAt:now+ROLL_TIMING.lead+ROLL_TIMING.spin,endsAt:now+ROLL_TIMING.lead+ROLL_TIMING.spin+ROLL_TIMING.travel+ROLL_TIMING.hold,travelEndsAt:now+ROLL_TIMING.lead+ROLL_TIMING.spin+ROLL_TIMING.travel,round:r.game.round,roll:r.game.roll+1,from:r.game.boats.map(b=>({good:b.good,pos:b.pos})),dice:null};
  r.pendingRoll=result;
  if(r.debugSettings)r.debugSettings.dice=null;
 }else {r.game=act(r.game,id,a,rng);r.interlude={id:randomUUID(),endsAt:now+(r.game.summary?12000:1400),message:r.game.log.at(-1)||'操作已完成',type:a.type,spot:a.spot||null}}
 r.botError=null;
}
export function debugAction(r,id,a,now=Date.now()){
 must(r.debug&&id===r.host&&r.players.every(p=>p.bot||p.id===id),'调试控制仅限试航房间的房主');
 const d=r.debugSettings;
 if(a.type==='debug-pause'){d.paused=!d.paused;return}
 if(a.type==='debug-auto'){d.autoHuman=!d.autoHuman;d.paused=false;return}
 must(!r.motion,'动画播放期间不能更改场景或推进');
 if(a.type==='debug-scene'){debugScene(r,a.scene);return}
 if(a.type==='debug-step'){must(r.game.phase!=='finished','已结束，可重置场景');gameAction(r,r.game.turn,botAction(view(r.game,r.game.turn),r.game.turn),now);return}
 if(a.type==='debug-dice'){must(Array.isArray(a.dice)&&a.dice.length===3&&a.dice.every(n=>Number.isInteger(n)&&n>=1&&n<=6),'请提供三个 1–6 的骰点');d.dice=a.dice;return}
 if(a.type==='debug-speed'){must([300,1000,2000].includes(a.delay),'不支持的演示速度');d.delay=a.delay;return}
 throw new Error('未知调试操作');
}
// A durable pending result is committed once, even after process restart. Never re-roll.
export function tickRoom(r,now=Date.now(),hasViewers=true){
 if(r.motion){
  if(r.pendingRoll&&now>=r.motion.revealAt){r.game=r.pendingRoll;r.pendingRoll=null;r.motion.dice=r.game.dice;if(r.game.summary)r.interlude={id:randomUUID(),endsAt:r.motion.endsAt+12000,message:'本航次收益已结算',type:'settlement'};return true}
  if(!r.pendingRoll&&now>=r.motion.endsAt){r.motion=null;return true}
  return false;
 }
 if(r.interlude&&now<r.interlude.endsAt)return false;
 if(!r.game||r.game.phase==='finished'||!hasViewers||r.botError)return false;
 if(r.debug&&r.debugSettings.paused)return false;
 const bot=r.players.find(p=>p.id===r.game.turn);
 if(!bot?.bot&&!(r.debug&&r.debugSettings.autoHuman))return false;
 const delay=r.debug?r.debugSettings.delay:1100;
 if(now-r.updated<delay)return false;
 try{gameAction(r,r.game.turn,botAction(view(r.game,r.game.turn),r.game.turn),now)}catch(e){r.botError=e.message;if(r.debug)r.debugSettings.paused=true}
 return true;
}
