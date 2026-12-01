/* Isolated DEV Training presentation diagnostics. No game state, artwork
 * source files, production scripts, or player actions are changed. */
(()=>{
'use strict';
if(!/^(?:gostop-dev(?:-[a-z0-9-]+)?\.vercel\.app|localhost|127\.0\.0\.1)$/.test(location.hostname))return;
const KEY='gostop-dev-presentation-trace-v1';
const rows=[],seen=new WeakSet(),retried=new Set(),failedCards=new Set();
let active=false,milestoneVisible=false,writeQueued=false;
try{const prior=JSON.parse(localStorage.getItem(KEY)||'[]');if(Array.isArray(prior))rows.push(...prior.slice(-100));}catch(_){}
function log(row){
 rows.push({at:new Date().toISOString(),...row});if(rows.length>100)rows.shift();
 if(writeQueued)return;
 writeQueued=true;setTimeout(()=>{writeQueued=false;try{localStorage.setItem(KEY,JSON.stringify(rows));}catch(_){}},200);
}
function inspect(img){
 if(seen.has(img))return;
 seen.add(img);
 const detail=()=>({cardId:img.dataset.cardId,owner:img.closest('#aiCaptured')?'computer':'player',
  complete:img.complete,naturalWidth:img.naturalWidth});
 const failed=()=>{
  if(!active||!img.isConnected)return;
  const id=img.dataset.cardId;
  if(!failedCards.has(id)){failedCards.add(id);log({type:'captured-art-error',...detail()});}
  // Recover only a confirmed failed image. One bounded retry per canonical
  // card URL per game, using the same artwork.
  const original=img.getAttribute('src');
  if(!original)return;
  let canonical;
  try{const url=new URL(original,location.href);if(!/^https?:$/.test(url.protocol))return;
   url.searchParams.delete('gostop-art-retry');canonical=url.href;
  }catch(_){return;}
  if(retried.has(canonical))return;
  retried.add(canonical);
  setTimeout(()=>{
   if(!active)return;
   const current=[...document.querySelectorAll('#aiCaptured img.captured-mini,#playerCaptured img.captured-mini')]
    .find(el=>el.dataset.cardId===img.dataset.cardId&&el.getAttribute('src')===original);
   if(!current||!current.complete||current.naturalWidth)return;
   try{
    const url=new URL(canonical,location.href);
    if(!/^https?:$/.test(url.protocol))return;
    url.searchParams.set('gostop-art-retry','1');
    current.src=url.href;
    log({type:'captured-art-retry',cardId:current.dataset.cardId});
   }catch(_){}
  },500);
 };
 img.addEventListener('error',failed);
 img.addEventListener('load',()=>{
  if(active&&img.isConnected&&failedCards.delete(img.dataset.cardId))log({type:'captured-art-recovered',...detail()});
 });
 if(img.complete&&!img.naturalWidth&&img.getAttribute('src'))failed();
}
function sync(){
 if(!active)return;
 document.querySelectorAll('#aiCaptured img.captured-mini,#playerCaptured img.captured-mini').forEach(inspect);
 const overlay=document.getElementById('milestoneOverlay');
 const visible=!!overlay?.classList.contains('show');
 if(visible&&!milestoneVisible){
  const title=document.getElementById('milestoneTitle')?.textContent||'';
  log({type:'milestone',title,effect:overlay.dataset.effect||'',
   birds:document.querySelectorAll('#milestoneBirds span').length,
   cardIds:[...document.querySelectorAll('#milestoneCards [data-card-id]')].map(el=>el.dataset.cardId),
   activeSide:document.querySelector('.cpu-chip.active-turn')?'computer':'player',
   reducedMotion:globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches===true});
 }
 milestoneVisible=visible;
}
const obs=new MutationObserver(sync);
for(const el of ['aiCaptured','playerCaptured','milestoneOverlay'].map(id=>document.getElementById(id)).filter(Boolean))
 obs.observe(el,{childList:true,subtree:true,attributes:true,attributeFilter:['class','src','data-effect']});
document.addEventListener('click',ev=>{
 if(ev.target?.closest?.('#trainingModeBtn')){active=true;retried.clear();failedCards.clear();milestoneVisible=false;queueMicrotask(sync);}
 else if(ev.target?.closest?.('#playAgainBtn,#newGameYesBtn')&&active){retried.clear();failedCards.clear();milestoneVisible=false;}
 else if(ev.target?.closest?.('#playSoloBtn,#quitYesBtn,#resultQuitBtn')){active=false;milestoneVisible=false;}
},true);
globalThis.GoStopDevTrainingPresentationDiagnostics=Object.freeze({getRecentEvents:()=>JSON.parse(JSON.stringify(rows))});
})();
