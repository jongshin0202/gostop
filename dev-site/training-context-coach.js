/* Removable development-only Training UI adapter.
 * No game input interception, no code/weight changes, no local feedback storage.
 * Displays a drawn-card floor target and replaces verbose/unsupported advice
 * using ONLY the cards already visible to the player.
 */
(()=>{
'use strict';
if(!/^(?:gostop-dev(?:-[a-z0-9-]+)?\.vercel\.app|localhost|127\.0\.0\.1)$/.test(location.hostname))return;
const logic=globalThis.GoStopDevTrainingAdviceLogic;
const deck=globalThis.GoStopEngine?.masterDeck;
if(!logic||!Array.isArray(deck))return;
const $=id=>document.getElementById(id),hand=$('playerHand'),floor=$('floor'),
 coach=$('trainingCoachPanel'),title=$('trainingCoachTitle'),text=$('trainingCoachText');
if(!hand||!floor||!coach||!title||!text)return;
let active=false,lastDrawKey='',lockedDrawId=null,lastAppliedCopy=null;
const allowedLanguages=new Set(['en','ko','es','fr','de','ja','zh']);
const locale=()=>allowedLanguages.has(document.documentElement.lang)?document.documentElement.lang:'en';
const ids=selector=>[...document.querySelectorAll(selector)].map(el=>el.dataset.cardId).filter(Boolean);
function visible(){return {
 hand:ids('#playerHand .hand-card[data-card-id]'),
 floor:ids('#floor .floor-card[data-card-id]'),
 humanCaptured:ids('#playerCaptured .captured-mini[data-card-id]'),
 computerCaptured:ids('#aiCaptured .captured-mini[data-card-id]')
};}
function cardName(id){
 const card=deck.find(c=>c.id===id),lang=locale();
 const canonical=globalThis.GoStopDevTrainingCardLabels?.label?.(id,deck,lang);
 if(canonical)return canonical;
 if(lang!=='en'){
  const name=globalThis.GoStopTrainingLocales?.cardName(lang,card);
  if(name)return name;
 }
 const el=floor.querySelector('[data-card-id="'+id+'"]')||hand.querySelector('[data-card-id="'+id+'"]');
 const candidate=el?.title||el?.querySelector('img')?.alt||'';
 const readable=globalThis.GoStopDevTrainingCardLabels?.sanitize?.(candidate,deck,lang)||candidate;
 if(readable&&!/\bm\d{1,2}-\d+\b/i.test(readable))return readable;
 const family=['Pine','Plum','Cherry','Vine','Iris','Rose','Bush','Hill','Daisy','Star','Berry','Willow'][Number(/^m(\d{1,2})-/i.exec(String(id))?.[1]||0)-1];
 return card?((family||'Card')+' '+(card.type==='ribbon'?'Stripe':card.type==='bright'?'Bright':card.type==='pi'?'Single':'Picture')):
  family?family+' card':'Card';
}
const removedReasons=[
 /\s*This uses the higher-value hand card\./g,
 /\s*가치가 높은 손패를 먼저 사용합니다\./g,
 /\s*Juega la carta de mayor valor de tu mano\./g,
 /\s*Jouez la carte de main de plus grande valeur\./g,
 /\s*Spiele die höherwertige Handkarte\./g,
 /\s*価値の高い手札を先に使います。/g,
 /\s*优先打出价值更高的手牌。/g,
 // Remove meaningless unquantified scoring comparisons in all Training text.
 /\s*[^.!?]*no (?:demonstrated |clear |meaningful |immediate )*(?:immediate )?scoring advantage[^.!?]*[.!?]/gi,
 /\s*Take [^.]+ now; it advances your score more than [^.]+\./gi,
 /\s*[^.!?]*No hay ventaja de puntuación inmediata[^.!?]*\./gi,
 /\s*[^.!?]*Aucun avantage de points immédiats[^.!?]*\./gi,
 /\s*[^.!?]*Punktevorteil ist nicht belegt[^.!?]*\./gi,
 /\s*지금 정보만으로 우위를 단정할 수 없습니다\./g,
 /\s*今の情報では即時得点の優劣は確定できません。/g,
 /\s*目前无法确定哪一手立即得分更高。/g
];
let drawPanel=null;
function ensureDrawPanel(){
 if(drawPanel)return drawPanel;
 drawPanel=document.createElement('aside');drawPanel.id='devDrawTargetCoach';
 drawPanel.setAttribute('role','status');drawPanel.setAttribute('aria-live','polite');
 drawPanel.hidden=true;drawPanel.className='dev-draw-target-coach';
 document.body.appendChild(drawPanel);
 return drawPanel;
}
function clearDraw(){
 if(drawPanel&&!drawPanel.hidden)drawPanel.hidden=true;
 if(lockedDrawId){
  floor.querySelectorAll('.dev-drawn-target-recommended').forEach(el=>el.classList.remove('dev-drawn-target-recommended'));
 }
 lockedDrawId=null;lastDrawKey='';
}
function updateDraw(){
 if(!active){clearDraw();return;}
 const targets=[...floor.querySelectorAll('.floor-card.target-option[data-card-id]')];
 const eligible=targets.length===2&&
  !hand.querySelector('.pending-card')&&
  !!document.querySelector('.physical-card[data-card-id]')&&
  [...hand.querySelectorAll('.hand-card')].every(el=>el.disabled);
 if(!eligible){clearDraw();return;}
 const v=visible(),candidate=logic.recommendDrawTarget(targets.map(el=>el.dataset.cardId),v,deck);
 if(!candidate){clearDraw();return;}
 const key=candidate.legalIds.slice().sort().join('|')+':'+candidate.cardId;
 if(lastDrawKey!==key){
  lastDrawKey=key;
  const n=cardName(candidate.cardId);
  const fn=logic.T[locale()]||logic.T.en;
  ensureDrawPanel().textContent=fn.draw(n);
  drawPanel.hidden=false;
 }
 if(lockedDrawId!==candidate.cardId){
  floor.querySelectorAll('.dev-drawn-target-recommended').forEach(el=>el.classList.remove('dev-drawn-target-recommended'));
  lockedDrawId=candidate.cardId;
 }
 const recommended=floor.querySelector('[data-card-id="'+candidate.cardId+'"]');
 if(recommended&&!recommended.classList.contains('dev-drawn-target-recommended'))
  recommended.classList.add('dev-drawn-target-recommended');
}
function updateCopy(){
 if(!active||coach.hidden||!text.textContent)return;
 const source=text.textContent;
 let next=source;
 for(const re of removedReasons)next=next.replace(re,'');
 next=next.replace(/ {2,}/g,' ').trim();
 // A no-capture discard is not the same as choosing a floor target.
 const rec=globalThis.GoStopTrainingRecommendationDev?.getStatus?.()||{};
 // Bomb is a three-card action, not an ordinary one-card capture or discard.
 // Do not let the generic copy adapter rewrite its grouped recommendation.
 if(rec.bombPriority&&rec.text){
  if(text.textContent!==rec.text){lastAppliedCopy=rec.text;text.textContent=rec.text;}
  return;
 }
 const handId=rec.hand||hand.querySelector('.hand-card.matchable[data-card-id]')?.dataset.cardId;
 const current=deck.find(c=>c.id===handId);
 const v=visible(),floorMatch=!!current&&v.floor.some(id=>logic.monthOf(id)===current.month);
 // The dev recommendation guard can replace a dangerous discard. Preserve
 // that safer selected card and its explanatory reason across render cycles.
 if((rec.riskOverride||rec.bombBlankOverride||rec.familyPriority||rec.safeTwoPriority)&&rec.text)next=rec.text;
 const normalMove=/^(Recommended Move|추천 수|Jugada recomendada|Coup conseillé|Empfohlener Zug|おすすめの一手|推荐出牌)$/i.test(title.textContent.trim());
 // Count all same-family matches visible on the table, including reserved
 // captures that the native strategic scorer may temporarily deprioritize.
 const captureOptions=logic.captureOptions?.(v)||[];
 const multipleCaptures=captureOptions.length>1;
 const forced=logic.onlyCaptureOption?.(v);
 if(normalMove&&multipleCaptures&&!rec.riskOverride&&!rec.bombBlankOverride&&!rec.familyPriority&&!rec.safeTwoPriority){
  for(const re of [
   /\s*This is the only available capture\./gi,
   /\s*This is the only card in your hand that can capture a card from the table\./gi,
   /\s*지금 먹을 수 있는 유일한 선택입니다\./g,
   /\s*Es la única captura disponible\./gi,
   /\s*C’est la seule prise possible\./gi,
   /\s*Das ist der einzige mögliche Fangzug\./gi,
   /\s*今取れる唯一の組み合わせです。/g,
   /\s*这是目前唯一能收牌的组合。/g
  ])next=next.replace(re,'');
  next=next.trim();
 }
 if(!rec.bombBlankOverride&&!rec.familyPriority&&!rec.safeTwoPriority&&normalMove&&forced&&handId===forced.handId&&(!rec.floor||rec.floor===forced.floorId)){
  // When the expert has exactly one possible capture, the reason is the
  // absence of an alternative, not a speculative Stripe-set strategy.
  next=logic.onlyCaptureText(forced.handId,forced.floorId,locale(),
   cardName(forced.handId),cardName(forced.floorId));
 }

 if(handId&&!floorMatch&&rec.floor==null&&normalMove&&!rec.riskOverride&&!rec.bombBlankOverride&&!rec.familyPriority&&!rec.safeTwoPriority){
  const action=logic.discardText(handId,v,deck,locale(),cardName(handId));
  if(action)next=action;
 }
 const matchingHandChoices=captureOptions.filter(c=>c.handId===handId);
 const highlightedFloor=floor.querySelector('.floor-card.training-recommended[data-card-id]')?.dataset.cardId;
 const possibleFloor=rec.floor||highlightedFloor||
  (matchingHandChoices.length===1?matchingHandChoices[0].floorId:null);
 if(normalMove&&!rec.riskOverride&&!rec.bombBlankOverride&&!rec.familyPriority&&!rec.safeTwoPriority&&handId&&possibleFloor&&floorMatch&&
    logic.captureComparison&&logic.captureComparisonCopy){
  const result=logic.captureComparison(v,handId,possibleFloor,deck,globalThis.GoStopEngine?.scorePlayer);
  if(result){
   const other=result.alternative;
   const moveLabel=(h,f)=>cardName(h)===cardName(f)?cardName(h):cardName(h)+' onto '+cardName(f);
   const more=logic.captureComparisonCopy(
    moveLabel(handId,possibleFloor),moveLabel(other.h,other.f),result,locale());
   // For secured Willow, keep genuine scoring thresholds (e.g. Rose
   // reaching 10 Singles) but replace the redundant immediate-score
   // comparison with the reason Willow can safely wait.
   if(more&&result.matchingHandCount===1&&result.selected.h===result.alternative.h&&
      result.selected.f!==result.alternative.f){
    // One hand card with two table targets is NOT two secured future captures.
    // Retain the action, replace generic target-comparison paragraphs.
    const action=next.match(/^[^.!?。]+[.!?。]/)?.[0]||'';
    next=(action||'Play '+cardName(handId)+' onto '+cardName(possibleFloor)+'.')+
     ' '+more;
   }else if(more&&result.alternative.secured&&!result.selected.secured){
    next=next.replace(/\s*Take [^.]+ now; it advances your score more than [^.]+\.$/i,'');
    if(!next.includes(more))next=(next+' '+more).trim();
   }else if(more&&!next.includes(more))next=(next+' '+more).trim();
  }
 }
 // Replace generic capture chatter only when the frozen game scorer proves
 // this exact hand/table pair crosses the five-Stripe, +1 point threshold.
 // Leave more complex protected overrides and multi-option comparisons intact.
 if(normalMove&&handId&&possibleFloor&&floorMatch&&!rec.riskOverride&&
    !rec.bombBlankOverride&&!rec.familyPriority&&!rec.safeTwoPriority&&
    captureOptions.some(c=>c.handId===handId&&c.floorId===possibleFloor)){
  const immediate=logic.immediateStripePointReason?.(
   handId,possibleFloor,v,deck,globalThis.GoStopEngine?.scorePlayer,locale(),
   cardName(handId),cardName(possibleFloor));
  if(immediate)next=immediate;
 }

 // If two same-month cards are in hand and the only table match can be
 // taken by the opponent's unknown fourth card, say why taking it NOW matters.
 // Preserve genuine immediate scoring milestones and higher-priority overrides.
 if(normalMove&&handId&&possibleFloor&&floorMatch&&
   !rec.riskOverride&&!rec.bombBlankOverride&&!rec.familyPriority&&!rec.safeTwoPriority){
  const timing=logic.familyPairTimingReason?.(
   handId,possibleFloor,v,deck,globalThis.GoStopEngine?.scorePlayer,locale(),
   cardName(handId),cardName(possibleFloor));
  if(timing)next=timing;
 }
 next=globalThis.GoStopDevTrainingCardLabels?.sanitize?.(next)||next;
 if(next!==source){
  // Advertise the deliberate copy correction to the presentation preserver.
  // Otherwise independent MutationObservers can restore and rewrite the
  // same text indefinitely, freezing Chrome on longer Training sessions.
  lastAppliedCopy=next;text.textContent=next;
 }
}
let queued=false;
function update(){queued=false;updateDraw();updateCopy();}
function schedule(){
 if(queued)return;
 queued=true;
 // Yield to the event loop: this adapter writes nodes that another Training
 // helper also watches. A microtask feedback chain can starve rendering.
 setTimeout(update,32);
}
const obs=new MutationObserver(schedule);
for(const element of [floor,hand,coach,$('playerCaptured'),$('aiCaptured')].filter(Boolean)){
 obs.observe(element,{subtree:true,childList:true,characterData:true,attributes:true,
  attributeFilter:['class','hidden','disabled','data-card-id']});
}
document.addEventListener('click',event=>{
 if(event.target?.closest?.('#trainingModeBtn')){active=true;clearDraw();schedule();}
 if(event.target?.closest?.('#playSoloBtn,#quitYesBtn,#resultQuitBtn')){active=false;clearDraw();}
},{capture:true});
document.addEventListener('gostop-hand-reset',clearDraw);
Object.defineProperty(globalThis,'GoStopDevTrainingContextCoach',{configurable:true,value:Object.freeze({
 getStatus:()=>({active,drawTarget:lockedDrawId,drawText:drawPanel?.textContent||null,
  lastAppliedCopy:active?lastAppliedCopy:null})
})});
})();
