const test=require('node:test');
const assert=require('node:assert/strict');
const engine=require('../game-engine.js');
const logic=require('../dev-site/training-advice-logic.js');
const deck=engine.masterDeck;
const ready={hand:['m7-1','m7-2','m7-3','m3-4'],
 floor:['m7-4','m3-3'],armedHandIds:['m7-1','m7-2','m7-3']};
test('locked Bush Bomb is deferred while another capture is available',()=>{
 assert.equal(logic.trainingBombReadyGroups(ready,deck).length,1);
 assert.deepEqual(logic.trainingNonBombCaptureOptions(ready,deck),[{handId:'m3-4',floorId:'m3-3'}]);
 assert.deepEqual(logic.trainingNonBombCaptureOptions({...ready,floor:['m7-4']},deck),[]);
 assert.equal(logic.trainingBombReadyGroups({...ready,floor:['m7-4']},deck).length,1);
 assert.equal(logic.trainingNonBombCaptureOptions({...ready,armedHandIds:[]},deck).length,4,
  'an unarmed triple is a normal capture, not a Bomb');
 for(const locale of ['en','ko','es','fr','de','ja','zh']){
  const text=logic.trainingDeferredBombReason('Cherry Single','Cherry Single',locale);
  assert.match(text,/Cherry Single/);assert.ok(text.length>40);
 }
});
test('multiple locked Bombs are all deferred while another capture exists',()=>{
 const two={hand:[...ready.hand,'m5-1','m5-2','m5-3'],floor:[...ready.floor,'m5-4'],
  armedHandIds:[...ready.armedHandIds,'m5-1','m5-2','m5-3']};
 assert.equal(logic.trainingBombReadyGroups(two,deck).length,2);
 assert.deepEqual(logic.trainingNonBombCaptureOptions(two,deck),[{handId:'m3-4',floorId:'m3-3'}]);
});
