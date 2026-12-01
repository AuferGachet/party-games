import test from 'node:test';import assert from 'node:assert/strict';import vm from 'node:vm';import {readFileSync} from 'node:fs';
test('presence resumes after a stalled request and immediately reports after page restoration',async()=>{
 const nodes=new Map(),events={},controllers=[],calls=[];let stall=true;
 const node=id=>{if(!nodes.has(id))nodes.set(id,{textContent:'',innerHTML:'',value:'manila',open:false,addEventListener(){},close(){},showModal(){}});return nodes.get(id)};
 const snapshot={friends:[{username:'player1',name:'果果',frame:'none',online:true,self:true},{username:'player8',name:'player8',frame:'none',online:true,game:'party'}],invitations:[],sent:[]};
 const context=vm.createContext({crypto:{randomUUID:()=> 'test-tab-123'},document:{querySelector:node,addEventListener:(key,fn)=>events[key]=fn},window:{addEventListener:(key,fn)=>events[key]=fn},setInterval(){},Date,AbortSignal:{timeout(ms){assert.equal(ms,8000);const c=new AbortController();controllers.push(c);return c.signal}},fetch:async(url,options)=>{calls.push([url,options]);if(stall)return new Promise((resolve,reject)=>options.signal.addEventListener('abort',()=>reject(Error('timeout'))));return {ok:true,json:async()=>url.endsWith('/friends')?snapshot:{ok:true}}}});
 vm.runInContext(readFileSync(new URL('../public/friends.js',import.meta.url),'utf8').replace('export function','function')+';this.setup=setupFriends;',context);
 const friends=context.setup({getMe:()=>({id:'one'}),getContext:()=>({game:null,rooms:{}}),toast(){},onLogout(){assert.fail('timeout must not log out')}});
 const first=friends.refresh();await Promise.resolve();controllers[0].abort();await first;assert.equal(node('#friends-button').textContent,'好友 · 重连中');
 stall=false;await friends.refresh();assert.equal(node('#friends-button').textContent,'好友 1/7');assert.equal(node('#friend-error').textContent,'');assert.ok(node('#friend-list').innerHTML.includes('在 Party'));
 events.pagehide();const before=calls.filter(([url,o])=>url.endsWith('/presence')&&!JSON.parse(o.body).leave).length;events.pageshow();for(let i=0;i<8;i++)await Promise.resolve();
 assert.equal(calls.filter(([url,o])=>url.endsWith('/presence')&&!JSON.parse(o.body).leave).length,before+1);
});
