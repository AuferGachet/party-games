import {GOODS,placementOptions} from './engine.mjs';
// Decisions use only the acting player's view, public board, and public prices.
export function botAction(g,id){
 const p=g.players.find(p=>p.id===id);
 const shares=good=>p.shares.filter(s=>s.good===good).length;
 const boats=g.boats||[];
 switch(g.phase){
 case 'auction':{const limit=Math.min(5+Math.max(...Object.keys(GOODS).map(shares))*2,Math.floor(p.cash/4));return g.auction.bid<limit?{type:'bid',amount:g.auction.bid+1}:{type:'pass'}}
 case 'share':{const good=Object.keys(GOODS).filter(k=>g.supply[k]>0&&Math.max(5,g.market[k])<=p.cash-10).sort((a,b)=>(shares(b)*4+g.market[b]/5)-(shares(a)*4+g.market[a]/5))[0];return good?{type:'buy',good}:{type:'skip'}}
 case 'setup':{const goods=Object.keys(GOODS).sort((a,b)=>shares(b)-shares(a)||GOODS[b].reward-GOODS[a].reward);return {type:'sail',boats:goods.slice(0,3).map((good,i)=>({good,pos:[4,3,2][i]}))}}
 case 'place':{
  const remaining=3-g.roll;
  const chance=b=>b.status==='port'?1:Math.max(.05,Math.min(.95,(b.pos+remaining*3.5-10)/7));
  const options=placementOptions(g,p).filter(o=>o.affordable).map(o=>{
   let value=-o.cost;
   if(o.key.startsWith('boat:')){const b=boats.find(b=>b.good===o.key.slice(5));value+=chance(b)*GOODS[b.good].reward/(b.crew.length+1)}
   else if(o.key==='insurance')value+=10-boats.reduce((s,b)=>s+6*(1-chance(b)),0);
   else if(o.key.startsWith('port'))value+=[6,8,15][Number(o.key.at(-1))]*Math.pow(boats.reduce((s,b)=>s+chance(b),0)/3,Number(o.key.at(-1))+1);
   else if(o.key.startsWith('yard'))value+=[6,8,15][Number(o.key.at(-1))]*Math.pow(boats.reduce((s,b)=>s+1-chance(b),0)/3,Number(o.key.at(-1))+1);
   else if(o.key==='pirate')value+=boats.filter(b=>!b.status&&b.pos>=6).length*3.5;
   else value+=boats.filter(b=>b.crew.includes(id)||shares(b.good)).length*(o.key==='small'?1.5:2);
   return {...o,value};
  }).sort((a,b)=>b.value-a.value);
  return options[0]?{type:'place',spot:options[0].key}:{type:'pass'};
 }
 case 'roll':return {type:'roll'};
 case 'board':{const b=boats.filter(b=>!b.status&&b.pos===13&&b.crew.length<GOODS[b.good].costs.length).sort((a,b)=>GOODS[b.good].reward/(b.crew.length+1)-GOODS[a.good].reward/(a.crew.length+1))[0];return b?{type:'board',good:b.good}:{type:'skip'}}
 case 'pilot':{const limit=g.pilotQueue[0]==='small'?1:2;const options=boats.filter(b=>!b.status).sort((a,b)=>(b.crew.filter(x=>x===id).length*8+shares(b.good)*3)-(a.crew.filter(x=>x===id).length*8+shares(a.good)*3));const b=options[0];return {type:'pilot',moves:b?[{good:b.good,delta:Math.min(limit,14-b.pos)}]:[]}}
 case 'plunder':{const b=boats.find(b=>b.good===g.plunderQueue[0]);const portWorkers=Object.keys(g.spots).some(k=>k.startsWith('port')&&g.spots[k]===id);return {type:'plunder',destination:shares(b.good)||portWorkers?'port':'yard'}}
 case 'settlement':return {type:'next'};
 default:throw new Error('当前阶段不需要机器人行动');
 }
}
