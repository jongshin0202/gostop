/* Isolated development-only GO / STOP strategy correction.
 * Reads public visible hand/table/score and the existing recommended buttons.
 * Never changes the protected game state, action handlers, or production code.
 */
(function(root){
'use strict';
const month=id=>Number(/^m(\d+)-/.exec(String(id))?.[1])||0;
const matches=(hand,floor)=>hand.some(h=>floor.some(f=>month(h)>0&&month(h)===month(f)));
const urgent=/The computer is at|상대가 다음 차례에 점수를 내어 승부를 끝낼 수/i;
function evaluate({hand=[],floor=[],opponentScore,playerScore,goCount=0,
 nativeDecision='stop',nativeReason=''}={}){
 const hasMatch=matches(hand,floor),oneCard=hand.length===1;
 const urgentThreat=urgent.test(String(nativeReason));
 // A last-card match is an opportunity, not an unconditional guaranteed point:
 // the opponent acts after GO and might claim the table card first.
 const lowRisk=oneCard&&hasMatch&&opponentScore===0&&playerScore>=7&&goCount<=1&&!urgentThreat;
 return {hasMatch,oneCard,lowRisk,urgentThreat,
  recommended:lowRisk?'go':nativeDecision,
  changed:lowRisk&&nativeDecision==='stop'};
}
const copy={
 en:'GO. The computer has 0 points and your last hand card matches a card on the table. You have a clear capture opportunity, although the computer still plays before your next turn.',
 ko:'고를 추천합니다. 상대는 0점이고 남은 손패 한 장이 바닥패와 같은 월입니다. 먹을 기회가 있지만 다음 내 차례 전에 상대가 먼저 둔다는 위험도 고려합니다.',
 es:'GO. El rival tiene 0 puntos y tu última carta coincide con una de la mesa. Hay una buena oportunidad de captura, aunque el rival juega antes de tu siguiente turno.',
 fr:'GO. L’adversaire a 0 point et votre dernière carte correspond à une carte sur la table. Vous avez une occasion de capture, mais l’adversaire joue avant votre prochain tour.',
 de:'GO. Der Gegner hat 0 Punkte und deine letzte Handkarte passt zu einer Tischkarte. Es gibt eine Fangchance, aber der Gegner ist vor deinem nächsten Zug dran.',
 ja:'ゴーを勧めます。相手は0点で、最後の手札が場札と同じ月です。獲得の好機ですが、次の自分の番より先に相手が打ちます。',
 zh:'建议继续。对手为0分，你最后一张手牌与桌面的一张牌同月。有收牌机会，但下次轮到你前，对手会先出牌。'
};
// First Poop's +7 is a settlement bonus, not a captured-set point.
// The normal immediate-next-turn model can say STOP at the very start of
// the hand despite many turns remaining. Use only the public dialog and
// scoreboard; never inspect the computer's concealed cards or game state.
function firstPoopEarlyGo({formula='',remainingDeck=0,remainingHand=0,
 opponentScore=0,goCount=0,opponentCanFinish=false}={}){
 return /First (?:Poop|Ppeok)\s*\+\s*7\b/i.test(String(formula))&&
  Number.isInteger(remainingDeck)&&remainingDeck>=10&&
  Number.isInteger(remainingHand)&&remainingHand>=4&&
  goCount===0&&Number.isFinite(opponentScore)&&opponentScore<=2&&
  opponentCanFinish!==true;
}
const firstPoopCopy={
 en:'GO. First Poop earns 7 points, many turns remain, and the computer has no immediate winning route.',
 ko:'고를 추천합니다. 첫 뻑으로 7점을 얻었고 남은 차례가 많으며 상대의 즉시 승리 가능성이 없습니다.',
 es:'GO. El primer Poop da 7 puntos, quedan muchos turnos y el rival no tiene victoria inmediata.',
 fr:'GO. Le premier Poop donne 7 points, il reste de nombreux tours et l’adversaire ne peut pas gagner immédiatement.',
 de:'GO. Erster Poop bringt 7 Punkte, viele Züge bleiben und der Gegner kann nicht sofort gewinnen.',
 ja:'ゴー。最初のポップで7点を得ており、残り手番が多く、相手に即勝利の筋はありません。',
 zh:'继续。首次碰牌获得7分，剩余回合还很多，对手没有立即获胜的路径。'
};
const feature=(c,action)=>{
 const index=action==='go'?0:1,w=Array(16).fill(0);
 [1,Number(c.opponentScore===0),Number(c.opponentScore>=5),
  Number(c.remainingCards===1),Number(c.hasMatch),
  Number(c.opponentScore===0&&c.remainingCards===1&&c.hasMatch),
  Number(c.goCount>=2),Number(c.playerScore>=10)]
  .forEach((v,i)=>w[i*2+index]=v);
 return w;
};

// Conservative public-card upper bound. Enumerate every exposed table bundle,
// as many as two captures during the opponent's next play/draw, and a plausible
// unseen matching card for each capture. Never inspect opponent hidden cards.
// An optimistic upper bound below seven proves no visible next-turn finish.
function opponentNextTurnCeiling({deck=[],floorIds=[],ownHandIds=[],ownCapturedIds=[],
 opponentCapturedIds=[],opponentScore=0,scorePlayer=null}={}){
 if(!Array.isArray(deck)||!deck.length||typeof scorePlayer!=='function')return null;
 const byId=new Map(deck.map(c=>[c.id,c]));
 const floor=floorIds.map(id=>byId.get(id)).filter(Boolean);
 const captured=opponentCapturedIds.map(id=>byId.get(id)).filter(Boolean);
 const unseenIds=new Set([...floorIds,...ownHandIds,...ownCapturedIds,...opponentCapturedIds]);
 const unseen=deck.filter(c=>!unseenIds.has(c.id));
 const groups=[],seen=new Set();
 for(const c of floor){
  if(seen.has(c.month))continue;
  seen.add(c.month);
  const cards=floor.filter(x=>x.month===c.month);
  if(cards.length>2&&cards.length!==3)continue;
  // Two ordinary matches of the same month are a target choice, not a stack.
  if(cards.length===2){for(const single of cards)groups.push({cards:[single],month:c.month});}
  else groups.push({cards,month:c.month});
 }
 const before=scorePlayer({captured,gukjinMode:'animal'}).total;
 if(!Number.isFinite(before))return null;
 let max=opponentScore;
 // An extra Single transfer is only possible when a visible three-card
 // family stack is completed. Never grant imaginary steals for an ordinary
 // one- or two-card table match: this previously inflated the STOP risk.
 const singles=ownCapturedIds.map(id=>byId.get(id)).filter(c=>
  c&&(c.type==='pi'||c.flags?.includes('switchPi'))).slice(0,2);
 const update=(added,stackCaptures=0)=>{
  for(let n=0;n<=Math.min(stackCaptures,singles.length);n++){
   const next=scorePlayer({captured:[...captured,...added,...singles.slice(0,n)],gukjinMode:'animal'}).total;
   if(Number.isFinite(next))max=Math.max(max,opponentScore+Math.max(0,next-before));
  }
 };
 for(let i=0;i<groups.length;i++){
  const one=groups[i];
  for(const source of unseen.filter(c=>c.month===one.month)){
   update([...one.cards,source],one.cards.length===3?1:0);
   for(let j=i+1;j<groups.length;j++){
    const two=groups[j];
    if(one.cards.some(c=>two.cards.some(d=>c.id===d.id)))continue;
    for(const other of unseen.filter(c=>c.month===two.month&&c.id!==source.id))
      update([...one.cards,...two.cards,source,other],
       (one.cards.length===3?1:0)+(two.cards.length===3?1:0));
   }
  }
 }
 return max;
}

// Conservative, explainable public-card estimates. Never inspect the
// computer's concealed hand or draw order. The ceiling describes only the
// exposed table routes; it is NOT an omniscient maximum for all special rules.
const clamp01=n=>Math.max(0,Math.min(1,n));
const probabilityNoMatch=(poolSize,matching,draws)=>{
 const n=Math.max(0,Math.trunc(poolSize)),k=Math.max(0,Math.min(n,Math.trunc(matching))),
  d=Math.max(0,Math.min(n,Math.trunc(draws)));
 if(!d||!k)return 1;
 if(n-k<d)return 0;
 let p=1;
 for(let i=0;i<d;i++)p*=(n-k-i)/(n-i);
 return clamp01(p);
};
function publicGoStopRisk({deck=[],floorIds=[],ownHandIds=[],ownCapturedIds=[],
 opponentCapturedIds=[],opponentScore=0,playerScore=7,
 opponentHandSize=null,scorePlayer=null}={}){
 if(!Array.isArray(deck)||!deck.length||typeof scorePlayer!=='function')return null;
 const byId=new Map(deck.map(c=>[c.id,c]));
 const uniqueIds=a=>[...new Set(a.filter(id=>byId.has(id)))];
 const hand=uniqueIds(ownHandIds),floor=uniqueIds(floorIds),
  ownCaptured=uniqueIds(ownCapturedIds),opponentCaptured=uniqueIds(opponentCapturedIds);
 const allocated=new Set([...hand,...floor,...ownCaptured,...opponentCaptured]);
 const unseen=deck.filter(c=>!allocated.has(c.id));
 const opponentHandCount=Number.isInteger(opponentHandSize)&&opponentHandSize>=1?
  opponentHandSize:hand.length;
 const drawSlots=Math.min(unseen.length,opponentHandCount+1);
 const cards=ids=>ids.map(id=>byId.get(id)).filter(Boolean);
 const scored=ids=>scorePlayer({captured:cards(ids),gukjinMode:'animal'})?.total;
 const ownBase=scored(ownCaptured),oppBase=scored(opponentCaptured);
 if(!Number.isFinite(ownBase)||!Number.isFinite(oppBase))return null;
 const ceiling=opponentNextTurnCeiling({deck,floorIds:floor,ownHandIds:hand,
  ownCapturedIds:ownCaptured,opponentCapturedIds:opponentCaptured,
  opponentScore,scorePlayer});
 if(!Number.isFinite(ceiling))return null;
 let ownGainChance=0,captureChance=0,hasGuaranteedScoringCapture=false,hasMatchingHandCard=false;
 for(const handId of hand){
  for(const floorId of floor){
   if(month(handId)!==month(floorId))continue;
   hasMatchingHandCard=true;
   const matchingUnseen=unseen.filter(c=>c.month===month(floorId)).length;
   // Lower bound: neither the opponent's unknown hand nor their next draw
   // has a card of this month. Then the visible capture stays available.
   const survival=probabilityNoMatch(unseen.length,matchingUnseen,drawSlots);
   captureChance=Math.max(captureChance,survival);
   const after=scored([...ownCaptured,handId,floorId]);
   if(Number.isFinite(after)&&after>ownBase){
    ownGainChance=Math.max(ownGainChance,survival);
    if(matchingUnseen===0)hasGuaranteedScoringCapture=true;
   }
  }
 }
 // One opponent hand play and deck draw can together add at most two
 // ordinary floor captures. Estimate danger from possible scoring sources,
 // with a conservative allowance for two-step/combo routes.
 const dangerous=new Set();
 for(const floorId of floor){
  for(const source of unseen){
   if(source.month!==month(floorId))continue;
   const after=scored([...opponentCaptured,floorId,source.id]);
   if(Number.isFinite(after)&&opponentScore+Math.max(0,after-oppBase)>=7)
    dangerous.add(source.id);
  }
 }
 const singleRouteChance=1-probabilityNoMatch(unseen.length,dangerous.size,drawSlots);
 const possible=ceiling>=7;
 // Multi-capture routes may reach seven even when neither individual pair
 // does. They are rarer, but cannot be treated as impossible.
 const twoStepAllowance=possible&&dangerous.size===0?
  clamp01((floor.length>=2?0.13:0.05)*(drawSlots/Math.max(1,unseen.length))):0;
 const opponentFinishChance=possible?
  clamp01(singleRouteChance+(1-singleRouteChance)*twoStepAllowance):0;
 return Object.freeze({opponentCeiling:ceiling,opponentFinishChance,
  ownGainChance,captureChance,hasMatchingHandCard,hasGuaranteedScoringCapture,
  unseenCount:unseen.length,possibleFinish:possible,
  opponentHandCount});
}
// Complete next-turn play/draw candidate enumeration (rather than only
// captures that are already paired on the floor). Godori, stripe sets,
// jjok, ttadak, stack, sweep and Bomb are scored against the full set.
// With an empty table and a two-point (or lower) opponent, the exhaustive
// unknown-hand evaluator can enumerate extremely rare Jjok/draw pairs as
// "possible wins". Such an optimistic ceiling is not a credible prediction.
function emptyFloorLowThreatGo({floorIds=[],opponentScore=0,playerScore=0,
 goCount=0,remainingDeck=0,opponentWinChance=0}={}){
 return Array.isArray(floorIds)&&floorIds.length===0&&
  opponentScore>=0&&opponentScore<=2&&playerScore>=7&&goCount<=1&&
  remainingDeck>=2&&Number.isFinite(opponentWinChance)&&opponentWinChance<0.15;
}
const EMPTY_FLOOR_GO_COPY=Object.freeze({
 en:'GO. The computer has no matching table card to capture, and its low score does not justify stopping based only on a speculative play/draw combination. Future draws can change the risk.',
 ko:'고를 추천합니다. 상대가 지금 바닥에서 맞춰 먹을 패가 없고 점수도 낮습니다. 드문 패 뒤집기 가능성만으로 스톱하지 마세요.',
 es:'GO. El rival no puede capturar una pareja de la mesa ahora. Su baja puntuación no justifica STOP solo por una combinación hipotética.',
 fr:'GO. L’adversaire n’a aucune paire à capturer sur la table. Son score bas ne justifie pas STOP sur une combinaison hypothétique.',
 de:'GO. Der Gegner hat derzeit keine passende Tischkarte. Sein niedriger Punktestand rechtfertigt STOP nicht allein aufgrund eines hypothetischen Zuges.',
 ja:'ゴー。場に相手が取れる組み合わせはなく、得点も低い状態です。推測上の引きだけでストップしません。',
 zh:'继续。目前场上没有对手可配对收取的牌，其分数较低，不应仅凭假设性的出牌组合停止。'
});
const emptyFloorReason=(locale='en')=>EMPTY_FLOOR_GO_COPY[locale]||EMPTY_FLOOR_GO_COPY.en;
function decideEnumerated(risk,{goCount=0,opponentScore=0,playerScore=0}={}){
 if(!risk)return null;
 if(risk.opponentCanFinish){
  // GO hands the computer the next turn before our own projected capture.
  // When it is already at six or more, do not risk banked points against a
  // public-card winning route merely because our hypothetical scoring
  // estimate is numerically higher. Those independent estimates do not
  // model the opponent removing our intended table match first.
  if(opponentScore>=5&&playerScore>=7)return 'stop';
  if(goCount<3&&risk.ownCanScore&&
     (risk.ownProtectedScoring||risk.ownScoreChance>.93)&&
     risk.ownScoreChance>.75&&risk.ownScoreChance>risk.opponentWinChance+.25)return 'go';
  return 'stop';
 }
 // A mathematically non-winning opponent turn alone does not justify GO:
 // the player must still have a realistic path to one additional point.
 return risk.ownCanScore&&risk.ownScoreChance>.035?'go':'stop';
}
function enumeratedReason(risk,decision,opponentCapturedIds,deck){
 const map=new Map(deck.map(card=>[card.id,card]));
 const birds=opponentCapturedIds.filter(id=>map.get(id)?.flags?.includes('godori')).length;
 const winsBirds=birds>=2&&(risk.opponentBest?.captureIds||[])
  .some(id=>map.get(id)?.flags?.includes('godori'));
 const detail=winsBirds?' including a possible 5-BIRDIES completion':'';
 if(decision==='stop'&&risk.opponentCanFinish)
  return 'STOP. The computer could reach '+risk.opponentCeiling+
   ' points on its next turn'+detail+'. A winning play/draw combination exists, so lock in your score.';
 if(decision==='stop')return 'STOP. The computer has no modeled immediate route to 7, but your next-turn card combinations do not currently offer a meaningful chance to add one point.';
 if(risk.opponentCanFinish)
  return 'GO. The computer has a possible winning route to '+risk.opponentCeiling+
   ' points'+detail+', but your next scoring opportunity is more likely. This is a risk.';
 return 'GO. The highest modeled computer score on its next turn is '+risk.opponentCeiling+
  ' (below 7), and your cards give you a possible extra scoring point. Hidden cards can change this estimate.';
}
const nearWinBankCopy={
 en:(opp,mine)=>'STOP. The computer has '+opp+' points and can reach 7 on its next turn. Secure your '+mine+' points.',
 ko:(opp,mine)=>'스톱. 상대가 '+opp+'점으로 다음 차례에 7점에 도달할 수 있습니다. 현재 '+mine+'점을 확보하세요.',
 es:(opp,mine)=>'STOP. El rival tiene '+opp+' puntos y puede llegar a 7 en su próximo turno. Asegura tus '+mine+' puntos.',
 fr:(opp,mine)=>'STOP. L’adversaire a '+opp+' points et peut atteindre 7 au prochain tour. Assurez vos '+mine+' points.',
 de:(opp,mine)=>'STOP. Der Gegner hat '+opp+' Punkte und kann im nächsten Zug 7 erreichen. Sichere deine '+mine+' Punkte.',
 ja:(opp,mine)=>'ストップ。相手は'+opp+'点で、次の手番で7点に届く可能性があります。現在の'+mine+'点を確保しましょう。',
 zh:(opp,mine)=>'停止。对手已有'+opp+'分，下一回合可能达到7分。先确保你的'+mine+'分。'
};
const nearWinBankReason=(locale,opponentScore,playerScore)=>
 (nearWinBankCopy[locale]||nearWinBankCopy.en)(opponentScore,playerScore);
const riskCopy={
 en:{
  safe:(ceiling)=>'GO. Based on visible table captures, the computer can reach at most '+ceiling+
   ' points on its next turn, below 7. You still have a matching capture opportunity.',
  favorable:(ceiling)=>'GO. The computer could reach '+ceiling+
   ' points from the visible table, but your protected scoring match is more likely to earn another point first.',
  caution:(ceiling)=>'STOP. The computer could reach '+ceiling+
   ' points next turn, and your chance of gaining another point appears lower.'
 },
 ko:{
  safe:c=>'고를 추천합니다. 보이는 바닥패로 상대가 다음 차례에 얻을 수 있는 점수는 최대 '+c+
   '점으로 7점 미만입니다. 내 손에 맞는 패가 남아 있습니다.',
  favorable:c=>'고를 추천합니다. 상대가 바닥패로 최대 '+c+
   '점까지 갈 수 있지만, 내 손의 확실한 맞춤 패로 다음 점수를 얻을 가능성이 더 높습니다.',
  caution:c=>'스톱을 추천합니다. 상대가 다음 차례에 최대 '+c+
   '점까지 갈 수 있고, 내가 추가 점수를 얻을 가능성은 더 낮습니다.'
 },
 es:{safe:c=>'GO. Con las capturas visibles, el rival alcanza como máximo '+c+' puntos en su próximo turno, menos de 7. Aún tienes una captura posible.',
  favorable:c=>'GO. Aunque el rival podría alcanzar '+c+' puntos, tu captura protegida tiene mayor probabilidad de sumar otro punto.',
  caution:c=>'STOP. El rival podría alcanzar '+c+' puntos y tu oportunidad de sumar otro punto es menor.'},
 fr:{safe:c=>'GO. Les prises visibles permettraient au plus '+c+' points à l’adversaire au prochain tour, soit moins de 7. Vous avez encore une prise.',
  favorable:c=>'GO. Même si l’adversaire pourrait atteindre '+c+' points, votre prise protégée offre de meilleures chances de marquer.',
  caution:c=>'STOP. L’adversaire pourrait atteindre '+c+' points et vos chances de marquer sont moindres.'},
 de:{safe:c=>'GO. Durch sichtbare Tischkarten kann der Gegner im nächsten Zug höchstens '+c+' Punkte erreichen, weniger als 7. Du hast eine Fangchance.',
  favorable:c=>'GO. Der Gegner könnte '+c+' Punkte erreichen, doch dein geschützter Fangzug hat die bessere Aussicht auf einen weiteren Punkt.',
  caution:c=>'STOP. Der Gegner könnte '+c+' Punkte erreichen; deine Chance auf einen weiteren Punkt ist geringer.'},
 ja:{safe:c=>'ゴー。見えている場札から相手が次の手番で到達できるのは最大'+c+'点で、7点未満です。こちらには取れる札があります。',
  favorable:c=>'ゴー。相手も最大'+c+'点まで届く可能性がありますが、こちらの守られた組み合わせの方が得点の見込みがあります。',
  caution:c=>'ストップ。相手は次の手番で最大'+c+'点に届く可能性があり、こちらの追加得点はそれほど見込めません。'},
 zh:{safe:c=>'建议继续。根据可见桌牌，对手下一轮最多可到'+c+'分，低于7分。你仍有可收的牌。',
  favorable:c=>'建议继续。虽然对手可能达到'+c+'分，但你的受保护匹配牌更有希望获得下一分。',
  caution:c=>'建议停止。对手可能达到'+c+'分，而你再得一分的机会较小。'}
};
function riskDecision(evidence,{goCount=0,opponentScore=0}={}){
 if(!evidence||goCount>=3||opponentScore>=7)return null;
 if(evidence.opponentCeiling<7&&evidence.hasMatchingHandCard)return 'go';
 if(evidence.opponentCeiling>=7){
  if(evidence.ownGainChance>=.65&&
     evidence.ownGainChance>evidence.opponentFinishChance+.1)return 'go';
  if(evidence.opponentFinishChance>=evidence.ownGainChance)return 'stop';
 }
 return null;
}

/* A table match is evidence for GO, but not a guaranteed score: the
 * opponent acts first unless the fourth-card family is fully public.
 * All IDs here come from rendered/public cards, never concealed state. */
const NEXT_TURN_MONTHS=['Pine','Plum','Cherry','Vine','Iris','Rose','Bush','Hill','Daisy','Star','Berry','Willow'];
const nextTurnMatch=({handIds=[],floorIds=[],ownCapturedIds=[],opponentCapturedIds=[],deck=[]}={})=>{
 if(!Array.isArray(deck))return null;
 const byId=new Map(deck.map(card=>[card.id,card]));
 const known=new Set([...handIds,...floorIds,...ownCapturedIds,...opponentCapturedIds]);
 const options=[];
 for(const handId of handIds)for(const floorId of floorIds){
  const h=byId.get(handId),f=byId.get(floorId);
  if(!h||!f||h.month!==f.month)continue;
  const family=deck.filter(card=>card.month===h.month);
  const locked=family.length===4&&family.every(card=>known.has(card.id));
  const value=(h.type==='bright'?8:h.flags?.includes('godori')?6:h.type==='animal'?5:
   h.type==='ribbon'?4:h.flags?.includes('doublePi')?3:1);
  options.push({handId,floorId,month:h.month,locked,value});
 }
 options.sort((a,b)=>Number(b.locked)-Number(a.locked)||b.value-a.value||
  a.handId.localeCompare(b.handId)||a.floorId.localeCompare(b.floorId));
 return options.length?Object.freeze(options[0]):null;
};
function bankAgainstTwoTurnThreat({opponentScore=0,playerScore=0,hasMatch=false,
 publicOneTurnCeiling=null,opponentCanFinish=false,remainingHand=0}={}){
 if(playerScore<7||opponentScore<3||hasMatch||remainingHand<1)return false;
 if(opponentCanFinish===true)return true;
 if(!Number.isFinite(publicOneTurnCeiling))return false;
 // Conservative opportunity screen, not a forecast or proof of a two-turn
 // combination: a comparable second gain may be unavailable after captures.
 const plausibleGain=Math.max(0,publicOneTurnCeiling-opponentScore);
 return plausibleGain>0&&opponentScore+2*plausibleGain>=7;
}
const MATCH_GO_COPY={
 en:(h,f,locked)=>locked?
  'Your '+h+' matches '+f+' on the table. This family is locked in for you; the computer cannot take that table card first.':
  'Your '+h+' matches '+f+' on the table, giving you a capture opportunity next turn if the computer leaves it.',
 ko:(h,f,locked)=>locked?'손에 있는 '+h+'이 바닥의 '+f+'과 맞습니다. 이 패는 내 몫으로 확보되어 상대가 먼저 먹을 수 없습니다.':
  '손에 있는 '+h+'이 바닥의 '+f+'과 맞습니다. 상대가 먼저 먹지 않으면 다음 차례에 먹을 수 있습니다.',
 es:(h,f,locked)=>locked?'Tu '+h+' coincide con '+f+' en la mesa. La pareja está asegurada para ti; el rival no puede tomarla primero.':
  'Tu '+h+' coincide con '+f+' en la mesa; podrás capturarla en tu próximo turno si el rival la deja.',
 fr:(h,f,locked)=>locked?'Votre '+h+' correspond à '+f+' sur la table. Cette prise vous est réservée; l’adversaire ne peut pas la prendre avant vous.':
  'Votre '+h+' correspond à '+f+' sur la table; la prise sera possible si l’adversaire laisse cette carte.',
 de:(h,f,locked)=>locked?'Deine '+h+' passt zu '+f+' auf dem Tisch. Dieser Fang ist dir sicher; der Gegner kann die Karte nicht zuerst nehmen.':
  'Deine '+h+' passt zu '+f+' auf dem Tisch. Du kannst sie im nächsten Zug fangen, falls der Gegner sie liegen lässt.',
 ja:(h,f,locked)=>locked?'手札の'+h+'は場の'+f+'と合います。この組は確保されており、相手は先に取れません。':
  '手札の'+h+'は場の'+f+'と合います。相手が先に取らなければ次の番に取れます。',
 zh:(h,f,locked)=>locked?'你手中的'+h+'与桌面的'+f+'匹配。这组牌已为你保留，对手无法抢先收取。':
  '你手中的'+h+'与桌面的'+f+'匹配；若对手没有先收走，下回合就有机会收取。'
};
// Do not claim any matched capture necessarily scores one point.
const MATCH_GO_PREFIX={
 en:(c,threat)=>threat?'GO is risky: the computer could reach 7 on its next turn.':
  Number.isFinite(c)&&c<7?'GO. The highest modeled computer score next turn is '+c+' (below 7).':'GO.',
 ko:(c,threat)=>threat?'고는 위험합니다. 상대가 다음 차례에 7점에 도달할 수 있습니다.':
  Number.isFinite(c)&&c<7?'고를 추천합니다. 상대의 다음 차례 예상 최고점은 '+c+'점으로 7점 미만입니다.':'고를 추천합니다.',
 es:(c,t)=>t?'GO es arriesgado: el rival podría llegar a 7 puntos en su próximo turno.':
  Number.isFinite(c)&&c<7?'GO. El rival podría alcanzar como máximo '+c+' puntos en su siguiente turno, menos de 7.':'GO.',
 fr:(c,t)=>t?'GO est risqué : l’adversaire pourrait atteindre 7 points au prochain tour.':
  Number.isFinite(c)&&c<7?'GO. Le maximum modélisé de l’adversaire au prochain tour est de '+c+' points, moins de 7.':'GO.',
 de:(c,t)=>t?'GO ist riskant: Der Gegner könnte im nächsten Zug 7 Punkte erreichen.':
  Number.isFinite(c)&&c<7?'GO. Im nächsten Zug werden für den Gegner höchstens '+c+' Punkte modelliert, weniger als 7.':'GO.',
 ja:(c,t)=>t?'ゴーには危険があります。相手は次の番で7点に届く可能性があります。':
  Number.isFinite(c)&&c<7?'ゴー。相手の次の番の推定最高点は'+c+'点で7点未満です。':'ゴー。',
 zh:(c,t)=>t?'继续有风险：对手下一回合可能达到7分。':
  Number.isFinite(c)&&c<7?'继续。模型估计对手下一回合最高为'+c+'分，低于7分。':'继续。'
};
function goWithMatchingCardReason(locale='en',match=null,{opponentCeiling=null,opponentCanFinish=false,
 handName='',floorName=''}={}){
 if(!match)return null;
 const h=handName||NEXT_TURN_MONTHS[match.month-1]+' card';
 const f=floorName||NEXT_TURN_MONTHS[match.month-1]+' table card';
 // Use the public month ID for the locked-in reason, not display-text parsing.
 const getMatch=(MATCH_GO_COPY[locale]||MATCH_GO_COPY.en);
 const detail=locale==='en'&&match.locked?
  'Your '+h+' matches '+f+' on the table. '+(NEXT_TURN_MONTHS[match.month-1]||'This family')+
    ' is locked in for you; the computer cannot take that table card first.':
  getMatch(h,f,match.locked);
 return (MATCH_GO_PREFIX[locale]||MATCH_GO_PREFIX.en)(opponentCeiling,opponentCanFinish)+
  ' '+detail;
}
const TWO_TURN_STOP_COPY={
 en:(opp,mine)=>'STOP. You have no hand card matching a card on the table, so your next capture depends on the deck draw. The computer has '+opp+' points and may reach 7 within its next two turns. Bank your '+mine+' points.',
 ko:(opp,mine)=>'스톱. 지금 손패와 바닥패가 맞지 않아 다음 먹기는 뒤집기 운에 달려 있습니다. 상대는 '+opp+'점이고 두 차례 안에 7점에 도달할 위험이 있습니다. '+mine+'점을 확보하세요.',
 es:(opp,mine)=>'STOP. No tienes una carta en mano que coincida con la mesa; dependes del robo. El rival tiene '+opp+' puntos y podría alcanzar 7 en dos turnos. Asegura '+mine+' puntos.',
 fr:(opp,mine)=>'STOP. Aucune carte en main ne correspond à la table; la prochaine prise dépend de la pioche. L’adversaire a '+opp+' points et pourrait atteindre 7 en deux tours. Gardez vos '+mine+' points.',
 de:(opp,mine)=>'STOP. Keine Handkarte passt zur Tischlage; du bist auf das Nachziehen angewiesen. Der Gegner hat '+opp+' Punkte und könnte in zwei Zügen 7 erreichen. Sichere deine '+mine+' Punkte.',
 ja:(opp,mine)=>'ストップ。手札に場札と合う札がなく、次の獲得は山札次第です。相手は'+opp+'点で、2手以内に7点に届くおそれがあります。'+mine+'点を確保しましょう。',
 zh:(opp,mine)=>'停止。手中没有与桌面匹配的牌，下一次收牌取决于翻牌。对手已有'+opp+'分，接下来两回合可能达到7分。确保你的'+mine+'分。'
};
const twoTurnStopReason=(locale,opp,mine)=>
 (TWO_TURN_STOP_COPY[locale]||TWO_TURN_STOP_COPY.en)(opp,mine);

const modelChoice=(model,context)=>{
 if(!model||!Array.isArray(model.weights)||model.weights.length!==16||
    model.examples<3||model.weights.some(v=>!Number.isFinite(v)))return null;
 const score=action=>feature(context,action).reduce((sum,x,i)=>sum+x*model.weights[i],0);
 const delta=score('go')-score('stop');
 return Math.abs(delta)>=.45?(delta>0?'go':'stop'):null;
};
const api=Object.freeze({evaluate,modelChoice,matches,opponentNextTurnCeiling,publicGoStopRisk,riskDecision,probabilityNoMatch,decideEnumerated,enumeratedReason,nearWinBankReason,emptyFloorLowThreatGo,emptyFloorReason,firstPoopEarlyGo,nextTurnMatch,bankAgainstTwoTurnThreat,goWithMatchingCardReason,twoTurnStopReason});
root.GoStopDevGoStopLogic=api;
if(typeof module!=='undefined'&&module.exports)module.exports=api;
if(!/^(?:gostop-dev(?:-[a-z0-9-]+)?\.vercel\.app|localhost|127\.0\.0\.1)$/.test(root.location?.hostname||''))return;
const $=id=>document.getElementById(id);
const dialog=$('decisionDialog');
if(!dialog)return;
let activeModel=null,lastRisk=null;
const score=id=>{
 const match=String($(id)?.textContent||'').match(/\d+/);
 return match?Number(match[0]):null;
};
const ids=query=>[...document.querySelectorAll(query)].map(x=>x.dataset.cardId).filter(Boolean);

const previousPublicCards=()=>({
 ownHandIds:ids('#playerHand .hand-card[data-card-id]'),
 floorIds:ids('#floor .floor-card[data-card-id]'),
 ownCapturedIds:ids('#playerCaptured .captured-mini[data-card-id]'),
 opponentCapturedIds:ids('#aiCaptured .captured-mini[data-card-id]')
});
const safeCopy={
 en:maximum=>'GO. The computer has no table-based path to 7 points on its next turn (optimistic maximum '+maximum+'). You still have a matching capture opportunity. Its next move may change the table.',
 ko:maximum=>'고를 추천합니다. 상대가 바닥패로 다음 차례에 얻을 수 있는 최대 점수는 '+maximum+'점으로 7점에 못 미칩니다. 내 손패에 먹을 수 있는 패가 남아 있습니다.',
 es:maximum=>'GO. El rival no puede llegar a 7 puntos en su próximo turno con las cartas visibles (máximo '+maximum+'). Aún puedes capturar una carta.',
 fr:maximum=>'GO. L’adversaire ne peut pas atteindre 7 points au prochain tour avec les cartes visibles (maximum '+maximum+'). Vous avez encore une capture possible.',
 de:maximum=>'GO. Mit den sichtbaren Tischkarten erreicht der Gegner in seinem nächsten Zug höchstens '+maximum+' und nicht 7 Punkte. Du hast eine Fangchance.',
 ja:maximum=>'ゴーを勧めます。相手は次の手番で場札から最大'+maximum+'点しか取れず、7点に届きません。こちらには取れる札があります。',
 zh:maximum=>'建议继续。对手下一轮通过桌面牌最多达到'+maximum+'分，不足7分。你仍有可收取的匹配牌。'
};

function adjust(){
 const training=root.GoStopTrainingFeedbackDev?.getStatus?.()?.active;
 const go=$('goBtn'),stop=$('stopBtn');
 if(!training||!dialog.open||!go||!stop)return;
 const original=stop.classList.contains('training-choice-recommended')?'stop':
   go.classList.contains('training-choice-recommended')?'go':null;
 if(!original)return;
 const context={hand:ids('#playerHand .hand-card[data-card-id]'),
  floor:ids('#floor .floor-card[data-card-id]'),opponentScore:score('aiScore'),
  playerScore:score('playerScore'),goCount:score('goCount')??0,
  nativeDecision:original,nativeReason:$('trainingCoachText')?.textContent||''};
 if(!Number.isInteger(context.opponentScore)||!Number.isInteger(context.playerScore))return;
 const checked=evaluate(context);
 const learned=modelChoice(activeModel,{
  opponentScore:context.opponentScore,playerScore:context.playerScore,
  remainingCards:context.hand.length,goCount:context.goCount,hasMatch:checked.hasMatch
 });
 const snapshot=previousPublicCards();
 const engine=root.GoStopEngine;
 const maximum=engine?.scorePlayer?opponentNextTurnCeiling({
  deck:engine.masterDeck,...snapshot,opponentScore:context.opponentScore,
  scorePlayer:engine.scorePlayer
 }):null;
 const evidence=engine?.scorePlayer?publicGoStopRisk({
  deck:engine.masterDeck,...snapshot,opponentScore:context.opponentScore,
  playerScore:context.playerScore,
  // Count visible card backs only. Never inspect opponent card identities.
  opponentHandSize:$('aiHand')?.querySelectorAll('.mini-back').length||context.hand.length+1,
  scorePlayer:engine.scorePlayer
 }):null;
 const enumerated=root.GoStopDevTurnOutcomes?.assessTwoSides?.({
  deck:engine?.masterDeck||[],...snapshot,scorePlayer:engine?.scorePlayer,
  opponentScore:context.opponentScore,ownScore:context.playerScore,
  opponentHandSize:$('aiHand')?.querySelectorAll('.mini-back').length||context.hand.length+1,
  threshold:7,
  floorIds:snapshot.floorIds,ownHandIds:snapshot.ownHandIds,
  ownCapturedIds:snapshot.ownCapturedIds,opponentCapturedIds:snapshot.opponentCapturedIds
 });
 lastRisk=enumerated||evidence;
 const nextMatch=nextTurnMatch({handIds:snapshot.ownHandIds,floorIds:snapshot.floorIds,
  ownCapturedIds:snapshot.ownCapturedIds,opponentCapturedIds:snapshot.opponentCapturedIds,
  deck:engine?.masterDeck||[]});
 const bankTwoTurns=bankAgainstTwoTurnThreat({
  opponentScore:context.opponentScore,playerScore:context.playerScore,
  hasMatch:!!nextMatch,remainingHand:context.hand.length,
  publicOneTurnCeiling:maximum,opponentCanFinish:enumerated?.opponentCanFinish===true
 });
 const firstPoopGo=firstPoopEarlyGo({
  formula:$('decisionText')?.textContent||'',
  remainingDeck:Number(String($('deckCount')?.textContent||$('deckCountTop')?.textContent||'').match(/\d+/)?.[0]||0),
  remainingHand:context.hand.length,goCount:context.goCount,
  opponentScore:context.opponentScore,
  opponentCanFinish:enumerated?.opponentCanFinish===true||
   (Number.isFinite(evidence?.opponentCeiling)&&evidence.opponentCeiling>=7)
 });
 const emptyFloorGo=emptyFloorLowThreatGo({
  floorIds:snapshot.floorIds,opponentScore:context.opponentScore,
  playerScore:context.playerScore,goCount:context.goCount,
  remainingDeck:Number(String($('deckCount')?.textContent||$('deckCountTop')?.textContent||'').match(/\d+/)?.[0]||0),
  opponentWinChance:enumerated?.opponentWinChance
 });
 const fromEnumerated=emptyFloorGo?'go':decideEnumerated(enumerated,{
  goCount:context.goCount,opponentScore:context.opponentScore,
  playerScore:context.playerScore
 });
 const fromRisk=fromEnumerated||(!checked.urgentThreat?
  riskDecision(evidence,{goCount:context.goCount,opponentScore:context.opponentScore}):null);
 const verifiedSafe=checked.hasMatch&&context.hand.length>0&&
  Number.isInteger(maximum)&&maximum<7&&context.goCount<=1&&!checked.urgentThreat;
 const result=(firstPoopGo?'go':null)||(bankTwoTurns?'stop':null)||fromRisk||
  (evidence?original:verifiedSafe?'go':checked.lowRisk?'go':
   !checked.urgentThreat&&context.opponentScore<=2&&context.goCount<=1&&learned?learned:original);
 if(result!==original){
  go.classList.toggle('training-choice-recommended',result==='go');
  stop.classList.toggle('training-choice-recommended',result==='stop');
 }
 const coachText=$('trainingCoachText');
 const locale=document.documentElement.lang;
 const riskText=riskCopy[locale]||riskCopy.en;
 if(coachText&&bankTwoTurns){
  const explanation=twoTurnStopReason(locale,context.opponentScore,context.playerScore);
  if(coachText.textContent!==explanation)coachText.textContent=explanation;
 }else if(coachText&&firstPoopGo){
  const explanation=firstPoopCopy[locale]||firstPoopCopy.en;
  if(coachText.textContent!==explanation)coachText.textContent=explanation;
 }else if(coachText&&fromEnumerated&&enumerated){
  const imminentBank=fromEnumerated==='stop'&&enumerated.opponentCanFinish&&
   context.opponentScore>=5&&context.playerScore>=7;
  const explanation=emptyFloorGo?emptyFloorReason(locale):imminentBank?
   nearWinBankReason(locale,context.opponentScore,context.playerScore):
   enumeratedReason(enumerated,fromEnumerated,snapshot.opponentCapturedIds,engine.masterDeck);
  if(coachText.textContent!==explanation)coachText.textContent=explanation;
 }else if(coachText&&fromRisk&&evidence){
  const why=result==='go'?(evidence.opponentCeiling<7?
   riskText.safe(evidence.opponentCeiling):riskText.favorable(evidence.opponentCeiling)):
   riskText.caution(evidence.opponentCeiling);
  if(coachText.textContent!==why)coachText.textContent=why;
 }else if(result!==original&&(verifiedSafe||checked.lowRisk)&&coachText){
  coachText.textContent=verifiedSafe?
   (safeCopy[locale]||safeCopy.en)(maximum):copy[locale]||copy.en;
 }
 if(coachText&&result==='go'&&nextMatch&&!firstPoopGo){
  const label=id=>root.GoStopDevTrainingCardLabels?.label?.(id,engine?.masterDeck||[],locale)||
   (NEXT_TURN_MONTHS[nextMatch.month-1]||'Matching')+' card';
  const explanation=goWithMatchingCardReason(locale,nextMatch,{
   opponentCeiling:enumerated?.opponentCeiling??maximum,
   opponentCanFinish:enumerated?.opponentCanFinish===true,
   handName:label(nextMatch.handId),floorName:label(nextMatch.floorId)
  });
  if(explanation&&coachText.textContent!==explanation)coachText.textContent=explanation;
 }
}
const observer=new MutationObserver(()=>{if(dialog.open)adjust();});
observer.observe(dialog,{attributes:true,attributeFilter:['open']});
document.addEventListener('click',event=>{
 if(!event.target?.closest?.('#trainingModeBtn'))return;
 activeModel=null;
 const cloud=root.GoStopTrainingCloud;
 Promise.resolve(cloud?.inference?.()??cloud?.state?.()).then(state=>{
  activeModel=state?.activeGoStopModel||null;
 }).catch(()=>{activeModel=null;});
},{capture:true});
root.GoStopDevGoStopAdvice=Object.freeze({getStatus:()=>({activeModelExamples:activeModel?.examples||0,lastRisk})});
})(typeof globalThis!=='undefined'?globalThis:this);
