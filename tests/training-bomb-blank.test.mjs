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

test('zero regular hand cards with two Bomb blanks has explicit empty-hand advice',()=>{
 assert.equal(logic.recommendBombBlank({
  hand:[],floor:['m1-1','m5-2'],availableBlankTurns:2
 }),true);
 const text=logic.bombBlankText('en',{noRealCards:true});
 assert.equal(text,'You have no regular cards left. Use a Bomb blank turn to flip a card from the deck.');
 assert.doesNotMatch(text,/keep your real cards|cannot capture/i);
 assert.equal(logic.recommendBombBlank({
  hand:[],floor:[],availableBlankTurns:0
 }),false);
});
test('blank-only and ordinary blank recommendations remain localized and distinct',()=>{
 for(const locale of ['en','ko','es','fr','de','ja','zh']){
  const empty=logic.bombBlankText(locale,{noRealCards:true});
  const ordinary=logic.bombBlankText(locale);
  assert.ok(empty.length>20,locale);
  assert.notEqual(empty,ordinary,locale);
 }
 assert.equal(logic.bombBlankText('unknown',{noRealCards:true}),
  logic.bombBlankText('en',{noRealCards:true}));
});
