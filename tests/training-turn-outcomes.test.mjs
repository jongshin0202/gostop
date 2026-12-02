import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const engine=require('../game-engine.js');
const turn=require('../dev-site/training-turn-outcomes.js');
const computer=require('../dev-site/training-computer-go-stop.js');
const logic=require('../dev-site/training-advice-logic.js');

test('5-BIRDIES from two existing birds plus table bird is counted as FIVE extra points',()=>{
 const observed=turn.assessTwoSides({
  deck:engine.masterDeck,floorIds:['m8-2','m9-3'],
  ownHandIds:['m12-3'],ownCapturedIds:[],
  opponentCapturedIds:['m2-1','m4-1'],
  opponentHandSize:3,opponentScore:2,ownScore:7,scorePlayer:engine.scorePlayer
 });
 assert.ok(observed);
 assert.ok(observed.opponentCeiling>=7,'opponent score 2 + Godori 5 must be at least 7');
 assert.equal(observed.opponentCanFinish,true);
 assert.ok(observed.opponentBest?.captureIds.some(id=>id==='m8-2'));
});
test('two captured Blue Stripes and one bird can gain eight points via play and draw',()=>{
 const out=turn.enumerateTurn({
  deck:engine.masterDeck,
  floorIds:['m8-2','m10-2'],actingCapturedIds:['m2-1','m4-1','m6-2','m9-2'],
  otherCapturedIds:['m1-3','m3-3'],knownHandIds:['m11-3'],
  actingHandSize:4,currentScore:2,scorePlayer:engine.scorePlayer
 });
 assert.ok(out.ceiling>=10,'5 BIRDIES + 3 Blue Stripes plus 2 already scored = 10');
 assert.equal(out.possibleFinish,true);
 assert.ok(out.scenarios>0);
});
test('unseen play and drawn card can form a Jjok capture even with an empty floor',()=>{
 const out=turn.enumerateTurn({deck:engine.masterDeck,floorIds:[],
  actingCapturedIds:['m1-3','m2-3','m3-3','m4-3','m5-3','m6-3','m7-3','m8-3','m9-3'],
  actingHandSize:2,currentScore:0,scorePlayer:engine.scorePlayer});
 assert.ok(out.ceiling>=1,'Jjok plus another Single can cross the ten-Single threshold');
});
test('visible three-card stack and Bomb are modeled without guessing hidden identity',()=>{
 const out=turn.enumerateTurn({deck:engine.masterDeck,floorIds:['m3-1'],
  actingCapturedIds:['m1-3','m2-3','m4-3','m5-3','m6-3','m7-3','m8-3','m9-3','m10-3'],
  otherCapturedIds:[],actingHandSize:3,
  currentScore:0,scorePlayer:engine.scorePlayer});
 assert.ok(out.scenarios>0);
 assert.ok(out.best);
});
test('dangerous Blue Stripe discard is rejected in favor of safer discard',()=>{
 const visible={hand:['m9-2','m3-3'],floor:['m6-3'],humanCaptured:[],
  computerCaptured:['m6-2','m10-2']};
 const danger=logic.discardDanger('m9-2',visible,engine.masterDeck,engine.scorePlayer);
 assert.equal(danger.bonus,'blue');
 assert.ok(danger.maximumGain>=3);
 const choice=logic.safestDiscard(visible,engine.masterDeck,engine.scorePlayer);
 assert.equal(choice.choice.cardId,'m3-3');
 assert.match(logic.riskyDiscardCopy('Cherry Single','Star Blue Stripe',danger,'en'),
  /three Blue Stripes for 3 points/);
});
test('when no capture alternatives exist, no fabricated comparison is supplied',()=>{
 const visible={hand:['m9-2'],floor:['m9-3'],humanCaptured:[],computerCaptured:[]};
 assert.equal(logic.captureComparison(visible,'m9-2','m9-3',engine.masterDeck,engine.scorePlayer),null);
});
test('two different secured captures support an evidence-based alternative comparison',()=>{
 const visible={hand:['m8-4','m6-3'],floor:['m8-3','m6-4'],
  humanCaptured:['m8-1','m8-2','m6-1','m6-2'],computerCaptured:[]};
 const comp=logic.captureComparison(visible,'m8-4','m8-3',engine.masterDeck,engine.scorePlayer);
 assert.ok(comp);
 assert.equal(comp.selected.secured,true);
 assert.equal(comp.alternative.secured,true);
 assert.match(logic.captureComparisonCopy('Hill Single','Rose Single',comp,'en'),/Both Hill Single and Rose Single/);
});
test('computer policy sees possible score versus opponent cannot finish',()=>{
 // Browser integration gives the computer its OWN hand only, no human hand ids.
 const e={masterDeck:engine.masterDeck,scorePlayer:engine.scorePlayer};
 const ai={hand:[engine.masterDeck.find(c=>c.id==='m9-3')],
  captured:['m2-1','m4-1'].map(id=>engine.masterDeck.find(c=>c.id===id))};
 const result=computer.choose({
  deck:engine.masterDeck,floor:[],ai,humanCaptured:[],
  humanHandCount:2,aiScore:7,humanScore:0,engine:e
 });
 assert.ok(result,'the isolated policy receives its public analyzer');
 assert.ok(['go','stop',null].includes(result.decision));

});

test('computer chooses GO if opponent cannot immediately finish and own 5-BIRDIES route exists',()=>{
 const c=id=>engine.masterDeck.find(x=>x.id===id);
 const result=computer.choose({
  deck:engine.masterDeck,floor:[c('m8-2')],ai:{hand:[c('m8-3')],captured:[c('m2-1'),c('m4-1')]},
  humanCaptured:[],humanHandCount:2,aiScore:7,humanScore:0,engine
 });
 assert.ok(result);
 assert.equal(result.risk.opponentCanFinish,false);
 assert.equal(result.risk.ownCanScore,true);
 assert.equal(result.decision,'go');
});

test('Hill two Singles progress is explained against a reserved Rose Stripe capture',()=>{
 const visible={
  hand:['m8-4','m6-2'],floor:['m8-3','m6-3'],
  humanCaptured:['m8-1','m8-2','m6-1','m6-4'],computerCaptured:[]
 };
 const c=logic.captureComparison(visible,'m8-4','m8-3',engine.masterDeck,engine.scorePlayer);
 assert.ok(c);
 assert.equal(c.selected.secured,true);
 assert.equal(c.alternative.secured,true);
 assert.equal(c.preferNow,true);
 assert.match(logic.captureComparisonCopy('Hill Single','Rose Blue Stripe',c,'en'),
  /build Singles sooner/);
});

test('same-family draw after one table match is a Ppeok, not a captured pair',()=>{
 const c=id=>engine.masterDeck.find(x=>x.id===id);
 const deck=[c('m8-1'),c('m8-2'),c('m8-3')];
 const seen=[];
 turn.enumerateTurn({deck,floorIds:['m8-1'],actingHandIds:['m8-2'],
  scorePlayer:engine.scorePlayer,onOutcome:row=>seen.push(row)});
 assert.equal(seen.length,1);
 assert.equal(seen[0].kind,'ppeok');
 assert.equal(seen[0].capture.length,0);
 assert.equal(seen[0].remainingFloor.length,3);
});
test('known Shake triple is not a Bomb candidate without eligibility',()=>{
 const deck=engine.masterDeck.filter(c=>c.month===8);
 for(const eligible of [[],[8]]){
  const seen=[];
  turn.enumerateTurn({deck,floorIds:['m8-1'],actingHandIds:['m8-2','m8-3','m8-4'],
   scorePlayer:engine.scorePlayer,eligibleBombMonths:eligible,onOutcome:row=>seen.push(row)});
  assert.equal(seen.some(x=>x.kind==='bomb'),eligible.length>0);
 }
});
test('computer records opponent-first scenario evidence and chosen policy without a concealed hand',()=>{
 const c=id=>engine.masterDeck.find(x=>x.id===id);
 const result=computer.choose({deck:engine.masterDeck,floor:[c('m8-2')],
  ai:{hand:[c('m8-3')],captured:[c('m2-1'),c('m4-1'),c('m8-1'),c('m8-4')]},
  humanCaptured:[],humanHandCount:2,aiScore:11,humanScore:5,engine});
 assert.ok(result.risk.sequential.examined>0);
 assert.ok(result.risk.sequential.protectedScoreShare>=0&&result.risk.sequential.protectedScoreShare<=1);
 computer.recordDecision({suggestion:result,decision:result.decision||'stop',aiScore:11,humanScore:5,stopValue:11});
 const last=computer.getRecentDecisions().at(-1);
 assert.equal(last.aiScore,11);
 assert.equal(last.humanScore,5);
 assert.equal(last.stopValue,11);
 assert.equal(last.humanHand,undefined);
 assert.ok(last.risk.sequential);
});

test('bank comparison uses native settlement and marks unresolved branches explicitly',()=>{
 const c=id=>engine.masterDeck.find(x=>x.id===id);
 const ai={hand:[c('m8-3')],captured:[c('m2-1'),c('m4-1'),c('m8-1'),c('m8-4')],
  firstPpeokPoints:7,go:0,gukjinMode:'animal',lastGoScore:0,shakeMultiplier:1};
 const opponent={captured:['m1-3','m1-4','m2-3','m2-4','m3-3','m3-4','m5-3','m6-3','m7-3','m9-3','m10-3','m11-3','m12-4'].map(c),go:0,gukjinMode:'animal',shakeMultiplier:1,lastGoScore:0};
 const result=computer.choose({deck:engine.masterDeck,floor:[c('m8-2')],ai,humanCaptured:opponent.captured,
  humanPublic:{...opponent,captured:undefined},humanHandCount:2,aiScore:engine.scorePlayer(ai).total,humanScore:engine.scorePlayer(opponent).total,engine});
 const comparison=result.risk.sequential.bankComparison;
 assert.equal(comparison.stopValue,engine.calculateSettlement({winner:ai,loser:opponent,nagariCarryPower:0}).total);
 assert.equal(comparison.modeledBranches+comparison.unresolvedBranches,result.risk.sequential.examined);
 assert.equal(comparison.complete,comparison.unresolvedBranches===0);
 if(!comparison.complete)assert.equal(comparison.scenarioNet,null);
 computer.recordDecision({suggestion:result,decision:result.decision||'stop',aiScore:7,humanScore:5,stopValue:comparison.stopValue});
 const last=computer.getRecentDecisions().at(-1);
 assert.equal(last.risk.ownBest,undefined);
 assert.equal(last.risk.opponentBest,undefined);
 assert.doesNotMatch(JSON.stringify(last),/m8-3/);
});

test('computer normally GOes after first Poop even without immediate additional points',()=>{
 const c=id=>engine.masterDeck.find(x=>x.id===id);
 const ai={hand:['m1-3','m3-3','m5-3','m6-3','m7-3','m9-3','m10-3','m11-3','m12-3'].map(c),
  captured:[],firstPpeokPoints:7,turnsTaken:1,go:0};
 const result=computer.choose({deck:engine.masterDeck,floor:[],ai,humanCaptured:[],
  humanHandCount:9,remainingDeck:18,aiScore:7,humanScore:0,engine});
 assert.equal(result.risk.ownCanScore,false);
 assert.equal(result.decision,'go');
 assert.match(result.reason,/first Poop/);
 assert.equal(result.risk.firstPoopQuality.exceptionallyPoor,false);
});
test('computer First Poop guard permits STOP for an exceptionally dead hand',()=>{
 const c=id=>engine.masterDeck.find(x=>x.id===id);
 const hand=['m1-3','m3-3','m5-3','m6-3'].map(c);
 const humanCaptured=engine.masterDeck.filter(x=>hand.some(h=>h.month===x.month&&h.id!==x.id));
 const quality=computer.openingHandQuality({deck:engine.masterDeck,ai:{hand,captured:[]},floor:[],humanCaptured});
 assert.equal(quality.exceptionallyPoor,true);
 const result=computer.choose({deck:engine.masterDeck,floor:[],ai:{hand,captured:[],firstPpeokPoints:7,turnsTaken:1,go:0},
  humanCaptured,humanHandCount:4,remainingDeck:10,aiScore:7,humanScore:0,engine});
 assert.equal(result.decision,'stop');
 assert.match(result.reason,/first Poop/);
});
test('First Poop exception never applies to later GO decisions and keeps credible opponent threat',()=>{
 const c=id=>engine.masterDeck.find(x=>x.id===id);
 const ai={hand:['m1-3','m3-3','m5-3','m6-3','m7-3','m9-3'].map(c),captured:[],
  firstPpeokPoints:7,turnsTaken:1,go:0};
 const args={deck:engine.masterDeck,floor:[c('m8-2')],ai,
  humanCaptured:[c('m2-1'),c('m4-1')],humanHandCount:6,remainingDeck:12,aiScore:7,humanScore:2,engine};
 const danger=computer.choose(args);
 assert.equal(danger.risk.opponentCanFinish,true);
 assert.equal(danger.decision,'stop');
 assert.match(danger.reason,/first Poop: opponent/);
 for(const changed of [{turnsTaken:4},{go:1},{firstPpeokPoints:0}]){
  const later=computer.choose({...args,ai:{...ai,...changed}});
  assert.equal(later.risk.firstPoopQuality,undefined);
 }
});

test('two-turn search carries the changed floor and cannot score the same capture twice',()=>{
 const cards=(month)=>[1,2,3,4].map(n=>({id:'m'+month+'-'+n,month,type:'pi',flags:[]}));
 const smallDeck=[1,2,3].flatMap(cards);
 const scorePlayer=({captured})=>({total:captured.filter(c=>c.id==='m1-1').length});
 const scene={deck:smallDeck,floorIds:['m1-1'],ownHandIds:['m3-1','m3-2'],
  scorePlayer,opponentHandSize:2,opponentScore:5,remainingDeck:4,budget:100000};
 assert.equal(turn.opponentTwoTurnThreat(scene),false);
 assert.equal(turn.opponentTwoTurnThreat({...scene,budget:1}),null);
 assert.equal(turn.opponentTwoTurnThreat({...scene,opponentScore:6}),true);
});

test('a six-point immediate ceiling can still allow a distinct seven-point route next round',()=>{
 const cards=Array.from({length:4},(_,family)=>Array.from({length:4},(_,card)=>({
  id:'m'+(family+1)+'-'+(card+1),month:family+1,type:'pi',flags:[]
 }))).flat();
 const priority=['m1-2','m2-2','m4-3','m3-2','m4-4'];
 const deck=[...priority.map(id=>cards.find(c=>c.id===id)),...cards.filter(c=>!priority.includes(c.id))];
 const goalCards=['m1-1','m2-1','m3-1'];
 const scorePlayer=({captured})=>({total:captured.filter(c=>goalCards.includes(c.id)).length});
 const scene={deck,floorIds:goalCards,ownHandIds:['m4-1','m4-2'],
  scorePlayer,opponentHandSize:2,opponentScore:4,remainingDeck:5};
 assert.equal(turn.assessTwoSides(scene).opponentCeiling,6);
 assert.equal(turn.opponentTwoTurnThreat(scene),true);
});
