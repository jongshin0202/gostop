/* Development-only Training computer GO / STOP decision policy.
 * The computer knows its OWN hand, the floor and captured cards, but never
 * reads the human player's hidden hand or deck order. No production effect.
 */
((root)=>{
'use strict';
const analysis=root.GoStopDevTurnOutcomes;
const ids=cards=>(cards||[]).map(c=>c.id).filter(Boolean);
// Diagnostics are local to this device, bounded, and contain NO card IDs,
// concealed hands, deck order, account data, or feedback/weight writes.
const TRACE_KEY='gostop-dev-go-decision-trace-v1';
const localDev=/^(?:gostop-dev(?:-[a-z0-9-]+)?\.vercel\.app|localhost|127\.0\.0\.1)$/.test(root.location?.hostname||'');
const trace=[];
if(localDev)try{
 const prior=JSON.parse(root.localStorage.getItem(TRACE_KEY)||'[]');
 if(Array.isArray(prior))trace.push(...prior.slice(-50));
}catch(_){}
function record(entry){
 trace.push(Object.freeze(entry));if(trace.length>50)trace.shift();
 if(localDev)try{root.localStorage.setItem(TRACE_KEY,JSON.stringify(trace));}catch(_){}
}
function summarize(r){
 if(!r)return null;
 const {opponentCeiling,opponentCanFinish,opponentWinChance,ownCanScore,ownScoreChance,
  ownCeiling,ownProtectedScoring,opponentScenarios,ownScenarios,sequential}=r;
 // Explicit allow-list: best candidate records contain actual computer hand IDs.
 return {opponentCeiling,opponentCanFinish,opponentWinChance,ownCanScore,ownScoreChance,
  ownCeiling,ownProtectedScoring,opponentScenarios,ownScenarios,sequential};
}
function recordDecision({suggestion,decision,aiScore,humanScore,goCount,remainingHand,remainingDeck,stopValue}){
 record({at:new Date().toISOString(),policy:suggestion?.decision?'dev-enumeration':'native-fallback',decision,
  reason:suggestion?.decision?suggestion.reason:'native heuristic fallback',aiScore,humanScore,goCount,
  remainingHand,remainingDeck,stopValue,risk:summarize(suggestion?.risk)});
}
function choose({deck=[],floor=[],ai=null,humanCaptured=[],humanHandCount=0,
 aiScore=0,humanScore=0,engine=null,humanPublic=null,nagariCarryPower=0}={}){
 if(!analysis||!ai||!Array.isArray(ai.hand)||!ai.hand.length||!engine?.scorePlayer)return null;
 const risk=analysis.assessTwoSides({
  deck,floorIds:ids(floor),ownHandIds:ids(ai.hand),
  ownCapturedIds:ids(ai.captured),opponentCapturedIds:ids(humanCaptured),
  opponentHandSize:humanHandCount,ownScore:aiScore,opponentScore:humanScore,
  scorePlayer:engine.scorePlayer,sequence:true,
  settlement:humanPublic&&humanScore>=5&&typeof engine.calculateSettlement==='function'?
   {calculate:engine.calculateSettlement,own:ai,opponent:{...humanPublic,captured:humanCaptured},nagariCarryPower}:null,
  ownBombMonths:Array.isArray(ai.hiddenTripleMonths)?ai.hiddenTripleMonths.filter(m=>!(ai.shakenMonths||[]).includes(m)):[]
 });
 if(!risk)return null;
 let decision=null,reason='uncertain';
 // No counter-finish route: don't cash out early while the computer still
 // has a way to grow its score. Conversely, no scoring upside means STOP.
 if(!risk.opponentCanFinish){
  decision=risk.ownCanScore?'go':'stop';
  reason=risk.ownCanScore?'no opponent finish route; computer can gain':'no additional computer scoring route';
 }else if(humanScore>=5&&risk.sequential?.bankComparison?.complete&&
          risk.sequential.bankComparison.scenarioNet<=risk.sequential.bankComparison.stopValue){
  decision='stop';reason='modeled opponent-first net settlement does not exceed the current bank';
 }else if(humanScore>=5&&risk.sequential?.examined&&risk.sequential.protectedScoreShare<.72){
  decision='stop';reason='opponent-first scenarios do not preserve a sufficiently reliable scoring capture';
 }else if(risk.ownCanScore&&(risk.ownProtectedScoring||risk.ownScoreChance>.93)&&
          risk.ownScoreChance>.72&&risk.ownScoreChance>risk.opponentWinChance+.2){
  decision='go';reason='computer scoring upside outweighs opponent risk';
 }else if(risk.opponentWinChance>=.08||risk.ownScoreChance<.15){
  decision='stop';reason='opponent possible finish and insufficient computer scoring advantage';
 }
 return Object.freeze({decision,reason,risk});
}
const api=Object.freeze({choose,recordDecision,getRecentDecisions:()=>JSON.parse(JSON.stringify(trace))});
root.GoStopDevTrainingComputerChoice=api;
if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof globalThis!=='undefined'?globalThis:this);
