import test from 'node:test';import assert from 'node:assert/strict';import {spawn} from 'node:child_process';import {mkdtemp,rm} from 'node:fs/promises';import {tmpdir} from 'node:os';import path from 'node:path';import {once} from 'node:events';
test('host confirmation closes room, notifies SSE, preserves private history and survives restart',async()=>{
 const dir=await mkdtemp(path.join(tmpdir(),'seats-http-'));let child,url;
 async function launch(){child=spawn(process.execPath,['server.mjs'],{cwd:path.resolve(import.meta.dirname,'..'),env:{...process.env,PORT:'0',HOST:'127.0.0.1',BASE_PATH:'/party',DATA_DIR:dir},stdio:['ignore','pipe','pipe']});url=await new Promise((resolve,reject)=>{child.stdout.on('data',b=>{const m=String(b).match(/http:\/\/localhost:\d+\/party/);if(m)resolve(m[0])});child.on('error',reject);child.once('exit',()=>reject(Error('server exited')))});}
 async function stop(){const done=once(child,'exit');child.kill();await done;}
 try{await launch();const req=async(route,data,cookie)=>{const r=await fetch(url+route,{method:data?'POST':'GET',headers:{'Content-Type':'application/json',cookie:cookie||''},body:data?JSON.stringify(data):undefined});return {status:r.status,data:await r.json(),cookie:r.headers.get('set-cookie')?.split(';')[0]}};
 let x=await req('/api/rooms',{name:'host'}),state=x.data;const route='/api/rooms/'+state.code,cookies=[x.cookie];for(let i=1;i<4;i++){x=await req(route+'/join',{name:'p'+i});cookies.push(x.cookie);state=x.data;}
 const act=async(i,a)=>{const x=await req(route+'/action',{...a,version:state.version},cookies[i]);if(x.status===200)state=x.data;return x;};
 assert.equal((await act(1,{type:'close-room',confirm:true})).status,400);assert.equal((await act(0,{type:'close-room'})).status,400);await act(0,{type:'start'});
 const pending=fetch(url+route+'/events',{headers:{cookie:cookies[1]}});const response=await pending,reader=response.body.getReader();await reader.read();
 assert.equal((await act(0,{type:'close-room',confirm:true})).status,200);assert.equal(state.closed,true);let message='';while(true){const part=await reader.read();if(part.done)break;message+=new TextDecoder().decode(part.value)}assert.ok(message.includes('"closed":true'));
 assert.equal((await req(route+'/join',{name:'late'})).status,410);assert.equal((await req(route+'/history',null,cookies[1])).status,200);assert.equal((await req(route+'/history')).status,410);const history=(await req(route+'/history',null,cookies[0])).data;assert.equal(history.games.length,1);assert.equal(history.games[0].finished,false);assert.equal(JSON.stringify(history).includes('secrets'),false);
 assert.equal((await req('/api/history',null,cookies[0])).data.rooms.length,1);assert.equal((await req('/api/history')).data.rooms.length,0);await stop();await launch();assert.equal((await req(route,null,cookies[0])).data.closed,true);assert.equal((await req(route+'/history',null,cookies[1])).data.games.length,1);

 }finally{if(child?.exitCode===null)await stop();await rm(dir,{recursive:true,force:true});}
});
