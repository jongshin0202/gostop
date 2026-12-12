/* Development-only Training dialog ordering guard.
 * When a terminal result is presented while Quit confirmation is open,
 * keep Quit on top until the player chooses NO/YES. This is UI only and
 * never reads or modifies game state, scoring, or online sessions.
 */
(()=>{
 'use strict';
 if(!/^(?:gostop-dev(?:-[a-z0-9-]+)?\.vercel\.app|localhost|127\.0\.0\.1)$/.test(location.hostname))return;
 const quit=document.getElementById('quitConfirmDialog');
 const result=document.getElementById('resultDialog');
 const menu=document.getElementById('soloStartOverlay');
 if(!quit||!result||!menu)return;
 let training=false,deferred=false;
 const active=()=>training||globalThis.GoStopTrainingRecommendationDev?.getStatus?.()?.active===true;
 function resolveOverlap(){
  if(!active()||!quit.open||!result.open)return;
  // Closing a modal is only a visual top-layer operation. The terminal
  // scoreboard has already been computed by the frozen game and is retained.
  deferred=true;
  result.close();
 }
 function restoreAfterNo(){
  if(!deferred)return;
  queueMicrotask(()=>{
   if(!deferred)return;
   // A NO click runs before the original handler closes Quit. Wait for
   // the dialog close event instead of discarding the pending result.
   if(quit.open)return;
   if(!menu.hidden||!active()){deferred=false;return;}
   deferred=false;
   if(!result.open)result.showModal();
  });
 }
 const observer=new MutationObserver(resolveOverlap);
 observer.observe(quit,{attributes:true,attributeFilter:['open']});
 observer.observe(result,{attributes:true,attributeFilter:['open']});
 document.addEventListener('click',event=>{
  const target=event.target;
  if(target?.closest?.('#trainingModeBtn')){training=true;deferred=false;return;}
  if(target?.closest?.('#playSoloBtn,#quitYesBtn')){
   training=false;
   deferred=false;return;
  }
  if(training&&target?.closest?.('#playAgainBtn,#newGameYesBtn')){deferred=false;return;}
  // Native Quit NO closes the dialog in its own click listener. Restoring
  // before that listener runs would clear the deferred result while Quit is
  // still open. The dialog's actual 'close' event below restores it safely.
 },{capture:true});
 quit.addEventListener('close',restoreAfterNo);
 Object.defineProperty(globalThis,'GoStopDevTrainingDialogOrder',{
  configurable:true,value:Object.freeze({getStatus:()=>({
   active:active(),deferred,quitOpen:quit.open,resultOpen:result.open
  })})
 });
})();
