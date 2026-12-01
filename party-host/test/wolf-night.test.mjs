import test from 'node:test';
import assert from 'node:assert/strict';
import {startGame,apply,view} from '../engine.mjs';
const make=(n=8)=>{const g=startGame(Array.from({length:n},(_,i)=>({id:'p'+i,name:'玩家'+i})),'wolf',{moderator:'mod'},n=>n-1);for(const p of g.players)apply(g,p.id,{type:'seen'});apply(g,'mod',{type:'next'},true);return g;};
const propose=(g,id,target)=>apply(g,id,{type:'night',target});
const confirm=(g,id,target)=>apply(g,id,{type:'wolf-confirm',target});
test('unanimous proposals wait for each confirmation, can retract, and a changed proposal invalidates everyone',()=>{
 const g=make();propose(g,'p0','p6');assert.throws(()=>confirm(g,'p0','p6'),/统一/);propose(g,'p1','p7');assert.throws(()=>confirm(g,'p0','p6'),/统一/);propose(g,'p1','p6');assert.equal(g.night.stage,'wolf');assert.equal(g.night.victim,null);
 assert.throws(()=>confirm(g,'p0','p7'),/更新/);assert.throws(()=>apply(g,'p0',{type:'wolf-confirm'}),/更新/);assert.throws(()=>confirm(g,'p2','p6'),/不能确认/);assert.throws(()=>confirm(g,'mod','p6'));
 confirm(g,'p0','p6');assert.ok(view(g,'p1').wolfChoices.find(c=>c.id==='p0').confirmed);assert.equal(g.night.stage,'wolf');
 apply(g,'p0',{type:'wolf-unconfirm',target:'p6'});assert.deepEqual(g.night.wolfConfirmed,[]);confirm(g,'p0','p6');propose(g,'p0','p6');assert.deepEqual(g.night.wolfConfirmed,['p0']);
 propose(g,'p1','p5');assert.deepEqual(g.night.wolfConfirmed,[]);propose(g,'p1','p6');confirm(g,'p1','p6');assert.equal(g.night.stage,'wolf');confirm(g,'p0','p6');assert.equal(g.night.stage,'seer');assert.equal(g.night.victim,'p6');
 assert.deepEqual(view(g,'p0').wolfDecision,{target:'p6',actors:['p0','p1']});assert.equal(view(g,'p1').wolfChoices,undefined);
 assert.throws(()=>propose(g,'p0','p7'));assert.throws(()=>apply(g,'p0',{type:'wolf-unconfirm',target:'p6'}));
});
test('live proposals and locked receipt remain private and survive serialization until dawn',()=>{
 let g=make();propose(g,'p0','p7');propose(g,'p1','p7');confirm(g,'p0','p7');
 g=JSON.parse(JSON.stringify(g));assert.ok(view(g,'p0').wolfChoices.find(c=>c.id==='p0').confirmed);confirm(g,'p1','p7');g=JSON.parse(JSON.stringify(g));
 for(const id of ['p0','p1'])assert.equal(view(g,id).wolfDecision.target,'p7');
 for(const id of ['p2','p3','p4','p5','p6','p7']){assert.equal(view(g,id).wolfDecision,undefined);assert.equal(view(g,id).wolfChoices,undefined);}
 apply(g,'p2',{type:'night',target:'p0'});assert.equal(view(g,'p1').wolfDecision.target,'p7');apply(g,'p3',{type:'night',choice:'heal'});assert.equal(g.phase,'dawn');assert.deepEqual(g.lastResult.dead,[]);assert.equal(view(g,'p0').wolfDecision,undefined);
 apply(g,'mod',{type:'next'},true);apply(g,'mod',{type:'next'},true);for(const id of view(g,'p0').eligibleVoters)apply(g,id,{type:'vote',target:null});apply(g,'mod',{type:'next'},true);assert.equal(g.round,2);assert.equal(g.night.stage,'wolf');assert.deepEqual(g.night.wolfConfirmed,[]);assert.equal(view(g,'p0').wolfDecision,undefined);
});
test('three wolves require three confirmations and a dead wolf cannot participate or inspect the receipt',()=>{
 const g=make(10);for(const id of ['p0','p1','p2'])propose(g,id,'p9');confirm(g,'p0','p9');confirm(g,'p1','p9');assert.equal(g.night.stage,'wolf');confirm(g,'p2','p9');assert.equal(g.night.stage,'seer');
 const h=make();h.players[1].alive=false;propose(h,'p0','p0');assert.throws(()=>confirm(h,'p1','p0'));confirm(h,'p0','p0');assert.equal(h.night.victim,'p0');assert.equal(view(h,'p1').wolfDecision,undefined);assert.deepEqual(view(h,'p0').wolfDecision.actors,['p0']);
});
test('all wolves must explicitly confirm no attack; missing other night roles advance without deadlock',()=>{
 const g=make();propose(g,'p0',null);assert.equal(view(g,'p1').wolfChoices.find(c=>c.id==='p0').selected,true);propose(g,'p1',null);assert.equal(g.night.stage,'wolf');confirm(g,'p0',null);confirm(g,'p1',null);assert.equal(view(g,'p0').wolfDecision.target,null);apply(g,'p2',{type:'night',target:'p0'});apply(g,'p3',{type:'night',choice:'skip'});assert.deepEqual(g.lastResult.dead,[]);
 const h=startGame(Array.from({length:6},(_,i)=>({id:'p'+i,name:'玩家'+i})),'wolf',{wolfRoles:{wolf:1,seer:0,witch:0,hunter:0,villager:5}},n=>n-1);for(const p of h.players)apply(h,p.id,{type:'seen'});apply(h,'p0',{type:'next'},true);propose(h,'p0','p5');assert.equal(h.phase,'night');confirm(h,'p0','p5');assert.equal(h.phase,'dawn');assert.deepEqual(h.lastResult.dead,['p5']);
});
test('saved games without confirmation fields adopt explicit confirmation; already locked old nights get a private receipt',()=>{
 const g=make();delete g.night.wolfConfirmed;delete g.night.wolfDecision;propose(g,'p0','p7');propose(g,'p1','p7');assert.equal(g.night.stage,'wolf');confirm(g,'p0','p7');confirm(g,'p1','p7');delete g.night.wolfDecision;assert.equal(view(g,'p0').wolfDecision.target,'p7');assert.equal(view(g,'p5').wolfDecision,undefined);
});
