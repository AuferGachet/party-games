import {randomUUID} from 'node:crypto';
const must=(ok,message)=>{if(!ok)throw Error(message)};
export function normalizeSeats(room){
 const used=new Set();for(const p of room.players){if(!Number.isInteger(p.seat)||p.seat<1||p.seat>13||used.has(p.seat))p.seat=null;else used.add(p.seat)}
 for(const p of room.players)if(!p.seat){p.seat=Array.from({length:13},(_,i)=>i+1).find(n=>!used.has(n));used.add(p.seat)}
 room.players.sort((a,b)=>a.seat-b.seat);room.seatRequests||=[];
}
export function clearSeatRequests(room,ids){room.seatRequests=(room.seatRequests||[]).filter(r=>!ids.includes(r.from)&&!ids.includes(r.to))}
export function seatAction(room,id,a){
 must(!room.game,'发牌后座位锁定，请在下一局开局前换座');must(!room.election,'请在主持人选举结束后调整座位');normalizeSeats(room);
 const me=room.players.find(p=>p.id===id);must(me,'请先加入房间');
 if(a.type==='seat-select'){
  must(Number.isInteger(a.seat)&&a.seat>=1&&a.seat<=13,'请选择 1–13 号座位');must(a.seat!==me.seat,'你已在这个座位');
  const other=room.players.find(p=>p.seat===a.seat);
  if(!other){clearSeatRequests(room,[id]);me.seat=a.seat;normalizeSeats(room);return}
  must(!room.seatRequests.some(r=>[r.from,r.to].includes(id)||[r.from,r.to].includes(other.id)),'你或对方已有待处理的换座请求，请先处理或取消');
  room.seatRequests.push({id:randomUUID(),from:id,to:other.id,fromSeat:me.seat,toSeat:other.seat});return;
 }
 const request=room.seatRequests.find(r=>r.id===a.request);must(request,'请求已处理或失效');
 if(a.type==='seat-cancel'){must(request.from===id,'只能取消自己发出的请求');clearSeatRequests(room,[id]);return}
 must(request.to===id,'只有被邀请的玩家能处理换座请求');
 if(a.type==='seat-reject'){clearSeatRequests(room,[id]);return}
 must(a.type==='seat-accept','未知换座操作');
 const from=room.players.find(p=>p.id===request.from);must(from&&from.seat===request.fromSeat&&me.seat===request.toSeat,'座位已变化，请重新申请');
 [from.seat,me.seat]=[me.seat,from.seat];clearSeatRequests(room,[id,from.id]);normalizeSeats(room);
}
