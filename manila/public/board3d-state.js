export function boatPoint(g,b,index){
 if(b.status){const docked=g.boats.filter(x=>x.status===b.status),slot=Math.max(0,docked.findIndex(x=>x.good===b.good));return [b.status==='port'?-4.05:4.05,.3,-5.2+slot*1.3]}
 return [(index-1)*1.9,.15,5.6-Math.min(14,Math.max(0,b.pos))*.8];
}
export function boatPose(room,b,index,now){
 const to=boatPoint(room.game,b,index),m=room.motion,from=m?.from?.find(x=>x.good===b.good);
 if(!m?.dice?.some(d=>d.good===b.good)||!from||from.status||now>=m.travelEndsAt)return to;
 const start=boatPoint(room.game,{...b,status:null,pos:from.pos},index);
 const t=Math.max(0,Math.min(1,(now-m.revealAt)/(m.travelEndsAt-m.revealAt)));
 const ease=t*t*(3-2*t);return start.map((v,i)=>v+(to[i]-v)*ease);
}
