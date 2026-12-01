import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {createGame,view,GOODS,SPOTS,TRACK,placementOptions} from '../engine.mjs';
test('client renders lobby and every game phase with escaped user content',()=>{
 const element={innerHTML:'',dataset:{},addEventListener(){},querySelectorAll(){return []}};
 const document={querySelector:s=>s==='#app'?element:null,activeElement:null,getElementById(){return null}};
 const context=vm.createContext({document,localStorage:{getItem(){return null}},location:{pathname:'/',search:'',origin:'http://localhost:3000'},URLSearchParams,console,setTimeout,clearTimeout});
 const source=readFileSync(new URL('../public/app.js',import.meta.url),'utf8').split('landing();const initial=')[0];
 vm.runInContext(source+'\nglobalThis.testRender=(r)=>{room=r;render();return app.innerHTML};',context);
 const members=['船长<script>','水手','海盗'].map((name,i)=>({id:`p${i}`,name,ready:true,online:true,avatarUrl:i===0?'/test-avatar.jpg':null}));
 const room={code:'123456',version:0,host:'p0',you:'p0',players:members,goods:GOODS,spots:SPOTS,track:TRACK,game:null};
 const lobby=context.testRender(room);assert.match(lobby,/船长&lt;script&gt;/);assert.ok(!lobby.includes('船长<script>'));
 const g=createGame(members,()=>0);g.boats=[{good:'nutmeg',pos:13,crew:['p0'],status:null},{good:'silk',pos:3,crew:[],status:null},{good:'jade',pos:3,crew:[],status:null}];g.pirates=[{id:'a',player:'p0'}];g.pilotQueue=['small'];g.plunderQueue=['nutmeg'];g.scores=[{id:'p0',name:members[0].name,cash:30,shares:20,debt:0,total:50}];
 for(const phase of ['auction','share','setup','place','roll','board','pilot','plunder','settlement','finished']){g.phase=phase;const v=view(g,'p0');if(phase==='place')v.options=placementOptions(g,g.players[0]);const html=context.testRender({...room,game:v});assert.ok(html.length>5000,phase);assert.ok(!html.includes('船长<script>'),phase);assert.match(html,/我的账本/,phase);if(phase==='share'){assert.match(html,/我的持仓 · 2 张/);assert.match(html,/0 张/)}assert.match(html,/class="worker"[^>]*><img src="\/test-avatar.jpg"/,phase)}
 g.phase='place';g.turn='p1';assert.match(context.testRender({...room,game:view(g,'p0')}),/等待 水手/);
 const spectator={id:'watch',name:'观众<script>',avatarUrl:'/watch.jpg'};const watchRoom={...room,you:'watch',role:'spectator',spectators:[spectator]};assert.match(context.testRender({...watchRoom,game:null}),/点击坐下/);for(const phase of ['auction','share','place','roll','settlement']){g.phase=phase;const html=context.testRender({...watchRoom,game:view(g,'watch')});assert.match(html,/观众&lt;script&gt;/);assert.ok(!html.includes('data-action="end-init"'));assert.ok(!html.includes('class="card wallet"'))}
});

test('turn reminders and operation navigation never open gameplay dialogs',()=>{
 const nodes=new Map();const node=id=>{if(!nodes.has(id))nodes.set(id,{open:true,addEventListener(){},close(){this.open=false},focus(){},scrollTo(){},showModal(){throw new Error('unexpected modal')}});return nodes.get(id)};
 const context=vm.createContext({document:{querySelector:node},location:{pathname:'/'},console});
 const source=readFileSync(new URL('../public/app.js',import.meta.url),'utf8').split('landing();const initial=')[0];
 vm.runInContext(source+'\nglobalThis.check=()=>{notifyTurn();goAction();syncActionDialog()};',context);context.check();
 for(const id of ['turn-dialog','bid-dialog','action-dialog'])assert.equal(node('#'+id).open,false);
});

test('dice frame loop is idle without motion and stops while page is hidden or timeline ends',()=>{
 const element={addEventListener(){}};let frameId=0;const frames=new Map();let now=1000;
 const document={querySelector(){return element},hidden:false};
 const context=vm.createContext({document,location:{pathname:'/'},Date:{now:()=>now},requestAnimationFrame:fn=>{frames.set(++frameId,fn);return frameId},cancelAnimationFrame:id=>frames.delete(id)});
 const source=readFileSync(new URL('../public/app.js',import.meta.url),'utf8').split('landing();const initial=')[0];
 vm.runInContext(source+'\npaintSharedRoll=()=>{};globalThis.run=r=>{room=r;animateSharedRoll()};',context);
 context.run({motion:null});assert.equal(frames.size,0);
 context.run({motion:{endsAt:2000}});assert.equal(frames.size,1);
 context.run({motion:{endsAt:2000}});assert.equal(frames.size,1);
 document.hidden=true;context.run({motion:{endsAt:2000}});assert.equal(frames.size,0);
 document.hidden=false;now=2001;context.run({motion:{endsAt:2000}});assert.equal(frames.size,0);
});

test('DOM updates retain unchanged nodes and change only the affected text or attributes',()=>{
 class N{
  constructor(name,text='',attrs={},children=[]){this.nodeName=name;this.tagName=name;this.nodeType=name==='#text'?3:1;this.nodeValue=text;this.attrs={...attrs};this.childNodes=[];children.forEach(c=>this.appendChild(c))}
  get attributes(){return Object.entries(this.attrs).map(([name,value])=>({name,value}))}get lastChild(){return this.childNodes.at(-1)}
  hasAttribute(k){return k in this.attrs}getAttribute(k){return this.attrs[k]??null}setAttribute(k,v){this.attrs[k]=v}removeAttribute(k){delete this.attrs[k]}
  appendChild(n){n.parent=this;this.childNodes.push(n)}remove(){this.parent.childNodes.splice(this.parent.childNodes.indexOf(this),1)}
  replaceWith(n){const p=this.parent;p.childNodes[p.childNodes.indexOf(this)]=n;n.parent=p}
  cloneNode(){return new N(this.nodeName,this.nodeValue,this.attrs,this.childNodes.map(n=>n.cloneNode()))}
  shape(){return [this.nodeName,this.nodeValue,this.attrs,this.childNodes.map(n=>n.shape())]}isEqualNode(n){return JSON.stringify(this.shape())===JSON.stringify(n.shape())}
 }
 const context=vm.createContext({document:{querySelector:()=>({addEventListener(){}})},location:{pathname:'/'}});
 const source=readFileSync(new URL('../public/app.js',import.meta.url),'utf8').split('landing();const initial=')[0];vm.runInContext(source+'\nglobalThis.patch=patchDOM;',context);
 const ship=new N('SVG','',{},[new N('PATH','',{d:'ship'})]),label=new N('#text','0'),button=new N('BUTTON','',{disabled:''});const target=new N('DIV','',{},[ship,label,button]);const next=new N('DIV','',{},[ship.cloneNode(),new N('#text','1'),new N('BUTTON')]);context.patch(target,next);
 assert.equal(target.childNodes[0],ship);assert.equal(target.childNodes[1],label);assert.equal(label.nodeValue,'1');assert.equal(target.childNodes[2],button);assert.equal(button.hasAttribute('disabled'),false);
});

test('board fits portrait, landscape and desktop space without overflowing its stage',()=>{
 let w,h,wide=false;const style={setProperty(k,v){this[k]=v}};
 const stage={get clientWidth(){return w},get clientHeight(){return h}};const fit={style,classList:{toggle(k,v){wide=v}}};
 const context=vm.createContext({document:{querySelector:s=>s==='#app'?{addEventListener(){}}:s==='.board-stage'?stage:s==='.board-fit'?fit:null},location:{pathname:'/'}});
 const source=readFileSync(new URL('../public/app.js',import.meta.url),'utf8').split('landing();const initial=')[0];vm.runInContext(source+'\nglobalThis.fit=fitBoard;',context);
 for(const size of [[376,725],[306,470],[724,328],[1500,790],[750,1000]]){[w,h]=size;context.fit();const scale=Number(style['--fit-scale']);assert.ok(parseFloat(style.width)*scale<=w+.01);assert.ok(parseFloat(style.height)*scale<=h+.01);assert.equal(wide,w/h>1.35)}
});

test('actions require confirmation, support cancel/reselection and reject stale selections',async()=>{
 const app={addEventListener(){}};const context=vm.createContext({document:{querySelector:s=>s==='#app'?app:s==='#toast'?{classList:{add(){},remove(){}}}:null,querySelectorAll:()=>[]},window:{},setTimeout:()=>0,clearTimeout(){},location:{pathname:'/'},structuredClone});
 const source=readFileSync(new URL('../public/app.js',import.meta.url),'utf8').split('landing();const initial=')[0];
 vm.runInContext(source+`\nrenderMoveConfirmation=()=>{};globalThis.calls=[];api=async(url,a)=>{calls.push(a);return room};receive=r=>{room=r};globalThis.setRoom=r=>room=r;globalThis.select=action;globalThis.cancel=clearMove;globalThis.commit=confirmMove;globalThis.choice=()=>selectedMove;`,context);
 const r={code:'123456',version:2,you:'p0',goods:GOODS,game:{phase:'place',players:[{id:'p0',shares:[]}],options:[{key:'boat:nutmeg',name:'肉豆蔻船',cost:2},{key:'pirate',name:'海盗',cost:5}],market:{nutmeg:0}}};context.setRoom(r);
 await context.select({type:'place',spot:'boat:nutmeg'});assert.equal(context.calls.length,0);assert.match(context.choice().description,/支付 2/);
 context.cancel();await context.commit();assert.equal(context.calls.length,0);
 await context.select({type:'place',spot:'boat:nutmeg'});await context.select({type:'place',spot:'pirate'});await context.commit();assert.equal(context.calls.length,1);assert.equal(context.calls[0].spot,'pirate');assert.equal(context.calls[0].version,2);await context.commit();assert.equal(context.calls.length,1);
 await context.select({type:'buy',good:'nutmeg'});assert.match(context.choice().description,/支付 5/);context.setRoom({...r,version:3});await context.commit();assert.equal(context.calls.length,1);assert.equal(context.choice(),null);
});

test('turn announcements track the acting player, deduplicate sound and suppress motion, spectators and muted audio',()=>{
 const nodes=new Map(),saved=new Map();const node=id=>{if(!nodes.has(id))nodes.set(id,{hidden:true,textContent:'',addEventListener(){},classList:{toggle(){}}});return nodes.get(id)};
 const context=vm.createContext({document:{querySelector:node},location:{pathname:'/'},localStorage:{getItem(){return null}},sessionStorage:{getItem:k=>saved.get(k),setItem:(k,v)=>saved.set(k,v)},Date:{now:()=>1000},console});
 const source=readFileSync(new URL('../public/app.js',import.meta.url),'utf8').split('landing();const initial=')[0];
 vm.runInContext(source+`\nlet beeps=0;turnAudio={state:'running',currentTime:0,destination:{},createOscillator(){beeps++;return {frequency:{},connect(){},start(){},stop(){}}},createGain(){return {gain:{setValueAtTime(){},linearRampToValueAtTime(){},exponentialRampToValueAtTime(){}},connect(){}}}};globalThis.run=(r,muted=false)=>{room=r;turnSoundMuted=muted;announceTurn();return beeps};globalThis.refresh=()=>{turnNoticeKey=''};`,context);
 const r={code:'123456',you:'a',players:[{id:'a',name:'甲'},{id:'b',name:'乙'}],game:{turn:'a',round:1,phase:'auction',auction:{bid:0}}};
 assert.equal(context.run(r),2);assert.equal(node('#turn-announcement').textContent,'到甲的回合了');assert.equal(context.run({...r,version:2,messages:[{}]}),2);context.refresh();assert.equal(context.run(r),2);
 const other={...r,game:{...r.game,turn:'b'}};assert.equal(context.run(other),2);assert.equal(node('#turn-announcement').textContent,'到乙的回合了');
 const next={...r,game:{...r.game,phase:'share'}};assert.equal(context.run({...next,motion:{}}),2);assert.equal(node('#turn-announcement').hidden,false);assert.equal(context.run(next),4);
 assert.equal(context.run({...r,game:{...r.game,phase:'place'}},true),4);assert.equal(context.run({...r,role:'spectator',game:{...r.game,phase:'roll'}}),4);
 context.run({...r,game:null});assert.equal(node('#turn-announcement').hidden,true);
});

test('last voyage avatar awards are shared, support ties and exclude mortgage borrowing',()=>{
 const element={addEventListener(){}};const context=vm.createContext({document:{querySelector:()=>element},location:{pathname:'/'},localStorage:{getItem(){return null}}});
 const source=readFileSync(new URL('../public/app.js',import.meta.url),'utf8').split('landing();const initial=')[0];
 vm.runInContext(source+`\nglobalThis.rank=(r,id)=>{room=r;return voyageRank(id)};globalThis.portrait=(r,p)=>{room=r;return avatar(p,0)};`,context);
 const players=[{id:'a',name:'甲'},{id:'b',name:'乙'},{id:'c',name:'丙'}],r={players,game:{round:2,lastSettlement:{round:1,players:[{id:'a',change:20,loan:0},{id:'b',change:10,loan:24},{id:'c',change:20,loan:0}]}}};
 assert.equal(context.rank(r,'a').kind,'crown');assert.equal(context.rank(r,'c').kind,'crown');assert.equal(context.rank(r,'b').kind,'cloud');assert.match(context.rank(r,'b').label,/-14 比索/);assert.equal(context.rank(r,'spectator'),null);assert.match(context.portrait(r,players[0]),/data-voyage-rank="crown"/);assert.match(context.portrait({...r,role:'spectator'},players[1]),/data-voyage-rank="cloud"/);
 r.game.lastSettlement={round:2,players:players.map(p=>({id:p.id,change:0}))};assert.equal(context.rank(r,'a'),null);assert.ok(!context.portrait(r,players[0]).includes('data-voyage-rank'));
 delete r.game.lastSettlement;assert.equal(context.rank(r,'b'),null);
});

test('completed vessels remain in their destination berths throughout settlement',()=>{
 const context=vm.createContext({document:{querySelector:()=>({addEventListener(){}})},location:{pathname:'/'}});
 const source=readFileSync(new URL('../public/app.js',import.meta.url),'utf8').split('landing();const initial=')[0];
 vm.runInContext(source+'\nglobalThis.berths=(r,status)=>{room=r;return dockRows(r.game,status)};',context);
 const members=['a','b','c'].map(id=>({id,name:id}));const g=createGame(members,()=>0);g.phase='settlement';g.boats=['nutmeg','silk','jade'].map(good=>({good,status:'port',crew:[]}));
 const r={players:members,goods:GOODS,spots:SPOTS,game:g};
 for(const status of ['port','yard']){g.boats.forEach(b=>b.status=status);const html=context.berths(r,status);assert.equal((html.match(/class="berthed-vessel"/g)||[]).length,3);assert.equal((context.berths(r,status==='port'?'yard':'port').match(/class="berthed-vessel"/g)||[]).length,0)}
 g.boats[0].status='port';assert.match(context.berths(r,'port'),/data-good="nutmeg" data-destination="port"/);assert.equal((context.berths(r,'yard').match(/class="berthed-vessel"/g)||[]).length,2);
 g.boats=[];assert.ok(!context.berths(r,'port').includes('class="berthed-vessel"'));
});
