(()=>{
  const bridge=window.webkit?.messageHandlers?.gameAction;
  if(!bridge)return;
  const send=(action,url='')=>bridge.postMessage({action,url});
  if(!navigator.share){
    Object.defineProperty(navigator,'share',{value:async data=>{
      const url=new URL(data.url,location.href);
      if(url.origin!=='https://gostoplive.com'||!navigator.userActivation?.isActive)throw Error('Share unavailable');
      await send('invite',url.href);
    }});
  }
  const title=document.querySelector('.main-menu-title');
  if(title){
    const info=document.createElement('button');
    info.type='button';info.setAttribute('aria-label','About GoStop Live and card credits');
    info.textContent='ⓘ';
    info.style.cssText='position:absolute;right:1px;top:1px;z-index:30;width:44px;height:44px;background:transparent;border:none;color:#f0d199;font:22px system-ui';
    info.addEventListener('click',()=>send('about'));
    document.getElementById('soloStartOverlay').append(info);
  }
  document.addEventListener('click',e=>{
    if(e.isTrusted&&e.target.closest('#friendlyGamingBtn,#competitiveGamingBtn,#trainingModeBtn'))send('tap');
  },true);
})();
