import test from 'node:test';import assert from 'node:assert/strict';import {spawn} from 'node:child_process';import {mkdtemp,rm,readFile} from 'node:fs/promises';import {tmpdir} from 'node:os';import path from 'node:path';import {once} from 'node:events';
test('completed games are immediately available in history and persist across new rounds and restarts',async()=>{
 const dir=await mkdtemp(path.join(tmpdir(),'seats-http-'));let child,url;
 async function launch(){child=spawn(process.execPath,['server.mjs'],{cwd:path.resolve(import.meta.dirname,'..'),env:{...process.env,PORT:'0',HOST:'127.0.0.1',BASE_PATH:'/party',DATA_DIR:dir},stdio:['ignore','pipe','pipe']});url=await new Promise((resolve,reject)=>{child.stdout.on('data',b=>{const m=String(b).match(/http:\/\/localhost:\d+\/party/);if(m)resolve(m[0])});child.on('error',reject);child.once('exit',()=>reject(Error('server exited')))});}
 async function stop(){const done=once(child,'exit');child.kill();await done;}
 try{await launch();const req=async(route,data,cookie)=>{const r=await fetch(url+route,{method:data?'POST':'GET',headers:{'Content-Type':'application/json',cookie:cookie||''},body:data?JSON.stringify(data):undefined});return {status:r.status,data:await r.json(),cookie:r.headers.get('set-cookie')?.split(';')[0]}};
 let x=await req('/api/rooms',{name:'host'}),state=x.data;const route='/api/rooms/'+state.code,cookies=[x.cookie],ids=[state.you];for(let i=1;i<4;i++){x=await req(route+'/join',{name:'p'+i});cookies.push(x.cookie);ids.push(x.data.you);state=x.data;}
 const act=async(i,a)=>{const x=await req(route+'/action',{...a,version:state.version},cookies[i]);assert.equal(x.status,200,JSON.stringify(x.data));state=x.data;};
 for(let round=1;round<=2;round++){
 await act(0,{type:'start'});for(let i=0;i<4;i++)await act(i,{type:'seen'});await act(0,{type:'next'});await act(0,{type:'next'});
 const saved=new Map(JSON.parse(await readFile(path.join(dir,'rooms.json'),'utf8'))).get(state.code),under=Object.keys(saved.game.secrets).find(id=>saved.game.secrets[id].role==='undercover');
 for(let i=0;i<4;i++)await act(i,{type:'vote',target:ids[i]===under?null:under});assert.equal(state.game.phase,'finished');
 let h=(await req(route+'/history',null,cookies[0])).data;assert.equal(h.games.length,round);assert.equal(h.games.at(-1).finished,true);assert.ok(h.games.at(-1).endedAt);assert.equal(h.historyComplete,true);
 await stop();await launch();state=(await req(route,null,cookies[0])).data;await act(0,{type:'lobby'});h=(await req(route+'/history',null,cookies[0])).data;assert.equal(h.games.length,round);
 }
 await act(0,{type:'close-room',confirm:true});assert.equal((await req(route+'/history',null,cookies[0])).data.games.length,2);

 }finally{if(child?.exitCode===null)await stop();await rm(dir,{recursive:true,force:true});}
});
