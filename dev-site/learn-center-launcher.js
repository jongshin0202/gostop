'use strict';
(() => {
 // Additive development-only entry to the new learning experience. The existing
 // How-to dialog and every gameplay handler remain untouched.
 const oldButton=document.getElementById('howToBtn');
 const existingDialog=document.getElementById('howToDialog');
 if(!oldButton||!existingDialog||document.getElementById('learnCenterBtn'))return;
 const css=document.createElement('style');
 css.textContent=`
  #learnCenterBtn{border:1px solid #c7a669;background:rgba(48,77,53,.83);color:#efd6a4;font-weight:800;letter-spacing:.015em}
  #learnCenterBtn:hover{background:#214c39}
  #howToDialog .tutorial-video-actions{flex-wrap:wrap!important}
  #howToDialog #learnCenterOpenFromTutorial{order:-1;flex:1 1 100%!important;width:100%;min-width:0!important;line-height:1.25}
  .learn-center-cta{background:linear-gradient(120deg,#e3c688,#cba363);color:#163528;border:0;border-radius:8px;padding:11px 16px;font-weight:900;cursor:pointer}
  .learn-center-cta:hover{filter:brightness(1.08)}
  .learn-center-modal[hidden]{display:none!important}
  .learn-center-modal{position:fixed;inset:0;z-index:2147482600;background:rgba(3,15,10,.94);display:flex;flex-direction:column;overscroll-behavior:contain}
  .learn-center-modal-head{flex:none;display:flex;align-items:center;justify-content:space-between;gap:16px;color:#faf5e6;background:#0b231a;padding:8px 15px;min-height:47px;border-bottom:1px solid #bb9c5b66}
  .learn-center-modal-head strong{font-family:Arial,sans-serif;font-size:.9rem}
  .learn-center-close{border:1px solid #d7bd83;border-radius:8px;padding:7px 12px;background:#123b2b;color:#fff6e8;font-weight:800;cursor:pointer}
  #learnCenterFrame{flex:1;display:block;width:100%;min-height:0;border:0;background:#f5f1e7}
  @media (max-width:720px){#learnCenterBtn{display:none}.learn-center-modal-head{padding:6px 9px;min-height:43px}.learn-center-modal-head strong{font-size:.75rem}.learn-center-close{padding:6px 9px;font-size:.75rem}}
 `;
 document.head.appendChild(css);
 const headerButton=document.createElement('button');
 headerButton.type='button';headerButton.id='learnCenterBtn';headerButton.className='glass-btn';
 headerButton.textContent='Learning Center';
 headerButton.setAttribute('aria-label','Open illustrated How to Play guide');
 oldButton.insertAdjacentElement('afterend',headerButton);
 const insideButton=document.createElement('button');
 insideButton.type='button';insideButton.id='learnCenterOpenFromTutorial';insideButton.className='learn-center-cta';
 insideButton.textContent='Illustrated How to Play Guide ↗';
 const controls=existingDialog.querySelector('.tutorial-video-actions');
 controls?.appendChild(insideButton);
 const overlay=document.createElement('section');
 overlay.className='learn-center-modal';
 overlay.id='learnCenterModal';overlay.hidden=true;
 overlay.setAttribute('role','dialog');overlay.setAttribute('aria-modal','true');
 overlay.setAttribute('aria-label','GoStop Live learning center');
 overlay.innerHTML='<div class="learn-center-modal-head"><strong>GoStop Live! · Learning Center</strong><button class="learn-center-close" id="learnCenterClose" type="button" aria-label="Close guide and return to game">✕ &nbsp; Back to Game</button></div><iframe id="learnCenterFrame" title="GoStop Live illustrated How to Play guide" loading="lazy"></iframe>';
 document.body.appendChild(overlay);
 const frame=overlay.querySelector('#learnCenterFrame');
 const close=overlay.querySelector('#learnCenterClose');
 let previousFocus=null;
 function open(){
  previousFocus=document.activeElement;
  if(existingDialog.open)existingDialog.close();
  overlay.hidden=false;
  if(!frame.getAttribute('src'))frame.setAttribute('src','./learn-center.html');
  close.focus();
 }
 function hide(){
  overlay.hidden=true;
  if(previousFocus?.isConnected)previousFocus.focus();
 }
 // Development-only routing: the original How to Play button now opens the content-first guide. The frozen tutorial dialog remains available in source.
 oldButton.addEventListener('click',event=>{event.preventDefault();event.stopImmediatePropagation();open();},{capture:true});
 headerButton.addEventListener('click',open);
 insideButton.addEventListener('click',open);
 close.addEventListener('click',hide);
 document.addEventListener('keydown',e=>{
  if(!overlay.hidden&&e.key==='Escape'){e.preventDefault();e.stopPropagation();hide();}
  if(!overlay.hidden&&e.key==='Tab'){
   const focusables=[close,frame];const current=focusables.indexOf(document.activeElement);
   if(e.shiftKey&&current<=0){e.preventDefault();frame.focus();}
   else if(!e.shiftKey&&current>=focusables.length-1){e.preventDefault();close.focus();}
  }
 },true);
 window.addEventListener('message',e=>{
  if(e.origin!==location.origin||e.source!==frame.contentWindow||e.data?.type!=='GOSTOP_LEARNING_CENTER')return;
  if(e.data.action==='close'){hide();return;}
  if(e.data.action==='training'){
   hide();
   const menu=document.querySelector('.gostop-main-menu');
   const training=document.getElementById('trainingModeBtn');
   const friendly=document.getElementById('friendlyGamingBtn');
   if(menu&&!menu.hidden&&training){
    if(friendly?.getAttribute('aria-expanded')!=='true')friendly?.click();
    setTimeout(()=>{if(training?.getClientRects().length)training.click();},90);
   }else{
    // Do not abruptly replace or quit a game when help is open.
    window.alert('Finish or quit the current game, then choose Friendly Gaming → Training Mode from the main menu.');
   }
  }
 });
})();
