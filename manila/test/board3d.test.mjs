import test from 'node:test';
import assert from 'node:assert/strict';
import {boatPoint,boatPose} from '../public/board3d-state.js';
test('3D ship positions preserve lane steps and distinct destination berths',()=>{
 const boats=[{good:'a',pos:14,status:'port'},{good:'b',pos:14,status:'port'},{good:'c',pos:10,status:'yard'}],g={boats};
 assert.deepEqual(boatPoint(g,boats[0],0),[-4.05,.3,-5.2]);assert.notDeepEqual(boatPoint(g,boats[1],1),boatPoint(g,boats[0],0));assert.equal(boatPoint(g,boats[2],2)[0],4.05);
 for(let i=0;i<3;i++)for(let pos=0;pos<=14;pos++)assert.deepEqual(boatPoint(g,{pos},i),[(i-1)*1.9,.15,5.6-pos*.8]);
});
test('3D voyage uses shared reveal/travel timing and never moves already docked ships',()=>{
 const b={good:'a',pos:14,status:'port'},g={boats:[b]},motion={from:[{good:'a',pos:10}],dice:[{good:'a',value:4}],revealAt:100,travelEndsAt:200},r={game:g,motion};
 assert.deepEqual(boatPose(r,b,0,100),[-1.9,.15,-2.4000000000000004]);assert.deepEqual(boatPose(r,b,0,200),boatPoint(g,b,0));
 const middle=boatPose(r,b,0,150);assert.ok(middle[0]<-1.9&&middle[0]>-4.05);
 r.motion.dice=[];assert.deepEqual(boatPose(r,b,0,150),boatPoint(g,b,0));
});
