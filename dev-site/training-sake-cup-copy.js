/* Development-only copy correction for the Training Sake Cup choice.
 * Leave the existing recommendation, card values, game rules and buttons alone.
 * The frozen English text repeats "Use as Single / Use as 2 Singles" and can
 * make the TOTAL captured Single value sound like this card's individual value.
 */
(()=>{
'use strict';
if(!/^(?:gostop-dev(?:-[a-z0-9-]+)?\.vercel\.app|localhost|127\.0\.0\.1)$/.test(location.hostname))return;
const dialog=document.getElementById('gukjinDialog');
const reason=document.getElementById('gukjinTrainingReason');
const singleButton=document.getElementById('gukjinSingleBtn');
const pictureButton=document.getElementById('gukjinPictureBtn');
const learner=globalThis.GoStopSakeCupLearner;
let model=null,request=0,active=false;
function load(){active=true;model=null;const id=++request;Promise.resolve().then(()=>globalThis.GoStopTrainingCloud?.inference?.()).then(response=>{if(id===request&&response?.ok&&response.activeSakeCupModel?.version===response.developmentModelVersion)model=response.activeSakeCupModel;}).catch(()=>{});}
document.addEventListener('click',event=>{if(event.target?.closest?.('#trainingModeBtn')||(active&&event.target?.closest?.('#playAgainBtn,#newGameYesBtn')))load();else if(event.target?.closest?.('#playSoloBtn,#quitYesBtn,#resultQuitBtn')){active=false;request++;model=null;}},{capture:true});
function applyLearnedChoice(){
 if(!active||!model||!learner||!dialog.open||reason.hidden||!pictureButton)return;
 const ids=selector=>[...new Set([...document.querySelectorAll(selector)].map(el=>el.dataset.cardId).filter(id=>/^m(?:[1-9]|1[0-2])-[1-4]$/.test(id)))];
 const visible={hand:ids('#playerHand .hand-card[data-card-id]'),floor:ids('#floor .floor-card[data-card-id]'),humanCaptured:ids('#playerCaptured .captured-mini[data-card-id]'),computerCaptured:ids('#aiCaptured .captured-mini[data-card-id]')};
 const context=learner.contextFromVisible(visible);if(!context)return;
 const picture=pictureButton.classList.contains('training-choice-recommended'),single=singleButton.classList.contains('training-choice-recommended');
 if(picture===single)return;
 const baseline=picture?'picture':'single',choice=learner.guardedChoice(model,context,baseline);
 if(choice===baseline)return;
 pictureButton.classList.toggle('training-choice-recommended',choice==='picture');singleButton.classList.toggle('training-choice-recommended',choice==='single');
 const copy={en:['Recommended: Use as Picture. Both choices score the same now.','Recommended: Use as Single. Both choices score the same now.'],ko:['추천: 열끗. 현재 점수는 같습니다.','추천: 쌍피. 현재 점수는 같습니다.'],es:['Recomendado: Figura. Ambas opciones puntúan igual ahora.','Recomendado: 2 simples. Ambas opciones puntúan igual ahora.'],fr:['Conseil : Image. Les deux choix rapportent autant.','Conseil : 2 simples. Les deux choix rapportent autant.'],de:['Empfohlen: Bild. Beide Optionen ergeben gleich viele Punkte.','Empfohlen: 2 Einzelkarten. Beide Optionen ergeben gleich viele Punkte.'],ja:['おすすめ：タネ。現在の得点は同じです。','おすすめ：カス2枚。現在の得点は同じです。'],zh:['建议：图牌。两种选择当前得分相同。','建议：2张散牌。两种选择当前得分相同。']};
 reason.textContent=(copy[document.documentElement.lang]||copy.en)[choice==='picture'?0:1];
}
if(!dialog||!reason||!singleButton)return;
const oldEnglish=/^Recommended: Use as Single\. Use as 2 Singles\./;
const clearEnglish='Recommended: Use as Single. The Sake Cup counts as 2 Singles.';
function correctVisibleCopy(){
  if(!dialog.open||reason.hidden||!singleButton.classList.contains('training-choice-recommended'))return;
  const current=reason.textContent?.trim()||'';
  if(oldEnglish.test(current)&&current!==clearEnglish)reason.textContent=clearEnglish;
}
const observer=new MutationObserver(records=>{if(records.some(x=>x.target===dialog&&x.attributeName==='open')&&dialog.open)applyLearnedChoice();correctVisibleCopy();});
observer.observe(dialog,{attributes:true,attributeFilter:['open']});
observer.observe(reason,{childList:true,characterData:true,subtree:true,attributes:true,attributeFilter:['hidden']});
correctVisibleCopy();
})();
