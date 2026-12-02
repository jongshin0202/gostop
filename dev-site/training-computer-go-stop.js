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
  ownCeiling,ownProtectedScoring,opponentScenarios,ownScenarios,sequential,firstPoopQuality}=r;
 // Explicit allow-list: best candidate records contain actual computer hand IDs.
 return {opponentCeiling,opponentCanFinish,opponentWinChance,ownCanScore,ownScoreChance,
  ownCeiling,ownProtectedScoring,opponentScenarios,ownScenarios,sequential,firstPoopQuality};
}
function recordDecision({suggestion,decision,aiScore,humanScore,goCount,remainingHand,remainingDeck,stopValue}){
 record({at:new Date().toISOString(),policy:suggestion?.decision?'dev-enumeration':'native-fallback',decision,
  reason:suggestion?.decision?suggestion.reason:'native heuristic fallback',aiScore,humanScore,goCount,
  remainingHand,remainingDeck,stopValue,risk:summarize(suggestion?.risk)});
}
// First Poop gives seven bonus points before normal scoring develops.
 // Assess the remaining hand independently of the next-turn point threshold.
function openingHandQuality({deck=[],floor=[],ai={},humanCaptured=[]}={}){
 const hand=ai.hand||[],captured=ai.captured||[];
 const unavailable=new Set([...captured,...humanCaptured].map(c=>c.id));
 const handIds=new Set(hand.map(c=>c.id)),floorIds=new Set(floor.map(c=>c.id));
 const live=deck.filter(c=>!unavailable.has(c.id));
 const matching=hand.filter(c=>live.some(other=>other.month===c.month&&other.id!==c.id));
 const immediate=matching.filter(c=>floor.some(f=>f.month===c.month));
 const families=new Set(matching.map(c=>c.month));
 const valuable=matching.filter(c=>c.type!=='pi'||c.flags?.includes('doublePi')||
  live.some(other=>other.month===c.month&&other.id!==c.id&&
   (other.type!=='pi'||other.flags?.includes('doublePi'))));
 const paired=matching.some(c=>hand.some(other=>other.month===c.month&&other.id!==c.id));
 const accessible=c=>captured.some(x=>x.id===c.id)||handIds.has(c.id)||
  (floorIds.has(c.id)&&hand.some(x=>x.month===c.month));
 const pool=[...captured,...live.filter(accessible)];
 const set=cards=>cards.length>0&&cards.every(accessible);
 const birds=set(deck.filter(c=>c.flags?.includes('godori')));
 const stripeSets=['red','blue','grass'].filter(name=>set(deck.filter(c=>c.ribbonSet===name))).length;
 const bright=pool.filter(c=>c.type==='bright').length>=3;
 const pictures=pool.filter(c=>c.type==='animal').length>=5;
 const stripes=pool.filter(c=>c.type==='ribbon').length>=5;
 const singles=pool.filter(c=>c.type==='pi').reduce((n,c)=>n+(c.flags?.includes('doublePi')?2:1),0)>=10;
 // Deliberately exceptional: no visible hit, no held family pair, no valuable
 // reachable capture and almost no live matching families.
 const exceptionallyPoor=!immediate.length&&!paired&&!valuable.length&&families.size<=1&&
  !birds&&!stripeSets&&!bright&&!pictures&&!stripes&&!singles;
 return {matchingFamilies:families.size,visibleMatches:immediate.length,
  valuableRoutes:valuable.length,paired,birds,stripeSets,bright,pictures,stripes,singles,exceptionallyPoor};
}
function choose({deck=[],floor=[],ai=null,humanCaptured=[],humanHandCount=0,
 aiScore=0,humanScore=0,engine=null,humanPublic=null,nagariCarryPower=0,remainingDeck=0}={}){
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
 const firstPoop=ai.firstPpeokPoints===7&&aiScore===7&&(ai.go||0)===0&&
  Number.isInteger(ai.turnsTaken)&&ai.turnsTaken<=1&&
  remainingDeck>=10&&ai.hand.length>=4;
 if(firstPoop){
  const quality=openingHandQuality({deck,floor,ai,humanCaptured});
  const threatened=risk.opponentCanFinish===true;
  decision=threatened||quality.exceptionallyPoor?'stop':'go';
  reason=threatened?'first Poop: opponent has a modeled immediate winning route':
   quality.exceptionallyPoor?'first Poop: exceptionally poor remaining hand':
   'first Poop: viable remaining capture routes and many turns left';
  return Object.freeze({decision,reason,risk:{...risk,firstPoopQuality:quality}});
 }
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
const api=Object.freeze({choose,openingHandQuality,recordDecision,getRecentDecisions:()=>JSON.parse(JSON.stringify(trace))});
root.GoStopDevTrainingComputerChoice=api;
if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof globalThis!=='undefined'?globalThis:this);
