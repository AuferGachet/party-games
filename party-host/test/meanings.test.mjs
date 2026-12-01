import test from 'node:test';
import assert from 'node:assert/strict';
import {MEANINGS} from '../meanings.mjs';
import {startGame,view} from '../engine.mjs';

test('curated built-in questions are unique four-character words with references',()=>{
 assert.equal(MEANINGS.length,10);
 assert.equal(new Set(MEANINGS.map(q=>q.word)).size,MEANINGS.length);
 for(const q of MEANINGS){assert.match(q.word,/^\p{Script=Han}{4}$/u);assert.ok(q.meaning.length>10);assert.equal(new URL(q.source).protocol,'https:');}
});

test('every built-in answer stays private until reveal, except for truth-holder and moderator',()=>{
 const players=Array.from({length:4},(_,i)=>({id:`p${i}`,name:`玩家${i}`}));
 MEANINGS.forEach((q,index)=>{
  const g=startGame(players,'meaning',{moderator:'mod'},n=>n===MEANINGS.length?index:0);
  assert.equal(g.word,q.word);
  for(const phase of ['reveal','explain','discuss','vote']){
   g.phase=phase;
   for(const p of players){
    const v=view(g,p.id);
    assert.equal(v.answer,undefined);
    assert.equal(v.card.meaning,p.id===g.truth?q.meaning:undefined);
    if(p.id!==g.truth)assert.ok(!JSON.stringify(v).includes(q.meaning),'non-holder must not receive answer');
    assert.ok(!JSON.stringify(v).includes(q.source),'reference must not expose the answer early');
   }
   assert.equal(view(g,'mod').answer.meaning,q.meaning);
  }
  g.phase='finished';
  for(const p of players){const v=view(g,p.id);assert.equal(v.answer.meaning,q.meaning);assert.equal(v.answer.source,q.source);}
 });
});
