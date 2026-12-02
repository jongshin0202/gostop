import {test,expect} from '@playwright/test';

const authority='https://gostop-authority.jwshin1.workers.dev';
const selfAccount={
  id:'acct-self',nickname:'Jong',countryCode:'US',walletCoins:2021,
  stats:{global:{gamesPlayed:39,wins:20}},activeRanked:null,
  incomingFriendRequestCount:0
};
const otherPlayer={
  accountId:'acct-other',nickname:'Jjineeland',countryCode:'US',walletCoins:252,
  rank:2,globalRank:2,monthlyRank:1,score:3.4,coinsPerGame:3.4,
  gamesPlayed:10,wins:4,losses:6,online:true,status:'available',challengeable:true,similarity:82,
  friendState:'none',playedTogether:3,
  headToHead:{wins:2,losses:1,coinsWon:8,coinsLost:3,lastPlayedAt:'2026-09-21T20:00:00.000Z'}
};
const globalRows=[
  {accountId:'acct-self',nickname:'Jong',countryCode:'US',rank:1,score:11.41,totalCoins:445,gamesPlayed:39,wins:20,losses:19,walletCoins:2021},
  {accountId:'acct-other',nickname:'Jjineeland',countryCode:'US',rank:2,score:3.4,totalCoins:34,gamesPlayed:10,wins:4,losses:6,walletCoins:252}
];
const monthlyRows=[
  {accountId:'acct-other',nickname:'Jjineeland',countryCode:'US',rank:1,score:4.2,totalCoins:21,gamesPlayed:5,wins:3,losses:2,walletCoins:252},
  {accountId:'acct-self',nickname:'Jong',countryCode:'US',rank:2,score:3.8,totalCoins:18,gamesPlayed:4,wins:2,losses:2,walletCoins:2021}
];
const profileFor=id=>id==='acct-other'?{
  accountId:'acct-other',nickname:'Jjineeland',countryCode:'US',globalRank:2,monthlyRank:1,
  sessionsPlayed:5,gamesPlayed:10,wins:4,losses:6,lastLoginAt:'2026-09-22T20:00:00.000Z',walletCoins:252,
  headToHead:{sessionsPlayedTogether:2,gamesPlayedTogether:3,wins:2,losses:1,coinsWon:8,coinsLost:3,netCoins:5}
}:{
  accountId:'acct-self',nickname:'Jong',countryCode:'US',globalRank:1,monthlyRank:2,
  sessionsPlayed:15,gamesPlayed:39,wins:20,losses:19,lastLoginAt:'2026-09-22T22:00:00.000Z',walletCoins:2021,
  headToHead:{sessionsPlayedTogether:0,gamesPlayedTogether:0,wins:0,losses:0,coinsWon:0,coinsLost:0,netCoins:0}
};

async function installHarness(page,{boards={global:globalRows,monthly:monthlyRows},socialSnapshot=null,profileFailure=false,notificationPermission=null,guest=false}={}){
  await page.addInitScript(({account,other,notificationPermission,guest})=>{
    if(!guest){localStorage.setItem('gostop-auth-token','e2e-token');
      localStorage.setItem('gostop-account-cache',JSON.stringify(account));}
    class FakeWebSocket extends EventTarget{
      static CONNECTING=0;static OPEN=1;static CLOSING=2;static CLOSED=3;
      constructor(){super();this.readyState=FakeWebSocket.CONNECTING;setTimeout(()=>{this.readyState=FakeWebSocket.OPEN;const event=new Event('open');this.dispatchEvent(event);this.onopen?.(event);},0);}
      emit(message){setTimeout(()=>this.dispatchEvent(new MessageEvent('message',{data:JSON.stringify(message)})),0);}
      send(raw){
        let message={};try{message=JSON.parse(raw);}catch(_){return;}
        if(message.type==='recommendations')this.emit({type:'recommendations',players:[other],onlineCount:1});
        else if(message.type==='search')this.emit({type:'searchResults',players:[other],onlineCount:1,autoMatching:false});
        else if(message.type==='autoMatchStart')this.emit({type:'autoMatchCandidate',candidate:other});
        else if(message.type==='autoMatchCancel')this.emit({type:'autoMatchCancelled'});
        else if(message.type==='socialProfiles')this.emit({type:'socialProfiles',players:[other]});
      }
      close(){if(this.readyState===FakeWebSocket.CLOSED)return;this.readyState=FakeWebSocket.CLOSED;const event=new CloseEvent('close',{code:1000});this.dispatchEvent(event);this.onclose?.(event);}
    }
    globalThis.WebSocket=FakeWebSocket;
    if(notificationPermission){
      const fakeNotification={permission:notificationPermission,requestPermission:async()=>notificationPermission};
      Object.defineProperty(globalThis,'Notification',{configurable:true,value:fakeNotification});
      Object.defineProperty(navigator,'serviceWorker',{configurable:true,value:{register:async()=>({showNotification:async()=>{}})}});
      Object.defineProperty(navigator,'permissions',{configurable:true,value:{query:async()=>({state:notificationPermission==='granted'?'granted':notificationPermission==='denied'?'denied':'prompt',addEventListener:()=>{}})}});
    }
  },{account:selfAccount,other:otherPlayer,notificationPermission,guest});

  await page.route('https://commons.wikimedia.org/**',route=>route.abort());
  await page.route(authority+'/**',async route=>{
    const request=route.request(),url=new URL(request.url()),path=url.pathname;
    const headers={
      'content-type':'application/json',
      'access-control-allow-origin':'http://127.0.0.1:4173',
      'access-control-allow-methods':'GET,POST,OPTIONS',
      'access-control-allow-headers':'content-type,authorization'
    };
    if(request.method()==='OPTIONS')return route.fulfill({status:204,headers,body:''});
    let body={ok:true};
    if(path==='/api/me')body=guest?{ok:false,error:'AUTH_REQUIRED'}:{ok:true,account:selfAccount,notices:[]};
    else if(path==='/api/leaderboards')body={ok:true,month:'2026-09',global:boards.global,monthly:boards.monthly};
    else if(path==='/api/player-profile'){
      if(profileFailure)return route.abort();
      const posted=request.postDataJSON?.()||JSON.parse(request.postData()||'{}');
      body={ok:true,player:profileFor(posted.accountId)};
    }else if(path==='/api/social')body=socialSnapshot||{ok:true,friends:[],incoming:[],outgoing:[],history:[],recommendations:[otherPlayer]};
    else if(path==='/api/social/search')body={ok:true,players:[{...otherPlayer,friendState:'none'}]};
    else if(path==='/api/social/request')body={ok:true,state:'outgoing',accountId:'acct-other'};
    else if(path==='/api/social/respond')body={ok:true,state:'friend'};
    else if(path==='/api/social/unfriend')body={ok:true,state:'none'};
    else if(path==='/api/auth/login')body={ok:true,account:selfAccount,session:{token:'e2e-login-token'},notices:[]};
    else if(path==='/api/auth/register')body={ok:true,account:selfAccount,session:{token:'e2e-register-token'},notices:[],awards:{signupCoins:100,dailyCoins:100}};
    else if(path==='/api/rooms')body={ok:true,room:{roomCode:'ABCDEFGHJK2345',credential:'host-credential',seatId:'playerA',status:'waiting',ranked:false,rankedMode:'free'}};
    else if(path==='/api/referrals/create')body={ok:true,referralToken:'a'.repeat(64)};
    else if(path==='/api/auth/logout')body={ok:true};
    return route.fulfill({status:200,headers,body:JSON.stringify(body)});
  });
}

async function openMenu(page,{mobile=false,boards,socialSnapshot,profileFailure=false,notificationPermission=null}={}){
  if(mobile)await page.setViewportSize({width:390,height:844});
  const pageErrors=[];page.on('pageerror',error=>pageErrors.push(error));
  await installHarness(page,{boards,socialSnapshot,profileFailure,notificationPermission});
  await page.goto('/',{waitUntil:'domcontentloaded'});
  await expect(page.locator('.main-menu-title')).toContainText('GoStop');
  await expect(page.locator('#accountMenuIdentity [data-player-info-account-id="acct-self"]')).toBeVisible();
  return pageErrors;
}

test('desktop main menu primary controls open their intended surfaces without runtime errors',async({page})=>{
  const errors=await openMenu(page);
  const title=await page.locator('.main-menu-title').boundingBox();
  expect(title).not.toBeNull();expect(title.y).toBeGreaterThanOrEqual(0);

  await page.locator('#accountSettingsBtn').click();
  await expect(page.locator('#settingsDialog')).toHaveJSProperty('open',true);
  await page.locator('#settingsOk').click();
  await expect(page.locator('#settingsDialog')).toHaveJSProperty('open',false);

  await page.locator('#howToBtn').click();
  await expect(page.locator('#howToDialog')).toHaveJSProperty('open',true);
  await page.locator('#howToDialog .tutorial-close').click();
  await expect(page.locator('#howToDialog')).toHaveJSProperty('open',false);

  await page.locator('#friendlyGamingBtn').click();
  await page.locator('#freeFriendBtn').click();
  await expect(page.locator('#freeFriendPanel')).toBeVisible();
  await page.locator('#freeFriendClose').click();
  await expect(page.locator('#freeFriendPanel')).toBeHidden();

  await page.locator('#competitiveGamingBtn').click();
  await page.locator('#onlinePlayMenuBtn').click();
  await expect(page.locator('#onlineLobbyPanel')).toBeVisible();
  await page.locator('#onlineLobbyClose').click();
  await expect(page.locator('#onlineLobbyPanel')).toBeHidden();

  await page.locator('#friendsMenuBtn').click();
  await expect(page.locator('#socialScreen')).toBeVisible();
  await page.locator('#socialClose').click();
  await expect(page.locator('#socialScreen')).toBeHidden();

  expect(errors.map(error=>error.message)).toEqual([]);
});

test('clicking your own main-menu nickname opens complete Player Info instead of a fetch failure',async({page})=>{
  const errors=await openMenu(page);
  await page.locator('#accountMenuIdentity [data-player-info-account-id="acct-self"]').click();
  await expect(page.locator('.player-info-dialog')).toHaveJSProperty('open',true);
  await expect(page.locator('#playerInfoTitle')).toContainText('Jong');
  await expect(page.locator('#playerInfoBody')).toContainText('Global Rank');
  await expect(page.locator('#playerInfoBody')).toContainText('Monthly Rank');
  await expect(page.locator('#playerInfoBody')).toContainText('Sessions Played');
  await expect(page.locator('#playerInfoBody')).toContainText('Games Played');
  await expect(page.locator('#playerInfoBody')).toContainText('Wallet Coins');
  await expect(page.locator('#playerInfoBody')).not.toContainText('Failed to fetch');
  await page.locator('#playerInfoOk').click();
  await expect(page.locator('.player-info-dialog')).toHaveJSProperty('open',false);
  expect(errors.map(error=>error.message)).toEqual([]);
});

test('leaderboard is interactive: ten slots render and another player nickname opens head-to-head Player Info',async({page})=>{
  const errors=await openMenu(page);
  await page.locator('#leaderboardMenuBtn').click();
  await expect(page.locator('.leaderboard-screen')).toBeVisible();
  await expect(page.locator('#leaderboardHeading')).toHaveText('Global Leaderboard');
  await expect(page.locator('#leaderboardBody tr')).toHaveCount(10);
  await page.locator('#leaderboardBody [data-player-info-account-id="acct-other"]').click();
  await expect(page.locator('.player-info-dialog')).toHaveJSProperty('open',true);
  await expect(page.locator('#playerInfoBody')).toContainText('Your History With Jjineeland');
  await expect(page.locator('#playerInfoBody')).toContainText('Coins vs This Player');
  await page.locator('#playerInfoOk').click();
  await page.locator('#monthlyLeaderboardTab').click();
  await expect(page.locator('#leaderboardHeading')).toHaveText('Monthly Leaderboard');
  await expect(page.locator('#leaderboardBody tr')).toHaveCount(10);
  expect(errors.map(error=>error.message)).toEqual([]);
});

test('main menu accordion starts simple, slides one category open at a time, and can collapse back to two choices',async({page})=>{
  const errors=await openMenu(page);
  await expect(page.locator('#competitiveGamingBtn')).toBeVisible();
  await expect(page.locator('#friendlyGamingBtn')).toBeVisible();
  await expect(page.locator('#rankedSoloBtn')).toBeHidden();
  await expect(page.locator('#freeFriendBtn')).toBeHidden();
  await page.locator('#competitiveGamingBtn').click();
  await expect(page.locator('#competitiveGamingBtn')).toHaveAttribute('aria-expanded','true');
  await expect(page.locator('#rankedSoloBtn')).toBeVisible();
  await expect(page.locator('#onlinePlayMenuBtn')).toBeVisible();
  await expect(page.locator('#freeFriendBtn')).toBeHidden();
  await page.locator('#friendlyGamingBtn').click();
  await expect(page.locator('#competitiveGamingBtn')).toHaveAttribute('aria-expanded','false');
  await expect(page.locator('#friendlyGamingBtn')).toHaveAttribute('aria-expanded','true');
  await expect(page.locator('#rankedSoloBtn')).toBeHidden();
  await expect(page.locator('#freeFriendBtn')).toBeVisible();
  await expect(page.locator('#trainingModeBtn')).toBeVisible();
  await page.locator('#friendlyGamingBtn').click();
  await expect(page.locator('#friendlyGamingBtn')).toHaveAttribute('aria-expanded','false');
  await expect(page.locator('#freeFriendBtn')).toBeHidden();
  expect(errors.map(error=>error.message)).toEqual([]);
});

test('mobile main menu remains usable and visibly keeps Hwatu decoration at narrow width',async({page})=>{
  const errors=await openMenu(page,{mobile:true});
  const title=await page.locator('.main-menu-title').boundingBox();
  expect(title).not.toBeNull();expect(title.y).toBeGreaterThanOrEqual(0);
  await expect(page.locator('#competitiveGamingBtn')).toBeVisible();
  await expect(page.locator('#friendlyGamingBtn')).toBeVisible();
  await expect(page.locator('#rankedSoloBtn')).toBeHidden();
  await expect(page.locator('#freeFriendBtn')).toBeHidden();
  await page.locator('#competitiveGamingBtn').click();
  await expect(page.locator('#rankedSoloBtn')).toBeVisible();
  await expect(page.locator('#onlinePlayMenuBtn')).toBeVisible();
  await page.locator('#friendlyGamingBtn').click();
  await expect(page.locator('#rankedSoloBtn')).toBeHidden();
  await expect(page.locator('#freeFriendBtn')).toBeVisible();
  await expect(page.locator('#trainingModeBtn')).toBeVisible();
  await expect(page.locator('#friendsMenuBtn')).toBeVisible();
  await expect(page.locator('#leaderboardMenuBtn')).toBeVisible();
  await expect(page.locator('#howToBtn')).toBeVisible();
  await expect(page.locator('.main-menu-floor-cards')).toBeVisible();
  await expect(page.locator('.main-menu-floor-card')).toHaveCount(7);
  await page.locator('#accountMenuIdentity [data-player-info-account-id="acct-self"]').click();
  await expect(page.locator('#playerInfoBody')).toContainText('Games Played');
  await expect(page.locator('#playerInfoBody')).not.toContainText('Failed to fetch');
  expect(errors.map(error=>error.message)).toEqual([]);
});


test('Android Continue Active Game Yes and No return to fullscreen on their own tap',async({browser})=>{
  const context=await browser.newContext({viewport:{width:390,height:844},hasTouch:true,isMobile:true});
  const page=await context.newPage(),errors=[];
  page.on('pageerror',error=>errors.push(error));
  await page.addInitScript(()=>{
    let fullscreenElement=null;
    window.__returnFullscreenRequests=0;
    Object.defineProperty(Document.prototype,'fullscreenElement',{configurable:true,get(){return fullscreenElement;}});
    Element.prototype.requestFullscreen=function(){
      window.__returnFullscreenRequests++;
      fullscreenElement=this;
      document.dispatchEvent(new Event('fullscreenchange'));
      return Promise.resolve();
    };
    window.__exitReturnFullscreen=()=>{
      fullscreenElement=null;
      document.dispatchEvent(new Event('fullscreenchange'));
    };
  });
  await installHarness(page);
  await page.goto('/',{waitUntil:'domcontentloaded'});
  await expect(page.locator('#gostopBootSplash.gostop-boot-ready')).toBeVisible();
  const splash=await page.locator('#gostopBootSplash').boundingBox();
  await page.touchscreen.tap(splash.x+splash.width/2,splash.y+splash.height/2);
  await expect(page.locator('#competitiveGamingBtn')).toBeVisible();
  for(const choice of ['returnGameYes','returnGameNo']){
    await page.evaluate(()=>{
      window.__exitReturnFullscreen();
      const dialog=document.querySelector('#returnGameYes').closest('dialog');
      if(!dialog.open)dialog.showModal();
    });
    const before=await page.evaluate(()=>window.__returnFullscreenRequests);
    await page.locator('#'+choice).tap();
    await expect.poll(()=>page.evaluate(()=>({
      fullscreen:document.fullscreenElement===document.documentElement,
      calls:window.__returnFullscreenRequests
    }))).toEqual({fullscreen:true,calls:before+1});
    await page.locator('#returnGameYes').evaluate(button=>{
      const dialog=button.closest('dialog');if(dialog.open)dialog.close();
    });
  }
  expect(errors.map(error=>error.message)).toEqual([]);
  await context.close();
});

test('Android native touch keeps immediate first-tap menu response, second tap, flick, and browse deterministic',async({browser})=>{
  const context=await browser.newContext({viewport:{width:390,height:844},hasTouch:true,isMobile:true});
  const page=await context.newPage();
  let competitiveSoloRequests=0;
  const errors=[];page.on('pageerror',error=>errors.push(error));page.on('request',request=>{if(new URL(request.url()).pathname==='/api/solo')competitiveSoloRequests++;});
  await page.addInitScript(()=>{
    let fullscreenElement=null;
    Object.defineProperty(Document.prototype,'fullscreenElement',{configurable:true,get(){return fullscreenElement;}});
    Element.prototype.requestFullscreen=function(){fullscreenElement=this;document.dispatchEvent(new Event('fullscreenchange'));return Promise.resolve();};
  });
  await installHarness(page);
  await page.goto('/',{waitUntil:'domcontentloaded'});
  await expect(page.locator('#gostopBootSplash.gostop-boot-ready')).toBeVisible();
  const splash=await page.locator('#gostopBootSplash').boundingBox();
  await page.touchscreen.tap(splash.x+splash.width/2,splash.y+splash.height/2);
  await expect(page.locator('#competitiveGamingBtn')).toBeVisible();

  const competitive=await page.locator('#competitiveGamingBtn').boundingBox();
  await page.touchscreen.tap(competitive.x+competitive.width/2,competitive.y+competitive.height/2);
  await expect(page.locator('#competitiveGamingBtn')).toHaveAttribute('aria-expanded','true');
  await expect(page.locator('#rankedSoloBtn')).toBeVisible();
  await expect(page.locator('#onlinePlayMenuBtn')).toBeVisible();
  const submenuStyle=await page.locator('#competitiveGamingSubmenu').evaluate(node=>({display:getComputedStyle(node).display,transitionDuration:getComputedStyle(node).transitionDuration}));
  expect(submenuStyle.display).toBe('grid');
  expect(submenuStyle.transitionDuration).toMatch(/^(?:0s(?:,\s*)?)+$/);
  await page.waitForTimeout(120);
  expect(competitiveSoloRequests).toBe(0);

  const friendly=await page.locator('#friendlyGamingBtn').boundingBox();
  await page.touchscreen.tap(friendly.x+friendly.width/2,friendly.y+friendly.height/2);
  await expect(page.locator('#friendlyGamingBtn')).toHaveAttribute('aria-expanded','true');
  await expect(page.locator('#competitiveGamingBtn')).toHaveAttribute('aria-expanded','false');
  await expect(page.locator('#freeFriendBtn')).toBeVisible();

  await page.evaluate(()=>{
    const hand=document.getElementById('playerHand');
    document.body.appendChild(hand);hand.replaceChildren();
    Object.assign(hand.style,{display:'flex',position:'fixed',left:'40px',bottom:'40px',width:'300px',height:'120px',zIndex:'2147483000',visibility:'visible',pointerEvents:'auto'});
    globalThis.__gestureActions=[];
    for(const id of ['gesture-a','gesture-b']){
      const slot=document.createElement('div');slot.className='hand-card-slot';slot.dataset.handKey=id;
      const card=document.createElement('button');card.type='button';card.className='card hand-card';card.dataset.cardId=id;
      Object.assign(card.style,{width:'64px',height:'104px',display:'block'});
      card.addEventListener('click',()=>globalThis.__gestureActions.push(id));
      slot.appendChild(card);hand.appendChild(slot);
    }
  });

  const cardCenter=async cardId=>{
    const box=await page.locator(`#playerHand .hand-card[data-card-id="${cardId}"]`).boundingBox();
    return {x:box.x+box.width/2,y:box.y+box.height*.65};
  };
  const touchSequence=async(cardId,points)=>{
    await page.evaluate(({cardId,points})=>{
      const card=document.querySelector(`#playerHand .hand-card[data-card-id="${cardId}"]`);
      const makeTouch=(point,id=41)=>({identifier:id,clientX:point.x,clientY:point.y});
      const fire=(target,type,touches,changedTouches)=>{
        const event=new Event(type,{bubbles:true,cancelable:true,composed:true});
        Object.defineProperty(event,'touches',{value:touches});
        Object.defineProperty(event,'changedTouches',{value:changedTouches});
        target.dispatchEvent(event);
      };
      fire(card,'touchstart',[makeTouch(points[0])],[]);
      for(const point of points.slice(1,-1))fire(document,'touchmove',[makeTouch(point)],[]);
      const last=points.at(-1);
      if(points.length>1)fire(document,'touchmove',[makeTouch(last)],[]);
      fire(document,'touchend',[],[makeTouch(last)]);
    },{cardId,points});
  };

  const a=await cardCenter('gesture-a');
  await touchSequence('gesture-a',[a]);
  expect(await page.evaluate(()=>globalThis.__gestureActions)).toEqual([]);
  await expect(page.locator('#playerHand .hand-card-slot').nth(0)).toHaveClass(/is-hovered/);

  await touchSequence('gesture-a',[a]);
  expect(await page.evaluate(()=>globalThis.__gestureActions)).toEqual(['gesture-a']);

  await page.evaluate(()=>{globalThis.__gestureActions=[];});
  await touchSequence('gesture-a',[a,{x:a.x+2,y:a.y-24},{x:a.x+3,y:a.y-72}]);
  expect(await page.evaluate(()=>globalThis.__gestureActions)).toEqual(['gesture-a']);

  await page.evaluate(()=>{globalThis.__gestureActions=[];});
  const b=await cardCenter('gesture-b');
  await touchSequence('gesture-a',[a,{x:(a.x+b.x)/2,y:a.y},{x:b.x,y:b.y}]);
  expect(await page.evaluate(()=>globalThis.__gestureActions)).toEqual([]);
  await expect(page.locator('#playerHand .hand-card-slot.is-hovered')).toHaveCount(0);
  expect(errors.map(error=>error.message)).toEqual([]);
  await context.close();
});

test('Korean Training Mode opening and recommended move show Korean coaching, not English',async({page})=>{
  const errors=await openMenu(page);
  await page.locator('#accountSettingsBtn').click();
  await page.locator('#languageBtn').click();
  await page.locator('#languageMenu button').filter({hasText:/한국/}).first().click();
  await page.locator('#settingsOk').click();
  await page.locator('#friendlyGamingBtn').click();
  await page.locator('#trainingModeBtn').click();
  await expect(page.locator('#trainingCoachPanel')).toBeVisible({timeout:12000});
  await expect(page.locator('#trainingCoachTitle')).toHaveText('시작 전략');
  await expect(page.locator('#trainingCoachText')).toContainText('화면 아무 곳이나 누르세요');
  await expect(page.locator('#trainingCoachText')).not.toContainText('Tap or click anywhere');
  await page.locator('.training-opening-dismiss-layer').click({position:{x:8,y:8}});
  await expect(page.locator('#trainingCoachPanel')).toBeHidden();
  // The ordinary coach is shown after the turn starts and the 5-second hint timer.
  // On non-player turns the opening locale assertion above is still deterministic.
  const coach=page.locator('#trainingCoachTitle');
  await expect.poll(async()=>coach.textContent(),{timeout:15000}).toMatch(/추천 수|시작 전략|훈련 안내|전략 안내/);
  const result=await page.locator('#trainingCoachText').textContent();
  expect(result).not.toMatch(/\b(?:Play|Stripe|Single|Recommended Move)\b/);
  expect(errors.map(error=>error.message)).toEqual([]);
});

for(const [locale,expectedTitle] of [
  ['es','Estrategia inicial'],['fr','Stratégie de départ'],
  ['de','Startstrategie'],['ja','最初の作戦'],['zh','开局策略']
]){
  test('Training opening coaching is localized in '+locale,async({page})=>{
    const errors=await openMenu(page);
    await page.locator('#accountSettingsBtn').click();
    await page.locator('#languageBtn').click();
    await page.locator('#languageMenu button[data-locale="'+locale+'"]').click();
    await page.locator('#settingsOk').click();
    await page.locator('#friendlyGamingBtn').click();
    await page.locator('#trainingModeBtn').click();
    await expect(page.locator('#trainingCoachPanel')).toBeVisible({timeout:12000});
    await expect(page.locator('#trainingCoachTitle')).toHaveText(expectedTitle);
    await expect(page.locator('#trainingCoachText')).not.toContainText('Tap or click anywhere');
    await page.locator('.training-opening-dismiss-layer').click({position:{x:8,y:8}});
    expect(errors.map(error=>error.message)).toEqual([]);
  });
}

test('Training Mode pins the opening strategy until the player dismisses it',async({page})=>{
  const errors=await openMenu(page);
  await page.locator('#friendlyGamingBtn').click();
  await page.locator('#trainingModeBtn').click();
  await expect(page.locator('#soloStartOverlay')).toBeHidden({timeout:12000});
  await expect(page.locator('#table')).toBeVisible();
  await expect(page.locator('#trainingCoachPanel')).toBeVisible({timeout:12000});
  await expect(page.locator('#trainingCoachTitle')).toHaveText('Opening Strategy');
  await expect(page.locator('#trainingCoachText')).toContainText('Tap or click anywhere');
  await expect(page.locator('.training-opening-dismiss-layer')).toBeVisible();
  await page.waitForTimeout(900);
  await expect(page.locator('#trainingCoachPanel')).toBeVisible();
  await page.locator('.training-opening-dismiss-layer').click({position:{x:8,y:8}});
  await expect(page.locator('#trainingCoachPanel')).toBeHidden();
  await expect(page.locator('.training-opening-dismiss-layer')).toHaveCount(0);
  expect(errors.map(error=>error.message)).toEqual([]);
});

test('main menu keeps Hwatu decoration at wide, medium, and phone widths',async({page})=>{
  const errors=await openMenu(page);
  await page.setViewportSize({width:1440,height:900});
  await expect(page.locator('.main-menu-card-fan.left')).toBeVisible();
  await expect(page.locator('.main-menu-card-fan.right')).toBeVisible();

  await page.setViewportSize({width:1000,height:900});
  await expect(page.locator('.main-menu-card-fan.left')).toBeHidden();
  await expect(page.locator('.main-menu-floor-cards')).toBeVisible();
  await expect(page.locator('.main-menu-floor-card')).toHaveCount(7);

  await page.setViewportSize({width:390,height:844});
  await expect(page.locator('.main-menu-floor-cards')).toBeVisible();
  await expect(page.locator('.main-menu-floor-card')).toHaveCount(7);
  expect(errors.map(error=>error.message)).toEqual([]);
});

test('leaderboard is centered on the felt and switches directly between Global and Monthly without arrow controls',async({page})=>{
  const errors=await openMenu(page);
  await page.locator('#leaderboardMenuBtn').click();
  await expect(page.locator('.leaderboard-panel')).toBeVisible();
  await expect(page.locator('#globalLeaderboardTab')).toHaveClass(/active/);
  await expect(page.locator('.leaderboard-prev')).toHaveCount(0);
  await expect(page.locator('.leaderboard-next')).toHaveCount(0);
  await page.locator('#monthlyLeaderboardTab').click();
  await expect(page.locator('#leaderboardHeading')).toHaveText('Monthly Leaderboard');
  await expect(page.locator('#monthlyLeaderboardTab')).toHaveClass(/active/);
  expect(errors.map(error=>error.message)).toEqual([]);
});

test('phone attract mode swipes Global to Monthly without exiting, while a normal tap returns to main menu',async({page})=>{
  const errors=await openMenu(page,{mobile:true});
  await expect(page.locator('.leaderboard-screen')).toBeVisible({timeout:20000});
  await expect(page.locator('#leaderboardHeading')).toHaveText('Global Leaderboard');

  await page.locator('.leaderboard-screen').evaluate(node=>{
    const event=(type,points)=>{
      const e=new Event(type,{bubbles:true,cancelable:true});
      Object.defineProperty(e,type==='touchend'?'changedTouches':'touches',{value:points});
      node.dispatchEvent(e);
    };
    event('touchstart',[{clientX:320,clientY:350}]);
    event('touchend',[{clientX:120,clientY:350}]);
  });
  await expect(page.locator('#leaderboardHeading')).toHaveText('Monthly Leaderboard');
  await expect(page.locator('.leaderboard-screen')).toBeVisible();

  await page.waitForTimeout(700);
  await page.locator('.leaderboard-title').click();
  await expect(page.locator('.leaderboard-screen')).toBeHidden();
  await expect(page.locator('.gostop-main-menu')).toBeVisible();
  expect(errors.map(error=>error.message)).toEqual([]);
});

test('mobile How to Play opens the tutorial video below a non-overlapping header',async({page})=>{
  const errors=await openMenu(page,{mobile:true});
  await page.locator('#howToBtn').click();
  await expect(page.locator('#howToDialog')).toHaveJSProperty('open',true);
  await expect(page.locator('#tutorialVideoView')).toBeVisible();
  await expect(page.locator('#howToDialog .tutorial-nav')).toBeHidden();
  const dialog=await page.locator('#howToDialog .tutorial-card').boundingBox();
  const header=await page.locator('#howToDialog .tutorial-header').boundingBox();
  const close=await page.locator('#howToDialog .tutorial-close').boundingBox();
  const stage=await page.locator('#tutorialVideoStage').boundingBox();
  expect(dialog).not.toBeNull();expect(header).not.toBeNull();expect(close).not.toBeNull();expect(stage).not.toBeNull();
  expect(dialog.y).toBeGreaterThanOrEqual(0);
  expect(header.y).toBeGreaterThanOrEqual(dialog.y);
  expect(close.y+close.height).toBeLessThanOrEqual(stage.y+1);
  expect(errors.map(error=>error.message)).toEqual([]);
});

test('How to Play is an autoplay captioned film with only Full Rules and Training Mode actions',async({page})=>{
  const errors=await openMenu(page);
  await page.locator('#howToBtn').click();
  await expect(page.locator('#tutorialVideoView')).toBeVisible();
  await expect(page.locator('#tutorialVideoCaption')).toContainText('Welcome to GoStop Live');
  await expect(page.locator('#tutorialFullRulesBtn')).toBeVisible();
  await expect(page.locator('#tutorialTrainingModeBtn')).toBeVisible();
  await expect(page.locator('#tutorialVideoPlay,#tutorialVideoReplay,#tutorialVideoPrev,#tutorialVideoNext,#tutorialVideoNarration,#tutorialVideoVolume,#tutorialVideoProgress,#tutorialVideoChapters')).toHaveCount(0);
  await page.locator('#tutorialFullRulesBtn').click();
  await expect(page.locator('#tutorialVideoView')).toBeHidden();
  await expect(page.locator('#howToDialog .tutorial-nav')).toBeVisible();
  await expect(page.locator('#howToDialog .tutorial-sections')).toBeVisible();
  await page.locator('.tutorial-video-back-rules').click();
  await expect(page.locator('#tutorialVideoView')).toBeVisible();
  await expect(page.locator('#howToDialog .tutorial-nav')).toBeHidden();
  expect(errors.map(error=>error.message)).toEqual([]);
});

test('How-To offers separate How to Use cross-device and How to Play films',async({page})=>{
  const errors=await openMenu(page);
  await page.locator('#howToBtn').click();
  const appFilm=page.locator('[data-tutorial-film="app"]');
  const rulesFilm=page.locator('[data-tutorial-film="rules"]');
  await expect(appFilm).toBeVisible();
  await expect(rulesFilm).toBeVisible();
  await expect(appFilm).toHaveAttribute('aria-pressed','true');
  await rulesFilm.click();
  await expect(rulesFilm).toHaveAttribute('aria-pressed','true');
  await expect(page.locator('#tutorialVideoCaption')).toContainText('Now let’s learn the game itself',{timeout:30000});
  await appFilm.click();
  await expect(appFilm).toHaveAttribute('aria-pressed','true');
  await expect(page.locator('#tutorialVideoCaption')).toContainText('Welcome to GoStop Live',{timeout:30000});
  expect(errors.map(error=>error.message)).toEqual([]);
});

test('How to Play preloads a real Training Mode game before the film reaches gameplay footage',async({page})=>{
  const errors=await openMenu(page);
  await page.locator('#howToBtn').click();
  await expect(page.locator('.film-live-wrap.game iframe.film-live-frame')).toHaveCount(1);
  const game=page.frameLocator('.film-live-wrap.game iframe.film-live-frame');
  await expect.poll(async()=>game.locator('#playerHand .hand-card').count(),{timeout:30000}).toBeGreaterThan(0);
  await expect.poll(async()=>game.locator('#table').count(),{timeout:5000}).toBe(1);
  expect(errors.map(error=>error.message)).toEqual([]);
});

test('How to Play film contains the product tour and corrected GoStop rules',async({page})=>{
  const errors=await openMenu(page);
  await page.locator('#howToBtn').click();
  const script=await page.locator('script[src^="tutorial-video.js"]').getAttribute('src');
  expect(script).toContain('20261005-3');
  const body=await page.locator('body').textContent();
  expect(body).toContain('Full Rules');
  expect(body).toContain('Training Mode');
  expect(errors.map(error=>error.message)).toEqual([]);
});


test('Online Play browser flow covers Browse Top 10, Search Player, and Auto Match candidate preview',async({page})=>{
  const errors=await openMenu(page);
  await page.locator('#competitiveGamingBtn').click();
  await page.locator('#onlinePlayMenuBtn').click();
  await expect(page.locator('#onlineLobbyPanel')).toBeVisible();

  await page.locator('#browsePlayersBtn').click();
  await expect(page.locator('#browsePlayerResults')).toBeVisible();
  await expect(page.locator('#browsePlayerResults')).toContainText('Jjineeland');
  await expect(page.locator('#browsePlayerResults')).toContainText('82% match');

  await page.locator('#searchPlayersBtn').click();
  await expect(page.locator('[data-online-section="search"]')).toBeVisible();
  await page.locator('#onlineNicknameSearch').fill('Jjinee');
  await page.locator('#onlineNicknameSearchBtn').click();
  await expect(page.locator('#searchPlayerResults')).toBeVisible();
  await expect(page.locator('#searchPlayerResults')).toContainText('Jjineeland');

  await page.locator('#autoMatchBtn').click();
  await expect(page.locator('[data-online-section="search"]')).toBeHidden();
  await expect(page.locator('#searchPlayerResults')).toBeHidden();
  await expect(page.locator('#browsePlayerResults')).toBeHidden();
  await expect(page.locator('#autoMatchCandidateAccept')).toBeVisible();
  await expect(page.locator('body')).toContainText('Jjineeland');
  await page.locator('#autoMatchCandidateCancel').click();
  await expect(page.locator('#autoMatchCandidateAccept')).toBeHidden();

  // Reproduce: Search Player -> Cancel Auto Match -> Auto Match again.
  await page.locator('#searchPlayersBtn').click();
  await expect(page.locator('[data-online-section="search"]')).toBeVisible();
  await page.locator('#autoMatchBtn').click();
  await expect(page.locator('[data-online-section="search"]')).toBeHidden();
  await expect(page.locator('#searchPlayerResults')).toBeHidden();
  await expect(page.locator('#browsePlayerResults')).toBeHidden();
  expect(errors.map(error=>error.message)).toEqual([]);
});

test('Friends Search sends a Friend Request and shows the confirmation dialog',async({page})=>{
  const errors=await openMenu(page);
  await page.locator('#friendsMenuBtn').click();
  await expect(page.locator('#socialScreen')).toBeVisible();
  await page.locator('[data-social-tab="search"]').click();
  await page.locator('#socialSearchInput').fill('Jjinee');
  await page.locator('#socialSearchBtn').click();
  await expect(page.locator('#socialList')).toContainText('Jjineeland');
  await page.locator('#socialList [data-social-action="add"]').click();
  await expect(page.getByRole('heading',{name:'Friend Request Sent'})).toBeVisible();
  await expect(page.locator('#friendRequestSentText')).toContainText('Jjineeland');
  await page.locator('#friendRequestSentOk').click();
  expect(errors.map(error=>error.message)).toEqual([]);
});

test('Log Out No keeps the user signed in',async({page})=>{
  const errors=await openMenu(page);
  await page.locator('#accountLogoutBtn').click();
  await expect(page.locator('#logoutConfirmDialog')).toHaveJSProperty('open',true);
  await page.locator('#logoutConfirmNo').click();
  await expect(page.locator('#logoutConfirmDialog')).toHaveJSProperty('open',false);
  await expect(page.locator('#accountMenuIdentity [data-player-info-account-id="acct-self"]')).toContainText('Jong');
  expect(errors.map(error=>error.message)).toEqual([]);
});

test('Log Out clears the signed-in identity and restores Create ID and Log In controls',async({page})=>{
  const errors=await openMenu(page);
  await page.locator('#accountLogoutBtn').click();
  await expect(page.locator('#logoutConfirmDialog')).toHaveJSProperty('open',true);
  await page.locator('#logoutConfirmYes').click();
  await expect(page.locator('#accountCreateBtn')).toBeVisible();
  await expect(page.locator('#accountLoginBtn')).toBeVisible();
  await expect(page.locator('#accountMenuIdentity [data-player-info-account-id="acct-self"]')).toHaveCount(0);
  expect(errors.map(error=>error.message)).toEqual([]);
});


test('logout then login restores the authenticated Player HUD through the real login form',async({page})=>{
  const errors=await openMenu(page);
  await page.locator('#accountLogoutBtn').click();
  await expect(page.locator('#logoutConfirmDialog')).toHaveJSProperty('open',true);
  await page.locator('#logoutConfirmYes').click();
  await page.locator('#accountLoginBtn').click();
  await expect(page.locator('#accountDialog')).toHaveJSProperty('open',true);
  await page.locator('#loginForm input[name="email"]').fill('jong@example.com');
  await page.locator('#loginForm input[name="password"]').fill('UsefulPass9');
  await page.locator('#loginForm button[type="submit"]').click();
  await expect(page.locator('#accountDialog')).toHaveJSProperty('open',false);
  await expect(page.locator('#accountMenuIdentity [data-player-info-account-id="acct-self"]')).toContainText('Jong');
  await expect(page.locator('#accountMenuIdentity')).toContainText('2021');
  expect(errors.map(error=>error.message)).toEqual([]);
});

test('Settings language menu changes the main menu locale and remains usable',async({page})=>{
  const errors=await openMenu(page);
  await page.locator('#accountSettingsBtn').click();
  await page.locator('#languageBtn').click();
  await expect(page.locator('#languageMenu')).toBeVisible();
  const korean=page.locator('#languageMenu button').filter({hasText:/한국/}).first();
  await expect(korean).toBeVisible();
  await korean.click();
  await expect(page.locator('#languageMenu')).toBeHidden();
  await page.locator('#settingsOk').click();
  await page.locator('#friendlyGamingBtn').click();
  await expect(page.locator('#trainingModeBtn')).not.toHaveText('Training Mode');
  await expect(page.locator('#settingsDialog')).toHaveJSProperty('open',false);
  expect(errors.map(error=>error.message)).toEqual([]);
});

test('Friendly Create Room produces a shareable guest link with referral token before any signup requirement',async({page})=>{
  const errors=await openMenu(page);
  await page.locator('#friendlyGamingBtn').click();
  await page.locator('#freeFriendBtn').click();
  await page.locator('#freeCreateRoomBtn').click();
  await expect(page.locator('#freeShareLinkBox')).toBeVisible({timeout:8000});
  const href=await page.locator('#freeShareLink').getAttribute('href');
  expect(href).toContain('room=ABCDEFGHJK2345');
  expect(href).toContain('mode=free');
  expect(href).toContain('ref=');
  await expect(page.locator('#freeOnlineStatus')).toContainText(/Waiting|waiting/i);
  expect(errors.map(error=>error.message)).toEqual([]);
});


test('signed-in player outside Top 10 is appended as highlighted row 11 with the real rank',async({page})=>{
  const top=Array.from({length:10},(_,index)=>({
    accountId:'top-'+(index+1),nickname:'Top'+(index+1),countryCode:'US',rank:index+1,
    score:20-index,totalCoins:1000-index*10,gamesPlayed:30-index,wins:20-index,losses:10,walletCoins:500
  }));
  const selfOutside={accountId:'acct-self',nickname:'Jong',countryCode:'US',rank:42,score:1.2,totalCoins:445,gamesPlayed:39,wins:20,losses:19,walletCoins:2021};
  const errors=await openMenu(page,{boards:{global:[...top,selfOutside],monthly:[...top,selfOutside]}});
  await page.locator('#leaderboardMenuBtn').click();
  await expect(page.locator('#leaderboardBody tr')).toHaveCount(11);
  const own=page.locator('#leaderboardBody tr').last();
  await expect(own).toHaveClass(/leaderboard-current-player/);
  await expect(own).toHaveClass(/leaderboard-current-outside-top/);
  await expect(own.locator('td').first()).toContainText('42');
  await expect(own).toContainText('Jong');
  await page.locator('#monthlyLeaderboardTab').click();
  await expect(page.locator('#leaderboardBody tr')).toHaveCount(11);
  await expect(page.locator('#leaderboardBody tr').last()).toContainText('42');
  expect(errors.map(error=>error.message)).toEqual([]);
});


test('removing a Friend uses the in-app confirmation and No leaves the friend intact',async({page})=>{
  const snapshot={ok:true,friends:[{...otherPlayer,friendState:'friend'}],incoming:[],outgoing:[],history:[],recommendations:[]};
  const errors=await openMenu(page,{socialSnapshot:snapshot});
  await page.locator('#friendsMenuBtn').click();
  await expect(page.locator('#socialList')).toContainText('Jjineeland');
  await page.locator('#socialList [data-social-action="unfriend"]').click();
  await expect(page.getByRole('heading',{name:'Remove Friend?'})).toBeVisible();
  await expect(page.locator('#unfriendConfirmText')).toContainText('Jjineeland');
  await page.locator('#unfriendConfirmNo').click();
  await expect(page.getByRole('heading',{name:'Remove Friend?'})).toBeHidden();
  await expect(page.locator('#socialList')).toContainText('Jjineeland');
  expect(errors.map(error=>error.message)).toEqual([]);
});


test('Player Info network failure shows friendly app copy instead of a raw browser error',async({page})=>{
  const errors=await openMenu(page,{profileFailure:true});
  await page.locator('#accountMenuIdentity [data-player-info-account-id="acct-self"]').click();
  await expect(page.locator('.player-info-dialog')).toHaveJSProperty('open',true);
  await expect(page.locator('#playerInfoBody')).toContainText('The request could not be completed.');
  await expect(page.locator('#playerInfoBody')).not.toContainText(/Failed to fetch|NetworkError|Load failed/i);
  expect(errors.map(error=>error.message)).toEqual([]);
});


test('Friendly Solo Play launches a real local game without account or matchmaking UI',async({page})=>{
  const errors=await openMenu(page);
  await page.locator('#friendlyGamingBtn').click();
  await page.locator('#playSoloBtn').click();
  await expect(page.locator('#soloStartOverlay')).toBeHidden({timeout:12000});
  await expect(page.locator('#table')).toBeVisible();
  await expect(page.locator('#onlineLobbyPanel')).toBeHidden();
  await expect(page.locator('#freeFriendPanel')).toBeHidden();
  expect(errors.map(error=>error.message)).toEqual([]);
});

test('Create ID browser flow requires Connection Protection acknowledgement before registration and reaches success UI',async({page})=>{
  const errors=await openMenu(page);
  await page.locator('#accountLogoutBtn').click();
  await expect(page.locator('#logoutConfirmDialog')).toHaveJSProperty('open',true);
  await page.locator('#logoutConfirmYes').click();
  await page.locator('#accountCreateBtn').click();
  await expect(page.locator('#accountDialog')).toHaveJSProperty('open',true);
  await expect(page.locator('#registerForm')).toBeVisible();
  await page.locator('#registerForm input[name="email"]').fill('new@example.com');
  await page.locator('#registerForm input[name="nickname"]').fill('NewPlayer');
  await page.locator('#registerForm input[name="password"]').fill('StrongPass9');
  await page.locator('#registerForm input[name="confirmPassword"]').fill('StrongPass9');
  const registerRequest=page.waitForRequest(request=>request.url().includes('/api/auth/register')&&request.method()==='POST');
  await page.locator('#registerForm button[type="submit"]').click();
  await expect(page.locator('#registrationPolicyTitle')).toHaveText('Connection Protection');
  await expect(page.locator('#registrationPolicyDialog')).toHaveJSProperty('open',true);
  let resolved=false;registerRequest.then(()=>{resolved=true;});
  await page.waitForTimeout(150);
  expect(resolved).toBe(false);
  await page.locator('#registrationPolicyOk').click();
  await registerRequest;
  await expect(page.getByRole('heading',{name:'Account Registered Successfully'})).toBeVisible();
  await page.locator('#registrationOk').click();
  await expect(page.locator('#accountMenuIdentity [data-player-info-account-id="acct-self"]')).toContainText('Jong');
  expect(errors.map(error=>error.message)).toEqual([]);
});

test('Player Info dismisses by OK and by clicking the dialog backdrop after a successful self-profile load',async({page})=>{
  const errors=await openMenu(page);
  const trigger=page.locator('#accountMenuIdentity [data-player-info-account-id="acct-self"]');
  await trigger.click();
  await expect(page.locator('.player-info-dialog')).toHaveJSProperty('open',true);
  await page.locator('#playerInfoOk').click();
  await expect(page.locator('.player-info-dialog')).toHaveJSProperty('open',false);
  await trigger.click();
  await expect(page.locator('.player-info-dialog')).toHaveJSProperty('open',true);
  await page.locator('.player-info-dialog').click({position:{x:3,y:3}});
  await expect(page.locator('.player-info-dialog')).toHaveJSProperty('open',false);
  expect(errors.map(error=>error.message)).toEqual([]);
});

test('every Friends tab is reachable and can return without stale overlays or browser errors',async({page})=>{
  const snapshot={ok:true,friends:[{...otherPlayer,friendState:'friend'}],incoming:[],outgoing:[],history:[otherPlayer],recommendations:[otherPlayer]};
  const errors=await openMenu(page,{socialSnapshot:snapshot});
  await page.locator('#friendsMenuBtn').click();
  for(const tab of ['friends','requests','history','recommendations','search']){
    await page.locator(`[data-social-tab="${tab}"]`).click();
    await expect(page.locator(`[data-social-tab="${tab}"]`)).toHaveClass(/active/);
    await expect(page.locator('#socialScreen')).toBeVisible();
  }
  await page.locator('#socialCloseTop').click();
  await expect(page.locator('#socialScreen')).toBeHidden();
  await expect(page.locator('.gostop-main-menu')).toBeVisible();
  expect(errors.map(error=>error.message)).toEqual([]);
});


test('blocked Notifications uses the in-app recovery flow and never silently fails',async({page})=>{
  const errors=await openMenu(page,{notificationPermission:'denied'});
  await page.locator('#accountSettingsBtn').click();
  await expect(page.locator('#settingsDialog')).toHaveJSProperty('open',true);
  const button=page.locator('#enablePlayNotificationsBtn');
  await expect(button).toBeEnabled();
  await button.click();
  await expect(page.locator('#notificationBlockedDialog')).toHaveJSProperty('open',true);
  await expect(page.locator('#notificationBlockedTitle')).toContainText(/Notifications/i);
  await expect(page.locator('#notificationBlockedRetry')).toBeDisabled();
  await page.locator('#notificationBlockedReady').check();
  await expect(page.locator('#notificationBlockedRetry')).toBeEnabled();
  await page.locator('#notificationBlockedRetry').click();
  await expect(page.locator('#notificationBlockedStatus')).not.toHaveText('');
  await expect(page.locator('#notificationBlockedReady')).not.toBeChecked();
  await page.locator('#notificationBlockedCancel').click();
  await expect(page.locator('#notificationBlockedDialog')).toHaveJSProperty('open',false);
  expect(errors.map(error=>error.message)).toEqual([]);
});

test('all static HTML and CSS asset references resolve to real repository files',async()=>{
  const fs=await import('node:fs');
  const path=await import('node:path');
  const {fileURLToPath}=await import('node:url');
  const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..');
  const candidates=['index.html','admin.html','styles.css','admin.css','mobile-fullscreen.css'];
  const missing=[];
  for(const relative of candidates){
    const source=fs.readFileSync(path.join(root,relative),'utf8');
    const refs=[
      ...[...source.matchAll(/(?:src|href)=["']([^"'#?]+)(?:\?[^"']*)?["']/g)].map(match=>match[1]),
      ...[...source.matchAll(/url\(["']?([^"')?#]+)(?:\?[^"')]*)?["']?\)/g)].map(match=>match[1])
    ];
    for(const raw of refs){
      if(!raw||/^(?:https?:|data:|blob:|mailto:|javascript:|#|\/\/)/i.test(raw))continue;
      const clean=raw.replace(/^\//,'');
      if(!fs.existsSync(path.join(root,clean)))missing.push(`${relative} -> ${raw}`);
    }
  }
  expect(missing).toEqual([]);
});

test('development guest login shows exactly one email/password pair and never leaks hidden registration',async({page})=>{
  await installHarness(page,{guest:true});
  await page.goto('/',{waitUntil:'domcontentloaded'});
  await page.addScriptTag({path:'dev-site/main-ui-integrity.js'});
  await expect(page.locator('#accountLoginBtn')).toBeVisible();
  await page.locator('#accountLoginBtn').click();
  await expect(page.locator('#accountDialog')).toBeVisible();
  await expect(page.locator('#loginForm')).toBeVisible();
  await expect(page.locator('#registerForm')).toBeHidden();
  await expect(page.locator('#accountDialog input:visible')).toHaveCount(2);
  await page.locator('#registerTab').click();
  await expect(page.locator('#loginForm')).toBeHidden();
  await expect(page.locator('#registerForm')).toBeVisible();
  await expect(page.locator('#accountDialog input:visible')).toHaveCount(4);
  await page.locator('#loginTab').click();
  await expect(page.locator('#loginForm')).toBeVisible();
  await expect(page.locator('#registerForm')).toBeHidden();
  await expect(page.locator('#accountDialog input:visible')).toHaveCount(2);
});
test('development guest Training Quit confirmation NO stays in game and YES returns directly to initialized menu',async({page})=>{
  test.setTimeout(90000);
  // Random opening Shake dialogs are legitimate and can interrupt any Quit
  // button, including the first or second click. Acknowledge them as a player.
  async function clickThroughOpeningSpecials(selector){
    for(let attempt=0;attempt<8;attempt++){
      if(await page.locator('#shakeRevealDialog').evaluate(d=>d.open)){
        await page.locator('#shakeRevealDialog button[type="submit"]').click({timeout:4000});
        continue;
      }
      if(await page.locator('#shakeDialog').evaluate(d=>d.open)){
        await page.locator('#keepSecretBtn').click({timeout:4000});
        continue;
      }
      try{await page.locator(selector).click({timeout:2500});return;}
      catch(error){if(attempt===7)throw error;}
    }
    throw new Error('Could not click '+selector+' after resolving opening Shake dialogs');
  }
  await installHarness(page,{guest:true});
  await page.goto('/',{waitUntil:'domcontentloaded'});
  await page.addScriptTag({path:'dev-site/main-ui-integrity.js'});
  // The real dev build loads this guard. The root-page harness must too.
  await page.addScriptTag({path:'dev-site/training-dialog-order.js'});
  const menu=page.locator('#soloStartOverlay');
  await expect(page.locator('#accountLoginBtn')).toBeVisible();
  await page.locator('#friendlyGamingBtn').click();
  await page.locator('#trainingModeBtn').click();
  await expect(menu).toBeHidden();
  await expect(page.locator('#trainingCoachPanel')).toBeVisible({timeout:15000});
  await page.locator('.training-opening-dismiss-layer').click({position:{x:8,y:8}});
  await expect(page.locator('#trainingCoachPanel')).toBeHidden();
  await clickThroughOpeningSpecials('#newGameBtn');
  await expect(page.locator('#quitConfirmDialog')).toHaveJSProperty('open',true);
  await clickThroughOpeningSpecials('#quitNoBtn');
  await expect(page.locator('#quitConfirmDialog')).toHaveJSProperty('open',false);
  await expect(menu).toBeHidden();
  // A genuine terminal result may be restored after NO; use its native
  // Quit control in that case instead of clicking through a modal.
  if(await page.locator('#resultDialog').evaluate(d=>d.open)){
    await page.locator('#resultQuitBtn').click();
  }else{
    try{await clickThroughOpeningSpecials('#newGameBtn');}
    catch(error){
      if(!await page.locator('#resultDialog').evaluate(d=>d.open))throw error;
      await page.locator('#resultQuitBtn').click();
    }
  }
  await expect(page.locator('#quitConfirmDialog')).toHaveJSProperty('open',true);
  await clickThroughOpeningSpecials('#quitYesBtn');
  await expect(page.locator('#quitConfirmDialog')).toHaveJSProperty('open',false);
  await expect(menu).toBeVisible();
  await expect(page.locator('#friendlyGamingBtn')).toBeVisible();
  await expect(page.locator('#competitiveGamingBtn')).toBeVisible();
  await expect(page.locator('#gostopBootSplash')).toBeHidden();
  await expect(menu).toHaveAttribute('data-current-menu-ready','true');
  await expect(menu).not.toHaveAttribute('data-launching','true');
  if(await page.locator('#friendlyGamingBtn').getAttribute('aria-expanded')!=='true')
    await page.locator('#friendlyGamingBtn').click();
  await expect(page.locator('#trainingModeBtn')).toBeVisible();
});
