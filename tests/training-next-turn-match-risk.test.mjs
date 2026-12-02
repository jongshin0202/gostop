import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';

const require=createRequire(import.meta.url);
const logic=require('../dev-site/training-go-stop-advice.js');
const engine=require('../game-engine.js');
const deck=engine.masterDeck;
const labels=require('../dev-site/training-card-labels.js');

test('GO screenshot: visible Willow hand/table pair is explicitly named, but not guaranteed to score',()=>{
 const scene={handIds:['m12-1'],floorIds:['m12-4'],
  ownCapturedIds:[],opponentCapturedIds:[],deck};
 const match=logic.nextTurnMatch(scene);
 assert.ok(match);
 assert.equal(match.month,12);
 assert.equal(match.locked,false);
 const message=logic.goWithMatchingCardReason('en',match,{
  opponentCeiling:4,
  handName:labels.label(match.handId,deck,'en'),
  floorName:labels.label(match.floorId,deck,'en')
 });
 assert.match(message,/GO\./);
 assert.match(message,/computer can reach at most 4 points next turn/);
 assert.match(message,/your Willow .* can capture Willow .*\./);
 assert.doesNotMatch(message,/guaranteed|earn(?:s)? 1 point|All four/);
});

test('matched cards become locked only when all four same-month cards are public',()=>{
 const scene={handIds:['m12-1'],floorIds:['m12-4'],
  ownCapturedIds:['m12-2'],opponentCapturedIds:['m12-3'],deck};
 const match=logic.nextTurnMatch(scene);
 assert.equal(match.locked,true);
 const copy=logic.goWithMatchingCardReason('en',match,{
  opponentCeiling:4,handName:'Willow Bright',floorName:'Willow Single'
 });
 assert.match(copy,/Willow is locked in and secured/);
 assert.equal(logic.nextTurnMatch({...scene,opponentCapturedIds:[]}).locked,false);
 assert.equal(logic.nextTurnMatch({...scene,floorIds:['m11-3']}),null);
});

test('STOP with no hand-table match and plausible two-turn seven-point computer route',()=>{
 const common={opponentScore:4,playerScore:8,hasMatch:false,
  remainingHand:2,publicOneTurnCeiling:6,opponentCanFinish:false};
 assert.equal(logic.bankAgainstTwoTurnThreat(common),true);
 assert.equal(logic.bankAgainstTwoTurnThreat({...common,opponentScore:3,
  publicOneTurnCeiling:4}),false);
 assert.equal(logic.bankAgainstTwoTurnThreat({...common,hasMatch:true}),false);
 assert.equal(logic.bankAgainstTwoTurnThreat({...common,playerScore:6}),false);
 assert.equal(logic.bankAgainstTwoTurnThreat({...common,remainingHand:0}),false);
 assert.equal(logic.bankAgainstTwoTurnThreat({...common,opponentScore:2}),false);
 assert.equal(logic.bankAgainstTwoTurnThreat({...common,opponentCanFinish:true,
  publicOneTurnCeiling:null}),true);
 assert.match(logic.twoTurnStopReason('en',4,8),/within two turns/);
 assert.match(logic.twoTurnStopReason('en',4,8),/Bank your 8 points/);
});

test('match and no-match advice remain localized in all seven supported languages',()=>{
 const locked=logic.nextTurnMatch({handIds:['m6-1'],floorIds:['m6-4'],
  ownCapturedIds:['m6-2','m6-3'],deck});
 assert.equal(locked?.locked,true);
 for(const locale of ['en','ko','es','fr','de','ja','zh']){
  const go=logic.goWithMatchingCardReason(locale,locked,{
   opponentCeiling:4,handName:'Rose Picture',floorName:'Rose Single'
  });
  const stop=logic.twoTurnStopReason(locale,4,8);
  assert.ok(go?.length>45,locale);
  assert.ok(stop?.length>15,locale);
  assert.ok(go.includes('Rose'),locale);
  assert.ok(stop.includes('8'),locale);
 }
});

test('GO copy uses the frozen settlement bonus and exponential multiplier',()=>{
 assert.equal(logic.goValueReason('en',0,engine),'Banking after this GO adds 1 point.');
 assert.equal(logic.goValueReason('en',1,engine),'Banking after this GO adds 2 points.');
 assert.equal(logic.goValueReason('en',2,engine),'Banking after this GO multiplies the base score by 2.');
 assert.equal(logic.goValueReason('en',3,engine),'Banking after this GO multiplies the base score by 4.');
});
