import assert from 'node:assert/strict';
const base=process.env.MANILA_URL||'https://aufer.space/manila';
const people=new Map();
async function req(route,data,cookie){const response=await fetch(base+route,{method:data?'POST':'GET',headers:{...(data?{'Content-Type':'application/json'}:{}),...(cookie?{cookie}:{})},body:data?JSON.stringify(data):undefined,signal:AbortSignal.timeout(12000)});const body=await response.json();assert.equal(response.ok,true,JSON.stringify(body));return {body,cookie:response.headers.get('set-cookie')?.split(';')[0]}}
assert.equal((await fetch(base+'/',{signal:AbortSignal.timeout(12000)})).status,200);
assert.equal((await req('/health')).body.ok,true);
let r=await req('/api/rooms',{name:'验收船长'});const code=r.body.code;people.set(r.body.you,r.cookie);const host=r.body.you;
for(const name of ['验收水手','验收商人']){r=await req(`/api/rooms/${code}/join`,{name});people.set(r.body.you,r.cookie)}
const route=`/api/rooms/${code}`;let state=r.body;
async function action(id,data){state=(await req(route+'/action',{...data,version:state.version},people.get(id))).body}
for(const id of people.keys())if(id!==host)await action(id,{type:'ready',ready:true});
await action(host,{type:'start',first:host});
const streamAbort=new AbortController();const timeout=setTimeout(()=>streamAbort.abort(),12000);
const stream=await fetch(base+route+'/events',{headers:{cookie:people.get(host)},signal:streamAbort.signal});assert.equal(stream.headers.get('content-type'),'text/event-stream');const first=await stream.body.getReader().read();assert.match(new TextDecoder().decode(first.value),/data:/);streamAbort.abort();clearTimeout(timeout);
let actions=0;
while(state.game.phase!=='settlement'&&state.game.phase!=='finished'&&actions++<80){const id=state.game.turn;state=(await req(route,undefined,people.get(id))).body;if(state.motion){await new Promise(resolve=>setTimeout(resolve,Math.max(100,state.motion.endsAt-state.serverNow+150)));continue}if(['settlement','finished'].includes(state.game.phase))break;if(state.game.turn!==id)continue;const g=state.game;let a;switch(g.phase){case'auction':a=g.auction.bid?{type:'pass'}:{type:'bid',amount:1};break;case'share':a={type:'skip'};break;case'setup':a={type:'sail',boats:[{good:'nutmeg',pos:3},{good:'silk',pos:3},{good:'jade',pos:3}]};break;case'place':{const options=g.options.filter(o=>o.affordable);const choice=options.find(o=>['insurance','small','large','pirate'].includes(o.key))||options[0];a=choice?{type:'place',spot:choice.key}:{type:'pass'};break}case'roll':a={type:'roll'};break;case'pilot':a={type:'pilot',moves:[]};break;case'board':a={type:'skip'};break;case'plunder':a={type:'plunder',destination:'port'};break;default:throw Error(g.phase)}await action(id,a)}
assert.equal(state.game.phase,'settlement');
for(const [id,cookie] of people){const s=(await req(route,undefined,cookie)).body;assert.equal(s.you,id);assert.equal(s.game.phase,'settlement');assert.ok(s.game.players.filter(p=>p.id!==id).every(p=>p.shares===undefined&&p.cash===undefined))}
assert.equal((await fetch('https://aufer.space/',{signal:AbortSignal.timeout(12000)})).status,200);
console.log('PUBLIC SMOKE PASSED: HTTPS, 3 seats, readiness, one full voyage, SSE, private state, seat recovery, existing homepage.');
console.log('Test room:',code);
