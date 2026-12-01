import {randomUUID} from 'node:crypto';
import {existsSync,readFileSync,writeFileSync,renameSync} from 'node:fs';
export function archives(file){
 const records=new Map(existsSync(file)?JSON.parse(readFileSync(file,'utf8')):[]);
 const save=()=>{writeFileSync(file+'.tmp',JSON.stringify([...records]),{mode:0o600});renameSync(file+'.tmp',file)};
 return {get:code=>records.get(code),values:()=>[...records.values()],has:code=>records.has(code),store(room,reason='host'){if(records.has(room.code))return records.get(room.code);const archived={...structuredClone(room),closedAt:Date.now(),closeReason:reason};records.set(room.code,archived);try{save()}catch(e){records.delete(room.code);throw e}return archived;}};
}
export function rememberFinishedGame(r){if(r.game?.phase!=='finished')return;r.game.historyId||=randomUUID();r.game.endedAt||=Date.now();r.completedGames||=[];if(!r.completedGames.some(g=>g.historyId===r.game.historyId))r.completedGames.push(structuredClone(r.game));}
function savedGames(r){const games=[...(r.completedGames||[])];if(r.game&&!games.some(g=>r.game.historyId&&g.historyId===r.game.historyId))games.push(r.game);return games}
export function historySummary(r){return {code:r.code,closedAt:r.closedAt||null,createdAt:r.createdAt||null,historyComplete:r.historyVersion===1,historyNote:r.historyNote||null,players:r.players.map(p=>p.name),games:savedGames(r).length}}
export function publicHistory(r){return {...historySummary(r),games:savedGames(r).map(g=>({id:g.historyId||null,startedAt:g.startedAt||null,endedAt:g.endedAt||null,mode:g.mode,round:g.round,winner:g.winner||null,finished:g.phase==='finished',players:g.players.map(p=>({id:p.id,name:p.name})),events:g.events||[],votes:g.voteHistory||[],lastResult:g.lastResult,sheriffVotes:g.sheriffElection?.records||[],avalon:g.avalon?{proposals:g.avalon.proposals,quests:g.avalon.quests}:null}))}}
