/* Pure, isolated DEVELOPMENT Training next-turn score enumerator.
 * Does NOT know opponents' hidden cards or deck order, change game state,
 * or affect production. Enumerates legal candidate play/draw identities
 * consistent with *public* cards, scores entire captured sets using the
 * frozen game's scorer, and estimates likelihood separately from the ceiling.
 * A ceiling is never represented as a statistical prediction.
 */
((root)=>{
'use strict';
const idMonth=id=>Number(/^m(\d{1,2})-/.exec(String(id||''))?.[1])||0;
const unique=ids=>[...new Set((ids||[]).filter(Boolean))];
const clamp=x=>Math.max(0,Math.min(1,x));
function scored(scorePlayer,captured,mode='animal'){
 const raw=scorePlayer({captured,gukjinMode:mode});
 return Number.isFinite(raw?.total)?raw.total:0;
}
function scoreBest(scorePlayer,captured){
 return Math.max(scored(scorePlayer,captured,'animal'),scored(scorePlayer,captured,'pi'));
}
const hasPi=card=>card&&(card.type==='pi'||card.flags?.includes('switchPi'));
function pairsFromFloor(floor,source){
 const matches=floor.filter(card=>card.month===source.month);
 if(!matches.length)return [{capture:[],remaining:floor,transfer:0,kind:'no-match'}];
 if(matches.length===3)return [{capture:[source,...matches],remaining:floor.filter(c=>c.month!==source.month),transfer:1,kind:'stack'}];
 if(matches.length===2)return matches.map(target=>({capture:[source,target],
  remaining:floor.filter(c=>c.id!==target.id),transfer:0,kind:'pair'}));
 return [{capture:[source,matches[0]],remaining:floor.filter(c=>c.id!==matches[0].id),transfer:0,kind:'pair'}];
}
function distinctCards(ids,byId){return unique(ids).map(id=>byId.get(id)).filter(Boolean);}
function bestWithTransfer({captured,added,stealable,transferCount,scorePlayer,bonus=0}){
 const combined=[...captured,...added];
 let best=scoreBest(scorePlayer,combined)+bonus;
 if(!transferCount||!stealable.length)return best;
 // All transfer-eligible Singles contribute only one or two Singles to
 // scoring. Choosing the highest-value first is exact for this scoring rule
 // and avoids combinatorial UI freezes on low-end Android devices.
 const eligible=stealable.filter(hasPi).sort((a,b)=>
  Number(!!b.flags?.includes('doublePi')||!!b.flags?.includes('switchPi'))-
  Number(!!a.flags?.includes('doublePi')||!!a.flags?.includes('switchPi'))||
  a.id.localeCompare(b.id));
 for(let n=1;n<=Math.min(transferCount,eligible.length);n++){
  best=Math.max(best,scoreBest(scorePlayer,[...combined,...eligible.slice(0,n)])+bonus);
 }
 return best;
}
/** Analysis from one actor's own perspective: own hand is known or candidate
 * unseen, opponent hand is unknown. Exact score trajectories for the modeled
 * standard, jjok, ttadak, floor stack, sweep and Bomb captures.
 * Returned probability is an approximate exposure estimate, not certainty.
 */
function enumerateTurn({deck=[],floorIds=[],actingCapturedIds=[],otherCapturedIds=[],
 knownHandIds=[],actingHandIds=null,otherHandSize=0,actingHandSize=0,
 currentScore=0,scorePlayer=null,threshold=7,
 allowBomb=true,eligibleBombMonths=null,onOutcome=null,outcomeLimit=150000}={}){
 if(!Array.isArray(deck)||!deck.length||typeof scorePlayer!=='function')return null;
 const byId=new Map(deck.map(c=>[c.id,c]));
 const knownSet=new Set([...floorIds,...actingCapturedIds,...otherCapturedIds,...knownHandIds,...(actingHandIds||[])]);
 const floor=distinctCards(floorIds,byId);
 const captured=distinctCards(actingCapturedIds,byId);
 const stealable=distinctCards(otherCapturedIds,byId).filter(hasPi);
 const unseen=deck.filter(c=>!knownSet.has(c.id));
 const plays=actingHandIds===null?unseen:distinctCards(actingHandIds,byId);
 const baseline=scoreBest(scorePlayer,captured);
 const reserve=unseen;
 let evaluated=0,wins=0,reachable=0,ceiling=currentScore,best=null,possibleScore=0,stopped=false;
 const addResult=(capture,transfer,kind,sourceIds=[],remainingFloor=floor)=>{
  if(evaluated>=outcomeLimit){stopped=true;return false;}
  evaluated++;
  const bonus=0;
  const newScore=bestWithTransfer({captured,added:capture,stealable,transferCount:transfer,
   scorePlayer,bonus});
  const after=currentScore+Math.max(0,newScore-baseline);
  possibleScore=Math.max(possibleScore,after-currentScore);
  if(after>ceiling){
   ceiling=after;best={kind,captureIds:capture.map(c=>c.id),sourceIds,after,transfer};
  }
  if(after>=threshold)wins++;
  if(after>currentScore)reachable++;
  stopped=onOutcome?.({after,capture,transfer,kind,sourceIds,remainingFloor})===false;
  return !stopped;
 };
 if(actingHandSize===0&&actingHandIds===null)return Object.freeze({
  ceiling:currentScore,possibleFinish:currentScore>=threshold,estimatedFinishChance:0,
  estimatedGainChance:0,scenarios:0,best:null,confidence:'no-hand'});
 playLoop: for(const play of plays){
  // A known acting hand card is never also a possible next deck draw.
  const draws=reserve.filter(card=>card.id!==play.id);
  // With no deck draw available, a playable hand card can still capture.
  if(!draws.length){
   for(const p of pairsFromFloor(floor,play)){
    if(!addResult(p.capture,p.transfer,p.kind,[play.id],p.capture.length?p.remaining:[...p.remaining,play]))break playLoop;
   }
   continue;
  }
  for(const drawn of draws){
   // A play onto one table card followed by a same-family draw is Ppeok:
   // all three stay on the floor instead of awarding the first pair.
   const initialMatches=floor.filter(c=>c.month===play.month);
   if(play.month===drawn.month&&initialMatches.length===1){
    if(!addResult([],0,'ppeok',[play.id,drawn.id],[...floor,play,drawn]))break playLoop;
    continue;
   }
   const playOptions=pairsFromFloor(floor,play);
   for(const p of playOptions){
    // The played unmatched card lies on the table until the draw resolves.
    const intermediate=p.capture.length?p.remaining:[...p.remaining,play];
    for(const d of pairsFromFloor(intermediate,drawn)){
     const isJjok=!p.capture.length&&d.capture.some(card=>card.id===play.id);
     const sameTwoFloor=play.month===drawn.month&&p.capture.length===2&&d.capture.length===2;
     const captures=[...p.capture,...d.capture];
     const left=d.remaining.length;
     const transfer=p.transfer+d.transfer+Number(isJjok)+Number(sameTwoFloor)+
       Number(left===0&&captures.length>0);
     if(!addResult(captures,transfer,
      isJjok?'jjok':sameTwoFloor?'ttadak':p.kind==='stack'||d.kind==='stack'?'stack':'normal',
      [play.id,drawn.id],d.remaining))break playLoop;
    }
   }
  }
 }
 // Bomb is a real special route, and needs three same-month cards in a hand.
 // For unknown hands, every still-unseen three-card combination is considered;
 // for known actor hands, use exactly those owned cards.
 if(!stopped&&allowBomb&&(actingHandIds===null?actingHandSize>=3:plays.length>=3)){
  bombLoop: for(const card of floor){
   if(actingHandIds!==null&&(!Array.isArray(eligibleBombMonths)||!eligibleBombMonths.includes(card.month)))continue;
   const handPool=plays.filter(c=>c.month===card.month);
   if(handPool.length<3)continue;
   for(let i=0;i<handPool.length-2;i++)for(let j=i+1;j<handPool.length-1;j++)
    for(let k=j+1;k<handPool.length;k++){
     const tri=[handPool[i],handPool[j],handPool[k]],targetFloor=floor.filter(c=>c.id===card.id);
     if(!addResult([...tri,...targetFloor],1,'bomb',tri.map(x=>x.id),floor.filter(c=>c.id!==card.id)))break bombLoop;
    }
  }
 }
 // Approximate chance of a favorable route: future deck draw is one uniformly
 // sampled unseen card; an unknown hand offers multiple possible playable cards.
 // This estimate must never be advertised as a guaranteed event probability.
 const share=evaluated?wins/evaluated:0,progressShare=evaluated?reachable/evaluated:0;
 const choices=actingHandIds===null?Math.max(1,actingHandSize):1;
 return Object.freeze({ceiling,possibleFinish:ceiling>=threshold,
  estimatedFinishChance:clamp(1-(1-share)**choices),
  estimatedGainChance:clamp(1-(1-progressShare)**choices),
  scenarios:evaluated,best,confidence:'visible-conditional',possibleScore,complete:!stopped});
}
function assessTwoSides({deck=[],floorIds=[],ownHandIds=[],ownCapturedIds=[],
 opponentCapturedIds=[],opponentHandSize=0,opponentScore=0,ownScore=0,
 scorePlayer=null,threshold=7,ownBombMonths=null,sequence=false,settlement=null}={}){
 if(!Array.isArray(deck)||!deck.length||typeof scorePlayer!=='function')return null;
 const byId=new Map(deck.map(c=>[c.id,c]));
 const publicSet=new Set([...floorIds,...ownHandIds,...ownCapturedIds,...opponentCapturedIds]);
 const floorCards=distinctCards(floorIds,byId),handCards=distinctCards(ownHandIds,byId),
  captured=distinctCards(ownCapturedIds,byId);
 const base=scoreBest(scorePlayer,captured);
 let ownProtectedScoring=false;
 const protectedPairs=[];
 for(const handCard of handCards)for(const target of floorCards){
  if(handCard.month!==target.month)continue;
  if(deck.filter(c=>c.month===handCard.month).some(c=>!publicSet.has(c.id)))continue;
  const bundle=floorCards.filter(c=>c.month===target.month).length===3?
   floorCards.filter(c=>c.month===target.month):[target];
  if(scoreBest(scorePlayer,[...captured,handCard,...bundle])>base){
   ownProtectedScoring=true;protectedPairs.push({handCard,bundle});
  }
 }
 // Evaluate the opponent FIRST. A scenario is counted as secure only if the
 // opponent does not finish, the known scoring target survives and any
 // modeled Single transfer cannot erase the gain. Shares are scenario counts,
 // not calibrated probabilities; speculative future draws are not guaranteed.
 let examined=0,surviving=0,protectedGain=0;
 let stopValue=null,bankNet=0,bankResolved=0,bankWins=0,bankLosses=0;
 const bank=settlement&&typeof settlement.calculate==='function'?settlement:null;
 const settle=(winner,loser)=>{
  if(!bank)return null;
  try{
   const value=bank.calculate({winner,loser,nagariCarryPower:bank.nagariCarryPower||0})?.total;
   return Number.isFinite(value)?value:null;
  }catch(_){return null;}
 };
 const bestMode=(player,cards)=>{
  const asAnimal=scored(scorePlayer,cards,'animal'),asPi=scored(scorePlayer,cards,'pi');
  return {...player,captured:cards,gukjinMode:asPi>asAnimal?'pi':asAnimal>asPi?'animal':player.gukjinMode||'animal'};
 };
 if(bank)stopValue=settle(bank.own,bank.opponent);
 const opponentCaptured=bank?distinctCards(opponentCapturedIds,byId):[];
 const recordBank=(value,won)=>{
  if(!Number.isFinite(value))return;
  bankResolved++;bankNet+=value;if(won)bankWins++;else bankLosses++;
 };
 const stealable=captured.filter(hasPi).sort((a,b)=>
  Number(!!b.flags?.includes('doublePi')||!!b.flags?.includes('switchPi'))-
  Number(!!a.flags?.includes('doublePi')||!!a.flags?.includes('switchPi'))||a.id.localeCompare(b.id));
 const assessOutcome=sequence?out=>{
  examined++;
  const stolen=stealable.slice(0,out.transfer),lost=new Set(stolen.map(c=>c.id));
  const retained=captured.filter(c=>!lost.has(c.id));
  // Bank comparison is deliberately conditional: unknown draws and later
  // turns are not treated as wins. Model the opponent banking a winning
  // outcome and the computer banking its surviving protected scoring pair.
  // The branches are equally weighted candidate routes, NOT observed odds.
  const nextOpponent=bank?bestMode(bank.opponent,[...opponentCaptured,...out.capture,...stolen]):null;
  const nextOwn=bank?bestMode({...bank.own,go:(bank.own.go||0)+1,lastGoScore:ownScore},retained):null;
  if(out.after>=threshold){
   if(bank&&scorePlayer(nextOpponent).total>=threshold){
    const loss=settle(nextOpponent,nextOwn);if(loss!==null)recordBank(-loss,false);
   }
   return;
  }
  if(!protectedPairs.length)return;
  const remaining=new Set(out.remainingFloor.map(c=>c.id));
  let gain=0,bestBank=null;
  for(const pair of protectedPairs){
   if(!pair.bundle.every(c=>remaining.has(c.id)))continue;
   const nextCards=[...retained,pair.handCard,...pair.bundle];
   const added=scoreBest(scorePlayer,nextCards)-base;
   gain=Math.max(gain,added);
   if(bank&&added>0){
    const winner=bestMode(nextOwn,nextCards);
    if(scorePlayer(winner).total>ownScore){
     const payout=settle(winner,nextOpponent);
     if(payout!==null)bestBank=Math.max(bestBank??0,payout);
    }
   }
  }
  if(gain>0){surviving++;protectedGain=Math.max(protectedGain,gain);}
  if(bestBank!==null)recordBank(bestBank,true);
 }:null;
 const enemy=enumerateTurn({deck,floorIds,actingCapturedIds:opponentCapturedIds,
  otherCapturedIds:ownCapturedIds,knownHandIds:ownHandIds,actingHandSize:opponentHandSize,
  currentScore:opponentScore,scorePlayer,threshold,onOutcome:assessOutcome});
 const self=enumerateTurn({deck,floorIds,actingCapturedIds:ownCapturedIds,
  otherCapturedIds:opponentCapturedIds,actingHandIds:ownHandIds,
  knownHandIds:ownHandIds,currentScore:ownScore,scorePlayer,threshold:ownScore+1,
  eligibleBombMonths:ownBombMonths});
 if(!enemy||!self)return null;
 const bankComparison=bank&&stopValue!==null?{
  stopValue,modeledBranches:bankResolved,unresolvedBranches:examined-bankResolved,
  winningBranches:bankWins,losingBranches:bankLosses,
  // Only compare to STOP if every enumerated branch resolved within the model.
  complete:examined>0&&bankResolved===examined,
  scenarioNet:examined>0&&bankResolved===examined?bankNet/examined:null,
  resolvedBranchNet:bankResolved?bankNet/bankResolved:null,
  basis:'equally weighted conditional routes; not a calibrated probability or full-game forecast'
 }:null;
 const sequential=sequence?{examined,surviving,protectedScoreShare:examined?surviving/examined:0,protectedGain,bankComparison}:null;
 return Object.freeze({opponentCeiling:enemy.ceiling,
  opponentCanFinish:enemy.possibleFinish,
  opponentWinChance:enemy.estimatedFinishChance,
  ownCanScore:!!self.possibleScore,ownScoreChance:self.estimatedGainChance,
  ownCeiling:self.ceiling,ownProtectedScoring,opponentBest:enemy.best,ownBest:self.best,
  opponentScenarios:enemy.scenarios,ownScenarios:self.scenarios,sequential});
}
// Look for one legal two-turn scoring route with a player reply between
// computer turns. Unknown cards are candidates, never known opponent cards.
// A capped search reports uncertainty instead of claiming that GO is safe.
function opponentTwoTurnThreat({deck=[],floorIds=[],ownHandIds=[],ownCapturedIds=[],
 opponentCapturedIds=[],opponentHandSize=0,opponentScore=0,ownScore=0,
 scorePlayer,threshold=7,remainingDeck=0,budget=6000}={}){
 if(typeof scorePlayer!=='function'||!ownHandIds.length||opponentHandSize<2||
  remainingDeck<3)return null;
 let work=0,found=false;
 const byId=new Map(deck.map(c=>[c.id,c]));
 const strongestSingles=(ids,count)=>distinctCards(ids,byId).filter(hasPi)
  .sort((a,b)=>Number(!!b.flags?.includes('doublePi')||!!b.flags?.includes('switchPi'))-
   Number(!!a.flags?.includes('doublePi')||!!a.flags?.includes('switchPi')))
  .slice(0,count).map(c=>c.id);
 const identify=(out,own,other)=>{
  const taken=strongestSingles(other,out.transfer),takenSet=new Set(taken);
  return {captured:unique([...own,...out.capture.map(c=>c.id),...taken]),
   otherCaptured:other.filter(id=>!takenSet.has(id)),
   floor:out.remainingFloor.map(c=>c.id)};
 };
 const scoreIds=ids=>scoreBest(scorePlayer,distinctCards(ids,byId));
 const computerOffset=opponentScore-scoreIds(opponentCapturedIds);
 const playerOffset=ownScore-scoreIds(ownCapturedIds);
 const first=enumerateTurn({deck,floorIds,knownHandIds:ownHandIds,
  actingCapturedIds:opponentCapturedIds,otherCapturedIds:ownCapturedIds,
  actingHandSize:opponentHandSize,currentScore:opponentScore,scorePlayer,
  threshold,allowBomb:false,onOutcome:out=>{
   work++;
   const opponent=identify(out,opponentCapturedIds,ownCapturedIds);
   if(out.after>=threshold){found=true;return false;}
   enumerateTurn({deck,floorIds:opponent.floor,actingHandIds:ownHandIds,
    actingCapturedIds:opponent.otherCaptured,otherCapturedIds:opponent.captured,
    scorePlayer,currentScore:playerOffset+scoreIds(opponent.otherCaptured),
    allowBomb:false,outcomeLimit:Math.max(0,budget-work),onOutcome:reply=>{
     work++;
     const player=identify(reply,opponent.otherCaptured,opponent.captured);
     const used=reply.sourceIds[0];
     const remainingHand=ownHandIds.filter(id=>id!==used);
     const next=enumerateTurn({deck,floorIds:player.floor,knownHandIds:remainingHand,
      actingCapturedIds:player.otherCaptured,otherCapturedIds:player.captured,
      actingHandSize:opponentHandSize-1,
      currentScore:computerOffset+scoreIds(player.otherCaptured),scorePlayer,
      threshold,allowBomb:false,outcomeLimit:Math.max(0,budget-work),
      onOutcome:line=>line.after<threshold});
     work+=next.scenarios;
     found=next.possibleFinish;
     return !found&&work<budget;
    }});
   return !found&&work<budget;
  }});
 return found?true:first?.complete&&work<budget?false:null;
}
const api=Object.freeze({enumerateTurn,assessTwoSides,opponentTwoTurnThreat,pairsFromFloor,scoreBest,idMonth});
root.GoStopDevTurnOutcomes=api;
if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof globalThis!=='undefined'?globalThis:this);
