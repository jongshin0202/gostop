'use strict';
(() => {
const $=id=>document.getElementById(id);
const deck=globalThis.GoStopEngine?.masterDeck||[];
const monthNames=['Pine','Plum','Cherry','Vine','Iris','Rose','Bush','Hill','Daisy','Star','Berry','Willow'];
const monthCodes=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
const escapeHtml=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const cardById=id=>deck.find(c=>c.id===id);
const cardType=c=>c.flags?.includes('switchPi')?'Sake Cup':c.type==='bright'?(c.flags?.includes('rain')?'Rain Bright':'Bright'):c.type==='ribbon'?((({red:'Red',blue:'Blue',grass:'Plain'})[c.ribbonSet]||'')+' Stripe').trim():c.flags?.includes('doublePi')?'2× Single':c.flags?.includes('godori')?'Bird Picture':c.type==='animal'?'Picture':'Single';
const cardName=c=>monthNames[c.month-1]+' '+cardType(c);
const artURL=id=>{const c=cardById(id);return c?.file?'https://commons.wikimedia.org/wiki/Special:Redirect/file/'+encodeURIComponent(c.file).replace(/%2F/g,'/'):'';};
const cardNode=(id,label='')=>{
 const c=cardById(id),name=label||(c?cardName(c):'Card unavailable');
 const src=artURL(id);
 return src?'<img class="hwatu-card" src="'+escapeHtml(src)+'" alt="'+escapeHtml(name)+'" loading="lazy" decoding="async" referrerpolicy="no-referrer">':
  '<span class="hwatu-card unavailable" role="img" aria-label="'+escapeHtml(name)+'">'+escapeHtml(name)+'</span>';
};
const cardRow=(ids)=>'<div class="card-row">'+ids.map(id=>cardNode(id)).join('')+'</div>';
const toast=text=>{const el=$('learnToast');if(!el)return;el.textContent=text;el.hidden=false;clearTimeout(toast.timer);toast.timer=setTimeout(()=>{el.hidden=true;},4200);};
const notifyParent=action=>{if(window.parent!==window){window.parent.postMessage({type:'GOSTOP_LEARNING_CENTER',action},location.origin);return true;}return false;};
$('backToGame')?.addEventListener('click',()=>{if(!notifyParent('close')){if(history.length>1)history.back();else location.href='./';}});
$('practiceBtn')?.addEventListener('click',()=>{if(!notifyParent('training'))toast('Open the game from its main menu, then choose Friendly Gaming → Training Mode.');});
$('heroCardArt').innerHTML=['m1-1','m2-1','m3-1','m8-1'].map(id=>cardNode(id)).join('');
const familyGallery=$('familyGallery');
const filters={all:()=>true,bright:c=>c.type==='bright',animal:c=>c.type==='animal',bird:c=>c.flags?.includes('godori'),ribbon:c=>c.type==='ribbon',pi:c=>c.type==='pi',double:c=>c.flags?.some(f=>f==='doublePi'||f==='switchPi')};
const figure=c=>'<figure class="deck-card" data-card-id="'+escapeHtml(c.id)+'">'+cardNode(c.id)+'<figcaption>'+escapeHtml(cardType(c))+'</figcaption></figure>';
function renderDeck(filter='all'){
 const filtered=deck.filter(filters[filter]||filters.all);
 familyGallery.innerHTML=monthNames.map((name,index)=>{
  const cards=filtered.filter(c=>c.month===index+1);
  return cards.length?'<article><h5>'+monthCodes[index]+' · '+name+'</h5><div class="mini-row">'+cards.map(figure).join('')+'</div></article>':'';
 }).join('');
 $('deckFilterStatus').textContent='Showing '+filtered.length+' of '+deck.length+' physical cards';
 document.querySelectorAll('[data-deck-filter]').forEach(btn=>btn.setAttribute('aria-pressed',String(btn.dataset.deckFilter===filter)));
}
if(familyGallery){
 const counts=['bright','animal','ribbon','pi'].map(type=>deck.filter(c=>c.type===type).length);
 $('deckSummary').innerHTML=['Brights','Pictures','Stripes','Singles'].map((label,i)=>'<div><b>'+counts[i]+'</b><span>'+label+'</span></div>').join('');
 renderDeck();document.querySelectorAll('[data-deck-filter]').forEach(btn=>btn.addEventListener('click',()=>renderDeck(btn.dataset.deckFilter)));
}
const examples=Object.freeze({
 birdies:['m2-1','m4-1','m8-2'],red:['m1-2','m2-2','m3-2'],blue:['m6-2','m9-2','m10-2'],plain:['m4-2','m5-2','m7-2'],
 brights:['m1-1','m3-1','m8-1','m11-1','m12-1'],
 tenSingles:['m1-3','m1-4','m2-3','m2-4','m3-3','m3-4','m4-3','m11-3','m12-4'],
 sevenPoints:['m1-1','m3-1','m8-1','m1-2','m2-2','m3-2','m1-3','m1-4','m2-3','m2-4','m3-3','m3-4','m4-3','m11-3','m12-4'],
 highScore:['m1-1','m3-1','m8-1','m2-1','m4-1','m8-2','m1-2','m2-2','m3-2','m1-3','m1-4','m2-3','m2-4','m3-3','m3-4','m4-3','m11-3','m12-4']
});
// A single source of scoring truth; no hand-coded scoring formula in this guide.
const engine=globalThis.GoStopEngine;
const scoreIds=(ids,mode='animal')=>engine.scorePlayer({captured:ids.map(cardById),gukjinMode:mode});
const cardsMarkup=ids=>'<div class="example-cards">'+ids.map(id=>figure(cardById(id))).join('')+'</div>';
const example=(title,ids,copy,points='')=>'<article class="illustrated-example"><div class="example-head"><h4>'+escapeHtml(title)+'</h4>'+(points?'<b class="points-tag">'+escapeHtml(points)+'</b>':'')+'</div>'+cardsMarkup(ids)+'<p>'+escapeHtml(copy)+'</p></article>';
if($('scoringSets'))$('scoringSets').innerHTML=[
 example('All five Brights',examples.brights,'The Willow Rain Bright reduces a three-Bright set to two points, but all five score fifteen points.',scoreIds(examples.brights).total+' pts'),
 example('5-BIRDIES (Godori)',examples.birdies,'Exactly these three bird Pictures from Plum, Vine and Hill earn five bonus points even without five Pictures.',scoreIds(examples.birdies).total+' pts'),
 example('Red Stripes',examples.red,'Pine, Plum and Cherry: the full red trio earns three bonus points.',scoreIds(examples.red).total+' pts'),
 example('Blue Stripes',examples.blue,'Rose, Daisy and Star: the full blue trio earns three bonus points.',scoreIds(examples.blue).total+' pts'),
 example('Plain Stripes',examples.plain,'Vine, Iris and Bush: the full plain trio earns three bonus points.',scoreIds(examples.plain).total+' pts'),
 example('Ten Single units',examples.tenSingles.slice(1),'This exact set contains six ordinary Singles and two 2× Singles, reaching ten Single units with only eight physical cards.',scoreIds(examples.tenSingles.slice(1)).total+' pt'),
 example('Two double Singles and the Sake Cup',['m11-3','m12-4','m9-1'],'Berry and Willow 2× Singles always count as two units each. Daisy Sake Cup is either one Picture or two Single units.'),
 example('Willow Stripe and five total Stripes',['m1-2','m2-2','m3-2','m6-2','m12-3'],'The general five-Stripe point adds to the three-point red set bonus.',scoreIds(['m1-2','m2-2','m3-2','m6-2','m12-3']).total+' pts')
].join('');
if($('specialExamples'))$('specialExamples').innerHTML=[
 example('Shake or Bomb: one family',['m2-1','m2-2','m2-3','m2-4'],'Three matching cards in your hand may offer a Shake; if the fourth card is on the table and Bomb is available, capture all four with a Bomb.'),
 example('Poop: three cards wait on the table',['m4-1','m4-2','m4-3','m4-4'],'For example: the first three form a Poop stack; the fourth can later capture the entire family.'),
 example('Kiss / Flush',['m6-1','m6-2','m6-3','m6-4'],'A same-family play and draw with no prior match form a Kiss. With two matching table cards, the other two played and drawn form a Flush.')
].join('');
if($('strategyExamples'))$('strategyExamples').innerHTML=[
 example('Capture the exposed Red Stripe',['m2-2','m2-3','m7-3','m7-4'],'If Red Stripes are your goal, take the Plum Red Stripe on the table with Plum Single before it can be lost. A Bush match may wait if the remaining family is securely controlled.'),
 example('Save a secured Bright for later',['m1-1','m1-3','m1-4','m1-2'],'Suppose Pine Bright is on the table, you hold the two Pine Singles and Pine Red Stripe is already captured. The opponent cannot match Pine normally. Prioritize another vulnerable target if available.'),
 example('Block the third Blue Stripe',examples.blue,'If the opponent has captured Rose and Daisy Blue Stripes, do not casually leave a Star card for a possible match with Star Blue Stripe. Capture or deny it when you can.'),
 example('Preserve a future Bright match',['m1-3','m1-1','m7-1'],'If Pine Bright is still unseen and Pine Single is your only remaining way to match it, consider a safer Bush Picture discard if it does not open a stronger opponent scoring opportunity.')
].join('');
if($('workedExamples')){
 const normal=examples.sevenPoints.filter(id=>id!=='m1-3');
 const high=examples.highScore.filter(id=>id!=='m1-3');
 const opp=['m4-4','m5-3','m5-4','m6-3','m6-4','m7-3','m7-4'];
 const winner={captured:high.map(cardById),gukjinMode:'animal',go:3,shakes:0,shakeMultiplier:1,lastGoScore:0};
 const loser={captured:opp.map(cardById),gukjinMode:'animal',go:0,shakes:0,lastGoScore:0};
 const settlement=engine.calculateSettlement({winner,loser});
 const parts=s=>['Brights '+s.brightPts,'Pictures '+s.animalPts,'Stripes '+s.ribbonPts,'Singles '+s.piPts].join(' + ');
 const a=scoreIds(normal),z=scoreIds(high);
 $('workedExamples').innerHTML=example('Example A · Reach the 7-point gate',normal,parts(a)+' = '+a.total+' base points. Three Brights, Red Stripes and ten Single units.',a.total+' pts')+
 example('Example B · Combine three scoring routes and Singles',high,parts(z)+' = '+z.total+' base points, including 5-BIRDIES. Suppose the opponent has no Brights, seven Single units and has not declared GO.',z.total+' base')+
 '<div class="settlement-demo"><h4>Example B · If you win after three GO declarations</h4><p>'+escapeHtml(settlement.formulaSteps.join(' · '))+'</p><strong>'+settlement.total+' final points</strong><p>This is a conditional worked settlement, not a guaranteed outcome. The opponent cards shown below are disjoint from the winner’s cards.</p>'+cardsMarkup(opp)+'</div>';
}
if($('labCards')){
 const chosen=new Set();
 $('labCards').innerHTML=deck.map(c=>'<button type="button" class="lab-card" data-lab-card="'+c.id+'" aria-label="'+escapeHtml(cardName(c))+'" aria-pressed="false">'+cardNode(c.id)+'<span>'+escapeHtml(cardName(c))+'</span></button>').join('');
 function renderLab(){
  const s=scoreIds([...chosen],$('labSakeMode').value);
  $('labResult').innerHTML='<strong>'+s.total+' base points</strong><span>'+chosen.size+' physical cards · '+s.bright+' Brights / '+s.brightPts+' pts · '+s.animals+' Pictures / '+s.animalPts+' pts · '+s.ribbons+' Stripes / '+s.ribbonPts+' pts · '+s.piCount+' Single units / '+s.piPts+' pts'+(s.godori?' · 5-BIRDIES included':'')+'</span>';
  $('labCards').querySelectorAll('button').forEach(btn=>btn.setAttribute('aria-pressed',String(chosen.has(btn.dataset.labCard))));
 }
 const preset=ids=>{chosen.clear();ids.forEach(id=>chosen.add(id));renderLab();};
 $('labCards').addEventListener('click',e=>{const btn=e.target.closest('[data-lab-card]');if(!btn)return;const id=btn.dataset.labCard;if(chosen.has(id))chosen.delete(id);else chosen.add(id);renderLab();});
 $('labSakeMode').addEventListener('change',renderLab);$('loadBirdies').addEventListener('click',()=>preset(examples.birdies));$('loadHighScore').addEventListener('click',()=>preset(examples.highScore.filter(id=>id!=='m1-3')));$('clearLab').addEventListener('click',()=>preset([]));renderLab();
}
const fill=(id,ids)=>{if($(id))$(id).innerHTML=cardRow(ids);};
fill('scoreBright',['m1-1','m3-1','m8-1','m11-1','m12-1']);
fill('scorePicture',['m2-1','m4-1','m8-2']);
fill('scoreStripe',['m1-2','m2-2','m3-2']);
fill('scoreSingle',['m11-3','m12-4','m9-1']);
fill('turnHand',['m4-3']);fill('turnTable',['m4-4']);
fill('desktopControlCards',['m6-3','m6-4','m10-1']);
fill('mobileControlCards',['m4-3','m4-4','m8-3']);
fill('gestureBrowse',['m1-1','m2-2','m3-3']);fill('gestureSelect',['m6-1']);fill('gestureFlick',['m4-3']);
fill('screenOpponent',['m2-1','m4-1']);fill('screenFloor',['m1-2','m4-4','m8-3']);fill('screenHand',['m1-3','m4-3','m8-1']);fill('screenCaptured',['m6-2','m9-1','m11-3']);
// Guide-only previews: fixed disjoint examples, actual native scoring, no account state.
const inspection=$('guideInspectDialog');
if(inspection){
 const own=['m1-1','m3-1','m8-1','m11-3','m12-4'];
 const opponent=['m6-2','m9-2','m2-1','m4-1'];
 const ownScore=scoreIds(own),opponentScore=scoreIds(opponent);
 fill('inspectOwnCards',own.slice(0,3));fill('inspectOpponentCards',opponent.slice(0,3));
 $('inspectOwnScore').textContent=ownScore.total+' pts';
 $('inspectOpponentScore').textContent=opponentScore.total+' pts';
 const groupDefs=[['Brights','bright','brightPts'],['Pictures','animal','animalPts'],['Stripes','ribbon','ribbonPts'],['Singles','pi','piPts']];
 function openInspection(key){
  const isOwn=key.startsWith('own-'),who=isOwn?'Your':'Opponent’s',ids=isOwn?own:opponent,s=isOwn?ownScore:opponentScore;
  const profile=key.endsWith('-profile');
  $('guideInspectTitle').textContent=who+' '+(profile?'player information':key.endsWith('-score')?'score breakdown':'captured cards');
  $('guideInspectContent').innerHTML=profile?
   '<div class="inspect-profile"><b>'+escapeHtml(isOwn?'Your nickname':'Opponent nickname')+'</b><dl><dt>Session statistics</dt><dd>Displayed when available</dd><dt>Current points</dt><dd>'+s.total+'</dd><dt>Wallet Coins</dt><dd>When applicable</dd><dt>Game status</dt><dd>Current turn / GO / multiplier, when displayed</dd></dl></div>':
   '<div class="inspect-total">'+s.total+' total points</div>'+groupDefs.map(([label,type,field])=>{
    const group=ids.filter(id=>cardById(id).type===type);
    return '<section class="inspect-group"><h5>'+label+' · '+s[field]+' pts</h5>'+(type==='pi'?'<p>'+s.piCount+' effective Single units · '+group.length+' physical cards</p>':'')+
     (group.length?cardsMarkup(group):'<p>No cards in this category</p>')+'</section>';
   }).join('');
  if(!inspection.open)inspection.showModal();
 }
 $('screenInspection').addEventListener('click',event=>{const button=event.target.closest('[data-inspect]');if(button)openInspection(button.dataset.inspect);});
 $('guideInspectClose').addEventListener('click',()=>inspection.close());
 inspection.addEventListener('click',event=>{if(event.target===inspection)inspection.close();});
}
fill('coachOpening',['m1-2','m2-2','m3-2']);fill('coachMove',['m2-3','m2-2']);fill('coachSpecial',['m9-1']);

const deviceTabs=[{button:$('desktopGuideTab'),view:$('desktopControls')},{button:$('mobileGuideTab'),view:$('mobileControls')}];
const selectDevice=which=>deviceTabs.forEach((d,i)=>{const on=i===which;d.button?.classList.toggle('selected',on);d.button?.setAttribute('aria-pressed',String(on));if(d.view)d.view.hidden=!on;});
deviceTabs[0].button?.addEventListener('click',()=>selectDevice(0));
deviceTabs[1].button?.addEventListener('click',()=>selectDevice(1));
const tabs=[...document.querySelectorAll('[data-learn-tab]')],panels=[...document.querySelectorAll('[data-learn-panel]')],blocks=[...document.querySelectorAll('.guide-block.searchable')];
const search=$('guideSearch'),clear=$('clearSearch'),count=$('searchCount');
let activeTab='play';
const tabOf=el=>el?.closest?.('[data-learn-panel]')?.dataset.learnPanel;
const matches=(block,term)=>!term||term.split(/\s+/).every(part=>(block.dataset.search+' '+block.textContent).toLocaleLowerCase().includes(part));
function renderGuide({autoSelect=false}={}){
 const term=search.value.trim().toLocaleLowerCase(),totals={play:0,use:0,modes:0};
 for(const block of blocks){const yes=matches(block,term);block.hidden=!yes;if(yes)totals[tabOf(block)]++;}
 if(autoSelect&&term&&!totals[activeTab])activeTab=tabs.map(t=>t.dataset.learnTab).find(key=>totals[key]>0)||activeTab;
 for(const tab of tabs){
  const key=tab.dataset.learnTab,on=key===activeTab;
  tab.setAttribute('aria-selected',String(on));tab.tabIndex=on?0:-1;
  const badge=tab.querySelector('.tab-matches');badge.hidden=!term;badge.textContent=String(totals[key]);
 }
 for(const panel of panels)panel.hidden=panel.dataset.learnPanel!==activeTab;
 for(const link of document.querySelectorAll('.topic-nav a')){
  const target=$(link.hash.slice(1));link.hidden=tabOf(target)!==activeTab||(!!term&&target.hidden);
 }
 $('practice').hidden=!!term;
 clear.hidden=!term;
 const total=Object.values(totals).reduce((a,b)=>a+b,0);
 count.textContent=term?total+' matching section'+(total===1?'':'s')+' across all tabs · '+totals[activeTab]+' in this tab':'Browse all topics';
}
function selectTab(key,{focus=false}={}){
 if(!tabs.some(t=>t.dataset.learnTab===key))return;
 activeTab=key;renderGuide();
 if(focus)tabs.find(t=>t.dataset.learnTab===key)?.focus();
}
tabs.forEach((tab,index)=>{
 tab.addEventListener('click',()=>selectTab(tab.dataset.learnTab));
 tab.addEventListener('keydown',e=>{
  let next=index;
  if(e.key==='ArrowRight')next=(index+1)%tabs.length;
  else if(e.key==='ArrowLeft')next=(index+tabs.length-1)%tabs.length;
  else if(e.key==='Home')next=0;
  else if(e.key==='End')next=tabs.length-1;
  else return;
  e.preventDefault();selectTab(tabs[next].dataset.learnTab,{focus:true});
 });
});
search.addEventListener('input',()=>renderGuide({autoSelect:true}));
clear.addEventListener('click',()=>{search.value='';renderGuide();search.focus();});
function revealTarget(target){
 const key=tabOf(target);if(!key)return false;
 if(search.value)search.value='';
 selectTab(key);return true;
}
document.addEventListener('click',e=>{
 const a=e.target.closest('a[href^="#"]');if(!a)return;
 const target=$(a.hash.slice(1));if(target)revealTarget(target);
});
function handleHash(){const target=$(location.hash.slice(1));if(revealTarget(target))target.scrollIntoView();}
window.addEventListener('hashchange',handleHash);
renderGuide();if(location.hash)handleHash();
document.querySelectorAll('.faq-list details').forEach(d=>d.addEventListener('toggle',()=>{if(d.open)document.querySelectorAll('.faq-list details').forEach(x=>{if(x!==d)x.open=false;});}));

const chips=(items)=>'<div class="scene-grid">'+items.map((item,index)=>{
 if(item==='↔'||item==='→'||item==='=')return '<span class="scene-connector" aria-hidden="true">'+item+'</span>';
 const [icon,title,detail]=item;return '<div class="scene-chip"><span class="scene-icon">'+icon+'</span><b>'+escapeHtml(title)+'</b><span>'+escapeHtml(detail)+'</span></div>';
}).join('')+'</div>';
const visualMarkup=scene=>{
 switch(scene.visual){
  case 'cards':return cardRow(scene.cards||['m1-1','m3-1','m8-1','m12-1']);
  case 'families':return cardRow(['m6-1','m6-2','m6-3','m6-4']);
  case 'table':return '<div class="scene-hud"><div class="scene-hud-bar"><span>COMPUTER · 2 PTS</span><span>GO STOP LIVE!</span></div><div class="scene-hud-main">'+cardRow(['m4-4','m6-2','m8-3'])+'<span class="scene-connector">▤</span></div><div class="scene-hud-hand">YOUR HAND · SELECT A CARD</div></div>';
  case 'device':return chips([['▣','PC / MAC','Mouse · keyboard'],'↔',['▯','PHONE','Touch · flick']]);
  case 'tap':return chips([['☞','CLICK / TAP','Select a card'],'→',['↑','CLICK / TAP AGAIN','Play the card']]);
  case 'flick':return chips([['☝','TOUCH','Hold a hand card'],'→',['↑','FLICK UP','Play immediately']]);
  case 'inspect':return chips([['◷','YOUR SCORE','View point breakdown'],['▦','CAPTURED CARDS','Inspect card categories']]);
  case 'friendly':return chips([['♡','TRAINING','Computer + coaching'],['♟','SOLO','Casual play'],['✉','PLAY WITH FRIEND','Invite link']]);
  case 'competitive':return chips([['★','RANKED SOLO','Virtual Coins + ranks'],['♜','ONLINE','Auto Match · Search']]);
  case 'invite':return chips([['▣','CREATE ROOM','On your computer'],'→',['✉','SHARE LINK','Send to your friend'],'→',['▯','JOIN','On their device']]);
  case 'sync':return chips([['▣','PLAY ON PC','Same account'],'↔',['◈','AUTHORITY SYNC','One accepted move'],'↔',['▯','CONTINUE ON PHONE','Same game state']]);
  case 'reconnect':return chips([['▯','APP IN BACKGROUND','Session is preserved'],'→',['♺','RETURN / RECONNECT','Use recovery path']]);
  case 'capture':return '<div class="scene-grid">'+cardRow(['m4-3'])+'<span class="scene-connector">+</span>'+cardRow(['m4-4'])+'<span class="scene-connector">=</span>'+chips([['✦','CAPTURE','Same-family cards']])+'</div>';
  case 'draw':return chips([['♦','PLAY','Hand card'],'→',['▤','DRAW','Flip top deck card'],'→',['✓','RESOLVE','Match or leave on table']]);
  case 'types':return '<div class="scene-score-grid">'+[['✷','BRIGHTS','Major set'],['鳥','PICTURES','Birdies + sets'],['≋','STRIPES','Red · Blue · Plain'],['花','SINGLES','Pi / 2× Pi']].map(x=>'<div class="scene-chip"><span class="scene-icon">'+x[0]+'</span><b>'+x[1]+'</b><span>'+x[2]+'</span></div>').join('')+'</div>';
  case 'birds':return cardRow(['m2-1','m4-1','m8-2']);
  case 'stripes':return cardRow(['m1-2','m2-2','m3-2']);
  case 'bomb':return '<div class="scene-grid">'+cardRow(['m2-1','m2-2','m2-3'])+'<span class="scene-connector">+</span>'+cardRow(['m2-4'])+'</div>';
  case 'ppeok':return '<div class="scene-emphasis">3× POOP</div>';
  case 'stop':return chips([['■','STOP','Finish this hand'],'↔',['▶','GO','Continue and risk it']]);
  case 'go':return '<div class="scene-emphasis">7 POINTS</div>';
  default:return cardRow(['m1-1','m3-1','m8-1','m12-1']);
 }
};
// Production-script storyboard. Visuals use game art and explanatory illustrations,
// never pretend that a simulated cross-device game is a verified live recording.
const chapterDefs=[
 {title:'What is GoStop?',label:'The Korean card game',scenes:[
  {title:'Welcome to GoStop Live!',description:'Korea’s classic Hwatu card game, built for friendly and competitive play on your computer or phone.',visual:'cards',duration:15},
  {title:'48 cards. 12 flower families.',description:'Every month contains four cards. Cards match by flower family — not by scoring category.',visual:'families',duration:18},
  {title:'Match. Capture. Score.',description:'Build valuable card combinations to reach 7 points, then decide whether to GO for more or STOP and win.',visual:'go',duration:18}
 ]},
 {title:'Find your way around',label:'Menu and table layout',scenes:[
  {title:'One game. Different ways to play.',description:'The main menu separates Friendly Gaming from Competitive Gaming. You can also open Leaderboards and the How-to guide.',visual:'friendly',duration:17},
  {title:'Your game table',description:'Your hand is below, the deck and table cards are in the center, and your opponent is above. Tap either player’s score or captured cards for a detailed breakdown, or tap a player name to view player information.',visual:'table',duration:18}
 ]},
 {title:'PC and Mobile Controls',label:'Click, tap, flick and inspect',scenes:[
  {title:'Computer: click to select.',description:'Click a card to select it. Click the selected card again to play it where the interface asks for confirmation.',visual:'tap',duration:18},
  {title:'Phone: tap or flick up.',description:'Tap a card twice, or use an upward flick. Slide across your hand horizontally to browse without throwing.',visual:'flick',duration:18},
  {title:'If two targets match, choose one.',description:'Tap or click the table card you want to take. Check both players’ scores and captured cards to understand the result and identify possible scoring threats.',visual:'inspect',duration:18}
 ]},
 {title:'Friendly & Competitive Modes',label:'Training, friends, Coins and ranking',scenes:[
  {title:'Friendly Gaming',description:'Train with coaching, play casually against the computer, or create a room link to play with a friend. No ranked Coin impact.',visual:'friendly',duration:19},
  {title:'Invite someone you know.',description:'Choose Play With Friend, create a room, share the invite link, and let your friend join from another computer or phone.',visual:'invite',duration:20},
  {title:'Competitive Gaming',description:'Use a signed-in account for ranked Solo or Online. Online offers Auto Match, Browse Top 10, Search Player and Friends.',visual:'competitive',duration:20}
 ]},
 {title:'Keep playing across devices',label:'PC ↔ phone continuity',scenes:[
  {title:'Start on PC. Continue on phone.',description:'Competitive Solo supports the same signed-in account viewing and acting on one authoritative match from two screens.',visual:'sync',duration:19},
  {title:'Make a move. Watch it sync.',description:'An accepted action on one screen updates the other. Always resume the existing active game, not a newly created match.',visual:'sync',duration:20},
  {title:'Returning from another app?',description:'Friendly reconnect uses the original guest seat and invitation information when saved. Mobile may ask you to re-enter fullscreen.',visual:'reconnect',duration:19}
 ]},
 {title:'How to play a turn',label:'Matching and capturing',scenes:[
  {title:'Match by flower family.',description:'For example, a Vine card in your hand matches a Vine card on the table, even if their scoring types differ.',visual:'capture',duration:17},
  {title:'Then draw one card.',description:'After playing, the top deck card is flipped and resolved. A matching card captures; otherwise it usually stays on the table.',visual:'draw',duration:20},
  {title:'Two matching targets?',description:'If two table cards match your play, choose the table card you want. The game waits for your target selection.',visual:'table',duration:18}
 ]},
 {title:'Scoring and special moves',label:'Four types, Bomb, Poop and more',scenes:[
  {title:'Four scoring categories',description:'Brights, Pictures, Stripes and Singles earn points by their counts and special combinations.',visual:'types',duration:20},
  {title:'The bird trio earns +5.',description:'Capture the three specific bird Pictures from Plum, Vine and Hill for the 5-BIRDIES bonus.',visual:'birds',duration:18},
  {title:'Three matching Stripes earn +3.',description:'Complete a Red, Blue or Plain three-Stripe set for three bonus points.',visual:'stripes',duration:18},
  {title:'Bomb, Shake and Poop',description:'Special turn patterns can capture stacks, earn bonuses or change the settlement. Three Poops by one player in a game end the hand automatically at 7 base points.',visual:'ppeok',duration:21}
 ]},
 {title:'The GO or STOP decision',label:'Know when to continue',scenes:[
  {title:'Seven points is your decision gate.',description:'In ordinary two-player play, reaching seven points lets you choose GO or STOP. Some special wins end the game immediately.',visual:'go',duration:19},
  {title:'STOP wins now. GO risks more.',description:'STOP banks the hand. GO continues play for additional rewards but gives your opponent a chance to catch up.',visual:'stop',duration:20},
  {title:'Ready for your first game?',description:'Start with Training Mode. It highlights suggestions and explains why a move can be stronger than another.',visual:'friendly',duration:18}
 ]}
];
const allScenes=[];
chapterDefs.forEach((chapter,chapterIndex)=>chapter.scenes.forEach((scene,i)=>allScenes.push({...scene,chapterIndex,sceneIndex:i})));
const quickIndices=[0,1,2,5,6,9,12,15,19];
const quickScenes=quickIndices.map(i=>({...allScenes[i],duration:10}));
let mode='full',playlist=allScenes,index=0,elapsed=0,playing=false,speed=1,captionOn=true,previousTime=performance.now();
const totalDuration=()=>playlist.reduce((sum,s)=>sum+s.duration,0);
const totalSoFar=()=>playlist.slice(0,index).reduce((sum,s)=>sum+s.duration,0)+elapsed;
const clock=s=>{const value=Math.max(0,Math.floor(s));return Math.floor(value/60)+':'+String(value%60).padStart(2,'0');};
const findIndexByChapter=chapter=>playlist.findIndex(s=>s.chapterIndex===chapter);
const chapterStarts=()=>{
 let seconds=0;return chapterDefs.map((ch,chapterIndex)=>{const start=seconds;for(const s of allScenes.filter(s=>s.chapterIndex===chapterIndex))seconds+=s.duration;return start;});
};
const renderChapters=()=>{
 const list=$('chapterList');if(!list)return;
 const starts=chapterStarts();
 list.innerHTML=chapterDefs.map((chapter,i)=>{
  const first=findIndexByChapter(i);
  const active=playlist[index]?.chapterIndex===i;
  return '<button class="chapter-item '+(active?'active':'')+'" type="button" data-play-chapter="'+i+'" '+(active?'aria-current="true"':'')+'><span class="chapter-number">'+String(i+1).padStart(2,'0')+'</span><span class="chapter-title">'+escapeHtml(chapter.title)+'</span><small>'+clock(starts[i])+'</small></button>';
 }).join('');
 list.querySelectorAll('[data-play-chapter]').forEach(el=>el.addEventListener('click',()=>jumpChapter(Number(el.dataset.playChapter))));
 $('chapterCount').textContent=chapterDefs.length+' chapters';
};
const draw=()=>{
 const scene=playlist[index],ch=chapterDefs[scene.chapterIndex];
 $('filmScreen').innerHTML='<div class="film-scene '+(scene.visual==='table'?'layout-split':'')+'">'+
  '<div class="scene-dark-art"></div><div class="scene-text">'+
  '<span class="scene-kicker">'+escapeHtml(ch.title.toUpperCase())+'</span>'+
  '<h3 class="scene-headline">'+escapeHtml(scene.title)+'</h3>'+
  '<p class="scene-line">'+escapeHtml(scene.description)+'</p></div>'+
  '<div class="scene-art">'+visualMarkup(scene)+'</div><span class="film-watermark">GO STOP LIVE! · HOW-TO</span></div>';
 $('filmCaption').textContent=scene.description;
 $('filmCaption').hidden=!captionOn;
 renderChapters();
 progress();
};
const progress=()=>{
 const total=totalDuration(),at=totalSoFar();
 $('filmProgress').value=total?String(Math.min(1000,Math.round(at/total*1000))):'0';
 $('filmProgress').style.setProperty('--progress',String(Math.round(at/total*100))+'%');
 $('currentTime').textContent=clock(at);
 $('totalTime').textContent=clock(total);
};
const playButton=()=>{
 $('filmPlay').innerHTML=playing?'Ⅱ <span>Pause</span>':'▶ <span>Play</span>';
 $('filmPlay').setAttribute('aria-label',playing?'Pause walkthrough':'Play walkthrough');
};
const setPlaying=on=>{
 playing=!!on;previousTime=performance.now();playButton();
 
};
const setScene=(next,{stayPaused=false}={})=>{
 const limited=Math.max(0,Math.min(playlist.length-1,next));
 index=limited;elapsed=0;draw();
};
const skipScene=dir=>{
 const next=index+dir;
 if(next>=playlist.length){setScene(0);setPlaying(false);return;}
 setScene(next);
};
const jumpChapter=i=>{
 if(mode==='quick')toggleMode('full');
 const next=findIndexByChapter(i);
 if(next>=0){if($('optionalMedia'))$('optionalMedia').open=true;document.getElementById('watch').scrollIntoView({behavior:'smooth'});setScene(next);setPlaying(true);}
 else toast('Select Complete tour to watch this chapter.');
};
const seekTo=seconds=>{
 const total=totalDuration();let rem=Math.min(Math.max(0,seconds),total);
 for(let i=0;i<playlist.length;i++){if(rem<playlist[i].duration||i===playlist.length-1){index=i;elapsed=Math.min(rem,playlist[i].duration);draw();return;}rem-=playlist[i].duration;}
};
const toggleMode=name=>{
 mode=name;playlist=name==='quick'?quickScenes:allScenes;index=0;elapsed=0;
 $('fullTourBtn').classList.toggle('selected',name==='full');$('quickTourBtn').classList.toggle('selected',name==='quick');
 $('fullTourBtn').setAttribute('aria-pressed',String(name==='full'));$('quickTourBtn').setAttribute('aria-pressed',String(name==='quick'));
 draw();setPlaying(false);
};
$('filmPlay').addEventListener('click',()=>{if(!playing&&index===playlist.length-1&&elapsed>=playlist[index].duration){setScene(0);}setPlaying(!playing);});
$('filmPrev').addEventListener('click',()=>skipScene(-1));
$('filmNext').addEventListener('click',()=>skipScene(1));
$('filmProgress').addEventListener('input',e=>seekTo(Number(e.target.value)/1000*totalDuration()));
$('filmSpeed').addEventListener('change',e=>{speed=Number(e.target.value)||1;});
$('filmCaptions').addEventListener('click',()=>{captionOn=!captionOn;$('filmCaptions').textContent=captionOn?'CC On':'CC Off';$('filmCaptions').setAttribute('aria-pressed',String(captionOn));$('filmCaption').hidden=!captionOn;});
$('fullTourBtn').addEventListener('click',()=>toggleMode('full'));
$('quickTourBtn').addEventListener('click',()=>toggleMode('quick'));
document.querySelectorAll('[data-chapter]').forEach(btn=>btn.addEventListener('click',()=>{
 if(mode!=='full')toggleMode('full');
 jumpChapter(Number(btn.dataset.chapter));
}));
$('filmScreen').addEventListener('click',()=>setPlaying(!playing));
document.addEventListener('visibilitychange',()=>{if(document.hidden&&playing)setPlaying(false);});
let raf=null;
const tick=now=>{
 const dt=Math.min(0.25,(now-previousTime)/1000);previousTime=now;
 if(playing){
  elapsed+=Math.max(0,dt)*speed;
  if(elapsed>=playlist[index].duration){
   if(index>=playlist.length-1){elapsed=playlist[index].duration;setPlaying(false);}
   else {index++;elapsed=0;draw();}
  }
  progress();
 }
 raf=requestAnimationFrame(tick);
};
draw();playButton();raf=requestAnimationFrame(tick);
$('optionalMedia')?.addEventListener('toggle',()=>{if(!$('optionalMedia').open)setPlaying(false);});
})();
