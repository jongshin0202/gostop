import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const logic=require('../dev-site/training-advice-logic.js');

test('Bomb blank wins over discarding Vine Single when Hill and Cherry cannot be captured',()=>{
 assert.equal(logic.recommendBombBlank({
  hand:['m4-4','m10-2'],floor:['m8-4','m3-3'],availableBlankTurns:2
 }),true);
 assert.match(logic.bombBlankText('en'),/blank Bomb turn/);
 assert.match(logic.bombBlankText('en'),/keep your real cards/);
});
test('capture available: do not use blank in place of an immediate capture',()=>{
 assert.equal(logic.recommendBombBlank({
  hand:['m4-4','m10-2'],floor:['m8-4','m4-2'],availableBlankTurns:2
 }),false);
});
test('no available blank or disabled blanks: retain ordinary advice',()=>{
 assert.equal(logic.recommendBombBlank({
  hand:['m4-4'],floor:['m8-4'],availableBlankTurns:0
 }),false);
 assert.equal(logic.recommendBombBlank({
  hand:['m4-4'],floor:['m8-4']
 }),false);
});
test('blank advice uses recognized visible cards and is localized',()=>{
 assert.equal(logic.recommendBombBlank({
  hand:['unknown'],floor:['m8-4'],availableBlankTurns:1
 }),false);
 assert.match(logic.bombBlankText('ko'),/실제 손패/);
 assert.match(logic.bombBlankText('ja'),/手札/);
 assert.equal(logic.bombBlankText('unsupported'),logic.bombBlankText('en'));
});

test('no regular cards and two playable Bomb blanks produce explicit card-debt guidance',()=>{
 assert.equal(logic.recommendBombBlank({hand:[],floor:['m2-2'],availableBlankTurns:2}),true);
 assert.match(logic.bombOnlyText('en'),/no hand cards left/i);
 assert.match(logic.bombOnlyText('en'),/Play a blank Bomb card/);
 assert.doesNotMatch(logic.bombOnlyText('en'),/keep your real cards/i);
 for(const lang of ['en','ko','es','fr','de','ja','zh']){
  const text=logic.bombOnlyText(lang);
  assert.equal(typeof text,'string');
  assert.ok(text.length>15,lang);
 }
 assert.equal(logic.bombOnlyText('unsupported'),logic.bombOnlyText('en'));
});

test('Bomb readiness requires positive native armed evidence, not matching triple geometry',()=>{
 const deck=[...Array.from({length:4},(_,i)=>({id:'m8-'+(i+1),month:8})),
  ...Array.from({length:4},(_,i)=>({id:'m6-'+(i+1),month:6}))];
 const v={hand:['m8-2','m8-3','m8-4','m6-1','m6-2','m6-3'],floor:['m8-1','m6-4']};
 assert.equal(logic.trainingTripleMatchGroups(v,deck).length,2);
 assert.deepEqual(logic.trainingBombReadyGroups(v,deck),[]);
 assert.deepEqual(logic.trainingBombReadyGroups({...v,armedHandIds:[]},deck),[]);
 assert.deepEqual(logic.trainingBombReadyGroups({...v,armedHandIds:['m8-2','m8-3']},deck),[]);
 assert.deepEqual(logic.trainingBombReadyGroups({...v,armedHandIds:['m6-1','m6-2','m6-3']},deck).map(g=>g.month),[6]);
 assert.deepEqual(logic.trainingBombReadyGroups({...v,armedHandIds:v.hand},deck).map(g=>g.month),[6,8]);
 assert.equal(logic.trainingNormalTripleReason('m8-2','m8-1',{...v,armedHandIds:[]},deck,'en','Hill Picture','Hill Bright'),'Play Hill Picture onto Hill Bright. A Bomb is not allowed for this family.');
 assert.equal(logic.trainingNormalTripleReason('m8-2','m8-1',{...v,armedHandIds:v.hand},deck,'en'),null);
});
