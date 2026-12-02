/* Development-only safe two-table family timing.
 * If a player holds one month-card while two distinct cards of that month
 * remain on the table, the sole fourth card can remove at most one of those
 * targets during the opponent's next ordinary turn. The other is capturable
 * next turn IF the game continues. This is not a promise of game survival.
 */
((root)=>{
'use strict';
const unique=a=>[...new Set(Array.isArray(a)?a:[])].filter(Boolean);
const byMonth=(id)=>Number(/^m(\d{1,2})-[1-4]$/.exec(String(id||''))?.[1]||0);
const monthNames=['Pine','Plum','Cherry','Vine','Iris','Rose','Bush','Hill','Daisy','Star','Berry','Willow'];
function score(cards,scorePlayer){
 if(typeof scorePlayer!=='function')return NaN;
 const vals=['animal','pi'].map(gukjinMode=>
  scorePlayer({captured:cards,gukjinMode})?.total);
 return vals.every(Number.isFinite)?Math.max(...vals):NaN;
}
function eligible({handIds=[],floorIds=[],ownCapturedIds=[],
 opponentCapturedIds=[],deck=[],scorePlayer=null}={}){
 if(!Array.isArray(deck)||typeof scorePlayer!=='function')return [];
 const hand=unique(handIds),floor=unique(floorIds);
 const seen=new Set([...hand,...floor,...ownCapturedIds,...opponentCapturedIds]);
 const byId=new Map(deck.map(c=>[c?.id,c]));
 const opp=unique(opponentCapturedIds).map(id=>byId.get(id)).filter(Boolean);
 const before=score(opp,scorePlayer);
 if(!Number.isFinite(before))return [];
 const answer=[];
 for(let month=1;month<=12;month++){
  const family=deck.filter(c=>c?.month===month),
   held=hand.filter(id=>byMonth(id)===month),
   floorMonth=floor.filter(id=>byMonth(id)===month);
  if(family.length!==4||held.length!==1||floorMonth.length!==2||
   !family.every(c=>byMonth(c.id)===month))continue;
  const remaining=family.filter(c=>!seen.has(c.id));
  if(remaining.length>1)continue;
  // A deferred capture must not expose an immediate point-scoring opponent
  // route, including a third Blue Stripe or a completed birdie set.
  let maxGain=0;
  for(const unknown of remaining)for(const targetId of floorMonth){
   const after=score([...opp,unknown,byId.get(targetId)],scorePlayer);
   if(!Number.isFinite(after)){maxGain=Infinity;break;}
   maxGain=Math.max(maxGain,after-before);
  }
  if(maxGain>0)continue;
  answer.push(Object.freeze({month,handId:held[0],
   floorIds:Object.freeze(floorMonth),unknownMatching:remaining.length}));
 }
 return answer;
}
function select({handIds=[],floorIds=[],ownCapturedIds=[],opponentCapturedIds=[],
 deck=[],scorePlayer=null,recommendedHandId,recommendedFloorId}={}){
 const safe=eligible({handIds,floorIds,ownCapturedIds,opponentCapturedIds,deck,scorePlayer});
 const byId=new Map(deck.map(c=>[c?.id,c]));
 const original=byId.get(recommendedFloorId),held=byId.get(recommendedHandId);
 if(!original||held?.month!==original.month||typeof scorePlayer!=='function')return null;
 const accounted=new Set([...handIds,...floorIds,...ownCapturedIds,...opponentCapturedIds]);
 const locked=month=>{
  const family=deck.filter(c=>c.month===month);
  return family.length===4&&family.every(c=>accounted.has(c.id));
 };
 const isLocked=locked(original.month);
 const delayed=safe.some(x=>x.handId===recommendedHandId&&x.floorIds.includes(recommendedFloorId));
 if(!isLocked&&(!delayed||original.type==='bright'||original.flags?.includes('godori')))return null;
 const own=unique(ownCapturedIds).map(id=>byId.get(id)).filter(Boolean);
 const before=score(own,scorePlayer);
 const potential=(h,f)=>{
  const targets=floorIds.map(id=>byId.get(id)).filter(c=>c?.month===f.month);
  return score([...own,h,...(targets.length===3?targets:[f])],scorePlayer);
 };
 const native=potential(byId.get(recommendedHandId),original);
 if(!Number.isFinite(before)||!Number.isFinite(native)||native>before)return null;
 const candidates=[];
 for(const h of unique(handIds))for(const f of unique(floorIds)){
  const hand=byId.get(h),target=byId.get(f);
  if(!hand||!target||hand.month!==target.month||
   target.month===original.month||
   (isLocked&&locked(target.month)))continue;
  const after=potential(hand,target);
  if(!Number.isFinite(after)||after<before)continue;
  const targetValue=target.type==='bright'?6:
   target.flags?.includes('godori')?5:target.type==='ribbon'?4:
   target.flags?.includes('doublePi')?3:target.type==='pi'?2:1;
  candidates.push({handId:h,floorId:f,after,targetValue});
 }
 candidates.sort((a,b)=>b.after-a.after||b.targetValue-a.targetValue||
  a.handId.localeCompare(b.handId)||a.floorId.localeCompare(b.floorId));
 return candidates.length?Object.freeze({
  handId:candidates[0].handId,floorId:candidates[0].floorId,
  deferredMonth:original.month,locked:isLocked,changed:true}):null;
}
const wording={
 en:m=>m+' can wait: one '+m+' card in your hand and two on the table.',
 ko:m=>m+' 패는 나중에 먹어도 됩니다. 손에 한 장, 바닥에 두 장이 있습니다.',
 es:m=>m+' puede esperar: tienes una carta en mano y dos en la mesa.',
 fr:m=>m+' peut attendre : vous en avez une en main et deux sur la table.',
 de:m=>m+' kann warten: eine Karte auf der Hand, zwei auf dem Tisch.',
 ja:m=>m+'は後回しにできます。手札に1枚、場に2枚あります。',
 zh:m=>m+'可以稍后再收：手里一张，桌上两张。'
};
const lockedWording={
 en:m=>m+' is locked in and secured for your next turn.',
 ko:m=>m+' 패는 다음 차례에 먹을 수 있도록 확보되어 있습니다.',
 es:m=>m+' está asegurada para tu próximo turno.',
 fr:m=>m+' est réservée pour votre prochain tour.',
 de:m=>m+' ist für deinen nächsten Zug gesichert.',
 ja:m=>m+'は次の手番に取れるよう確保されています。',
 zh:m=>m+'已经锁定，下回合仍可收取。'
};
const explain=(month,lang='en',locked=false)=>{
 const copy=locked?lockedWording:wording;
 return (copy[lang]||copy.en)(monthNames[month-1]||'This family');
};
const api=Object.freeze({eligible,select,explain});
root.GoStopDevTrainingSafeTwoTable=api;
if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof globalThis!=='undefined'?globalThis:this);
