/* Development-only Training recommendation presentation guard.
 * Observes the frozen game's existing recommendation and keeps that same
 * advice visible while a player previews another hand card / table target.
 * Does not intercept or modify game input, rules, state or model weights.
 * Delete this file and its dev build inclusion to remove the feature.
 */
(()=>{
'use strict';
if(!/^(?:gostop-dev(?:-[a-z0-9-]+)?\.vercel\.app|localhost|127\.0\.0\.1)$/.test(location.hostname))return;
const $=id=>document.getElementById(id);
const panel=$('trainingCoachPanel'),title=$('trainingCoachTitle'),text=$('trainingCoachText');
const hand=$('playerHand'),floor=$('floor');
const ppeok=globalThis.GoStopDevReservedPpeokPriority;
const shaken=globalThis.GoStopDevShakenPriority;
const family=globalThis.GoStopDevTrainingFamilyCapture;
const safeTwo=globalThis.GoStopDevTrainingSafeTwoTable;
const modelInference=globalThis.GoStopDevTrainingModelInference;
if(!panel||!title||!text||!hand||!floor)return;
const SCOPE='dev-training-recommendation-lock';
let trainingActive=false,lock=null,suppressed=false,blankDismissedAt=null,bombTransition=null;
const BLANK_TITLES=Object.freeze({
 en:'RECOMMENDED MOVE',ko:'추천 수',es:'JUGADA RECOMENDADA',fr:'COUP CONSEILLÉ',
 de:'EMPFOHLENER ZUG',ja:'おすすめの一手',zh:'推荐出牌'
});
const blankKey=(handSig,floorSig)=>handSig+'::'+floorSig;
/* The native Bomb-ready gold box-shadow has !important and is independent of
 * the selected recommendation. Mute that PRESENTATION style only on other
 * hand cards while a Training recommendation is locked. Preserve the exact
 * original inline style (if any) and restore it on every lock exit.
 */
const mutedBombHalos=new Map();
function restoreBombHalo(el){
 const previous=mutedBombHalos.get(el);
 if(!previous)return;
 if(previous.value)el.style.setProperty('box-shadow',previous.value,previous.priority);
 else el.style.removeProperty('box-shadow');
 mutedBombHalos.delete(el);
}
function restoreBombHalos(){
 for(const el of mutedBombHalos.keys())restoreBombHalo(el);
}
function syncBombHalos(recommendedHand){
 if(lock?.bombPriority){restoreBombHalos();return;}
 for(const [el] of mutedBombHalos){
  if(el===recommendedHand||!el.isConnected||!el.classList.contains('armed-bomb-card'))
   restoreBombHalo(el);
 }
 for(const el of hand.querySelectorAll('.hand-card.armed-bomb-card')){
  if(el===recommendedHand){restoreBombHalo(el);continue;}
  if(!mutedBombHalos.has(el))mutedBombHalos.set(el,{
   value:el.style.getPropertyValue('box-shadow'),
   priority:el.style.getPropertyPriority('box-shadow')
  });
  el.style.setProperty('box-shadow','0 7px 10px rgba(0,0,0,.34)','important');
 }
}

const handSignature=()=>[
 ...[...hand.querySelectorAll('.hand-card[data-card-id]')].map(node=>node.dataset.cardId).filter(Boolean),
 ...[...hand.querySelectorAll('.blank-turn-card')].map((_,i)=>'bomb-blank-'+i)
].sort().join('|');
const floorSignature=()=>cardIds('#floor .floor-card[data-card-id]').sort().join('|');
const specialIsOpen=()=>!!document.querySelector('#shakeDialog[open],#shakeRevealDialog[open],#bombDialog[open],#gukjinDialog[open],#firstPpeokDialog[open],#decisionDialog[open],#resultDialog[open]');

const cardIds=selector=>[...document.querySelectorAll(selector)].map(el=>el.dataset.cardId).filter(Boolean);
// Dev-only English fallback: production cardName() has no 'en' DATA entry.
const monthNames=['Pine','Plum','Cherry','Vine','Iris','Rose','Bush','Hill','Daisy','Star','Berry','Willow'];
function cardLabel(id){
 const lang=document.documentElement.lang||'en',deck=globalThis.GoStopEngine?.masterDeck||[];
 const canonical=globalThis.GoStopDevTrainingCardLabels?.label?.(id,deck,lang);
 if(canonical)return canonical;
 const card=Array.isArray(deck)?deck.find(c=>c.id===id):null;
 const localized=card&&globalThis.GoStopTrainingLocales?.cardName?.(lang,card);
 if(localized)return localized;
 if(lang==='en'&&card){
  const family=monthNames[card.month-1];
  const kind=card.flags?.includes('doublePi')?'2x Single':
   card.type==='bright'?'Bright':
   card.type==='ribbon'?(card.ribbonSet==='red'?'Red ':card.ribbonSet==='blue'?'Blue ':'Plain ')+'Stripe':
   card.flags?.includes('godori')?'Bird Picture':
   card.type==='animal'?'Picture':card.type==='pi'?'Single':null;
  if(family&&kind)return family+' '+kind;
 }
 const el=hand.querySelector('[data-card-id="'+id+'"]')||floor.querySelector('[data-card-id="'+id+'"]');
 const candidate=el?.title||el?.querySelector('img')?.alt||'';
 const safe=globalThis.GoStopDevTrainingCardLabels?.sanitize?.(candidate,deck,lang);
 if(safe&&safe!==candidate)return safe;
 const family=monthNames[Number(/^m(\d{1,2})-/i.exec(String(id))?.[1]||0)-1];
 return candidate&&!/\bm\d{1,2}-\d+\b/i.test(candidate)?candidate:
  family?family+' card':'Card';
}
const pileText={
 en:name=>'Play '+name+' onto the three-card pile first. Capture all four cards and take one Single from the computer.',
 ko:name=>'손에 있는 '+name+'을 세 장이 쌓인 바닥패에 먼저 내세요. 같은 종류의 네 장을 모두 먹고 상대 피 한 장도 가져옵니다.',
 es:name=>'Juega '+name+' primero sobre la pila de tres cartas. Captura las cuatro cartas y toma un simple al rival.',
 fr:name=>'Jouez d’abord '+name+' sur la pile de trois cartes. Prenez les quatre cartes et une carte simple à l’adversaire.',
 de:name=>'Spiele '+name+' zuerst auf den Dreierstapel. Nimm alle vier Karten und eine Einzelkarte vom Gegner.',
 ja:name=>'まず'+name+'を3枚の山に出してください。同じ月の4枚を取り、相手のカスを1枚もらえます。',
 zh:name=>'先用'+name+'拿下桌面上的三张叠牌。收齐四张牌，并从对手那里拿走一张散牌。'
};
function reservedPileOverride(currentHandId,currentFloorId){
 if(!ppeok?.select||!currentHandId||!currentFloorId)return null;
 const stacks=[...floor.querySelectorAll('.floor-stack-three[data-stack-month]')]
  .map(el=>({cardIds:[...el.querySelectorAll('.floor-card[data-card-id]')]
   .map(card=>card.dataset.cardId)}));
 const chosen=ppeok.select({
  handIds:cardIds('#playerHand .hand-card[data-card-id]'),
  floorIds:cardIds('#floor .floor-card[data-card-id]'),
  humanCapturedIds:cardIds('#playerCaptured .captured-mini[data-card-id]'),
  opponentCapturedIds:cardIds('#aiCaptured .captured-mini[data-card-id]'),
  opponentSingleIds:cardIds('#aiCaptured .capture-group[data-capture-type="pi"] .captured-mini[data-card-id]'),
  stacks,recommendedHandId:currentHandId,recommendedFloorId:currentFloorId
 });
 if(!chosen||!hand.querySelector('.hand-card[data-card-id="'+chosen.handId+'"]')||
    !floor.querySelector('.floor-card[data-card-id="'+chosen.floorId+'"]'))return null;
 const el=hand.querySelector('.hand-card[data-card-id="'+chosen.handId+'"]');
 const lang=document.documentElement.lang||'en';
 const deck=globalThis.GoStopEngine?.masterDeck||[];
 const card=Array.isArray(deck)?deck.find(item=>item.id===chosen.handId):null;
 const name=cardLabel(chosen.handId);
 return {...chosen,text:(pileText[lang]||pileText.en)(name)};
}


const shakenCopy={
 en:(h,f)=>'Play '+h+' onto '+f+'. The computer discarded this card after shaking; it may try to recover it next turn. Capture it now to block that opportunity.',
 ko:(h,f)=>h+'을 '+f+'에 내세요. 상대가 흔든 패를 버렸으므로 다음 차례에 다시 먹을 수 있습니다. 지금 먹어 차단하세요.',
 es:(h,f)=>'Juega '+h+' sobre '+f+'. El rival descartó esta carta tras sacudir; podría recuperarla en el próximo turno. Captúrala ahora para impedírselo.',
 fr:(h,f)=>'Jouez '+h+' sur '+f+'. L’adversaire a défaussé cette carte après avoir secoué ; il pourrait la reprendre au prochain tour. Prenez-la maintenant.',
 de:(h,f)=>'Spiele '+h+' auf '+f+'. Der Gegner hat diese Karte nach dem Schütteln abgelegt und könnte sie im nächsten Zug zurückholen. Fange sie jetzt.',
 ja:(h,f)=>h+'を'+f+'に出しましょう。相手が振った札を捨てたので、次の手番で回収する可能性があります。今取って阻止しましょう。',
 zh:(h,f)=>'用'+h+'配对'+f+'。对手摇牌后打出此牌，下回合可能试图收回。现在收走，阻止对手。'
};
const criticalShakeCopy={
 en:'This capture takes priority over blocking the shaken family because it offers a more urgent scoring or defensive opportunity.',
 ko:'더 중요한 득점 또는 방어 기회이므로 상대의 흔든 패를 차단하는 것보다 우선합니다.',
 es:'Esta captura tiene prioridad por una oportunidad de puntuación o defensa más urgente.',
 fr:'Cette prise est prioritaire pour une occasion de marquer ou de défendre plus urgente.',
 de:'Dieser Fang hat wegen einer dringenderen Punkte- oder Verteidigungschance Vorrang.',
 ja:'より重要な得点または防御の機会なので、この札を優先します。',
 zh:'此收牌有更紧迫的得分或防守机会，应优先于阻止摇牌。'
};
function shakenOverride(currentHandId,currentFloorId){
 if(!shaken?.choose||!currentHandId)return null;
 const deck=globalThis.GoStopEngine?.masterDeck||[];
 if(!Array.isArray(deck))return null;
 const choice=shaken.choose({
  handIds:cardIds('#playerHand .hand-card[data-card-id]'),
  floorIds:cardIds('#floor .floor-card[data-card-id]'),
  ownCapturedIds:cardIds('#playerCaptured .captured-mini[data-card-id]'),
  opponentCapturedIds:cardIds('#aiCaptured .captured-mini[data-card-id]'),
  deck,scorePlayer:globalThis.GoStopEngine?.scorePlayer,
  recommendedHandId:currentHandId,recommendedFloorId:currentFloorId
 });
 if(!choice||!hand.querySelector('.hand-card[data-card-id="'+choice.handId+'"]')||
 !floor.querySelector('.floor-card[data-card-id="'+choice.floorId+'"]'))return null;
 const lang=document.documentElement.lang||'en',h=cardLabel(choice.handId),f=cardLabel(choice.floorId);
 if(choice.criticalAlternative){
  const logic=globalThis.GoStopDevTrainingAdviceLogic;
  const action=logic?.onlyCaptureText?.(choice.handId,choice.floorId,lang,h,f)?.match(/^[^.!?。]+[.!?。]/)?.[0]||h+' → '+f+'.';
  return {...choice,text:action+' '+(criticalShakeCopy[lang]||criticalShakeCopy.en)};
 }
 return {...choice,text:(shakenCopy[lang]||shakenCopy.en)(h,f)};
}

// Read native readiness, never infer a Bomb from a matching triple alone.
function bombVisible(){
 return {hand:cardIds('#playerHand .hand-card[data-card-id]'),
  floor:cardIds('#floor .floor-card[data-card-id]'),
  armedHandIds:cardIds('#playerHand .hand-card.armed-bomb-card[data-card-id]')};
}
function bombReadyOverride(currentHandId,currentFloorId,originalTitle){
 const logic=globalThis.GoStopDevTrainingAdviceLogic;
 const deck=globalThis.GoStopEngine?.masterDeck||[];
 const visible={...bombVisible(),
  humanCaptured:cardIds('#playerCaptured .captured-mini[data-card-id]'),
  computerCaptured:cardIds('#aiCaptured .captured-mini[data-card-id]')};
 const ready=logic?.trainingBombReadyGroups?.(visible,deck)||[];
 if(!ready.length)return null;
 const alternatives=logic.trainingNonBombCaptureOptions(visible,deck).filter(option=>
  hand.querySelector('.hand-card[data-card-id="'+option.handId+'"]')&&
  floor.querySelector('.floor-card[data-card-id="'+option.floorId+'"]'));
 if(alternatives.length){
  const same=(a,b)=>a?.handId===b?.handId&&a?.floorId===b?.floorId;
  const candidate=(choice)=>alternatives.find(option=>same(option,choice));
  const native=candidate({handId:currentHandId,floorId:currentFloorId});
  // Keep existing verified strategic overrides when they also preserve the
  // locked Bomb. Never let one of these choose a ready Bomb over another hit.
  const strategic=[
   reservedPileOverride(currentHandId,currentFloorId),
   shakenOverride(currentHandId,currentFloorId),
   openingStripeOverride(originalTitle),
   safeTwoTableOverride(currentHandId,currentFloorId),
   familyCaptureOverride(currentHandId,currentFloorId)
  ].find(choice=>candidate(choice));
  const byId=new Map(deck.map(c=>[c.id,c]));
  const score=globalThis.GoStopEngine?.scorePlayer;
  const captured=logic.cardsFor(visible.humanCaptured,deck);
  const value=option=>typeof score==='function'?Math.max(...['animal','pi'].map(gukjinMode=>
   score({captured:[...captured,byId.get(option.handId),byId.get(option.floorId)],gukjinMode}).total)):0;
  const ranked=alternatives.filter(option=>byId.has(option.handId)&&byId.has(option.floorId));
  ranked.sort((a,b)=>value(b)-value(a)||
   logic.drawTargetScore(byId.get(b.floorId),visible,deck)-logic.drawTargetScore(byId.get(a.floorId),visible,deck)||
   (family?.cardPriority(byId.get(b.handId))||0)-(family?.cardPriority(byId.get(a.handId))||0));
  const picked=strategic||native||ranked[0]||alternatives[0];
  const lang=document.documentElement.lang||'en';
  return {...picked,familyPriority:true,deferredBombIds:ready.flatMap(group=>group.handIds),
   text:logic.trainingDeferredBombReason(cardLabel(picked.handId),cardLabel(picked.floorId),lang)};
 }
 const group=ready.find(item=>item.handIds.includes(currentHandId))||ready[0];
 if(!group||!group.handIds.every(id=>hand.querySelector('.hand-card[data-card-id="'+id+'"]'))||
   !floor.querySelector('.floor-card[data-card-id="'+group.floorId+'"]'))return null;
 const lang=document.documentElement.lang||'en';
 const explanation=logic.trainingBombReadyReason(group.month,lang);
 if(!explanation)return null;
 return {handId:group.handIds.includes(currentHandId)?currentHandId:group.handIds[0],
  floorId:group.floorId,bombIds:group.handIds,bombPriority:true,text:explanation};
}
function normalTripleOverride(currentHandId,currentFloorId){
 if(!currentHandId||!currentFloorId)return null;
 const logic=globalThis.GoStopDevTrainingAdviceLogic;
 const reason=logic?.trainingNormalTripleReason?.(currentHandId,currentFloorId,bombVisible(),
  globalThis.GoStopEngine?.masterDeck||[],document.documentElement.lang||'en',
  cardLabel(currentHandId),cardLabel(currentFloorId));
 return reason?{handId:currentHandId,floorId:currentFloorId,familyPriority:true,text:reason}:null;
}
function bombBlankOverride(currentFloorId,originalTitle){
 if(currentFloorId||!/^(Recommended Move|추천 수|Jugada recomendada|Coup conseillé|Empfohlener Zug|おすすめの一手|推荐出牌)$/i.test(originalTitle))return null;
 const available=[...hand.querySelectorAll('.blank-turn-card:not(:disabled)')];
 if(!available.length)return null;
 const logic=globalThis.GoStopDevTrainingAdviceLogic;
 if(!logic?.recommendBombBlank?.({
  hand:cardIds('#playerHand .hand-card[data-card-id]'),
  floor:cardIds('#floor .floor-card[data-card-id]'),
  availableBlankTurns:available.length
 }))return null;
 return {blankOverride:true,text:logic.bombBlankText(document.documentElement.lang||'en')};
}
const familyCopy={
 en:(h,f)=>'Play '+h+' onto '+f+'. You hold two cards of this family; capture it first.',
 ko:(h,f)=>h+'을 '+f+'에 내세요. 손에 같은 월 패가 두 장 있으므로 이 패부터 먹으세요.',
 es:(h,f)=>'Juega '+h+' sobre '+f+'. Tienes dos cartas de esta familia; captúrala primero.',
 fr:(h,f)=>'Jouez '+h+' sur '+f+'. Vous avez deux cartes de cette famille ; prenez-la d’abord.',
 de:(h,f)=>'Spiele '+h+' auf '+f+'. Du hast zwei Karten dieser Familie; fange sie zuerst.',
 ja:(h,f)=>h+'を'+f+'に出しましょう。同じ月の手札が2枚あるので先に取りましょう。',
 zh:(h,f)=>'用'+h+'配对'+f+'。手中有两张同月牌，先收这一组。'
};
function openingStripeOverride(originalTitle){
 const lang=document.documentElement.lang||'en';
 if(originalTitle.toLocaleUpperCase()!==(BLANK_TITLES[lang]||BLANK_TITLES.en))return null;
 const goals=globalThis.GoStopDevOpeningReview?.getRoundGoals?.();
 const logic=globalThis.GoStopDevTrainingAdviceLogic;
 const deck=globalThis.GoStopEngine?.masterDeck;
 if(!goals?.length||!logic||!deck)return null;
 const visible={...bombVisible(),
  humanCaptured:cardIds('#playerCaptured .captured-mini[data-card-id]'),
  computerCaptured:cardIds('#aiCaptured .captured-mini[data-card-id]')};
 const choice=logic.exposedGoalStripe(goals,visible,deck);
 if(!choice)return null;
 const {handId,floorId}=choice;
 return {...choice,familyPriority:true,text:logic.exposedGoalStripeText(
  handId,floorId,lang,cardLabel(handId),cardLabel(floorId))};
}
function familyCaptureOverride(currentHandId,currentFloorId){
 const deck=globalThis.GoStopEngine?.masterDeck||[];
 const picked=family?.select?.({
  handIds:cardIds('#playerHand .hand-card[data-card-id]'),
  floorIds:cardIds('#floor .floor-card[data-card-id]'),
  ownCapturedIds:cardIds('#playerCaptured .captured-mini[data-card-id]'),
  deck,recommendedHandId:currentHandId,recommendedFloorId:currentFloorId
 });
 if(!picked||!hand.querySelector('.hand-card[data-card-id="'+picked.handId+'"]')||
   !floor.querySelector('.floor-card[data-card-id="'+picked.floorId+'"]'))return null;
 const lang=document.documentElement.lang||'en';
 const logic=globalThis.GoStopDevTrainingAdviceLogic;
 const visible={hand:cardIds('#playerHand .hand-card[data-card-id]'),
  floor:cardIds('#floor .floor-card[data-card-id]'),
  humanCaptured:cardIds('#playerCaptured .captured-mini[data-card-id]'),
  computerCaptured:cardIds('#aiCaptured .captured-mini[data-card-id]')};
 const point=logic?.immediateStripePointReason?.(picked.handId,picked.floorId,visible,
  deck,globalThis.GoStopEngine?.scorePlayer,lang,
  cardLabel(picked.handId),cardLabel(picked.floorId));
 const timing=logic?.familyPairTimingReason?.(picked.handId,picked.floorId,visible,
  deck,globalThis.GoStopEngine?.scorePlayer,lang,
  cardLabel(picked.handId),cardLabel(picked.floorId));
 return {...picked,familyPriority:true,text:point||timing||
  (familyCopy[lang]||familyCopy.en)(cardLabel(picked.handId),cardLabel(picked.floorId))};
}
function safeTwoTableOverride(currentHandId,currentFloorId){
 if(!currentHandId||!currentFloorId||!safeTwo?.select)return null;
 // Opponent's publicly revealed Shake is a protected immediate capture.
 // Never postpone it merely because this family's two table cards could
 // otherwise support a later capture.
 const revealed=shaken?.getStatus?.()?.revealedMonths||[];
 const month=id=>Number(/^m(\d{1,2})-[1-4]$/.exec(id)?.[1]||0);
 if(revealed.some(m=>
  cardIds('#playerHand .hand-card[data-card-id]').some(id=>month(id)===m)&&
  cardIds('#floor .floor-card[data-card-id]').some(id=>month(id)===m)))return null;
 const deck=globalThis.GoStopEngine?.masterDeck||[];
 const chosen=safeTwo.select({
  handIds:cardIds('#playerHand .hand-card[data-card-id]'),
  floorIds:cardIds('#floor .floor-card[data-card-id]'),
  ownCapturedIds:cardIds('#playerCaptured .captured-mini[data-card-id]'),
  opponentCapturedIds:cardIds('#aiCaptured .captured-mini[data-card-id]'),
  deck,scorePlayer:globalThis.GoStopEngine?.scorePlayer,
  recommendedHandId:currentHandId,recommendedFloorId:currentFloorId
 });
 if(!chosen||!hand.querySelector('.hand-card[data-card-id="'+chosen.handId+'"]')||
  !floor.querySelector('.floor-card[data-card-id="'+chosen.floorId+'"]'))return null;
 const lang=document.documentElement.lang||'en';
 const label=cardLabel;
 const action=lang==='en'?'Play '+label(chosen.handId)+' onto '+
  label(chosen.floorId)+'. ':label(chosen.handId)+' → '+label(chosen.floorId)+'. ';
 return {...chosen,safeTwoPriority:true,text:action+safeTwo.explain(chosen.deferredMonth,lang,chosen.locked)};
}
const modelCopy={
 en:(h,f,v)=>'Play '+h+' onto '+f+'. These legal captures have equivalent protected strategy priority; activated Training model v'+v+' favors this choice from confirmed expert feedback.',
 ko:(h,f,v)=>h+'을 '+f+'에 내세요. 보호된 전략 우선순위가 같은 수 중에서 확정된 전문가 피드백을 반영한 개발 훈련 모델 v'+v+'이 이 선택을 추천합니다.',
 es:(h,f,v)=>'Juega '+h+' sobre '+f+'. Entre capturas de igual prioridad estratégica, el modelo de entrenamiento v'+v+' prefiere esta opción según opiniones confirmadas.',
 fr:(h,f,v)=>'Jouez '+h+' sur '+f+'. Parmi les prises de même priorité protégée, le modèle v'+v+' privilégie ce choix selon les avis confirmés.',
 de:(h,f,v)=>'Spiele '+h+' auf '+f+'. Bei gleichrangigen sicheren Zügen bevorzugt das Trainingsmodell v'+v+' diese bestätigte Expertenwahl.',
 ja:(h,f,v)=>h+'を'+f+'に出してください。固定戦略上同じ優先度の合法手から、確定した指導内容を学んだモデルv'+v+'が選びました。',
 zh:(h,f,v)=>'先用'+h+'配对'+f+'。在同等受保护战略优先级的合法走法中，训练模型v'+v+'根据确认的专家反馈推荐此选择。'
};
function modelOverride(currentHandId,currentFloorId){
 if(!currentHandId||!currentFloorId||!modelInference?.choose)return null;
 // Already revealed opponent Shake families take precedence over learned
 // weights even when the native recommendation already targets that family.
 const revealed=shaken?.getStatus?.()?.revealedMonths||[];
 const handIds=cardIds('#playerHand .hand-card[data-card-id]');
 const floorIds=cardIds('#floor .floor-card[data-card-id]');
 const month=id=>Number(/^m(\d{1,2})-/.exec(id)?.[1]||0);
 if(revealed.some(m=>handIds.some(id=>month(id)===m)&&floorIds.some(id=>month(id)===m)))
  return null;
 const deck=globalThis.GoStopEngine?.masterDeck||[];
 const picked=modelInference.choose({
  handIds:cardIds('#playerHand .hand-card[data-card-id]'),
  floorIds:cardIds('#floor .floor-card[data-card-id]'),
  ownCapturedIds:cardIds('#playerCaptured .captured-mini[data-card-id]'),
  opponentCapturedIds:cardIds('#aiCaptured .captured-mini[data-card-id]'),
  deck,scorePlayer:globalThis.GoStopEngine?.scorePlayer,
  recommendedHandId:currentHandId,recommendedFloorId:currentFloorId
 });
 if(!picked||!hand.querySelector('.hand-card[data-card-id="'+picked.handId+'"]')||
  !floor.querySelector('.floor-card[data-card-id="'+picked.floorId+'"]'))return null;
 const deferred=safeTwo?.eligible?.({
  handIds,floorIds,
  ownCapturedIds:cardIds('#playerCaptured .captured-mini[data-card-id]'),
  opponentCapturedIds:cardIds('#aiCaptured .captured-mini[data-card-id]'),
  deck,scorePlayer:globalThis.GoStopEngine?.scorePlayer
 })||[];
 if(deferred.some(x=>x.handId===picked.handId&&x.floorIds.includes(picked.floorId))&&
  !deferred.some(x=>x.handId===currentHandId&&x.floorIds.includes(currentFloorId)))
  return null;
 const lang=document.documentElement.lang||'en';
 const label=cardLabel;
 return {...picked,modelPriority:true,text:(modelCopy[lang]||modelCopy.en)(
  label(picked.handId),label(picked.floorId),picked.version)};
}
function captureInsteadOfDiscard(currentFloorId,originalTitle){
 if(currentFloorId||!/^(Recommended Move|추천 수|Jugada recomendada|Coup conseillé|Empfohlener Zug|おすすめの一手|推荐出牌)$/i.test(originalTitle))return null;
 const engine=globalThis.GoStopEngine,logic=globalThis.GoStopDevTrainingAdviceLogic;
 if(!engine?.scorePlayer||!logic)return null;
 const deck=engine.masterDeck;
 const visible={hand:cardIds('#playerHand .hand-card[data-card-id]'),
  floor:cardIds('#floor .floor-card[data-card-id]'),
  humanCaptured:cardIds('#playerCaptured .captured-mini[data-card-id]'),
  computerCaptured:cardIds('#aiCaptured .captured-mini[data-card-id]')};
 const options=logic.captureOptions(visible);
 if(!options.length)return null;
 const captured=logic.cardsFor(visible.humanCaptured,deck),byId=new Map(deck.map(c=>[c.id,c]));
 const value=option=>Math.max(...['animal','pi'].map(gukjinMode=>engine.scorePlayer({
  captured:[...captured,byId.get(option.handId),byId.get(option.floorId)],gukjinMode}).total));
 options.sort((a,b)=>value(b)-value(a)||
  logic.drawTargetScore(byId.get(b.floorId),visible,deck)-logic.drawTargetScore(byId.get(a.floorId),visible,deck)||
  (family?.cardPriority(byId.get(b.handId))||0)-(family?.cardPriority(byId.get(a.handId))||0));
 const {handId,floorId}=options[0];
 const lang=document.documentElement.lang||'en';
 const action=logic.onlyCaptureText(handId,floorId,lang,cardLabel(handId),cardLabel(floorId));
 const text=options.length===1?action:action.match(/^[^.!?。]+[.!?。]/)?.[0];
 return safeTwoTableOverride(handId,floorId)||{handId,floorId,text,familyPriority:true};
}
function saferDiscardOverride(currentHandId,currentFloorId){
 if(currentFloorId||!currentHandId)return null;
 const logic=globalThis.GoStopDevTrainingAdviceLogic,engine=globalThis.GoStopEngine;
 if(!logic?.safestDiscard||!engine?.scorePlayer)return null;
 const deck=engine.masterDeck||[];
 const visible={
  hand:cardIds('#playerHand .hand-card[data-card-id]'),
  floor:cardIds('#floor .floor-card[data-card-id]'),
  humanCaptured:cardIds('#playerCaptured .captured-mini[data-card-id]'),
  computerCaptured:cardIds('#aiCaptured .captured-mini[data-card-id]')
 };
 visible.goals=globalThis.GoStopDevOpeningReview?.getRoundGoals?.()||[];
 const ranked=logic.safestDiscard(visible,deck,engine.scorePlayer,currentHandId);
 const best=ranked?.choice;
 if(!best)return null;
 const lang=document.documentElement.lang||'en',label=cardLabel;
 const copy=logic.safestDiscardExplanation?.(visible,deck,engine.scorePlayer,lang,label,ranked);
 if(!copy)return null;
 return {handId:best.cardId,floorId:null,riskOverride:true,text:copy};
}

function reset(){
 // Remove extra highlights added by the equivalent-target presentation only.
 floor.querySelectorAll('.dev-training-equivalent-target').forEach(el=>{
  el.classList.remove('dev-training-equivalent-target','training-recommended');
 });
 restoreBombHalos();
 hand.querySelectorAll('.dev-training-bomb-group').forEach(el=>el.classList.remove('dev-training-bomb-group'));
 lock=null;
 document.documentElement.classList.remove(SCOPE);
}
function sync(){
 if(!trainingActive){bombTransition=null;reset();return;}
 // Suspend ordinary Training hints throughout committed Bomb resolution.
 // The turn phase is from PUBLIC turn-chip classes, not hidden game state.
 if(bombTransition){
  if(document.querySelector('.cpu-chip.active-turn'))bombTransition.cpuObserved=true;
  if(bombTransition.cpuObserved&&document.querySelector('.human-chip.active-turn'))
   bombTransition=null;
  else{
   if(!specialIsOpen()&&!panel.hidden)panel.hidden=true;
   reset();return;
  }
 }
 // Quit is a confirmation, not a committed exit. Preserve the current hint
 // if the user cancels. Do not present new ordinary advice through any modal.
 if(document.querySelector('#quitConfirmDialog[open],#trainingFeedbackDialog[open],#devOpeningReview[open]'))return;
 if(specialIsOpen()){
  if(lock){reset();suppressed=true;}
  return;
 }
 // Readiness can change without card IDs changing (e.g. a Shake declaration).
 if((lock?.bombPriority||lock?.deferredBombIds?.length)&&![...(lock.bombIds||[]),...(lock.deferredBombIds||[])].every(id=>
  hand.querySelector('.hand-card.armed-bomb-card[data-card-id="'+id+'"]'))){
  reset();suppressed=false;
 }
 const sig=handSignature(),tableSig=floorSignature();
 const currentBlankKey=blankKey(sig,tableSig);
 if(blankDismissedAt&&blankDismissedAt!==currentBlankKey)blankDismissedAt=null;
 if(lock&&(!sig||sig!==lock.handSignature||tableSig!==lock.floorSignature||
   (!lock.blankOverride&&!hand.querySelector('[data-card-id="'+lock.hand+'"]'))||
   (lock.blankOverride&&!hand.querySelector('.blank-turn-card:not(:disabled)')))){
  // The played card has left the hand. Do not immediately re-capture the old
  // glowing hint while a frozen-game render is still in progress.
  reset();suppressed=true;
 }
 const recommendation=hand.querySelector('.hand-card.matchable[data-card-id]');
 // A new turn first clears the old hint, then displays a new one. Require that
 // clearing transition before taking another initial recommendation snapshot.
 if(suppressed&&!recommendation)suppressed=false;
 // A Bomb may leave zero regular cards and two blank turns. Native advice has
 // no real card ID to select, so the normal recommendation trigger cannot run.
 // This is visual guidance only: no input, feedback, model or rules mutation.
 const onlyBlanks=!hand.querySelector('.hand-card[data-card-id]')&&
  !!hand.querySelector('.blank-turn-card:not(:disabled)');
 if(!lock&&!suppressed&&onlyBlanks&&blankDismissedAt!==currentBlankKey){
  const lang=document.documentElement.lang||'en';
  const copy=globalThis.GoStopDevTrainingAdviceLogic?.bombOnlyText?.(lang);
  if(copy){
   lock={handSignature:sig,floorSignature:tableSig,hand:null,floor:null,
    title:BLANK_TITLES[lang]||BLANK_TITLES.en,text:copy,blankOverride:true};
   document.documentElement.classList.add(SCOPE);
  }
 }
 if(!lock&&!suppressed&&recommendation&&!panel.hidden){
  const recommendedFloor=floor.querySelector('.floor-card.training-recommended[data-card-id]');
  const originalTitle=title.textContent?.trim()||'';
  const sourceText=text.textContent?.trim()||'';
  const originalText=globalThis.GoStopDevTrainingCardLabels?.sanitize?.(sourceText)||
   sourceText;
  if(originalText){
   const corrective=bombReadyOverride(recommendation.dataset.cardId,recommendedFloor?.dataset.cardId||null,originalTitle)||
    bombBlankOverride(recommendedFloor?.dataset.cardId||null,originalTitle)||
    reservedPileOverride(recommendation.dataset.cardId,recommendedFloor?.dataset.cardId||null)||
    shakenOverride(recommendation.dataset.cardId,recommendedFloor?.dataset.cardId||null)||
    openingStripeOverride(originalTitle)||
    safeTwoTableOverride(recommendation.dataset.cardId,recommendedFloor?.dataset.cardId||null)||
    familyCaptureOverride(recommendation.dataset.cardId,recommendedFloor?.dataset.cardId||null)||
    captureInsteadOfDiscard(recommendedFloor?.dataset.cardId||null,originalTitle)||
    saferDiscardOverride(recommendation.dataset.cardId,recommendedFloor?.dataset.cardId||null)||
    modelOverride(recommendation.dataset.cardId,recommendedFloor?.dataset.cardId||null)||
    normalTripleOverride(recommendation.dataset.cardId,recommendedFloor?.dataset.cardId||null);
   lock={handSignature:sig,floorSignature:tableSig,hand:corrective?.handId||recommendation.dataset.cardId,
    floor:corrective?.floorId||recommendedFloor?.dataset.cardId||null,
    title:originalTitle,text:corrective?.text||originalText,ppeokOverride:!!corrective?.stackCardIds,shakenOverride:!!(corrective&&!corrective.stackCardIds&&!corrective.riskOverride&&!corrective.blankOverride&&!corrective.familyPriority&&!corrective.safeTwoPriority&&!corrective.modelPriority&&!corrective.bombPriority),riskOverride:!!corrective?.riskOverride,blankOverride:!!corrective?.blankOverride,familyPriority:!!corrective?.familyPriority,safeTwoPriority:!!corrective?.safeTwoPriority,modelPriority:!!corrective?.modelPriority,bombPriority:!!corrective?.bombPriority,bombIds:corrective?.bombIds||[],deferredBombIds:corrective?.deferredBombIds||[]};
   const logic=globalThis.GoStopDevTrainingAdviceLogic;
   if(!lock.bombPriority&&!lock.ppeokOverride&&!lock.blankOverride&&!lock.safeTwoPriority&&!lock.shakenOverride){
    const equal=logic?.equivalentFloorTargets?.(lock.hand,lock.floor,bombVisible(),globalThis.GoStopEngine?.masterDeck||[])||[];
    if(equal.length===2){
     lock.equivalentTargets=equal;
     lock.familyPriority=true; // preserve precise copy against generic context rewriting
     lock.text=lock.deferredBombIds?.length?
       logic.trainingDeferredBombReason(cardLabel(lock.hand),cardLabel(lock.floor),document.documentElement.lang||'en',true):
       logic.equivalentFloorCopy(cardLabel(lock.hand),cardLabel(lock.floor),document.documentElement.lang||'en');
    }
   }
   document.documentElement.classList.add(SCOPE);
  }
 }
 if(!lock)return;
 // Keep the same visible recommendation, even if the frozen game temporarily
 // replaces it with "Target Choice" text for an alternative card.
 if(panel.hidden)panel.hidden=false;
 if(title.textContent!==lock.title)title.textContent=lock.title;
 if(text.textContent!==lock.text){
  // The context coach deliberately shortens inaccurate no-capture advice.
  // Accept that correction into our preserved snapshot instead of writing
  // the old text back and causing two observers to fight indefinitely.
  const corrected=globalThis.GoStopDevTrainingContextCoach?.getStatus?.()?.lastAppliedCopy;
  if(corrected&&text.textContent===corrected&&!lock.familyPriority&&!lock.blankOverride&&!lock.ppeokOverride&&!lock.shakenOverride&&!lock.riskOverride&&!lock.safeTwoPriority&&!lock.modelPriority){
   lock.text=corrected;
  }else{
   text.textContent=lock.text;
  }
 }
 // Restore ONLY visual classes. Target options remain clickable and retain
 // their distinct target-option outline; nothing about a move is changed.
 const recommendedHand=lock.blankOverride
  ?hand.querySelector('.blank-turn-card:not(:disabled)')
  :hand.querySelector('.hand-card[data-card-id="'+lock.hand+'"]');
 hand.querySelectorAll('.hand-card.matchable').forEach(el=>{
  if(el!==recommendedHand)el.classList.remove('matchable');
 });
 if(recommendedHand&&!recommendedHand.classList.contains('matchable'))recommendedHand.classList.add('matchable');
 floor.querySelectorAll('.floor-card.training-recommended[data-card-id]').forEach(el=>{
  if(el.dataset.cardId!==lock.floor&&!lock.equivalentTargets?.includes(el.dataset.cardId))
   el.classList.remove('training-recommended');
 });
 for(const el of hand.querySelectorAll('.hand-card[data-card-id]')){
  const member=!!lock.bombPriority&&lock.bombIds.includes(el.dataset.cardId);
  if(el.classList.contains('dev-training-bomb-group')!==member)
   el.classList.toggle('dev-training-bomb-group',member);
 }
 syncBombHalos(recommendedHand);
 for(const id of lock.equivalentTargets||[lock.floor]){
  if(!id)continue;
  const recommendedFloor=floor.querySelector('.floor-card[data-card-id="'+id+'"]');
  if(!recommendedFloor)continue;
  if(id!==lock.floor&&!recommendedFloor.classList.contains('dev-training-equivalent-target'))
   recommendedFloor.classList.add('dev-training-equivalent-target');
  if(!recommendedFloor.classList.contains('training-recommended'))recommendedFloor.classList.add('training-recommended');
 }
}
function markBombTransition(cardId){
 if(trainingActive&&lock?.bombPriority&&lock.bombIds?.includes(cardId)&&
    lock.bombIds.every(id=>hand.querySelector('.hand-card.armed-bomb-card[data-card-id="'+id+'"]'))){
  bombTransition={cpuObserved:false};
  queueMicrotask(sync);
 }
}
document.addEventListener('gostop-hand-activate',event=>{
 markBombTransition(event.detail?.cardId);
},{capture:true});
document.addEventListener('click',event=>{
 // On phones the first tap selects/previews a card rather than playing it.
 // Only desktop mouse/keyboard commits here; mobile flick/double-tap commits
 // arrive through gostop-hand-activate above.
 const coarse=globalThis.matchMedia?.('(pointer:coarse)')?.matches===true;
 const touch=event.pointerType==='touch'||event.pointerType==='pen';
 const card=event.target?.closest?.('#playerHand .hand-card[data-card-id]');
 if(card&&!card.disabled&&!coarse&&!touch)markBombTransition(card.dataset.cardId);
},{capture:true});
// A Bomb can also be confirmed from the native special-decision dialog,
// without a subsequent hand-card click. Detect ONLY the publicly visible
// 3-hand/1-floor Bomb state so "Keep for Bomb" cannot suppress normal play.
document.addEventListener('click',event=>{
 const confirm=event.target?.closest?.('#bombBtn,#keepSecretBtn');
 if(!trainingActive||!confirm)return;
 if(confirm.id==='bombBtn'&&!document.querySelector('#bombDialog[open]'))return;
 if(confirm.id==='keepSecretBtn'&&!document.querySelector('#shakeDialog[open]'))return;
 const logic=globalThis.GoStopDevTrainingAdviceLogic;
 // An open native decision is authoritative for its own triple only.
 const dialogCards=cardIds((confirm.id==='bombBtn'?'#bombCards':'#shakeCards')+' .magnified-card[data-card-id]');
 const ready=logic?.trainingTripleMatchGroups?.(bombVisible(),globalThis.GoStopEngine?.masterDeck||[])||[];
 if(dialogCards.length===3&&ready.some(group=>group.handIds.every(id=>dialogCards.includes(id)))){
  bombTransition={cpuObserved:false};queueMicrotask(sync);
 }
},{capture:true});
document.addEventListener('gostop-hand-reset',()=>{
 bombTransition=null;reset();suppressed=false;
});
const observer=new MutationObserver(sync);
observer.observe(hand,{subtree:true,childList:true,attributes:true,attributeFilter:['class','data-card-id','disabled']});
observer.observe(floor,{subtree:true,childList:true,attributes:true,attributeFilter:['class','data-card-id']});
observer.observe(panel,{subtree:true,childList:true,attributes:true,attributeFilter:['hidden','class','style']});
for(const dialog of document.querySelectorAll('#quitConfirmDialog,#shakeDialog,#shakeRevealDialog,#bombDialog,#gukjinDialog,#firstPpeokDialog,#decisionDialog,#resultDialog,#trainingFeedbackDialog,#devOpeningReview'))
 observer.observe(dialog,{attributes:true,attributeFilter:['open']});
for(const marker of document.querySelectorAll('.human-chip,.cpu-chip'))
 observer.observe(marker,{attributes:true,attributeFilter:['class']});
document.addEventListener('click',event=>{
 const target=event.target;
 if(target?.closest?.('#trainingModeBtn')){
  trainingActive=true;reset();suppressed=false;blankDismissedAt=null;queueMicrotask(sync);
 }else if(trainingActive&&target?.closest?.('#playAgainBtn,#newGameYesBtn')){
  bombTransition=null;reset();suppressed=false;blankDismissedAt=null;queueMicrotask(sync);
 }else if(target?.closest?.('#quitYesBtn,#playSoloBtn')){
  trainingActive=false;reset();suppressed=false;blankDismissedAt=null;
 }else if(target?.closest?.('#trainingCoachDismiss')){
  if(lock?.blankOverride)blankDismissedAt=blankKey(handSignature(),floorSignature());
  reset();suppressed=true; // User explicitly dismissed this advice.
 }
},{capture:true});
Object.defineProperty(globalThis,'GoStopTrainingRecommendationDev',{value:Object.freeze({
 getStatus:()=>({active:trainingActive,locked:!!lock,
  hand:lock?.blankOverride?null:lock?.hand||null,floor:lock?.floor||null,
  equivalentTargets:lock?.equivalentTargets||[],bombPriority:!!lock?.bombPriority,bombIds:lock?.bombIds||[],bombTransition:!!bombTransition,
  text:lock?.text||null,ppeokOverride:!!lock?.ppeokOverride,riskOverride:!!lock?.riskOverride,bombBlankOverride:!!lock?.blankOverride,familyPriority:!!lock?.familyPriority,safeTwoPriority:!!lock?.safeTwoPriority,modelPriority:!!lock?.modelPriority}), // diagnostic only, not local persistence
}),configurable:true});
})();
