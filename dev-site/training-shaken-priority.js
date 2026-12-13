/* Development-only opponent shake capture priority. Only observed, publicly
 * revealed opponent shake families are considered. No hidden-hand access.
 * Never changes scoring or game actions.
 */
(function(root){
'use strict';
const month=id=>Number(/^m(\d{1,2})-[1-4]$/.exec(String(id||''))?.[1]||0);
// A reveal records three actual public card identities, not merely a
// multiplier or a guessed month. Track cards no longer recoverable as well.
function choose({revealedGroups=[],handIds=[],floorIds=[],recommendedHandId,
 recommendedFloorId,deck=[],ownCapturedIds=[],opponentCapturedIds=[],scorePlayer=null}={}){
 const cards=new Map(deck.map(c=>[c.id,c]));
 const known=new Set([...handIds,...floorIds,...ownCapturedIds,...opponentCapturedIds]);
 const own=ownCapturedIds.map(id=>cards.get(id)).filter(Boolean);
 const opponent=opponentCapturedIds.map(id=>cards.get(id)).filter(Boolean);
 const unique=ids=>[...new Set(ids)];
 const hand=unique(handIds).map(id=>cards.get(id)).filter(Boolean);
 const floor=unique(floorIds).map(id=>cards.get(id)).filter(Boolean);
 const score=(captured,mode)=>{try{const v=scorePlayer?.({captured,gukjinMode:mode});return Number.isFinite(v?.total)?v:null;}catch{return null;}};
 const modes=['animal','pi'];
 const options=hand.flatMap(h=>floor.filter(f=>f.month===h.month).map(f=>{
  const same=floor.filter(c=>c.month===h.month);
  const take=same.length===3?same:[f];
  const caught=[h,...take];
  const totals=modes.map(mode=>{
   const before=score(own,mode),after=score([...own,...caught],mode);
   return before&&after?{gain:after.total-before.total,finish:before.total<7&&after.total>=7}:null;
  }).filter(Boolean);
  const gain=totals.length===2?Math.min(...totals.map(x=>x.gain)):0;
  const finish=totals.length===2&&totals.every(x=>x.finish);
  // Preserve a verified set-completing or much larger immediate gain.
  const bright=own.filter(c=>c.type==='bright').length;
  const birds=new Set(own.filter(c=>c.flags?.includes('godori')).map(c=>c.month));
  const combined=[...own,...caught];
  const newBirds=new Set(combined.filter(c=>c.flags?.includes('godori')).map(c=>c.month));
  const brightGain=combined.filter(c=>c.type==='bright').length-bright;
  const sets=['red','blue','grass'];
  const stripeComplete=sets.some(set=>new Set(own.filter(c=>c.ribbonSet===set).map(c=>c.month)).size<3&&
   new Set(combined.filter(c=>c.ribbonSet===set).map(c=>c.month)).size===3);
  const critical=finish||brightGain>0&&((bright<3&&bright+brightGain>=3)||(bright<5&&bright+brightGain>=5))||
   birds.size<3&&newBirds.size>=3||stripeComplete;
  // Conditional one-capture opponent threat on this exposed table card.
  // Only public card accounting; no access to the opponent's hidden hand.
  let threat=0,winningThreat=false;
  for(const target of take)for(const match of deck.filter(c=>c.month===target.month&&!known.has(c.id))){
   for(const mode of modes){
    const before=score(opponent,mode),after=score([...opponent,target,match],mode);
    if(before&&after){threat=Math.max(threat,after.total-before.total);if(before.total<7&&after.total>=7)winningThreat=true;}
   }
  }
  return {handId:h.id,floorId:f.id,month:h.month,gain,finish,critical,threat,winningThreat};
 }));
 const denial=[];
 for(const group of revealedGroups){
  const ids=unique(group.cardIds||[]),m=month(ids[0]);
  if(ids.length!==3||!m||ids.some(id=>month(id)!==m||!cards.has(id)))continue;
  const family=deck.filter(c=>c.month===m);
  if(family.length!==4)continue;
  const last=family.find(c=>!ids.includes(c.id));
  if(!last||!handIds.includes(last.id))continue;
  // At least one of the other revealed cards is still unaccounted for.
  // If all revealed cards are captured/on the table, recovery denial is
  // no longer an honest rationale.
  const outstanding=ids.filter(id=>!known.has(id));
  if(!outstanding.length)continue;
  denial.push(...options.filter(o=>o.handId===last.id&&ids.includes(o.floorId)));
 }
 if(!denial.length)return null;
 const native=o=>Number(o.handId===recommendedHandId&&o.floorId===recommendedFloorId);
 const priority=(a,b)=>Number(b.finish)-Number(a.finish)||Number(b.winningThreat)-Number(a.winningThreat)||
  b.gain-a.gain||Number(b.critical)-Number(a.critical)||b.threat-a.threat||native(b)-native(a)||
  a.handId.localeCompare(b.handId)||a.floorId.localeCompare(b.floorId);
 denial.sort(priority);
 const best=denial[0];
 // A different critical capture can outrank the denial. Evaluate ALL legal
 // alternatives, not only the native suggestion (which may be a discard).
 const other=options.filter(o=>!denial.some(d=>d.handId===o.handId&&d.floorId===o.floorId))
  .filter(o=>(o.finish&&!best.finish)||(o.winningThreat&&!best.winningThreat)||
   (o.critical&&!best.critical&&o.gain>=best.gain)||(o.gain>=3&&o.gain>best.gain)).sort(priority)[0];
 return other?{handId:other.handId,floorId:other.floorId,month:other.month,criticalAlternative:true}:
  {handId:best.handId,floorId:best.floorId,month:best.month};
}
const api=Object.freeze({choose,month});
root.GoStopDevShakenPriorityLogic=api;
if(typeof module!=='undefined'&&module.exports)module.exports=api;
if(!/^(?:gostop-dev(?:-[a-z0-9-]+)?\.vercel\.app|localhost|127\.0\.0\.1)$/.test(root.location?.hostname||''))return;
const dialog=document.getElementById('shakeRevealDialog');
const revealedGroups=new Map();let training=false;
function record(){
 if(!training||!dialog?.open)return;
 const ids=[...dialog.querySelectorAll('.magnified-card[data-card-id]')].map(x=>x.dataset.cardId);
 const m=month(ids[0]);
 if(ids.length===3&&new Set(ids).size===3&&m&&ids.every(id=>month(id)===m))revealedGroups.set(m,{cardIds:[...ids]});
}
if(dialog)new MutationObserver(record).observe(dialog,{attributes:true,childList:true,subtree:true,attributeFilter:['open','data-card-id']});
document.addEventListener('click',e=>{
 if(e.target?.closest?.('#trainingModeBtn')||(training&&e.target?.closest?.('#playAgainBtn,#newGameYesBtn'))){
  training=true;revealedGroups.clear();
 }else if(e.target?.closest?.('#playSoloBtn,#quitYesBtn')){
  training=false;revealedGroups.clear();
 }
},true);
root.GoStopDevShakenPriority=Object.freeze({choose:context=>training?choose({...context,revealedGroups:[...revealedGroups.values()]}):null,
 getStatus:()=>({active:training,revealedMonths:[...revealedGroups.keys()]})});
})(typeof globalThis!=='undefined'?globalThis:this);
