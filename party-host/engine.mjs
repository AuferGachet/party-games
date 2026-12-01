import {recommendedWolfRoles,validateWolfRoles,validateWolfVictory} from './wolf-config.mjs';
import {setupAvalon,applyAvalon,avalonView} from './avalon.mjs';
import {MEANINGS} from './meanings.mjs';
import {randomInt} from 'node:crypto';
export const MODES={avalon:{name:'阿瓦隆',min:5,max:10,description:'同赴任务，谁在暗中背叛？'},meaning:{name:'真假释义',min:4,max:12,description:'一个人知道，其他人演得像。'},word:{name:'谁是卧底',min:4,max:12,description:'一句描述，藏住你的秘密。'},wolf:{name:'狼人杀',min:6,max:12,description:'天黑请闭眼，真相等天亮。'},action:{name:'动作卧底',min:4,max:12,description:'把秘密动作，藏进闲聊里。'}};
const pairs=[['咖啡','奶茶'],['火锅','烧烤'],['海豚','鲸鱼'],['牙膏','洗面奶'],['摩天轮','旋转木马'],['沙发','躺椅'],['饺子','馄饨'],['雨衣','雨伞'],['蛋糕','面包'],['电影院','剧院'],['电梯','扶梯'],['围巾','领带'],['地图','指南针'],['闹钟','秒表'],['冰箱','空调'],['耳机','音箱'],['草莓','樱桃'],['酒店','民宿'],['地铁','高铁'],['篮球','排球'],['粽子','饭团'],['月亮','太阳'],['书店','图书馆'],['相声','脱口秀']];
const actions=[['说话前轻轻碰一下自己的下巴','说话前轻轻碰一下自己的耳朵'],['发言时自然地把双手交叠一次','发言时自然地把双手摊开一次'],['发言时自然地摸一下自己的头发','发言时自然地摸一下自己的衣领'],['听别人说话时偶尔轻轻点头','听别人说话时偶尔轻轻歪头'],['每次发言时轻轻碰一下自己的手腕','每次发言时轻轻碰一下自己的肩膀'],['每次发言时自然地伸出一根手指','每次发言时自然地伸出两根手指']];
export function must(ok,msg){if(!ok)throw Error(msg)}
const pick=n=>randomInt(n);
const shuffle=(a,rng)=>{a=[...a];for(let i=a.length-1;i>0;i--){const j=rng(i+1);[a[i],a[j]]=[a[j],a[i]]}return a};
export function startGame(players,mode,settings={},rng=pick){
 must(MODES[mode],'请选择游戏');must(players.length>=MODES[mode].min&&players.length<=MODES[mode].max,`${MODES[mode].name}需要 ${MODES[mode].min}–${MODES[mode].max} 人`);
 const topic=settings.topic;

 const seats=shuffle(players.map(p=>p.id),rng),under=Math.min(2,players.length>=8?2:1),wolves=players.length>=9?3:2;
 const g={moderator:settings.moderator||null,topicTitle:topic?.title||null,instructions:topic?.instructions||'',mode,phase:'reveal',round:1,players:players.map(p=>({id:p.id,name:p.name,alive:true,seen:false})),secrets:{},votes:{},runoff:[],tied:false,events:[],voteHistory:[],lastResult:null,winner:null,duration:Math.max(60,Math.min(600,Number(settings.duration)||180)),remaining:null,paused:false,deadline:null};
 if(mode==='avalon'){setupAvalon(g,seats,rng,settings);return g;}
 if(mode==='meaning'){
 const question=topic?{word:topic.word,meaning:topic.meaning,source:null}:MEANINGS[rng(MEANINGS.length)];g.word=question.word;g.meaning=question.meaning;g.source=question.source;g.explainers=shuffle(seats.slice(0,Math.ceil(players.length/2)),rng);g.guessers=seats.slice(Math.ceil(players.length/2));g.truth=g.explainers[rng(g.explainers.length)];g.speakerIndex=0;
 seats.forEach(id=>g.secrets[id]={role:id===g.truth?'truth':g.explainers.includes(id)?'bluffer':'guesser',clue:g.word,...(id===g.truth?{meaning:g.meaning}:{})});
 }else if(mode==='wolf'){
  g.wolfRoles=validateWolfRoles(settings.wolfRoles||topic?.roles||recommendedWolfRoles(players.length));
  must(Object.values(g.wolfRoles).reduce((a,b)=>a+b,0)===players.length,'玩家人数与角色配置不一致（主持人不占玩家名额）');
  g.wolfVictory=validateWolfVictory(settings.wolfVictory||'city',g.wolfRoles);
  const deck=Object.entries(g.wolfRoles).flatMap(([role,n])=>Array(n).fill(role));
  seats.forEach((id,i)=>g.secrets[id]={role:deck[i]});g.potions={heal:true,poison:true};g.night={};g.inspections={};g.sheriffEnabled=settings.sheriff===true;g.sheriff=null;g.sheriffElection=null;g.speechOrder=[];
 }else{const pair=topic?[topic.common,topic.odd]:(mode==='word'?pairs:actions)[rng((mode==='word'?pairs:actions).length)];g.pair=pair;seats.forEach((id,i)=>g.secrets[id]={role:i<under?'undercover':'civilian',clue:pair[i<under?1:0]});}
 return g;
}
const alive=g=>g.players.filter(p=>p.alive);
const role=(g,id)=>g.secrets[id].role;
const voters=g=>g.mode==='meaning'?g.guessers:alive(g).filter(p=>!g.runoff.includes(p.id)).map(p=>p.id);
function finish(g){const a=alive(g),evil=a.filter(p=>['wolf','undercover'].includes(role(g,p.id))).length,good=a.length-evil;if(!evil)g.winner='好人阵营';else if(g.mode==='wolf'?(g.wolfVictory==='city'?good===0:g.wolfVictory==='edge'?(!a.some(p=>role(g,p.id)==='villager')||!a.some(p=>['seer','witch','hunter'].includes(role(g,p.id)))):evil>=good):a.length<=3||evil>=good)g.winner=g.mode==='wolf'?'狼人阵营':'卧底阵营';if(g.winner){g.phase='finished';g.deadline=null;g.paused=false;return true}return false}
function timed(g,phase,seconds=g.duration){g.phase=phase;g.deadline=Date.now()+seconds*1000;g.paused=false;g.remaining=null}
function discussion(g){timed(g,g.mode==='action'?'perform':'discuss');g.events.push(`第 ${g.round} 轮开始。`)}
function beginNight(g){g.phase='night';g.deadline=null;g.night={stage:'wolf',answers:{},victim:null,heal:false,poison:null,wolfConfirmed:[],wolfDecision:null};advanceNight(g)}
function nightActors(g){return alive(g).filter(p=>role(g,p.id)===g.night.stage).map(p=>p.id)}
function advanceNight(g){
 while(g.phase==='night'){
 const actors=nightActors(g);if(actors.some(id=>!Object.hasOwn(g.night.answers,id)))return;
 if(g.night.stage==='wolf'){const targets=actors.map(id=>g.night.answers[id]);if(new Set(targets).size>1||actors.some(id=>!(g.night.wolfConfirmed||[]).includes(id)))return;g.night.victim=targets[0]||null;if(actors.length)g.night.wolfDecision={target:g.night.victim,actors:[...actors]};g.night.stage='seer';}
 else if(g.night.stage==='seer')g.night.stage='witch';
 else{const deaths=new Set();if(g.night.victim&&!g.night.heal)deaths.add(g.night.victim);if(g.night.poison)deaths.add(g.night.poison);if(g.sheriffEnabled&&g.round===1){g.pendingDeaths=[...deaths];g.phase='sheriff_signup';g.sheriffElection={candidates:[],voters:[],votes:{},round:1,records:[]};}else revealNight(g,[...deaths]);return}
 g.night.answers={};
 }
}
function voteResult(g){const count={};Object.entries(g.votes).filter(([,target])=>target).forEach(([voter,target])=>count[target]=(count[target]||0)+(g.sheriffEnabled&&g.sheriff===voter?1.5:1));const max=Math.max(0,...Object.values(count));const tied=Object.keys(count).filter(id=>count[id]===max);g.lastResult={kind:'vote',votes:{...g.votes},counts:count,dead:[]};(g.voteHistory||=[]).push({round:g.round,ballot:g.runoff.length?'runoff':'first',votes:{...g.votes},counts:{...count},tied:tied.length>1?[...tied]:[]});if(g.mode==='meaning'){g.lastResult.kind='guess';if(tied.length!==1){g.runoff=tied.length?tied:g.explainers;g.votes={};timed(g,'defend',60);return}g.lastResult.picked=tied[0];g.winner=tied[0]===g.truth?'猜词阵营':'迷惑者';g.phase='finished';g.deadline=null;return}if(tied.length>1&&!g.tied){g.tied=true;g.runoff=tied;g.votes={};timed(g,'defend',60);return}if(tied.length===1){g.players.find(p=>p.id===tied[0]).alive=false;g.lastResult.dead=tied;g.events.push(`${g.players.find(p=>p.id===tied[0]).name} 被投票出局。`)}else g.events.push('本轮未产生唯一最高票，无人出局。');g.phase='result';g.deadline=null;resolveDeaths(g,'result')}

function resolveDeaths(g,resume){
 const hunter=g.mode==='wolf'&&!g.hunterUsed&&g.lastResult.dead.find(id=>role(g,id)==='hunter'&&(resume!=='dawn'||g.night.poison!==id));
 if(hunter){g.hunterTurn={id:hunter,resume};g.phase='hunter';g.events.push(`${g.players.find(p=>p.id===hunter).name} 是猎人，请选择开枪或放弃。`);return}
 if(!finish(g))checkBadge(g,resume);
}
function checkBadge(g,resume){if(g.sheriffEnabled&&g.sheriff&&!g.players.find(p=>p.id===g.sheriff)?.alive){g.badgeResume=resume;g.phase='sheriff_transfer';}}
function revealNight(g,deaths){for(const p of g.players)if(deaths.includes(p.id))p.alive=false;delete g.pendingDeaths;g.lastResult={kind:'night',dead:deaths};g.phase='dawn';g.events.push(`第 ${g.round} 夜结束：${deaths.length?g.players.filter(p=>deaths.includes(p.id)).map(p=>p.name).join('、')+' 出局':'平安夜'}。`);resolveDeaths(g,'dawn');}
function electSheriff(g,id){g.sheriff=id;g.events.push(id?`${g.players.find(p=>p.id===id).name} 当选警长。`:'本局未选出警长，不再补选。');revealNight(g,g.pendingDeaths||[]);}
function sheriffVoteResult(g){const e=g.sheriffElection,counts={};Object.values(e.votes).filter(Boolean).forEach(id=>counts[id]=(counts[id]||0)+1);e.records.push({round:e.round,votes:{...e.votes},counts});const max=Math.max(0,...Object.values(counts)),top=Object.keys(counts).filter(id=>counts[id]===max);if(top.length===1)return electSheriff(g,top[0]);if(top.length>1&&e.round===1){e.candidates=top;e.round=2;e.votes={};g.phase='sheriff_speech';return}electSheriff(g,null);}
function beginSheriffVote(g){const e=g.sheriffElection;if(!e.candidates.length)return electSheriff(g,null);if(e.candidates.length===1)return electSheriff(g,e.candidates[0]);if(e.round===1)e.voters=g.players.filter(p=>!e.candidates.includes(p.id)).map(p=>p.id);if(!e.voters.length)return electSheriff(g,null);e.votes={};g.phase='sheriff_vote';}

export function apply(g,id,action,isHost=false){
 if(g.mode==='avalon')return applyAvalon(g,id,action,isHost);
 const p=g.players.find(p=>p.id===id);must(p||g.moderator===id,'不在此局中');must(action&&typeof action.type==='string','无效操作');
 if(action.type==='seen'){must(p&&g.phase==='reveal','主持人无需确认玩家身份');p.seen=true;return}
 if(action.type==='pause'){must(isHost&&g.deadline,'当前没有可暂停的计时');g.remaining=Math.max(0,g.deadline-Date.now());g.deadline=null;g.paused=true;return}
 if(action.type==='resume'){must(isHost&&g.paused,'当前没有暂停');g.deadline=Date.now()+g.remaining;g.paused=false;g.remaining=null;return}
 if(action.type==='extend'){must(isHost&&(g.deadline||g.paused),'当前没有计时');if(g.paused)g.remaining+=60000;else g.deadline+=60000;return}
 must(!g.paused,'主持流程已暂停');
 if(action.type==='next'){
 must(isHost,'只有房主可以推进环节');
 if(g.phase==='sheriff_signup'){if(g.sheriffElection.candidates.length>1)g.phase='sheriff_speech';else beginSheriffVote(g);return}
 if(g.phase==='sheriff_speech'){beginSheriffVote(g);return}
 if(g.phase==='reveal'){must(g.players.every(p=>p.seen),'等待所有人确认身份');if(g.mode==='wolf')beginNight(g);else if(g.mode==='meaning')timed(g,'explain',90);else discussion(g);return}
 if(g.phase==='explain'){g.speakerIndex++;if(g.speakerIndex<g.explainers.length)timed(g,'explain',90);else discussion(g);return}
 if(['discuss','perform','defend'].includes(g.phase)){g.phase='vote';g.deadline=null;g.votes={};if(!voters(g).length)voteResult(g);return}
 if(g.phase==='dawn'){if(g.sheriffEnabled&&g.sheriff){g.phase='sheriff_order';g.speechOrder=[];}else discussion(g);return}
 if(g.phase==='result'){g.round++;g.tied=false;g.runoff=[];g.votes={};if(g.mode==='wolf')beginNight(g);else discussion(g);return}
 must(false,'请等待玩家完成当前行动');
 }
 if(action.type==='hunter-shot'){
 must(g.phase==='hunter'&&g.hunterTurn?.id===id&&!g.hunterUsed,'只有当前出局猎人可以开枪');
 const target=action.target||null;must(!target||alive(g).some(p=>p.id===target),'请选择存活玩家');
 const resume=g.hunterTurn.resume;g.hunterUsed=true;delete g.hunterTurn;
 if(target){g.players.find(p=>p.id===target).alive=false;g.lastResult.dead.push(target);g.events.push(`${p.name} 开枪带走 ${g.players.find(p=>p.id===target).name}。`)}else g.events.push(`${p.name} 放弃开枪。`);
 g.phase=resume;if(!finish(g))checkBadge(g,resume);return;
 }
 if(action.type==='sheriff-badge'){must(g.phase==='sheriff_transfer'&&g.sheriff===id,'只有出局警长能处理警徽');const target=action.target||null;must(!target||alive(g).some(p=>p.id===target),'请选择存活玩家');g.sheriff=target;g.events.push(target?`${p.name} 将警徽移交给 ${g.players.find(p=>p.id===target).name}。`:`${p.name} 撕毁警徽。`);g.phase=g.badgeResume;delete g.badgeResume;return;}
 must(p?.alive,'主持人不参与行动；出局玩家只可观战');
 if(action.type==='sheriff-signup'){must(g.phase==='sheriff_signup'||g.phase==='sheriff_speech','现在不能上警或退选');const e=g.sheriffElection;if(action.join){must(g.phase==='sheriff_signup','报名已结束');if(!e.candidates.includes(id))e.candidates.push(id);}else e.candidates=e.candidates.filter(x=>x!==id);return;}
 if(action.type==='sheriff-vote'){must(g.phase==='sheriff_vote','现在不是警长投票');const e=g.sheriffElection;must(e.voters.includes(id),'只有本轮警下玩家可以投票');must(!Object.hasOwn(e.votes,id),'已经投票');const target=action.target||null;must(!target||e.candidates.includes(target),'请选择候选人');e.votes[id]=target;if(e.voters.every(id=>Object.hasOwn(e.votes,id)))sheriffVoteResult(g);return;}
 if(action.type==='sheriff-order'){must(g.phase==='sheriff_order'&&id===g.sheriff,'只有警长可以决定发言顺序');must(['clockwise','counterclockwise'].includes(action.direction),'请选择方向');const index=g.players.findIndex(p=>p.id===id),step=action.direction==='clockwise'?1:-1;g.speechOrder=Array.from({length:g.players.length},(_,i)=>g.players[(index+step*(i+1)+g.players.length*2)%g.players.length]).filter(p=>p.alive).map(p=>p.id);discussion(g);return;}

 if(action.type==='vote'){
 must(g.phase==='vote','现在不是投票环节');must(!Object.hasOwn(g.votes,id),'你已经投过票');const target=action.target||null;
 if(g.mode==='meaning'){must(g.guessers.includes(id),'只有猜词组能投票');must(target&&g.explainers.includes(target),'请选择一名解释者');must(!g.runoff.length||g.runoff.includes(target),'请从平票候选人中选择');g.votes[id]=target;if(g.guessers.every(id=>Object.hasOwn(g.votes,id)))voteResult(g);return}
 must(voters(g).includes(id),'平票候选人不参与复投');
 must(target===null||alive(g).some(p=>p.id===target&&p.id!==id),'不能投给自己或已出局玩家');must(!target||!g.runoff.length||g.runoff.includes(target),'只能投给平票候选人');g.votes[id]=target;if(voters(g).every(id=>Object.hasOwn(g.votes,id)))voteResult(g);return;
 }
 if(action.type==='wolf-confirm'||action.type==='wolf-unconfirm'){
 must(g.mode==='wolf'&&g.phase==='night'&&g.night.stage==='wolf'&&role(g,id)==='wolf','现在不能确认狼人目标');
 const actors=nightActors(g),target=g.night.answers[id];
 must(actors.every(actor=>Object.hasOwn(g.night.answers,actor))&&actors.every(actor=>g.night.answers[actor]===target),'请先统一所有狼人的提议');
 must(Object.hasOwn(action,'target')&&action.target===target,'目标已更新，请查看后重新确认');
 const confirmed=g.night.wolfConfirmed||=[];
 if(action.type==='wolf-unconfirm')g.night.wolfConfirmed=confirmed.filter(actor=>actor!==id);
 else if(!confirmed.includes(id))confirmed.push(id);
 advanceNight(g);return;
 }
 if(action.type==='night'){
 must(g.mode==='wolf'&&g.phase==='night','现在不是夜晚');must(role(g,id)===g.night.stage,'请等待你的角色行动');must(role(g,id)==='wolf'||!Object.hasOwn(g.night.answers,id),'已提交夜晚行动');const target=action.target||null;
 must(voters(g).includes(id),'平票候选人不参与复投');
 must(target===null||alive(g).some(p=>p.id===target),'请选择存活玩家');
 if(role(g,id)==='wolf'){if(!Object.hasOwn(g.night.answers,id)||g.night.answers[id]!==target)g.night.wolfConfirmed=[];g.night.answers[id]=target;}
 if(role(g,id)==='seer'){must(target&&target!==id,'请选择其他存活玩家');(g.inspections[id]||=[]).push({round:g.round,target,wolf:role(g,target)==='wolf'});g.night.answers[id]=target;}
 if(role(g,id)==='witch'){
  must(['skip','heal','poison'].includes(action.choice),'请选择用药方式');
  if(action.choice==='heal'){must(g.potions.heal&&g.night.victim,'没有可救的目标或解药已用完');must(g.round===1||g.night.victim!==id,'只有首夜可以自救');g.night.heal=true;g.potions.heal=false;}
  if(action.choice==='poison'){must(g.potions.poison&&target&&target!==id,'毒药不可用或目标无效');g.night.poison=target;g.potions.poison=false;}
  g.night.answers[id]=action.choice;
 }
 advanceNight(g);return;
 }
 must(false,'当前不支持这项操作');
}
export function view(g,id){
 if(!g)return null;if(g.mode==='avalon')return avalonView(g,id);const isModerator=g.moderator===id,me=g.players.find(p=>p.id===id),secret=g.secrets[id];must(me||isModerator,'不在本局中');const out={isModerator,moderator:g.moderator,topicTitle:isModerator?g.topicTitle:null,instructions:g.instructions,mode:g.mode,phase:g.phase,round:g.round,players:g.players,events:g.events.slice(-20),winner:g.winner,deadline:g.deadline,paused:g.paused,remaining:g.remaining,duration:g.duration,lastResult:g.lastResult,voteHistory:g.voteHistory||[],eligibleVoters:voters(g),runoff:g.runoff,submitted:Object.keys(g.votes),myVote:Object.hasOwn(g.votes,id)?g.votes[id]:undefined};
 if(g.mode==='wolf'){out.wolfRoles=g.wolfRoles;out.wolfVictory=g.wolfVictory||'legacy';if(g.phase==='hunter')out.hunterTurn={id:g.hunterTurn.id};out.sheriffEnabled=!!g.sheriffEnabled;out.sheriff=g.sheriff||null;out.speechOrder=g.speechOrder||[];const e=g.sheriffElection;if(e)out.sheriffElection={candidates:e.candidates,voters:e.voters,round:e.round,records:e.records,submitted:Object.keys(e.votes),myVote:e.votes[id]};}
 if(g.mode==='meaning'){out.word=g.word;out.explainers=g.explainers;out.guessers=g.guessers;out.speaker=g.phase==='explain'?g.explainers[g.speakerIndex]:null;if(g.phase==='finished'||isModerator)out.answer={meaning:g.meaning,truth:g.truth,source:g.source};}
 if(isModerator){out.allCards=g.players.map(p=>({...p,...g.secrets[p.id]}));out.card=null;if(g.mode==='wolf'){out.nightStage=g.night?.stage;out.nightDetails=g.phase==='night'?structuredClone(g.night):null;out.potions=g.potions;}return out;}
 // In clue games nobody is told their faction before the reveal.
 out.card=g.mode==='meaning'?{...secret}:g.mode==='wolf'?{role:secret.role}: {clue:secret.clue};
 if(g.mode==='wolf'){
  out.inspections=g.inspections[id]||[];
  if(secret.role==='wolf')out.teammates=g.players.filter(p=>role(g,p.id)==='wolf').map(p=>({id:p.id,name:p.name}));
  if(g.phase==='night'){
   out.nightStage=g.night.stage;
   if(me.alive&&secret.role==='wolf'&&g.night.stage==='wolf')out.wolfChoices=nightActors(g).map(actor=>({id:actor,selected:Object.hasOwn(g.night.answers,actor),target:g.night.answers[actor]??null,confirmed:(g.night.wolfConfirmed||[]).includes(actor)}));
   if(me.alive&&secret.role==='wolf'&&g.night.stage!=='wolf')out.wolfDecision=g.night.wolfDecision?structuredClone(g.night.wolfDecision):{target:g.night.victim??null,actors:alive(g).filter(p=>role(g,p.id)==='wolf').map(p=>p.id)};
   out.canAct=me.alive&&secret.role===g.night.stage&&(secret.role==='wolf'||!Object.hasOwn(g.night.answers,id));
   if(out.canAct&&secret.role==='witch')out.witch={...g.potions,victim:g.potions.heal?g.night.victim:null,canHeal:g.potions.heal&&!!g.night.victim&&(g.round===1||g.night.victim!==id)};
  }
 }
 if(g.phase==='finished')out.reveal=g.players.map(p=>({...p,...g.secrets[p.id]}));
 return out;
}
