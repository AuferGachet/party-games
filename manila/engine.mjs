import {randomInt, randomUUID} from 'node:crypto';
export const GOODS = {
  nutmeg:{name:'肉豆蔻',color:'#c48c58',reward:24,costs:[2,3,4]},
  silk:{name:'丝绸',color:'#a792d4',reward:30,costs:[3,4,5]},
  ginseng:{name:'人参',color:'#df916c',reward:18,costs:[1,2,3]},
  jade:{name:'翡翠',color:'#65b8a0',reward:36,costs:[3,4,5,5]},
};
export const TRACK=[0,5,10,20,30];
export const SPOTS={port0:{name:'港口 A',cost:4,reward:6},port1:{name:'港口 B',cost:3,reward:8},port2:{name:'港口 C',cost:2,reward:15},yard0:{name:'修船厂 A',cost:4,reward:6},yard1:{name:'修船厂 B',cost:3,reward:8},yard2:{name:'修船厂 C',cost:2,reward:15},pirate:{name:'海盗',cost:5},small:{name:'小领航员',cost:2},large:{name:'大领航员',cost:5},insurance:{name:'保险代理',cost:0}};
const must=(c,m)=>{if(!c)throw new Error(m)};
const log=(g,t)=>{g.log.push(t);g.log=g.log.slice(-100)};
const player=(g,id)=>g.players.find(p=>p.id===id);
const available=p=>p.shares.filter(s=>!s.mortgaged);
const credit=p=>p.cash+available(p).length*12;
const integer=(v,min,max)=>Number.isInteger(v)&&v>=min&&v<=max;
function pay(p,n){must(p.cash>=n,'现金不足，请先抵押股份');p.cash-=n;}
function loan(p,idx){const s=p.shares[idx];must(s&&!s.mortgaged,'这张股份不可抵押');s.mortgaged=true;p.cash+=12;}
export function createGame(names,rng=randomInt){
 must(names.length>=3&&names.length<=5,'需要 3–5 位玩家');
 const deck=Object.keys(GOODS).flatMap(k=>[k,k,k]);
 for(let i=deck.length-1;i>0;i--){const j=rng(i+1);[deck[i],deck[j]]=[deck[j],deck[i]];}
 const g={version:0,phase:'auction',round:0,players:names.map(n=>({id:n.id??randomUUID(),name:n.name,cash:30,shares:[deck.pop(),deck.pop()].map(good=>({good,mortgaged:false}))})),market:Object.fromEntries(Object.keys(GOODS).map(k=>[k,0])),supply:{},master:0,log:[]};
 for(const k of Object.keys(GOODS))g.supply[k]=5-g.players.flatMap(p=>p.shares).filter(s=>s.good===k).length;
 newVoyage(g);return g;
}
function newVoyage(g){g.placementMode='before-sailing';g.round++;g.phase='auction';g.auction={bid:0,leader:null,passed:[]};g.turn=g.players[g.master].id;g.boats=[];g.spots={};g.pirates=[];g.roll=0;g.placement=0;g.dice=[];g.summary=null;g.players.forEach(p=>{p.workers=g.players.length===3?4:3;p.stopped=false});log(g,`第 ${g.round} 次航行开始，竞拍港务长。`);}
function finishAuction(g){const idx=g.auction.leader===null?g.master:g.players.findIndex(p=>p.id===g.auction.leader);g.master=idx;const p=g.players[idx];pay(p,g.auction.bid);g.turn=p.id;g.phase='share';log(g,`${p.name} 以 ${g.auction.bid} 比索担任港务长。`);}
function order(g){return g.players.map((_,i)=>g.players[(g.master+i)%g.players.length].id)}
function startPlacement(g){g.phase='place';g.placement++;g.queue=order(g).filter(id=>{const p=player(g,id);return !p.stopped&&p.workers>0});advancePlacement(g);}
function advancePlacement(g){if(g.queue.length){g.turn=g.queue[0];return}if(g.placementMode==='before-sailing'?g.players.some(p=>!p.stopped&&p.workers>0):(g.players.length===3&&g.placement===1)){startPlacement(g);return}if(g.roll===2){g.pilotQueue=['small','large'].filter(s=>g.spots[s]);if(g.pilotQueue.length){g.phase='pilot';g.turn=g.spots[g.pilotQueue[0]];return}}g.phase='roll';g.turn=g.players[g.master].id;}
export function placementOptions(g,p){
 const out=[];
 for(const b of g.boats)if(!b.status&&b.crew.length<GOODS[b.good].costs.length)out.push({key:`boat:${b.good}`,name:`登船 · ${GOODS[b.good].name}`,cost:GOODS[b.good].costs[b.crew.length]});
 for(const [key,s] of Object.entries(SPOTS))if(key==='pirate'?g.pirates.length<2:!g.spots[key])out.push({key,...s});
 const min=Math.min(...out.filter(s=>s.key!=='insurance').map(s=>s.cost));
 const blind=available(p).length===0&&p.cash<min;
 return out.filter(o=>!(blind&&o.key==='insurance')).map(o=>({...o,cost:blind?p.cash:o.cost,blind,affordable:blind||p.cash>=o.cost}));
}
function continueVoyage(g){if(g.placementMode!=='before-sailing'){startPlacement(g);return}if(g.roll===2){g.pilotQueue=['small','large'].filter(s=>g.spots[s]);if(g.pilotQueue.length){g.phase='pilot';g.turn=g.spots[g.pilotQueue[0]];return}}g.phase='roll';g.turn=g.players[g.master].id}
function afterRoll(g){
 const at13=g.boats.filter(b=>!b.status&&b.pos===13);
 if(g.roll===2&&at13.some(b=>b.crew.length<GOODS[b.good].costs.length)&&g.pirates.length){g.phase='board';g.boardQueue=g.pirates.map(x=>x.id);g.turn=g.pirates[0].player;return}
 if(g.roll===3){if(at13.length&&g.pirates.length){g.phase='plunder';g.plunderQueue=at13.map(b=>b.good);g.turn=g.pirates[0].player;return}for(const b of g.boats)if(!b.status)b.status=b.pos===13?'port':'yard';settle(g);return}
 continueVoyage(g);
}
function settle(g){
 const before=Object.fromEntries(g.players.map(p=>[p.id,p.cash]));
 const details=Object.fromEntries(g.players.map(p=>[p.id,{income:0,loan:0,insurance:0}]));
 const award=(id,n)=>{if(id){player(g,id).cash+=n;details[id].income+=n}};
 for(const b of g.boats){if(b.plundered){for(const pirate of g.pirates)award(pirate.player,GOODS[b.good].reward/g.pirates.length)}else if(b.status==='port'&&b.crew.length){for(const id of b.crew)award(id,GOODS[b.good].reward/b.crew.length)}}
 const ports=g.boats.filter(b=>b.status==='port').length;const yards=3-ports;
 for(let i=0;i<ports;i++)award(g.spots[`port${i}`],SPOTS[`port${i}`].reward);
 // The insurer receives all other voyage income before paying, including own shipyard awards (netted below).
 let liability=0;
 for(let i=0;i<yards;i++){const id=g.spots[`yard${i}`],n=SPOTS[`yard${i}`].reward;if(id!==g.spots.insurance){liability+=n;award(id,n)}}
 if(g.spots.insurance){const p=player(g,g.spots.insurance);while(p.cash<liability&&available(p).length){loan(p,p.shares.findIndex(s=>!s.mortgaged));details[p.id].loan+=12}details[p.id].insurance=Math.min(p.cash,liability);p.cash=Math.max(0,p.cash-liability)}
 for(const b of g.boats)if(b.status==='port'){const v=g.market[b.good];g.market[b.good]=TRACK[Math.min(TRACK.indexOf(v)+1,TRACK.length-1)]}
 g.summary=g.players.map(p=>({id:p.id,name:p.name,change:p.cash-before[p.id],...details[p.id]}));
 g.lastSettlement={round:g.round,players:structuredClone(g.summary),ports,yards};
 g.settlementHistory??=[];g.settlementHistory.push(structuredClone(g.lastSettlement));
 g.phase=Object.values(g.market).includes(30)?'finished':'settlement';g.turn=g.players[g.master].id;
 log(g,`航行结算：${ports} 艘入港，${yards} 艘送修。`);
 if(g.phase==='finished'){g.scores=g.players.map(p=>({id:p.id,name:p.name,cash:p.cash,shares:p.shares.reduce((sum,s)=>sum+g.market[s.good],0),debt:p.shares.filter(s=>s.mortgaged).length*15})).map(p=>({...p,total:p.cash+p.shares-p.debt})).sort((a,b)=>b.total-a.total);log(g,'货价达到 30，比拼总资产，游戏结束。');}
}
export function act(original,id,a,rng=randomInt){
 const g=structuredClone(original),p=player(g,id);must(p,'玩家不存在');must(a&&typeof a.type==='string','无效操作');must(g.phase!=='finished','游戏已经结束');
 if(a.type==='mortgage'||a.type==='redeem'){
  must(integer(a.index,0,p.shares.length-1),'股份不存在');
  // Do not let an auction leader remove the collateral that secures their outstanding bid.
  if(a.type==='mortgage'){loan(p,a.index);log(g,`${p.name} 抵押一张股份，获得 12 比索。`)}else{must(p.shares[a.index].mortgaged,'股份没有抵押');pay(p,15);p.shares[a.index].mortgaged=false;must(g.phase!=='auction'||g.auction.leader!==id||p.cash>=g.auction.bid,'赎回后无法支付当前竞价');log(g,`${p.name} 支付 15 比索赎回一张股份。`)}
 }else{
  must(g.turn===id,'还没轮到你');
  switch(g.phase){
   case 'auction':{
    must(['bid','pass'].includes(a.type),'请选择加价或退出竞拍');
    if(a.type==='pass'){must(g.auction.leader!==id,'最高出价者不能退出');g.auction.passed.push(id);log(g,`${p.name} 退出竞拍。`)}else{must(integer(a.amount,g.auction.bid+1,1000000),'出价必须高于当前价格');must(a.amount<=p.cash,'请先抵押股份取得所需现金');g.auction.bid=a.amount;g.auction.leader=id;log(g,`${p.name} 出价 ${a.amount} 比索。`)}
    const active=g.players.filter(x=>!g.auction.passed.includes(x.id));if(!active.length||(active.length===1&&g.auction.leader)){finishAuction(g);break}
    const i=g.players.findIndex(x=>x.id===id);for(let n=1;n<=g.players.length;n++){const next=g.players[(i+n)%g.players.length];if(!g.auction.passed.includes(next.id)&&next.id!==g.auction.leader){g.turn=next.id;break}}
    break;
   }
   case 'share':{
    must(['buy','skip'].includes(a.type),'请选择购买股份或跳过');
    if(a.type==='buy'){must(Object.hasOwn(GOODS,a.good)&&g.supply[a.good]>0,'股份已售罄');pay(p,Math.max(5,g.market[a.good]));p.shares.push({good:a.good,mortgaged:false});g.supply[a.good]--;log(g,`${p.name} 购买一张${GOODS[a.good].name}股份。`)}g.phase='setup';break;
   }
   case 'setup':{
    must(a.type==='sail'&&Array.isArray(a.boats)&&a.boats.length===3,'请选择三种货物');must(new Set(a.boats.map(b=>b.good)).size===3,'货物不可重复');must(a.boats.every(b=>Object.hasOwn(GOODS,b.good)&&integer(b.pos,0,5)),'起点须在 0–5 之间');must(a.boats.reduce((n,b)=>n+b.pos,0)===9,'三个起点之和必须是 9');
    g.boats=a.boats.map(b=>({good:b.good,pos:b.pos,crew:[],status:null}));log(g,'三艘货船装载完成，开始派遣同伙。');startPlacement(g);break;
   }
   case 'place':{
    must(['place','pass'].includes(a.type),'请选择派遣位置');
    if(a.type==='pass'){p.stopped=true;log(g,`${p.name} 放弃本航次剩余派遣。`)}else{const o=placementOptions(g,p).find(o=>o.key===a.spot);must(o&&o.affordable,'该位置不可用或现金不足');pay(p,o.cost);p.workers--;
     if(a.spot.startsWith('boat:'))g.boats.find(b=>b.good===a.spot.slice(5)).crew.push(id);else if(a.spot==='pirate')g.pirates.push({id:randomUUID(),player:id});else{g.spots[a.spot]=id;if(a.spot==='insurance')p.cash+=10}
     log(g,`${p.name} 派遣同伙至${o.name}${o.blind?'（穷困免费／余款派遣）':''}。`)}
    g.queue.shift();advancePlacement(g);break;
   }
   case 'roll':{
    must(a.type==='roll','请掷骰');g.roll++;g.dice=[];for(const b of g.boats)if(!b.status){const value=rng(6)+1;g.dice.push({good:b.good,value});b.pos=Math.min(14,b.pos+value);if(b.pos>13)b.status='port'}log(g,`第 ${g.roll} 次掷骰：${g.dice.map(d=>`${GOODS[d.good].name} ${d.value}`).join(' · ')||'所有船只已入港'}。`);afterRoll(g);break;
   }
   case 'board':{
    must(['board','skip'].includes(a.type),'请选择登船或留守');const pirateId=g.boardQueue.shift(),pirate=g.pirates.find(x=>x.id===pirateId);
    if(a.type==='board'){const b=g.boats.find(b=>b.good===a.good);must(b&&!b.status&&b.pos===13&&b.crew.length<GOODS[b.good].costs.length,'只能登上 13 格且有空位的船');b.crew.push(id);g.pirates=g.pirates.filter(x=>x.id!==pirateId);log(g,`${p.name} 的海盗登上${GOODS[b.good].name}船。`)}
    if(g.boardQueue.length){g.turn=g.pirates.find(x=>x.id===g.boardQueue[0]).player}else continueVoyage(g);break;
   }
   case 'pilot':{
    must(a.type==='pilot'&&Array.isArray(a.moves),'请选择领航移动');const kind=g.pilotQueue[0],limit=kind==='small'?1:2;
    must(new Set(a.moves.map(m=>m.good)).size===a.moves.length,'每艘船只可指定一次移动');must(a.moves.every(m=>integer(m.delta,-2,2)&&m.delta!==0)&&a.moves.reduce((n,m)=>n+Math.abs(m.delta),0)<=limit,'移动格数超出领航能力');
    for(const m of a.moves){const b=g.boats.find(b=>b.good===m.good);must(b&&!b.status&&b.pos+m.delta>=0,'不能移动已入港的船或退到 0 之前');b.pos+=m.delta;if(b.pos>13){b.pos=14;b.status='port'}}log(g,`${p.name} 完成${kind==='small'?'小':'大'}领航员行动。`);g.pilotQueue.shift();if(g.pilotQueue.length)g.turn=g.spots[g.pilotQueue[0]];else{g.phase='roll';g.turn=g.players[g.master].id}break;
   }
   case 'plunder':{
    must(a.type==='plunder'&&['port','yard'].includes(a.destination),'请选择赃船去向');const targetGood=g.plunderQueue.shift();const b=g.boats.find(b=>b.good===targetGood);b.plundered=true;b.crew=[];b.status=a.destination;log(g,`${p.name} 将劫掠的${GOODS[b.good].name}船送往${a.destination==='port'?'港口':'修船厂'}。`);if(!g.plunderQueue.length){for(const other of g.boats)if(!other.status)other.status='yard';settle(g)}break;
   }
   case 'settlement':must(a.type==='next','请开始下次航行');newVoyage(g);break;
   default:throw new Error('未知阶段');
  }
 }
 g.version++;return g;
}
export function view(g,id){const v=structuredClone(g);v.players=v.players.map(p=>{if(p.id!==id&&g.phase!=='finished'){p.shareCount=p.shares.length;p.debtCount=p.shares.filter(s=>s.mortgaged).length;delete p.shares;delete p.cash}return p});if(g.phase==='place'&&g.turn===id)v.options=placementOptions(g,player(g,id));return v;}
