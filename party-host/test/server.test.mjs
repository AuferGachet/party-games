import test from 'node:test';import assert from 'node:assert/strict';import {spawn} from 'node:child_process';import {mkdtemp,rm} from 'node:fs/promises';import {tmpdir} from 'node:os';import path from 'node:path';import {once} from 'node:events';
const root=path.resolve(import.meta.dirname,'..');
async function launch(dir){const child=spawn(process.execPath,['server.mjs'],{cwd:root,env:{...process.env,HOST:'127.0.0.1',PORT:'0',BASE_PATH:'/party',DATA_DIR:dir},stdio:['ignore','pipe','pipe']});const url=await new Promise((resolve,reject)=>{const t=setTimeout(()=>{child.kill();reject(Error('startup timeout'))},5000);child.stdout.on('data',x=>{const m=String(x).match(/http:\/\/localhost:\d+\/party/);if(m){clearTimeout(t);resolve(m[0])}});child.once('exit',()=>{clearTimeout(t);reject(Error('server exited'))})});return {child,url}}
async function stop(child){const done=once(child,'exit');child.kill();await done}
test('member sessions, SSE privacy, concurrent votes and restart recovery',async()=>{const dir=await mkdtemp(path.join(tmpdir(),'party-test-'));let s,abort;try{s=await launch(dir);const req=async(route,data,cookie,origin)=>{const r=await fetch(s.url+route,{method:data?'POST':'GET',headers:{'Content-Type':'application/json',cookie:cookie||'',...(origin?{Origin:origin}:{})},body:data?JSON.stringify(data):undefined});return {status:r.status,cookie:r.headers.get('set-cookie')?.split(';')[0],data:await r.json()}};
for(const asset of ['/','/app.js','/style.css','/icon.svg'])assert.equal((await fetch(s.url+asset)).status,200);
let x=await req('/api/rooms',{name:'房主'});const route='/api/rooms/'+x.data.code,seats=[{id:x.data.you,cookie:x.cookie}];let r=x.data;assert.equal((await req(route)).status,401);
for(let i=1;i<6;i++){x=await req(route+'/join',{name:'玩家'+i});seats.push({id:x.data.you,cookie:x.cookie});r=x.data}
assert.equal((await req(route+'/action',{type:'config',mode:'wolf',version:r.version},seats[1].cookie)).status,400);assert.equal((await req(route+'/action',{type:'start',version:r.version},seats[0].cookie,'https://evil.example')).status,403);
x=await req(route+'/action',{type:'start',version:r.version},seats[0].cookie);assert.equal(x.status,200);r=x.data;assert.equal(r.game.card.role,undefined);assert.equal(JSON.stringify(r).includes('token'),false);assert.equal((await req(route+'/join',{name:'迟到'})).status,400);
abort=new AbortController();const ev=await fetch(s.url+route+'/events',{headers:{cookie:seats[1].cookie},signal:abort.signal});const chunk=await ev.body.getReader().read();const event=JSON.parse(new TextDecoder().decode(chunk.value).split('data: ')[1].split('\n')[0]);assert.equal(event.you,seats[1].id);assert.equal(event.game.secrets,undefined);abort.abort();
const act=async(seat,a)=>{x=await req(route+'/action',{...a,version:r.version},seat.cookie);assert.equal(x.status,200,JSON.stringify(x.data));r=x.data};for(const seat of seats)await act(seat,{type:'seen'});await act(seats[0],{type:'next'});await act(seats[0],{type:'next'});
const race=await Promise.all([req(route+'/action',{type:'vote',target:seats[0].id,version:r.version},seats[1].cookie),req(route+'/action',{type:'vote',target:seats[0].id,version:r.version},seats[2].cookie)]);assert.deepEqual(race.map(x=>x.status).sort(),[200,409]);r=race.find(x=>x.status===200).data;assert.equal(r.game.lastResult,null);
await stop(s.child);s=await launch(dir);x=await req(route,null,seats[0].cookie);assert.equal(x.status,200);assert.equal(x.data.game.phase,'vote');r=x.data;const already=r.game.submitted;
for(const seat of seats)if(!already.includes(seat.id))await act(seat,{type:'vote',target:null});assert.ok(['result','finished'].includes(r.game.phase));assert.ok(r.game.lastResult.votes);
}finally{abort?.abort();if(s?.child.exitCode===null)await stop(s.child);await rm(dir,{recursive:true,force:true})}});
test('private persistent libraries, atomic imports, election, moderator-only topic selection and full cards',async()=>{
 const dir=await mkdtemp(path.join(tmpdir(),'party-library-test-'));let s;try{s=await launch(dir);
 const req=async(route,data,cookie)=>{const res=await fetch(s.url+route,{method:data?'POST':'GET',headers:{'Content-Type':'application/json',cookie:cookie||''},body:data?JSON.stringify(data):undefined});return {status:res.status,cookie:res.headers.get('set-cookie')?.split(';')[0],data:await res.json()}};
 let x=await req('/api/library');const lib=x.cookie;assert.ok(lib.startsWith('party_library='));
 const topic={title:'主持人专属题',mode:'word',common:'牛奶',odd:'豆浆',instructions:'每人一句'};
 x=await req('/api/library',{type:'save',topic},lib);assert.equal(x.status,200);const topicId=x.data.topics[0].id;
 assert.equal((await req('/api/library')).data.topics.length,0);
 assert.equal((await req('/api/library',{type:'import',topics:[topic,{mode:'bad'}]},lib)).status,400);assert.equal((await req('/api/library',null,lib)).data.topics.length,1);
 x=await req('/api/rooms',{name:'房主'});let r=x.data;const route='/api/rooms/'+r.code,seats=[{id:r.you,cookie:x.cookie}];for(let i=1;i<5;i++){x=await req(route+'/join',{name:'朋友'+i});seats.push({id:x.data.you,cookie:x.cookie+(i===1?'; '+lib:'')});r=x.data}
 const act=async(i,a)=>{x=await req(route+'/action',{...a,version:r.version},seats[i].cookie);assert.equal(x.status,200,JSON.stringify(x.data));r=x.data};
 await act(1,{type:'nominate'});await act(0,{type:'elect'});assert.equal((await req(route+'/join',{name:'投票时加入'})).status,400);
 for(let i=0;i<5;i++)await act(i,{type:'elect-vote',target:seats[1].id});assert.equal(r.moderator,seats[1].id);
 assert.equal((await req(route+'/action',{type:'topic',id:topicId,version:r.version},seats[0].cookie)).status,400);
 await act(1,{type:'topic',id:topicId});assert.equal(r.selectedTopic.common,'牛奶');const publicRoom=(await req(route,null,seats[0].cookie)).data;assert.deepEqual(publicRoom.selectedTopic,{selected:true});assert.equal(JSON.stringify(publicRoom).includes('牛奶'),false);
 await act(1,{type:'start'});assert.equal(r.game.players.length,4);assert.equal(r.game.allCards.length,4);assert.equal(r.game.players.some(p=>p.id===seats[1].id),false);
 const guest=(await req(route,null,seats[0].cookie)).data;assert.equal(guest.game.allCards,undefined);assert.equal(guest.game.topicTitle,null);assert.equal(guest.game.card.role,undefined);
 for(const i of [0,2,3,4])await act(i,{type:'seen'});await act(1,{type:'next'});assert.equal(r.game.phase,'discuss');assert.equal((await req(route+'/action',{type:'next',version:r.version},seats[0].cookie)).status,400);
 await stop(s.child);s=await launch(dir);assert.equal((await req('/api/library',null,lib)).data.topics[0].id,topicId);const restored=(await req(route,null,seats[1].cookie)).data;assert.equal(restored.game.allCards.length,4);assert.equal(restored.game.phase,'discuss');
 }finally{if(s?.child.exitCode===null)await stop(s.child);await rm(dir,{recursive:true,force:true})}
});
test('sheriff setting defaults off, host-only, persisted and locked after start',async()=>{const dir=await mkdtemp(path.join(tmpdir(),'sheriff-http-'));let s;try{s=await launch(dir);const req=async(route,a,cookie)=>{const r=await fetch(s.url+route,{method:a?'POST':'GET',headers:{'Content-Type':'application/json',cookie:cookie||''},body:a?JSON.stringify(a):undefined});return {status:r.status,data:await r.json(),cookie:r.headers.get('set-cookie')?.split(';')[0]}};let x=await req('/api/rooms',{name:'host'}),r=x.data;const cookie=x.cookie,route='/api/rooms/'+r.code;assert.equal(r.settings.sheriff,false);let other;for(let i=1;i<8;i++){x=await req(route+'/join',{name:'player'+i});r=x.data;other=x.cookie}const act=async(a,c=cookie)=>{const x=await req(route+'/action',{...a,version:r.version},c);if(x.status===200)r=x.data;return x};assert.equal((await act({type:'config',mode:'wolf'})).status,200);assert.equal((await act({type:'sheriff-config',enabled:true},other)).status,400);assert.equal((await act({type:'sheriff-config',enabled:true})).status,200);await stop(s.child);s=await launch(dir);r=(await req(route,null,cookie)).data;assert.equal(r.settings.sheriff,true);assert.equal((await act({type:'start'})).status,200);assert.equal(r.game.sheriffEnabled,true);assert.equal((await act({type:'sheriff-config',enabled:false})).status,400);}finally{if(s?.child.exitCode===null)await stop(s.child);await rm(dir,{recursive:true,force:true})}});
test('custom wolf roster and victory are public, validated, host-only, persistent and fixed at start',async()=>{
 const dir=await mkdtemp(path.join(tmpdir(),'wolf-config-http-'));let s;
 try{s=await launch(dir);const req=async(route,a,cookie)=>{const res=await fetch(s.url+route,{method:a?'POST':'GET',headers:{'Content-Type':'application/json',cookie:cookie||''},body:a?JSON.stringify(a):undefined});return {status:res.status,data:await res.json(),cookie:res.headers.get('set-cookie')?.split(';')[0]}};
 let x=await req('/api/rooms',{name:'host'}),r=x.data;const cookie=x.cookie,route='/api/rooms/'+r.code;let other;for(let i=1;i<8;i++){x=await req(route+'/join',{name:'p'+i});r=x.data;other=x.cookie;}
 const act=async(a,c=cookie)=>{const x=await req(route+'/action',{...a,version:r.version},c);if(x.status===200)r=x.data;return x};
 await act({type:'config',mode:'wolf'});assert.deepEqual(r.settings.wolfRoles,{wolf:2,seer:1,witch:1,hunter:1,villager:3});const roles={wolf:1,seer:1,witch:1,hunter:1,villager:4};
 assert.equal((await act({type:'wolf-config',roles,victory:'edge'},other)).status,400);
 assert.equal((await act({type:'wolf-config',roles:{...roles,hunter:2},victory:'edge'})).status,400);
 assert.equal((await act({type:'wolf-config',roles:{...roles,villager:3},victory:'edge'})).status,200);
 assert.equal((await act({type:'start'})).status,400);
 assert.equal((await act({type:'wolf-config',roles,victory:'edge'})).status,200);
 const guest=(await req(route,null,other)).data;assert.deepEqual(guest.settings.wolfRoles,roles);assert.equal(guest.settings.wolfVictory,'edge');
 await stop(s.child);s=await launch(dir);r=(await req(route,null,cookie)).data;assert.deepEqual(r.settings.wolfRoles,roles);assert.equal(r.settings.wolfVictory,'edge');
 assert.equal((await act({type:'start'})).status,200);assert.equal(r.game.wolfVictory,'edge');assert.deepEqual(r.game.wolfRoles,roles);assert.equal((await act({type:'wolf-config',roles,victory:'city'})).status,400);
 }finally{if(s?.child.exitCode===null)await stop(s.child);await rm(dir,{recursive:true,force:true})}
});

test('wolf proposal confirmation persists across restart, rejects stale confirmations and hides final target from other roles',async()=>{
 const dir=await mkdtemp(path.join(tmpdir(),'wolf-confirm-http-'));let s;
 try{
  s=await launch(dir);const req=async(route,a,cookie)=>{const response=await fetch(s.url+route,{method:a?'POST':'GET',headers:{'Content-Type':'application/json',cookie:cookie||''},body:a?JSON.stringify(a):undefined});return {status:response.status,data:await response.json(),cookie:response.headers.get('set-cookie')?.split(';')[0]};};
  let x=await req('/api/rooms',{name:'host'}),r=x.data;const route='/api/rooms/'+r.code,seats=[{id:r.you,cookie:x.cookie}];
  for(let i=1;i<8;i++){x=await req(route+'/join',{name:'玩家'+i});r=x.data;seats.push({id:r.you,cookie:x.cookie});}
  const act=async(seat,a)=>{const result=await req(route+'/action',{...a,version:r.version},seat.cookie);assert.equal(result.status,200,JSON.stringify(result.data));r=result.data;return r;};
  await act(seats[0],{type:'config',mode:'wolf'});await act(seats[0],{type:'start'});const roles=[];for(const seat of seats)roles.push({seat,role:(await req(route,null,seat.cookie)).data.game.card.role});
  for(const seat of seats)await act(seat,{type:'seen'});await act(seats[0],{type:'next'});const wolves=roles.filter(x=>x.role==='wolf').map(x=>x.seat),target=roles.find(x=>x.role==='villager').seat.id;
  for(const wolf of wolves)await act(wolf,{type:'night',target});assert.equal(r.game.nightStage,'wolf');
  assert.equal((await req(route+'/action',{type:'wolf-confirm',target,version:r.version},roles.find(x=>x.role==='villager').seat.cookie)).status,400);
  const staleVersion=r.version;await act(wolves[0],{type:'wolf-confirm',target});assert.equal((await req(route+'/action',{type:'wolf-confirm',target,version:staleVersion},wolves[1].cookie)).status,409);
  await stop(s.child);s=await launch(dir);r=(await req(route,null,wolves[0].cookie)).data;assert.ok(r.game.wolfChoices.find(c=>c.id===wolves[0].id).confirmed);await act(wolves[1],{type:'wolf-confirm',target});assert.equal(r.game.wolfDecision.target,target);
  await stop(s.child);s=await launch(dir);for(const wolf of wolves)assert.equal((await req(route,null,wolf.cookie)).data.game.wolfDecision.target,target);
  for(const {seat,role} of roles)if(role!=='wolf'){const game=(await req(route,null,seat.cookie)).data.game;assert.equal(game.wolfDecision,undefined);assert.equal(game.wolfChoices,undefined);}
  r=(await req(route,null,wolves[0].cookie)).data;assert.equal((await req(route+'/action',{type:'night',target:null,version:r.version},wolves[0].cookie)).status,400);
 }finally{if(s?.child.exitCode===null)await stop(s.child);await rm(dir,{recursive:true,force:true});}
});
