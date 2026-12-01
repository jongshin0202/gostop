import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const logic=require('../dev-site/training-advice-logic.js');

test('one Rose hand card with two Rose table targets is a target choice, not two secured future moves',()=>{
 const engine=require('../game-engine.js');
 const v={hand:['m6-3'],floor:['m6-4','m6-2'],
  humanCaptured:[],computerCaptured:['m6-1']};
 const r=logic.captureComparison(v,'m6-3','m6-4',engine.masterDeck,engine.scorePlayer);
 assert.equal(r.matchingHandCount,1);
 assert.equal(r.selected.h,r.alternative.h);
 assert.equal(r.selected.targetType,'pi');
 assert.equal(r.alternative.targetType,'ribbon');
 const copy=logic.captureComparisonCopy('Rose Single','Rose Blue Stripe',r,'en');
 assert.match(copy,/only matching hand card/);
 assert.match(copy,/Single rather than the Stripe/);
 assert.doesNotMatch(copy,/Both|remains available|secured/i);
 assert.equal(logic.onlyCaptureOption(v),null,'two table targets are distinct captures');
});

test('Vine Bird and Rose flower both match their hand cards',()=>{
 const visible={hand:['m4-4','m6-2'],floor:['m8-1','m4-1','m12-2','m6-3']};
 const captures=logic.captureOptions(visible);
 assert.deepEqual(captures,[
  {handId:'m4-4',floorId:'m4-1'},
  {handId:'m6-2',floorId:'m6-3'}
 ]);
 assert.equal(logic.onlyCaptureOption(visible),null);
});
test('one real capture is the only option only when precisely one hand/floor pair matches',()=>{
 assert.deepEqual(logic.onlyCaptureOption({hand:['m4-4','m6-2'],floor:['m4-1','m8-1']}),
  {handId:'m4-4',floorId:'m4-1'});
});
test('same-family multiple table cards also disprove exclusive capture',()=>{
 assert.equal(logic.onlyCaptureOption({hand:['m6-2'],floor:['m6-3','m6-4']}),null);
 assert.equal(logic.captureOptions({hand:['m6-2'],floor:['m6-3','m6-4']}).length,2);
});

test('Vine Plain Stripe capture reaching 5 Stripes earns one point in Training explanation',()=>{
 const engine=require('../game-engine.js');
 const v={hand:['m4-2','m12-1'],floor:['m4-3','m11-3'],
  humanCaptured:['m1-2','m6-2','m7-2','m9-2'],computerCaptured:[]};
 const reason=logic.immediateStripePointReason('m4-2','m4-3',v,
  engine.masterDeck,engine.scorePlayer,'en','Vine Plain Stripe','Vine Single');
 assert.equal(reason,
  'Play Vine Plain Stripe onto Vine Single. This increases your Stripes from 4 to 5 and earns 1 point.');
 for(const locale of ['en','ko','es','fr','de','ja','zh'])
  assert.ok(logic.immediateStripePointReason('m4-2','m4-3',v,
   engine.masterDeck,engine.scorePlayer,locale,'Vine Plain Stripe','Vine Single'));
 assert.equal(logic.immediateStripePointReason('m4-2','m4-3',
  {...v,humanCaptured:['m1-2','m6-2','m7-2']},engine.masterDeck,engine.scorePlayer),null);
 assert.equal(logic.immediateStripePointReason('m4-2','m4-3',
  {...v,floor:[]},engine.masterDeck,engine.scorePlayer),null);
});

test('six-to-seven Stripe gain: two Vine hand cards with one Vine floor match',()=>{
 const engine=require('../game-engine.js');
 const visible={
  hand:['m4-1','m4-2','m3-1'],floor:['m4-3','m5-2'],
  humanCaptured:['m1-2','m2-2','m3-2','m6-2','m7-2','m9-2'],
  computerCaptured:[]
 };
 assert.equal(logic.captureOptions(visible).length,2);
 const result=logic.immediateStripePointReason('m4-2','m4-3',visible,
  engine.masterDeck,engine.scorePlayer,'en','Vine Plain Stripe','Vine Single');
 assert.equal(result,'Play Vine Plain Stripe onto Vine Single. This increases your Stripes from 6 to 7 and earns 1 point.');
 assert.equal(logic.immediateStripePointReason('m4-1','m4-3',visible,
  engine.masterDeck,engine.scorePlayer,'en','Vine Bird Picture','Vine Single'),null);
});
