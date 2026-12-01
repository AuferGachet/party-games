import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {once} from 'node:events';
const root=path.resolve(import.meta.dirname,'..');
async function launch(data,basePath=''){const child=spawn(process.execPath,['server.mjs'],{cwd:root,env:{...process.env,PORT:'0',HOST:'127.0.0.1',DATA_DIR:data,BASE_PATH:basePath},stdio:['ignore','pipe','pipe']});let err='';child.stderr.on('data',b=>err+=b);const url=await new Promise((resolve,reject)=>{const timeout=setTimeout(()=>{child.kill();reject(new Error('Server start timeout '+err))},5000);child.once('exit',()=>{clearTimeout(timeout);reject(new Error(err))});child.stdout.on('data',b=>{const match=String(b).match(/http:\/\/localhost:\d+(?:\/manila)?/);if(match){clearTimeout(timeout);resolve(match[0])}})});return {child,url}}
async function stop(child){const ended=once(child,'exit');child.kill('SIGTERM');await ended}
test('HTTP seats, auth, version race, readiness, SSE, secret filtering and restart recovery',async()=>{const dir=await mkdtemp(path.join(tmpdir(),'manila-test-'));let service;try{
service=await launch(dir);let base=service.url;
for(const resource of ['/','/app.js','/style.css','/board.css','/screen.css','/board3d.js','/board3d-state.js','/vendor/three.module.min.js','/vendor/three.core.min.js','/vendor/OrbitControls.js','/manifest.webmanifest']){const response=await fetch(base+resource);assert.equal(response.status,200);assert.ok((await response.text()).length>100)}
const request=async(route,payload,cookie='',headers={})=>{const res=await fetch(base+route,{method:payload?'POST':'GET',headers:{'Content-Type':'application/json',cookie,...headers},body:payload?JSON.stringify(payload):undefined});return {status:res.status,cookie:res.headers.get('set-cookie')?.split(';')[0],data:await res.json()}};
let result=await request('/api/rooms',{name:'阿港'});assert.equal(result.status,201);const host=result.cookie,code=result.data.code,hostId=result.data.you;let r=result.data;const route=`/api/rooms/${code}`;
assert.equal((await request(route)).status,401);assert.equal((await request(route+'/action',{type:'start',version:0,first:hostId},host)).status,400);
result=await request(route+'/join',{name:'小帆'});const c2=result.cookie,id2=result.data.you;result=await request(route+'/join',{name:'海风'});const c3=result.cookie,id3=result.data.you;r=result.data;
assert.equal((await request(route+'/action',{type:'ready',ready:true,version:r.version},c2,{Origin:'https://evil.example'})).status,403);
const race=await Promise.all([request(route+'/action',{type:'ready',ready:true,version:r.version},c2),request(route+'/action',{type:'ready',ready:true,version:r.version},c2)]);assert.deepEqual(race.map(x=>x.status).sort(),[200,409]);r=race.find(x=>x.status===200).data;
r=(await request(route+'/action',{type:'ready',ready:true,version:r.version},c3)).data;
assert.equal((await request(route+'/action',{type:'start',version:r.version,first:hostId},c2)).status,403);
r=(await request(route+'/action',{type:'start',version:r.version,first:hostId},host)).data;assert.equal(r.game.phase,'auction');assert.equal(r.game.players.find(p=>p.id===id2).shares,undefined);
assert.equal(JSON.stringify(r).includes('token'),false);assert.equal((await request(route+'/join',{name:'迟到者'})).status,409);
const abort=new AbortController();const stream=await fetch(base+route+'/events',{headers:{cookie:c2},signal:abort.signal});assert.equal(stream.headers.get('content-type'),'text/event-stream');const reader=stream.body.getReader();const chunk=await reader.read();const event=JSON.parse(new TextDecoder().decode(chunk.value).split('data: ')[1].split('\n')[0]);assert.equal(event.you,id2);assert.equal(event.game.players.find(p=>p.id===hostId).shares,undefined);assert.equal(event.players.find(p=>p.id===id2).online,true);abort.abort();
assert.equal((await request(route+'/action',{type:'bid',amount:1,version:r.version},c2)).status,400);
r=(await request(route+'/action',{type:'bid',amount:1,version:r.version},host)).data;
await stop(service.child);service=await launch(dir);base=service.url;
const restored=await request(route,null,c3);assert.equal(restored.status,200);assert.equal(restored.data.you,id3);assert.equal(restored.data.game.auction.bid,1);assert.equal(restored.data.version,r.version);
assert.equal((await request(route+'/join',{name:'ignored'},c3)).data.you,id3);
}finally{if(service?.child.exitCode===null)await stop(service.child);await rm(dir,{recursive:true,force:true})}});

test('subpath deployment serves assets, scopes session cookies and resumes seat',async()=>{const dir=await mkdtemp(path.join(tmpdir(),'manila-prefix-'));let service;try{service=await launch(dir,'/manila');const base=service.url;assert.ok(base.endsWith('/manila'));const page=await fetch(base+'/');assert.equal(page.status,200);assert.match(await page.text(),/src=".\/app.js"/);const response=await fetch(base+'/api/rooms',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name:'路径测试'})});assert.equal(response.status,201);const cookie=response.headers.get('set-cookie');const r=await response.json();assert.ok(cookie.includes('Path=/manila/api/rooms/'+r.code));const state=await fetch(base+'/api/rooms/'+r.code,{headers:{cookie:cookie.split(';')[0]}});assert.equal(state.status,200);assert.equal((await state.json()).you,r.you);assert.equal((await fetch(base+'/app.js')).status,200);const origin=new URL(base).origin;assert.equal((await fetch(origin+'/health')).status,404);assert.equal((await fetch(base+'/health')).status,200)}finally{if(service?.child.exitCode===null)await stop(service.child);await rm(dir,{recursive:true,force:true})}});

test('bot seats cannot authenticate anonymously; debug is isolated and dice timeline is shared',async()=>{const dir=await mkdtemp(path.join(tmpdir(),'manila-bots-'));let service;const controllers=[];try{service=await launch(dir);const request=async(route,data,cookie)=>{const res=await fetch(service.url+route,{method:data?'POST':'GET',headers:{'Content-Type':'application/json',...(cookie?{cookie}:{})},body:data?JSON.stringify(data):undefined});return {status:res.status,cookie:res.headers.get('set-cookie')?.split(';')[0],data:await res.json()}};
let x=await request('/api/rooms',{name:'独立船长'});let r=x.data;const cookie=x.cookie,route='/api/rooms/'+r.code;
for(let i=0;i<2;i++){x=await request(route+'/action',{type:'add-bot',version:r.version},cookie);assert.equal(x.status,200);r=x.data}assert.equal(r.players.filter(p=>p.bot).length,2);assert.equal((await request(route)).status,401);assert.equal((await request(route+'/action',{type:'debug-step',version:r.version},cookie)).status,400);
x=await request('/api/rooms',{name:'调试船长',mode:'debug'});r=x.data;const dc=x.cookie,dr='/api/rooms/'+r.code;assert.equal(r.debug,true);assert.equal(r.game.phase,'roll');assert.equal((await request(dr)).status,401);assert.equal((await request(dr+'/join',{name:'访客'})).status,403);
const readers=[];for(let i=0;i<2;i++){const ctrl=new AbortController();controllers.push(ctrl);const res=await fetch(service.url+dr+'/events',{headers:{cookie:dc},signal:ctrl.signal});const reader=res.body.getReader();readers.push(reader);await reader.read()}
x=await request(dr+'/action',{type:'debug-dice',dice:[2,3,4],version:r.version},dc);r=x.data;
x=await request(dr+'/action',{type:'debug-step',version:r.version},dc);r=x.data;assert.equal(r.motion.dice,null);assert.equal(r.game.roll,0);assert.equal(r.pendingRoll,undefined);assert.equal((await request(dr+'/action',{type:'roll',version:r.version},dc)).status,400);
const findMotion=async reader=>{let text='';for(let i=0;i<10;i++){text+=new TextDecoder().decode((await reader.read()).value);const events=text.split('\n\n');text=events.pop();for(const event of events){if(event.startsWith('data: ')){const data=JSON.parse(event.slice(6));if(data.motion)return data.motion}}}throw Error('No shared roll event')};const motions=await Promise.all(readers.map(findMotion));assert.deepEqual(motions[0],motions[1]);assert.equal(motions[0].id,r.motion.id);
await new Promise(resolve=>setTimeout(resolve,Math.max(0,r.motion.endsAt-Date.now())+200));const final=(await request(dr,null,dc)).data;assert.equal(final.motion,null);assert.equal(final.game.roll,1);assert.deepEqual(final.game.dice.map(d=>d.value),[2,3,4]);
}finally{controllers.forEach(c=>c.abort());if(service?.child.exitCode===null)await stop(service.child);await rm(dir,{recursive:true,force:true})}});

test('avatars are bounded, member-only, private in state and survive restart without changing gameplay',async()=>{
 const dir=await mkdtemp(path.join(tmpdir(),'manila-avatar-'));let service;try{
 service=await launch(dir,'/manila');
 const request=async(route,data,cookie)=>{const res=await fetch(service.url+route,{method:data?'POST':'GET',headers:{'Content-Type':'application/json',cookie:cookie||''},body:data?JSON.stringify(data):undefined});return {status:res.status,cookie:res.headers.get('set-cookie')?.split(';')[0],data:await res.json()}};
 let x=await request('/api/rooms',{name:'头像测试'});const cookie=x.cookie,route='/api/rooms/'+x.data.code,id=x.data.you;
 const peer=await request(route+'/join',{name:'同行'});
 // Minimal JPEG header fixture exercises server format/dimension validation.
 const jpeg=Buffer.from('ffd8ffe000040000ffc0000b080080008001011100ffd9','hex');const image='data:image/jpeg;base64,'+jpeg.toString('base64');
 assert.equal((await request(route+'/avatar',{image})).status,401);
 for(const image of ['data:image/svg+xml;base64,PHN2Zz4=', 'data:image/jpeg;base64,YWJj','data:image/jpeg;base64,'+'A'.repeat(68000)])assert.equal((await request(route+'/avatar',{image},cookie)).status,400);
 const big=Buffer.from(jpeg);big.writeUInt16BE(1000,15);assert.equal((await request(route+'/avatar',{image:'data:image/jpeg;base64,'+big.toString('base64')},cookie)).status,400);
 x=await request(route+'/avatar',{image,id:peer.data.you},cookie);assert.equal(x.status,200);assert.equal(x.data.game,null);
 let member=x.data.players.find(p=>p.id===id);assert.ok(member.avatarUrl);assert.equal(member.avatar,undefined);assert.equal(x.data.players.find(p=>p.id===peer.data.you).avatarUrl,null);
 const imagePath=member.avatarUrl.replace('/manila','');assert.equal((await fetch(service.url+imagePath)).status,401);
 const photo=await fetch(service.url+imagePath,{headers:{cookie:peer.cookie}});assert.equal(photo.headers.get('content-type'),'image/jpeg');assert.deepEqual(Buffer.from(await photo.arrayBuffer()),jpeg);
 await stop(service.child);service=await launch(dir,'/manila');x=await request(route,null,cookie);assert.equal(x.data.players.find(p=>p.id===id).avatarUrl,member.avatarUrl);
 x=await request(route+'/avatar',{image:null},cookie);assert.equal(x.data.players.find(p=>p.id===id).avatarUrl,null);
 }finally{if(service?.child.exitCode===null)await stop(service.child);await rm(dir,{recursive:true,force:true})}
});

test('end vote requires a strict majority, archives once, closes SSE, cleans rooms and survives restart',async()=>{
 const dir=await mkdtemp(path.join(tmpdir(),'manila-end-'));let service;let ctrl;try{
 service=await launch(dir);const request=async(route,data,cookie)=>{const res=await fetch(service.url+route,{method:data?'POST':'GET',headers:{'Content-Type':'application/json',cookie:cookie||''},body:data?JSON.stringify(data):undefined});return {status:res.status,cookie:res.headers.get('set-cookie')?.split(';')[0],data:await res.json()}};
 let x=await request('/api/rooms',{name:'主持人'});let r=x.data;const host=x.cookie,route='/api/rooms/'+r.code;const second=await request(route+'/join',{name:'玩家二'}),third=await request(route+'/join',{name:'玩家三'});r=third.data;
 const act=async(c,a)=>{const x=await request(route+'/action',{...a,version:r.version},c);r=x.data;return x};
 await act(host,{type:'add-bot'});await act(second.cookie,{type:'ready',ready:true});await act(third.cookie,{type:'ready',ready:true});await act(host,{type:'start',first:r.host});
 assert.equal((await request(route+'/action',{type:'end-vote',agree:true,version:r.version})).status,401);
 await act(host,{type:'end-vote',agree:true});assert.equal(r.endVote.yes,2);assert.equal(r.endVote.required,3);assert.equal(r.archived,undefined);
 await act(host,{type:'end-vote',agree:true});assert.equal(r.endVote.yes,2);
 ctrl=new AbortController();const stream=await fetch(service.url+route+'/events',{headers:{cookie:host},signal:ctrl.signal});const reader=stream.body.getReader();await reader.read();
 x=await act(second.cookie,{type:'end-vote',agree:true});assert.equal(x.status,200);assert.equal(r.archived,true);assert.equal(r.history.players.length,4);assert.equal(r.history.reason,'vote');
 let received='';for(;;){const chunk=await reader.read();if(chunk.done)break;received+=new TextDecoder().decode(chunk.value)}assert.match(received,/"archived":true/);
 const {readFile}=await import('node:fs/promises');assert.equal(JSON.parse(await readFile(path.join(dir,'rooms.json'),'utf8')).length,0);
 assert.equal((await request(route)).status,401);assert.equal((await request(route+'/action',{type:'end-vote',agree:true,version:0},host)).status,410);
 const saved=(await request(route,null,third.cookie)).data;assert.equal(saved.archived,true);assert.ok(saved.history.players.every(p=>Array.isArray(p.shares)&&typeof p.cash==='number'&&typeof p.debt==='number'));
 await stop(service.child);service=await launch(dir);assert.deepEqual((await request(route,null,host)).data.history,saved.history);
 }finally{ctrl?.abort();if(service?.child.exitCode===null)await stop(service.child);await rm(dir,{recursive:true,force:true})}
});

test('ending during a roll waits for its durable result; natural finishes archive on recovery',async()=>{
 const dir=await mkdtemp(path.join(tmpdir(),'manila-motion-end-'));let service;try{
 service=await launch(dir);const request=async(route,data,cookie)=>{const res=await fetch(service.url+route,{method:data?'POST':'GET',headers:{'Content-Type':'application/json',cookie:cookie||''},body:data?JSON.stringify(data):undefined});return {status:res.status,cookie:res.headers.get('set-cookie')?.split(';')[0],data:await res.json()}};
 let x=await request('/api/rooms',{name:'动画投票测试',mode:'debug'});let r=x.data;const cookie=x.cookie,route='/api/rooms/'+r.code;
 r=(await request(route+'/action',{type:'roll',version:r.version},cookie)).data;
 r=(await request(route+'/action',{type:'end-vote',agree:true,version:r.version},cookie)).data;assert.equal(r.archived,undefined);assert.equal(r.endVote.approved,true);
 await new Promise(resolve=>setTimeout(resolve,Math.max(0,r.motion.endsAt-Date.now())+250));const saved=(await request(route,null,cookie)).data;assert.equal(saved.archived,true);assert.equal(saved.history.reason,'vote');
 await stop(service.child);
 const {writeFile}=await import('node:fs/promises'),{debugScene}=await import('../room-runtime.mjs'),{act}=await import('../engine.mjs');
 const fixture={code:'123999',host:'a',debug:true,version:0,updated:Date.now(),players:[{id:'a',name:'a',token:'fixture-token'},{id:'b',name:'b',bot:true},{id:'c',name:'c',bot:true}]};debugScene(fixture,'finish');fixture.game=act(fixture.game,'a',{type:'roll'},()=>0);assert.equal(fixture.game.phase,'finished');await writeFile(path.join(dir,'rooms.json'),JSON.stringify([[fixture.code,fixture]]));
 service=await launch(dir);const ended=(await request('/api/rooms/123999',null,'manila_123999=fixture-token')).data;assert.equal(ended.archived,true);assert.equal(ended.history.reason,'completed');assert.equal(ended.history.voyages.length,1);
 }finally{if(service?.child.exitCode===null)await stop(service.child);await rm(dir,{recursive:true,force:true})}
});

test('spectators sit atomically, cannot play or vote, can upload avatars and exchange bounded independent chat',async()=>{
 const dir=await mkdtemp(path.join(tmpdir(),'manila-watch-'));let service,ctrl;try{
 service=await launch(dir);const request=async(route,data,cookie)=>{const res=await fetch(service.url+route,{method:data?'POST':'GET',headers:{'Content-Type':'application/json',cookie:cookie||''},body:data?JSON.stringify(data):undefined});return {status:res.status,cookie:res.headers.get('set-cookie')?.split(';')[0],data:await res.json()}};
 let x=await request('/api/rooms',{name:'房主'});let r=x.data;const host=x.cookie,route='/api/rooms/'+r.code;
 const a=await request(route+'/join',{name:'观众甲',spectator:true}),b=await request(route+'/join',{name:'观众乙',spectator:true});r=b.data;assert.equal(r.players.length,1);assert.equal(r.spectators.length,2);assert.equal(r.role,'spectator');assert.ok(!JSON.stringify(r).includes('token'));
 const race=await Promise.all([request(route+'/seat',{seat:3},a.cookie),request(route+'/seat',{seat:3},b.cookie)]);assert.deepEqual(race.map(x=>x.status).sort(),[200,409]);const seated=race[0].status===200?a:b,watch=race[0].status===200?b:a;r=(await request(route,null,host)).data;assert.equal(r.players.find(p=>p.id===seated.data.you).seat,3);
 assert.equal((await request(route+'/action',{type:'ready',ready:true,version:r.version},watch.cookie)).status,403);
 const jpg='data:image/jpeg;base64,'+Buffer.from('ffd8ffe000040000ffc0000b080080008001011100ffd9','hex').toString('base64');x=await request(route+'/avatar',{image:jpg},watch.cookie);assert.equal(x.status,200);const portrait=x.data.spectators.find(p=>p.id===watch.data.you).avatarUrl;assert.ok(portrait);assert.equal((await fetch(service.url+portrait,{headers:{cookie:host}})).status,200);assert.equal((await fetch(service.url+portrait)).status,401);r=x.data;
 r=(await request(route+'/action',{type:'ready',ready:true,version:r.version},seated.cookie)).data;r=(await request(route+'/action',{type:'add-bot',version:r.version},host)).data;r=(await request(route+'/action',{type:'start',first:r.host,version:r.version},host)).data;
 const late=await request(route+'/join',{name:'中途观众',spectator:true});assert.equal(late.status,200);r=late.data;assert.ok(r.game.players.every(p=>p.cash===undefined&&p.shares===undefined));assert.equal((await request(route+'/seat',{seat:4},late.cookie)).status,409);assert.equal((await request(route+'/action',{type:'end-vote',agree:true,version:r.version},late.cookie)).status,403);
 ctrl=new AbortController();const stream=await fetch(service.url+route+'/events',{headers:{cookie:watch.cookie},signal:ctrl.signal});const reader=stream.body.getReader();await reader.read();
 assert.equal((await request(route+'/chat',{text:'x'.repeat(61)},watch.cookie)).status,400);assert.equal((await request(route+'/chat',{text:'test'})).status,401);
 const version=r.version;x=await request(route+'/chat',{text:'好骰！<img src=x>'},watch.cookie);assert.equal(x.status,200);assert.equal((await request(route,null,watch.cookie)).data.version,version);assert.equal((await request(route+'/chat',{text:'刷屏'},watch.cookie)).status,429);
 const event=new TextDecoder().decode((await reader.read()).value);assert.match(event,/event: chat/);assert.match(event,/好骰/);
 assert.equal((await request(route+'/chat',{reaction:'invalid'},late.cookie)).status,400);
 const egg=await request(route+'/chat',{reaction:'egg'},late.cookie);assert.equal(egg.status,200);assert.equal(egg.data.message.reaction,'egg');assert.ok(egg.data.message.x>=25&&egg.data.message.x<75);assert.ok(egg.data.message.y>=25&&egg.data.message.y<70);
 const reactionEvent=new TextDecoder().decode((await reader.read()).value);assert.ok(reactionEvent.includes(egg.data.message.id));assert.match(reactionEvent,/"reaction":"egg"/);
 assert.equal((await request(route+'/chat',{reaction:'flower'},late.cookie)).status,429);
 const flower=await request(route+'/chat',{reaction:'flower'},host);assert.equal(flower.status,200);assert.equal(flower.data.message.reaction,'flower');
 assert.equal((await request(route,null,watch.cookie)).data.version,version);ctrl.abort();
 r=(await request(route,null,host)).data;r=(await request(route+'/action',{type:'end-vote',agree:true,version:r.version},host)).data;assert.equal(r.archived,true);assert.equal(r.history.players.length,3);assert.equal((await request(route,null,watch.cookie)).data.archived,true);
 await stop(service.child);service=await launch(dir);assert.equal((await request(route,null,late.cookie)).data.archived,true);
 }finally{ctrl?.abort();if(service?.child.exitCode===null)await stop(service.child);await rm(dir,{recursive:true,force:true})}
});
