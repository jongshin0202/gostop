import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const engine=require('../game-engine.js');
const logic=require('../dev-site/training-advice-logic.js');
const deck=engine.masterDeck;
const baseCaptured=[
 'm1-1',                        // one Bright
 'm7-1','m8-2','m10-1',          // three Pictures; no 5-BIRDIES route
 'm3-2','m9-2',                  // one Red and one Blue Stripe
 'm1-3','m2-3','m3-3','m4-3','m6-3','m12-4' // six physical Singles, one 2x
];
const observed=computerCaptured=>({
 hand:['m3-4','m5-3'],floor:['m1-4','m7-3'],
 humanCaptured:[],computerCaptured
});
test('reported case: six Singles (one 2x), 3 Pictures, 2 unrelated Stripes and one Bright cannot score by taking Iris Single',()=>{
 const state=observed(baseCaptured);
 const risk=logic.discardDanger('m5-3',state,deck,engine.scorePlayer);
 assert.equal(risk.maximumGain,0);
 assert.equal(risk.evidence,null);
 assert.equal(logic.riskyDiscardCopy('Cherry Single','Iris Single',risk,'en'),null);
 const best=logic.safestDiscard(state,deck,engine.scorePlayer);
 assert.ok(best);
 assert.equal(best.choice.maximumGain,0);
});
test('six physical Singles with TWO 2x cards can score: only a verified Iris Single capture earns a warning',()=>{
 const changed=baseCaptured.map(id=>id==='m6-3'?'m11-3':id);
 const state=observed(changed);
 const risk=logic.discardDanger('m5-3',state,deck,engine.scorePlayer);
 assert.equal(risk.maximumGain,1);
 assert.equal(risk.evidence?.matchingId,'m5-4');
 assert.equal(risk.evidence?.category,'singles');
 assert.equal(risk.evidence?.beforeCount,8);
 assert.equal(risk.evidence?.afterCount,10);
 const text=logic.riskyDiscardCopy('Cherry Single','Iris Single',risk,'en','Iris Single');
 assert.match(text,/If the computer has Iris Single/);
 assert.match(text,/10 effective Singles for 1 point/);
 assert.doesNotMatch(text,/1 immediate points/);
});
test('a captured Gukjin converted to 2 Singles can change the threshold, but the rationale must identify the scoring category',()=>{
 const state=observed(baseCaptured.map(id=>id==='m10-1'?'m9-1':id));
 const risk=logic.discardDanger('m5-3',state,deck,engine.scorePlayer);
 if(risk.maximumGain>0){
  assert.equal(risk.evidence?.category,'singles');
  assert.equal(risk.evidence?.opponentScoringMode,'pi');
  assert.match(logic.riskyDiscardCopy('Cherry Single','Iris Single',risk,'en','Iris Single'),/effective Singles/);
 }
});
test('three Blue Stripes remain a verified urgent scoring threat, with a specific conditional explanation',()=>{
 const state={hand:['m9-2','m3-3'],floor:['m6-3'],humanCaptured:[],
  computerCaptured:['m6-2','m10-2']};
 const risk=logic.discardDanger('m9-2',state,deck,engine.scorePlayer);
 assert.ok(risk.maximumGain>=3);
 assert.equal(risk.bonus,'blue');
 assert.ok(risk.evidence?.matchingId);
 const text=logic.riskyDiscardCopy('Cherry Single','Star Blue Stripe',risk,'en','Star Single');
 assert.match(text,/If the computer has Star Single/);
 assert.match(text,/three Blue Stripes for 3 points/);
});
test('invalid scoring results never justify a warning or an unsupported recommendation',()=>{
 const state=observed(baseCaptured);
 const risk=logic.discardDanger('m5-3',state,deck,()=>({total:NaN}));
 assert.equal(risk.maximumGain,0);
 assert.equal(risk.evidence,null);
 assert.equal(logic.riskyDiscardCopy('Cherry Single','Iris Single',risk,'en'),null);
});

test('owner case: safer Daisy Sake Cup discard explains that it is locked in for next turn',()=>{
 const state={
  hand:['m9-1','m9-2','m4-2'],
  floor:['m1-2','m12-4'],
  humanCaptured:['m9-3','m9-4'],
  computerCaptured:['m1-3','m2-3','m3-3','m5-3','m6-3','m7-3',
   'm8-3','m10-3','m11-2']
 };
 const result=logic.safestDiscard(state,deck,engine.scorePlayer);
 assert.equal(result?.choice?.cardId,'m9-1');
 const risk=logic.discardDanger('m4-2',state,deck,engine.scorePlayer);
 assert.ok(risk.maximumGain>0,'discarding Vine Plain Stripe should offer Singles scoring risk');
 assert.equal(logic.securedDiscard({...state,cardId:'m9-1'}),true);
 const locked=logic.lockedDiscardReason('m9-1',state,deck,'en','Daisy Sake Cup');
 assert.match(locked,/Daisy Sake Cup is locked in/);
 assert.match(locked,/your other Daisy card/);
 assert.match(locked,/next turn/);
 const riskText=logic.riskyDiscardCopy('Daisy Sake Cup','Vine Plain Stripe',
  risk,'en','Vine Single');
 assert.match(riskText,/Discard Daisy Sake Cup instead/);
 assert.match(riskText,/Vine Single/);
 const combined=riskText+' '+locked;
 assert.match(combined,/Daisy Sake Cup is locked in/);
 assert.match(combined,/next turn/);
});
test('locked-in discard wording is gated by complete visible family and translated',()=>{
 const state={
  hand:['m9-1','m9-2'],floor:['m1-3'],
  humanCaptured:['m9-3'],computerCaptured:['m9-4']
 };
 for(const language of ['en','ko','es','fr','de','ja','zh']){
  const copy=logic.lockedDiscardReason('m9-1',state,deck,language,'Daisy Sake Cup');
  assert.ok(copy&&copy.includes('Daisy Sake Cup'),language);
 }
 assert.equal(logic.lockedDiscardReason('m9-1',
  {...state,computerCaptured:[]},deck,'en','Daisy Sake Cup'),null);
 assert.equal(logic.lockedDiscardReason('m9-1',
  {...state,floor:['m9-3'],humanCaptured:[]},deck,'en','Daisy Sake Cup'),null);
 assert.equal(logic.lockedDiscardReason('m9-1',
  {...state,hand:['m9-1']},deck,'en','Daisy Sake Cup'),null);
 const invalidDeck=deck.filter(card=>card.id!=='m9-4');
 assert.equal(logic.lockedDiscardReason('m9-1',state,invalidDeck,'en','Daisy Sake Cup'),null);
});

test('Hill Single warning separates five Birdies points from one Single point',()=>{
 const v={hand:['m8-3','m12-4','m12-1'],floor:[],humanCaptured:['m12-2','m12-3','m8-4'],
 computerCaptured:['m2-1','m4-1','m1-3','m1-4','m2-3','m2-4','m3-3','m3-4','m5-3','m6-3','m11-3']};
 const risk=logic.discardDanger('m8-3',v,deck,engine.scorePlayer);
 assert.equal(risk.evidence.matchingId,'m8-2');
 assert.equal(risk.maximumGain,6);
 assert.equal(risk.bonus,'godori');
 assert.deepEqual(risk.evidence.breakdown,[{category:'singles',points:1,afterCount:11,beforeCount:10},{category:'godori',points:5}]);
 const copy=logic.riskyDiscardCopy('Willow 2x Single','Hill Single',risk,'en','Hill Bird Picture');
 assert.match(copy,/5-BIRDIES for 5 points/);
 assert.match(copy,/1 point from effective Singles/);
 assert.match(copy,/total gain: 6 points/);
 assert.doesNotMatch(copy,/11 effective Singles for 6 points/);
});
test('equivalent Star Singles are both valid; unlike types and unknown families are not',()=>{
 const v={hand:['m10-1','m10-2'],floor:['m10-3','m10-4']};
 assert.deepEqual(logic.equivalentFloorTargets('m10-2','m10-3',v,deck),v.floor);
 assert.match(logic.equivalentFloorCopy('Star Blue Stripe','Star Single'),/either Star Single/);
 assert.deepEqual(logic.equivalentFloorTargets('m10-2','m10-3',{...v,hand:['m10-2']},deck),[]);
 assert.deepEqual(logic.equivalentFloorTargets('m10-3','m10-1',{hand:['m10-3','m10-4'],floor:['m10-1','m10-2']},deck),[]);
});

test('all risky discards: explain unavoidable minimum risk rather than contradicting the recommendation',()=>{
 const visible={hand:['m6-3','m9-3'],floor:['m8-1','m5-2'],humanCaptured:[],
 computerCaptured:['m1-3','m1-4','m2-3','m2-4','m3-3','m3-4','m4-3','m4-4','m5-3']};
 const rank=logic.safestDiscard(visible,deck,engine.scorePlayer,'m6-3');
 assert.equal(rank.choice.maximumGain,2);
 assert.ok(rank.alternatives.every(r=>r.maximumGain>=rank.choice.maximumGain));
 const names=id=>id==='m6-3'?'Rose Single':'Daisy Single';
 const copy=logic.safestDiscardExplanation(visible,deck,engine.scorePlayer,'en',names,rank);
 assert.match(copy,/^Discard (Rose|Daisy) Single\./);
 assert.match(copy,/Every available discard risks giving the computer points/);
 assert.match(copy,/limits the possible gain from a matching capture to 2 points/);
 assert.doesNotMatch(copy,new RegExp('Discarding '+names(rank.choice.cardId)+' could give'));
 assert.match(copy,/Discarding Daisy Single could give the computer 3 points/);
 for(const locale of ['en','ko','es','fr','de','ja','zh'])assert.ok(logic.safestDiscardExplanation(visible,deck,engine.scorePlayer,locale,names,rank));
});
test('a safe discard must beat a risky native recommendation and explain the rejected card, not the chosen one',()=>{
 const visible={hand:['m6-3','m9-3'],floor:['m8-1','m5-2'],humanCaptured:['m9-1','m9-2','m9-4'],
 computerCaptured:['m1-3','m1-4','m2-3','m2-4','m3-3','m3-4','m4-3','m4-4','m5-3']};
 const rank=logic.safestDiscard(visible,deck,engine.scorePlayer,'m6-3');
 assert.equal(rank.choice.cardId,'m9-3');assert.equal(rank.choice.maximumGain,0);
 const names=id=>id==='m6-3'?'Rose Single':'Daisy Single';
 const copy=logic.safestDiscardExplanation(visible,deck,engine.scorePlayer,'en',names,rank);
 assert.match(copy,/^Discard Daisy Single\./);
 assert.match(copy,/Discarding Rose Single could give the computer/);
 assert.doesNotMatch(copy,/Discarding Daisy Single could give/);
});
test('a sole risky discard explains that there is no alternative',()=>{
 const visible={hand:['m6-3'],floor:['m8-1'],humanCaptured:[],
 computerCaptured:['m1-3','m1-4','m2-3','m2-4','m3-3','m3-4','m4-3','m4-4','m5-3']};
 const copy=logic.safestDiscardExplanation(visible,deck,engine.scorePlayer,'en',()=> 'Rose Single');
 assert.match(copy,/This is your only discard; if the computer can match it/);
 assert.doesNotMatch(copy,/Discarding Rose Single could give/);
});

test('equal positive discard risks never warn against the recommended card',()=>{
 const visible={hand:['m6-3','m10-3'],floor:['m8-1','m5-2'],humanCaptured:[],
 computerCaptured:['m1-3','m1-4','m2-3','m2-4','m3-3','m3-4','m4-3','m4-4','m5-3']};
 const rank=logic.safestDiscard(visible,deck,engine.scorePlayer,'m6-3');
 assert.equal(rank.choice.maximumGain,2);assert.equal(rank.alternatives[0].maximumGain,2);
 const names=id=>id==='m6-3'?'Rose Single':'Star Single';
 const copy=logic.safestDiscardExplanation(visible,deck,engine.scorePlayer,'en',names,rank);
 assert.match(copy,/Every available discard risks giving the computer points/);
 assert.doesNotMatch(copy,/Discarding Rose Single could give/);
 assert.match(copy,/limits the possible gain from a matching capture to 2 points/);
});

test('preserve sole Pine match for an unseen Pine Bright among equally safe discards',()=>{
 const v={hand:['m1-3','m3-3','m3-4','m7-1'],floor:[],humanCaptured:[],computerCaptured:[]};
 const rank=logic.safestDiscard(v,deck,engine.scorePlayer,'m1-3');
 assert.notEqual(rank.choice.cardId,'m1-3');
 assert.equal(rank.alternatives.find(r=>r.cardId==='m1-3').future.targetId,'m1-1');
 const labels=id=>({'m1-3':'Pine Single','m1-1':'Pine Bright','m3-3':'Cherry Single','m3-4':'Cherry Single','m7-1':'Bush Picture'})[id]||id;
 const copy=logic.safestDiscardExplanation(v,deck,engine.scorePlayer,'en',labels,rank);
 assert.match(copy,/Keep Pine Single to preserve the chance to capture Pine Bright if it appears on the table/);
 assert.doesNotMatch(copy,/locked in/);
 const taken={...v,computerCaptured:['m1-1']};
 assert.equal(logic.safestDiscard(taken,deck,engine.scorePlayer,'m1-3').alternatives.find(r=>r.cardId==='m1-3')?.future||null,null);
});
test('multi-category discard explanation itemizes the actual scoring components',()=>{
 const v={hand:['m8-3','m12-4','m12-1'],floor:[],humanCaptured:['m12-2','m12-3','m8-4'],
 computerCaptured:['m2-1','m4-1','m1-3','m1-4','m2-3','m2-4','m3-3','m3-4','m5-3','m6-3','m11-3']};
 const labels=id=>id==='m8-3'?'Hill Single':id==='m12-4'?'Willow 2x Single':'Willow Bright';
 const copy=logic.safestDiscardExplanation(v,deck,engine.scorePlayer,'en',labels);
 assert.match(copy,/5-BIRDIES for 5 points/);assert.match(copy,/1 point from effective Singles/);assert.match(copy,/total gain: 6 points/);
});
