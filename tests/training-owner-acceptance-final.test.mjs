import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const engine=require('../game-engine.js');
const logic=require('../dev-site/training-advice-logic.js');
const deck=engine.masterDeck;
const score=engine.scorePlayer;

test('Iris Bomb: three cards in hand and fourth on floor form ONE action, not an Iris discard',()=>{
 const state={hand:['m5-1','m5-2','m5-3','m4-4'],
  floor:['m5-4','m4-2'],humanCaptured:[],computerCaptured:[],armedHandIds:['m5-1','m5-2','m5-3']};
 const group=logic.trainingBombReadyGroups(state,deck);
 assert.equal(group.length,1);
 assert.equal(group[0].month,5);
 assert.deepEqual(new Set(group[0].handIds),new Set(['m5-1','m5-2','m5-3']));
 assert.equal(group[0].floorId,'m5-4');
 const copy=logic.trainingBombReadyReason(5,'en');
 assert.match(copy,/^BOMB!/);
 assert.match(copy,/any of your three Iris cards/);
 assert.match(copy,/all four Iris cards/);
 assert.match(copy,/two blank turns/);
 assert.doesNotMatch(copy,/Discard Iris|Play Iris Plain Stripe onto Iris Single/);
 for(const locale of ['en','ko','es','fr','de','ja','zh'])
  assert.ok(logic.trainingBombReadyReason(5,locale).length>25,locale);
 assert.deepEqual(logic.trainingBombReadyGroups({...state,armedHandIds:[]},deck),[]);
 assert.deepEqual(logic.trainingBombReadyGroups({...state,hand:['m5-1','m5-2']},deck),[]);
 assert.deepEqual(logic.trainingBombReadyGroups({...state,floor:['m4-2']},deck),[]);
 assert.deepEqual(logic.trainingBombReadyGroups(state,deck.filter(c=>c.id!=='m5-4')),[]);
});

test('Cherry Bright: take the only matching table card before opponent can take it',()=>{
 const state={hand:['m3-1','m3-4','m4-4'],floor:['m3-3','m8-3'],
  humanCaptured:[],computerCaptured:[]};
 const reason=logic.familyPairTimingReason('m3-1','m3-3',state,deck,score,
  'en','Cherry Bright','Cherry Single');
 assert.match(reason,/Play Cherry Bright onto Cherry Single/);
 assert.match(reason,/two Cherry cards/);
 assert.equal(reason,'Play Cherry Bright onto Cherry Single. You hold two Cherry cards, so take this capture now.');
 for(const locale of ['en','ko','es','fr','de','ja','zh'])
  assert.ok(logic.familyPairTimingReason('m3-1','m3-3',state,deck,score,
   locale,'Cherry Bright','Cherry Single')?.length>25,locale);
 assert.equal(logic.familyPairTimingReason('m3-1','m3-3',
  {...state,hand:['m3-1','m4-4']},deck,score),null);
 assert.equal(logic.familyPairTimingReason('m3-1','m3-3',
  {...state,humanCaptured:['m3-2']},deck,score),null,
  'never claim opponent can take the family if fourth card already captured');
 assert.equal(logic.familyPairTimingReason('m3-1','m3-3',
  {...state,floor:['m3-3','m3-2']},deck,score),null);
});

test('safe Cherry discard names the conditional Willow 5-Picture threat directly',()=>{
 const state={
  hand:['m3-3','m12-2','m1-2'],floor:['m8-4'],
  humanCaptured:['m3-1','m3-4','m12-1','m12-3'],
  computerCaptured:['m2-1','m4-1','m6-1','m8-2']
 };
 const ranked=logic.safestDiscard(state,deck,score);
 assert.equal(ranked?.choice?.cardId,'m3-3');
 const willow=logic.discardDanger('m12-2',state,deck,score);
 assert.equal(willow.evidence?.matchingId,'m12-4');
 assert.equal(willow.evidence?.category,'pictures');
 assert.equal(willow.evidence?.afterCount,5);
 assert.equal(willow.maximumGain,1);
 const names={
  'm3-3':'Cherry Single','m3-2':'Cherry Red Stripe',
  'm12-2':'Willow Picture','m12-4':'Willow 2x Single',
  'm1-2':'Pine Red Stripe'
 };
 const copy=logic.safestDiscardExplanation(state,deck,score,'en',id=>names[id]||id);
 assert.match(copy,/^Discard Cherry Single\./);
 assert.match(copy,/Discarding Willow Picture could give the computer 1 point by reaching 5 Pictures\. Keep Willow Picture in your hand\./);
 assert.doesNotMatch(copy,/No capture is available|only possible matching card/);
 for(const locale of ['ko','es','fr','de','ja','zh'])
  assert.ok(logic.safestDiscardExplanation(state,deck,score,locale,id=>names[id]||id),locale);
});

test('No-capture reasoning is grounded and never invents a hidden matching card or score',()=>{
 const state={hand:['m3-3','m12-2'],floor:['m8-4'],
  humanCaptured:['m3-1','m3-2','m3-4','m12-1','m12-3','m12-4'],
  computerCaptured:['m2-1','m4-1','m6-1','m8-2']};
 const copy=logic.safestDiscardExplanation(state,deck,score,'en',id=>id);
 assert.ok(copy);
 assert.doesNotMatch(copy,/only possible matching card is/);
 assert.doesNotMatch(copy,/If the computer has/);
 const dangerous={...state,hand:['m12-2'],humanCaptured:['m3-1','m3-2','m3-4','m12-1','m12-3']};
 assert.ok(logic.safestDiscardExplanation(dangerous,deck,score,'en',id=>id));
});

test('Berry timing advice stops after the requested second sentence',()=>{
 const state={hand:['m11-1','m11-3'],floor:['m11-4'],humanCaptured:[],computerCaptured:[]};
 assert.equal(logic.familyPairTimingReason('m11-1','m11-4',state,deck,score,'en',
  'Berry Bright','Berry Single'),
  'Play Berry Bright onto Berry Single. You hold two Berry cards, so take this capture now.');
});

test('verified capture gain names every scoring component and omits fictional points',()=>{
 const state={hand:['m4-4'],floor:['m4-1'],
  humanCaptured:['m2-1','m8-2','m1-3','m1-4','m2-3','m2-4','m3-3','m3-4','m5-3','m5-4','m6-3']};
 assert.equal(logic.verifiedCaptureGain('m4-4','m4-1',state,deck,score,'en'),
  'This pair adds 6 points from 5-BIRDIES + Singles.');
 assert.equal(logic.verifiedCaptureGain('m4-4','m4-1',{...state,humanCaptured:[]},deck,score,'en'),'');
});

test('opening Stripe capture requires an exposed target and a live set',()=>{
 const pick=logic.exposedGoalStripe;
 const visible={hand:['m2-3','m7-3','m7-4'],floor:['m2-2','m7-1'],
  humanCaptured:[],computerCaptured:[]};
 assert.deepEqual(pick(['red-stripes'],visible,deck),{handId:'m2-3',floorId:'m2-2'});
 assert.equal(pick(['blue-stripes'],visible,deck),null);
 assert.equal(pick(['red-stripes'],{...visible,computerCaptured:['m1-2']},deck),null);
 assert.equal(pick(['red-stripes'],{...visible,humanCaptured:['m2-1','m2-4']},deck),null);
});
