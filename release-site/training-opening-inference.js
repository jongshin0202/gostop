/* Release-only read-only Training opening strategy coach.
 * Port of the inference-only path of dev-site/training-opening-review.js.
 * No feedback, model mutation, modal or protected game modifications. */
(()=>{
'use strict';
if(!/^(?:www\.gostoplive\.com|gostoplive\.com|localhost|127\.0\.0\.1)$/.test(location.hostname))return;
const helper=globalThis.GoStopDevOpeningEvidence,cloud=globalThis.GoStopTrainingCloud,
 deck=globalThis.GoStopEngine?.masterDeck;
if(!helper||!Array.isArray(deck))return;
const $=id=>document.getElementById(id);
const SELECTABLE_STRATEGIES=helper.STRATEGIES.filter(x=>x!=='shake-bomb');
const LABELS={
 en:{brights:'Brights',godori:'5-BIRDIES','red-stripes':'Red Stripes','blue-stripes':'Blue Stripes','plain-stripes':'Plain Stripes',singles:'Singles',pictures:'Pictures','shake-bomb':'Shake / Bomb'},
 ko:{brights:'광',godori:'고도리','red-stripes':'홍단','blue-stripes':'청단','plain-stripes':'초단',singles:'피',pictures:'열끗','shake-bomb':'흔들기 / 폭탄'},
 es:{brights:'Brillantes',godori:'5 pájaros','red-stripes':'Cintas rojas','blue-stripes':'Cintas azules','plain-stripes':'Cintas simples',singles:'Simples',pictures:'Figuras','shake-bomb':'Sacudir / Bomba'},
 fr:{brights:'Lumineuses',godori:'5 oiseaux','red-stripes':'Rubans rouges','blue-stripes':'Rubans bleus','plain-stripes':'Rubans simples',singles:'Simples',pictures:'Images','shake-bomb':'Secouer / Bombe'},
 de:{brights:'Helle Karten',godori:'5 Vögel','red-stripes':'Rote Bänder','blue-stripes':'Blaue Bänder','plain-stripes':'Einfache Bänder',singles:'Einzelkarten',pictures:'Bilder','shake-bomb':'Schütteln / Bombe'},
 ja:{brights:'光',godori:'五鳥','red-stripes':'赤短','blue-stripes':'青短','plain-stripes':'草短',singles:'カス',pictures:'タネ','shake-bomb':'振り / 爆弾'},
 zh:{brights:'光牌',godori:'五鸟','red-stripes':'红短','blue-stripes':'青短','plain-stripes':'草短',singles:'散牌',pictures:'图牌','shake-bomb':'摇牌 / 炸弹'}
};
const HEADINGS={
 en:'Recommended opening strategies',ko:'추천 시작 전략',es:'Estrategias recomendadas',
 fr:'Stratégies recommandées',de:'Empfohlene Startstrategien',ja:'おすすめの開始戦略',zh:'推荐起手策略'
};
const languages=new Set(Object.keys(LABELS)),language=()=>languages.has(document.documentElement.lang)?document.documentElement.lang:'en';
let downloadedOpeningModel=null,modelRequest=0,modelPending=false,modelDeadline=0;
let appliedModelVersion=null,appliedModelExamples=0;
function refreshModel(){
 const request=++modelRequest;
 downloadedOpeningModel=null;modelPending=false;
 if(!cloud?.inference)return;
 modelPending=true;modelDeadline=Date.now()+1000;
 Promise.resolve().then(()=>cloud.inference()).then(result=>{
  if(request===modelRequest)downloadedOpeningModel=helper.activeOpeningSnapshot(result);
 }).catch(()=>{}).finally(()=>{
  if(request===modelRequest){modelPending=false;schedule();}
 });
 // A slow/offline inference request must not block the opening gate.
 setTimeout(()=>{if(request===modelRequest){modelPending=false;schedule();}},1000);
}
const ids=selector=>[...document.querySelectorAll(selector)].map(x=>x.dataset.cardId).filter(Boolean);
function visible(){return {hand:ids('#playerHand .hand-card[data-card-id]'),
 floor:ids('#floor .floor-card[data-card-id]'),
 humanCaptured:ids('#playerCaptured .captured-mini[data-card-id]'),
 computerCaptured:ids('#aiCaptured .captured-mini[data-card-id]')};}
let roundGoals=[],strategyLayer=null;
let active=false,queued=false;
function createAdvice(layer){
 if(strategyLayer===layer)return;
 const stage=document.querySelector('main.game-stage');
 if(!stage)return;
 const vis=visible(),lang=language(),names=LABELS[lang],
  baseReview=helper.evaluate(vis,deck),nativeSuggestions=helper.nativeOpeningStrategies(vis,deck),
  // For English, use the FROZEN coach's actual displayed heading as the
  // definitive source of the displayed strategy. The pure native-rule
  // mirror supplies the structural selection for all other languages.
  coachText=$('trainingCoachText')?.textContent||'',
  displayedSuggestions=lang==='en'?helper.strategiesFromEnglishCoach(coachText):null,
  expertBirdies=helper.godoriExpertCase(vis,deck),
  needsBirdieAddition=expertBirdies.viable&&!expertBirdies.frozenViable,
  // A frozen opening recommendation can mistake multiple cards of one birdie
  // month for different birdie families; correct the visible coach too.
  needsBirdieCorrection=!expertBirdies.viable&&
    (lang==='en'?!!displayedSuggestions?.includes('godori'):coachText.includes(names.godori)),
  needsBirdieAlignment=needsBirdieAddition||needsBirdieCorrection,
  baselineReview={...baseReview,strategies:[...SELECTABLE_STRATEGIES],
   suggested:(needsBirdieAlignment?nativeSuggestions:
    (displayedSuggestions||nativeSuggestions)).filter(x=>SELECTABLE_STRATEGIES.includes(x))};
 // Freeze the applied recommendation once per opening. Render it identically
 // in the coach and downstream round-goal priority.
 const review=helper.rankViableOpening(baselineReview,vis,deck,downloadedOpeningModel);
 if(!review.strategies.length)return;
 strategyLayer=layer;roundGoals=review.suggested.slice();
 appliedModelVersion=review.modelVersion||null;
 appliedModelExamples=review.modelExamples||0;
 const locationLines=helper.openingLocationLines(vis,deck,review.suggested,lang,{concise:true});
 // The original English coach aggregates Brights / Stripes from hand, captures
 // and reachable table cards. Replace that ambiguous sentence ONCE during
 // opening review, preserving the frozen game's authoritative heading and
 // recommendation order. No gameplay or model logic is changed.
 const coach=$('trainingCoachText');
 const continueCopy={
  en:'Tap or click anywhere when you are ready to continue.',
  ko:'준비되면 아무 곳이나 누르세요.',
  es:'Toca o haz clic para continuar.',
  fr:'Touchez ou cliquez pour continuer.',
  de:'Tippen oder klicken zum Fortfahren.',
  ja:'準備ができたら画面をタップしてください。',
  zh:'准备好后点击屏幕继续。'
 };
 if(coach&&review.suggested.length){
  const selected=review.suggested.map(strategy=>names[strategy]);
  const heading=lang==='en'?
   (selected.length===1?'Best strategy: ':'Best strategies: ')+selected.join(', ')+'.':
   HEADINGS[lang]+': '+selected.join(', ')+'.';
  coach.textContent=[heading,...locationLines,continueCopy[lang]].join(' ');
 }
}
function scan(){
 queued=false;
 if(!active)return;
 const layer=document.querySelector('.training-opening-dismiss-layer');
 if(!layer){strategyLayer=null;return;}
 if(strategyLayer!==layer&&modelPending&&Date.now()<modelDeadline)return;
 createAdvice(layer);
}
function schedule(){
 if(!active||queued)return;
 queued=true;
 // The opening layer is a direct body child. Watching every
 // descendant card/score mutation throughout a full Training game created
 // unnecessary high-frequency microtasks long after the opening was reviewed.
 setTimeout(scan,32);
}
const observer=new MutationObserver(schedule);
observer.observe(document.body,{childList:true,subtree:false});
document.addEventListener('click',event=>{
 if(event.target?.closest?.('#trainingModeBtn')){active=true;roundGoals=[];strategyLayer=null;appliedModelVersion=null;appliedModelExamples=0;refreshModel();schedule();}
 else if(active&&event.target?.closest?.('#playAgainBtn,#newGameYesBtn')){roundGoals=[];strategyLayer=null;appliedModelVersion=null;appliedModelExamples=0;refreshModel();schedule();}
 else if(event.target?.closest?.('#playSoloBtn,#quitYesBtn')){active=false;roundGoals=[];strategyLayer=null;modelRequest++;modelPending=false;downloadedOpeningModel=null;appliedModelVersion=null;appliedModelExamples=0;}
 },{capture:true});
 Object.defineProperty(globalThis,'GoStopDevOpeningReview',{configurable:true,value:Object.freeze({
  getRoundGoals:()=>roundGoals.slice(),
  getStatus:()=>({active,visible:false,gameId:null,suggested:roundGoals.slice(),modelVersion:appliedModelVersion,modelExamples:appliedModelExamples})
 })});
})();

