import * as T from './vendor/three.module.min.js';
import {OrbitControls} from './vendor/OrbitControls.js';

// Pure state mapping is shared with regression tests; gameplay remains server-owned.
import {boatPoint,boatPose} from './board3d-state.js';
export function createBoard3D(host,{onAction,onError,clock}){
 const scene=new T.Scene();scene.background=new T.Color('#173a40');scene.fog=new T.Fog('#173a40',28,65);
 const renderer=new T.WebGLRenderer({antialias:true,alpha:false,powerPreference:'low-power'});
 renderer.setPixelRatio(Math.min(devicePixelRatio,1.5));renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFSoftShadowMap;renderer.outputColorSpace=T.SRGBColorSpace;
 renderer.domElement.setAttribute('aria-label','三维马尼拉棋盘，可拖动旋转，点击高亮位置派遣');host.appendChild(renderer.domElement);
 const camera=new T.PerspectiveCamera(39,1,.1,100);const controls=new OrbitControls(camera,renderer.domElement);controls.enableDamping=true;controls.enablePan=false;controls.minDistance=15;controls.maxDistance=38;controls.minPolarAngle=.15;controls.maxPolarAngle=1.15;controls.target.set(0,0,0);
 const hemi=new T.HemisphereLight('#fff5dc','#29575a',2.5);scene.add(hemi);const sun=new T.DirectionalLight('#ffe1a1',3);sun.position.set(-7,15,8);sun.castShadow=true;sun.shadow.mapSize.set(1024,1024);Object.assign(sun.shadow.camera,{left:-10,right:10,top:10,bottom:-10,near:1,far:40});sun.shadow.bias=-.001;scene.add(sun);
 const staticRoot=new T.Group(),dynamic=new T.Group();scene.add(staticRoot,dynamic);
 let current=null,disposed=false,raf=0,lastPaint=0,boats=[],targets=[],hover=null,focus=null,dragStart=null,low=false,signature='',avatarCache=new Map();
 const materials=new Map();
 const mat=(color,metalness=0,roughness=.75)=>{const k=[color,metalness,roughness].join();if(!materials.has(k))materials.set(k,new T.MeshStandardMaterial({color,metalness,roughness}));return materials.get(k)};
 function mesh(root,geometry,material,x,y,z){const o=new T.Mesh(geometry,material);o.position.set(x,y,z);o.castShadow=true;o.receiveShadow=true;root.add(o);return o}
 function box(root,x,y,z,w,h,d,color){return mesh(root,new T.BoxGeometry(w,h,d),mat(color),x,y,z)}
 function label(root,text,x,y,z,size=1,color='#fff0cc'){
  const canvas=document.createElement('canvas');canvas.width=512;canvas.height=96;const ctx=canvas.getContext('2d');ctx.font='bold 64px sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillStyle=color;ctx.fillText(text,256,48,500);const texture=new T.CanvasTexture(canvas);texture.colorSpace=T.SRGBColorSpace;
  const sprite=new T.Sprite(new T.SpriteMaterial({map:texture,depthTest:false}));sprite.position.set(x,y,z);sprite.scale.set(size*7.5,size*1.4,1);sprite.renderOrder=2;root.add(sprite);return sprite;
 }
 box(staticRoot,0,-.65,0,13.5,1,15.5,'#68442c');box(staticRoot,0,-.1,0,13.15,.18,15.15,'#bd9861');
 mesh(staticRoot,new T.BoxGeometry(12.8,.12,14.8),mat('#318f8b',.15,.32),0,.04,0);
 for(const x of [-6.6,6.6])box(staticRoot,x,0,0,.2,.35,15.5,'#d4ae70');
 for(const z of [-7.6,7.6])box(staticRoot,0,0,z,13.5,.35,.2,'#d4ae70');
 for(let n=0;n<15;n++){const z=5.6-n*.8;box(staticRoot,0,.12,z,5.65,.015,.035,n===13?'#f2cb70':'#b2d8c1');label(staticRoot,String(n),-3.05,.25,z,.24,n===13?'#ffe08a':'#e2f5e2')}
 for(const x of [-2.85,-.95,.95,2.85])box(staticRoot,x,.13,0,.018,.012,11.2,'#76b9ac');
 function dock(x,z,title,w=2.65,d=4.7){box(staticRoot,x,.22,z,w,.28,d,'#926c45');for(let i=0;i<d/.25;i++)box(staticRoot,x,.38,z-d/2+i*.25,w,.045,.21,i%2?'#bd9561':'#ac8352');for(const dx of [-w/2+.12,w/2-.12])for(const dz of [-d/2+.15,d/2-.15]){mesh(staticRoot,new T.CylinderGeometry(.09,.12,.9,8),mat('#654b32'),x+dx,.35,z+dz)}label(staticRoot,title,x,1,z-d/2-.2,.62)}
 dock(-4.65,-3.8,'⚓ 港口');dock(4.65,-3.8,'⚒ 修船厂');dock(-4.65,1.15,'海盗',2.65,1.7);dock(-4.65,4.35,'领航员',2.65,2.3);dock(4.65,1.15,'保险',2.65,1.7);dock(4.65,4.8,'黑市',2.65,2.7);
 // Small warehouses frame the miniature port without blocking the playing spaces.
 for(const x of [-4.65,4.65]){box(staticRoot,x,.7,-6.6,2,1,1,'#d3b583');const roof=mesh(staticRoot,new T.ConeGeometry(1.65,.8,4),mat('#86533e'),x,1.6,-6.6);roof.rotation.y=Math.PI/4;roof.scale.z=.65;box(staticRoot,x,.65,-6.03,.4,.65,.05,'#65432d')}
 label(staticRoot,'马 尼 拉 湾',0,.7,-6.6,1);label(staticRoot,'拖动旋转 · 滚轮缩放',0,.45,7,.55);
 function clearDynamic(){dynamic.traverse(o=>{o.geometry?.dispose();if(o.material?.map&&!o.userData.cachedTexture){o.material.map.dispose();o.material.dispose()}else if(o.userData.ownMaterial)o.material?.dispose()});dynamic.clear();boats=[];targets=[];hover=null}
 function token(root,id,x,y,z){const member=current.players.find(p=>p.id===id);const index=Math.max(0,current.players.findIndex(p=>p.id===id));const colors=['#e9bd73','#7fcbb6','#b4a0df','#e9947d','#86b5d7'];mesh(root,new T.CylinderGeometry(.19,.21,.13,16),mat(colors[index]),x,y,z);
  const results=current.game.lastSettlement?.players||[],values=results.map(p=>p.change-(p.loan||0)),mine=results.find(p=>p.id===id);if(mine&&Math.max(...values)!==Math.min(...values)){const net=mine.change-(mine.loan||0);if(net===Math.max(...values)||net===Math.min(...values))label(root,net===Math.max(...values)?'♛':'☁',x,y+.48,z,.3,net===Math.max(...values)?'#ffda66':'#8998ad')}
  if(member?.avatarUrl){let tex=avatarCache.get(member.avatarUrl);if(!tex){tex=new T.TextureLoader().load(member.avatarUrl,()=>{if(disposed)tex.dispose()},undefined,()=>{});tex.colorSpace=T.SRGBColorSpace;avatarCache.set(member.avatarUrl,tex)}const face=mesh(root,new T.CircleGeometry(.17,20),new T.MeshBasicMaterial({map:tex,side:T.DoubleSide}),x,y+.071,z);face.rotation.x=-Math.PI/2;face.userData.cachedTexture=true;face.userData.ownMaterial=true}else label(root,(member?.name||'?').slice(0,1),x,y+.2,z,.19,'#263c35');
 }
 function spot(root,key,x,y,z,cost,enabled,a){const material=new T.MeshStandardMaterial({color:enabled?zoneColor(key):'#827759',emissive:enabled?zoneColor(key):'#000000',emissiveIntensity:enabled?.38:0,roughness:.5});const ring=mesh(root,new T.TorusGeometry(.24,.055,8,24),material,x,y,z);ring.rotation.x=-Math.PI/2;ring.userData.ownMaterial=true;if(enabled){ring.userData.action=a||{type:'place',spot:key};const hit=mesh(root,new T.CircleGeometry(.32,16),new T.MeshBasicMaterial({transparent:true,opacity:0,depthWrite:false,side:T.DoubleSide}),x,y+.015,z);hit.rotation.x=-Math.PI/2;hit.userData.ownMaterial=true;hit.userData.action=ring.userData.action;hit.userData.ring=ring;targets.push(hit)}label(root,String(cost),x,y+.1,z,.17,enabled?'#ffffff':'#d8ccab')}
 function zoneColor(key){return key.startsWith('boat:')?'#70e4bd':key==='pirate'?'#ed8e87':key==='small'||key==='large'?'#8dbdf9':key==='insurance'?'#d8a3ff':'#ffda75'}
 function vessel(b,index){const root=new T.Group();dynamic.add(root);const cargo=current.goods[b.good];const hull=new T.Shape();hull.moveTo(-.48,-.62);hull.lineTo(.48,-.62);hull.lineTo(.42,.47);hull.lineTo(0,.8);hull.lineTo(-.42,.47);hull.closePath();const h=mesh(root,new T.ExtrudeGeometry(hull,{depth:.25,bevelEnabled:true,bevelSize:.06,bevelThickness:.05,bevelSegments:1,steps:1}),mat('#795136'),0,.3,0);h.rotation.x=-Math.PI/2;box(root,0,.53,0,.65,.06,1,'#c99c65');mesh(root,new T.CylinderGeometry(.025,.035,1.25,8),mat('#69482f'),0,1.05,0);
  const sail=new T.BufferGeometry();sail.setAttribute('position',new T.Float32BufferAttribute([0,1.65,0,-.65,.75,0,0,.8,0],3));sail.computeVertexNormals();const sm=new T.MeshStandardMaterial({color:cargo.color,side:T.DoubleSide,roughness:.8});const s=mesh(root,sail,sm,0,0,0);s.userData.ownMaterial=true;label(root,cargo.name,0,1.95,0,.38);
  b.crew.forEach((id,i)=>token(root,id,(i%2-.5)*.43,.65,.28+Math.floor(i/2)*.37));
  if(!b.status){const boarding=!current.motion&&current.game.phase==='board'&&current.game.turn===current.you&&b.pos===13;const enabled=can('boat:'+b.good)||boarding;for(let i=b.crew.length;i<cargo.costs.length;i++)spot(root,'boat:'+b.good,(i%2-.5)*.43,.67,.28+Math.floor(i/2)*.37,cargo.costs[i],enabled&&i===b.crew.length,boarding?{type:'board',good:b.good}:{type:'place',spot:'boat:'+b.good})}
  root.userData.good=b.good;boats.push({root,b,index});root.position.copy(new T.Vector3(...boatPoint(current.game,b,index)));return root;
 }
 function can(key){return !current.motion&&current.game.phase==='place'&&current.game.turn===current.you&&current.game.options?.some(o=>o.key===key&&o.affordable)}
 function update(r){current=r;const sig=JSON.stringify([r.code,r.version,r.players.map(p=>[p.id,p.avatarUrl])]);if(sig===signature)return;signature=sig;clearDynamic();const activeAvatars=new Set(r.players.map(p=>p.avatarUrl));for(const [url,tex] of avatarCache)if(!activeAvatars.has(url)){tex.dispose();avatarCache.delete(url)}const g=r.game;
  for(let i=0;i<3;i++)for(const kind of ['port','yard']){const x=kind==='port'?-5.35:5.35,z=-5.2+i*1.3,key=kind+i;label(dynamic,'ABC'[i],x,.65,z-.4,.26);if(g.spots[key])token(dynamic,g.spots[key],x,.52,z);else spot(dynamic,key,x,.5,z,r.spots[key].cost,can(key));label(dynamic,'收益 '+r.spots[key].reward,x,.6,z+.4,.22)}
  for(const [key,x,z] of [['pirate',-5.1,1.2],['small',-5.2,4.3],['large',-4.1,4.3],['insurance',4.65,1.2]]){const ids=key==='pirate'?g.pirates.map(p=>p.player):g.spots[key]?[g.spots[key]]:[];ids.forEach((id,i)=>token(dynamic,id,x+i*.8,.52,z));const count=key==='pirate'?2:1;for(let i=ids.length;i<count;i++)spot(dynamic,key,x+i*.8,.5,z,key==='insurance'?'+10':r.spots[key].cost,i===ids.length&&can(key))}
  Object.entries(r.goods).forEach(([key,v],i)=>label(dynamic,v.name+'  '+g.market[key],4.65,.65,3.85+i*.5,.36,v.color));
  (g.boats.length?g.boats:Object.keys(r.goods).slice(0,3).map(good=>({good,pos:0,crew:[],status:null}))).forEach(vessel);
 }
 function resize(){const w=host.clientWidth,h=host.clientHeight;if(!w||!h)return;renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix()}
 function reset(){camera.position.set(7,20,17);if(host.clientWidth/host.clientHeight<.8)camera.position.set(5,26,20);controls.target.set(0,0,0);controls.update();focus=null}
 const ray=new T.Raycaster(),pointer=new T.Vector2();
 function hit(e){const r=renderer.domElement.getBoundingClientRect();pointer.set((e.clientX-r.left)/r.width*2-1,-(e.clientY-r.top)/r.height*2+1);ray.setFromCamera(pointer,camera);return ray.intersectObjects(targets,false)[0]?.object}
 function move(e){const next=hit(e);if(hover!==next){if(hover)hover.userData.ring.material.emissiveIntensity=.38;hover=next;if(hover)hover.userData.ring.material.emissiveIntensity=1.1;renderer.domElement.style.cursor=hover?'pointer':'grab'}}
 function down(e){dragStart={x:e.clientX,y:e.clientY};focus=null}
 function up(e){if(!dragStart||Math.hypot(e.clientX-dragStart.x,e.clientY-dragStart.y)>6)return;const picked=hit(e);if(picked){focus=picked.getWorldPosition(new T.Vector3());onAction(picked.userData.action)}}
 renderer.domElement.addEventListener('pointermove',move);renderer.domElement.addEventListener('pointerdown',down);renderer.domElement.addEventListener('pointerup',up);renderer.domElement.addEventListener('webglcontextlost',lost);
 function lost(e){e.preventDefault();onError('三维画面暂不可用，已切回二维棋盘')}
 const observer=new ResizeObserver(resize);observer.observe(host);resize();reset();
 const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
 function frame(time){if(disposed)return;raf=requestAnimationFrame(frame);if(document.hidden||!host.isConnected||time-lastPaint<(low?50:32))return;lastPaint=time;for(const {root,b,index} of boats){const p=boatPose(current,b,index,clock());root.position.set(...p);root.rotation.z=reduced?0:Math.sin(time*.0017+index)*.035}if(focus){controls.target.lerp(focus,.06);if(controls.target.distanceTo(focus)<.03)focus=null}controls.update();renderer.render(scene,camera)}raf=requestAnimationFrame(frame);
 return {update,reset,isLow:()=>low,quality(){low=!low;renderer.setPixelRatio(low?1:Math.min(devicePixelRatio,1.5));renderer.shadowMap.enabled=!low;resize();return low},dispose(){disposed=true;cancelAnimationFrame(raf);observer.disconnect();controls.dispose();renderer.domElement.removeEventListener('webglcontextlost',lost);clearDynamic();staticRoot.traverse(o=>{o.geometry?.dispose();if(o.material?.map){o.material.map.dispose();o.material.dispose()}});materials.forEach(m=>m.dispose());avatarCache.forEach(t=>t.dispose());renderer.dispose();renderer.forceContextLoss();host.remove()}};
}
