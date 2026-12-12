import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {choose}=require('../dev-site/training-shaken-priority.js');
const engine=require('../game-engine.js');
const input={revealedGroups:[{cardIds:['m4-1','m4-2','m4-3']}],handIds:['m4-4','m10-3'],
 floorIds:['m4-1','m10-2'],recommendedHandId:'m10-3',recommendedFloorId:'m10-2',
 deck:engine.masterDeck,scorePlayer:engine.scorePlayer,ownCapturedIds:[],opponentCapturedIds:[]};
const expected={handId:'m4-4',floorId:'m4-1',month:4};
test('deny recovery of an actually revealed opponent Shake card',()=>assert.deepEqual(choose(input),expected));
test('also explain the priority when the native choice already matches or recommends a discard',()=>{
 assert.deepEqual(choose({...input,recommendedHandId:'m4-4',recommendedFloorId:'m4-1'}),expected);
 assert.deepEqual(choose({...input,recommendedFloorId:null}),expected);
});
test('no guessed Shake from multiplier or partial reveal; require actual fourth card and target',()=>{
 for(const v of [{revealedGroups:[]},{revealedGroups:[{cardIds:['m4-1','m4-2']}]},
 {revealedGroups:[{cardIds:['m4-1','m4-1','m4-2']}]},{handIds:['m10-3']},
 {floorIds:['m10-2']},{handIds:['m4-2','m10-3']},
 {revealedGroups:[{cardIds:['m4-2','m4-3','m4-4']}]}
 ])assert.equal(choose({...input,...v}),null);
});
test('do not claim denial if the other two revealed cards are already captured',()=>{
 assert.equal(choose({...input,ownCapturedIds:['m4-2'],opponentCapturedIds:['m4-3']}),null);
});
test('urgent third Bright outranks ordinary Shake denial',()=>{
 const v={...input,handIds:['m4-4','m11-2'],floorIds:['m4-1','m11-1'],
 ownCapturedIds:['m1-1','m3-1'],recommendedHandId:'m4-4',recommendedFloorId:'m4-1'};
 assert.deepEqual(choose(v),{handId:'m11-2',floorId:'m11-1',month:11,criticalAlternative:true});
});
test('complete Blue Stripes before ordinary denial',()=>{
 assert.deepEqual(choose({...input,ownCapturedIds:['m6-2','m9-2']}),
 {handId:'m10-3',floorId:'m10-2',month:10,criticalAlternative:true});
});
test('a potential opponent winning capture can outrank ordinary denial',()=>{
 const v={...input,handIds:['m4-4','m10-3'],floorIds:['m4-1','m10-2'],
 opponentCapturedIds:['m1-1','m3-1','m8-1','m6-2','m9-2','m1-2','m2-2','m5-2']};
 // Check actual native score to ensure the fixture demonstrates the threat.
 const captured=v.opponentCapturedIds.map(id=>engine.masterDeck.find(c=>c.id===id));
 assert.equal(engine.scorePlayer({captured,gukjinMode:'animal'}).total,4);
 assert.equal(choose(v)?.floorId,'m10-2');
});
