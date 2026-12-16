import {test,expect} from '@playwright/test';

test('ended Competitive Online opponent cannot leak into Training or return on refresh',async({page})=>{
 test.setTimeout(45000);
 const errors=[];page.on('pageerror',error=>errors.push(error.message));
 const account={id:'dev-identity-test',nickname:'Player',emailVerified:true,
  walletCoins:500,stats:{global:{gamesPlayed:3,wins:1}},activeRanked:null};
 await page.addInitScript(account=>{
  localStorage.setItem('gostop-auth-token','dev-identity-test-token');
  localStorage.setItem('gostop-account-cache',JSON.stringify(account));
 },account);
 await page.route('https://commons.wikimedia.org/**',route=>route.abort());
 await page.route('**/api/**',route=>{
  const req=route.request(),path=new URL(req.url()).pathname;
  const headers={'access-control-allow-origin':'*','access-control-allow-methods':'GET,POST,OPTIONS',
   'access-control-allow-headers':'content-type,authorization'};
  if(req.method()==='OPTIONS')return route.fulfill({status:204,headers});
  let body={ok:true};
  if(path==='/api/me')body={ok:true,account,notices:[]};
  if(path==='/api/leaderboards')body={ok:true,global:[],monthly:[]};
  if(path==='/api/social')body={ok:true,friends:[],incoming:[],outgoing:[],history:[],recommendations:[]};
  return route.fulfill({status:200,headers,contentType:'application/json',body:JSON.stringify(body)});
 });
 await page.routeWebSocket('**/api/lobby/**',socket=>socket.onMessage(()=>{}));
 await page.goto('/dev-site/dist/',{waitUntil:'domcontentloaded'});
 await expect(page.locator('#friendlyGamingBtn')).toBeVisible();
 // Replay the ranked renderer's actual snapshot/activity interface. The
 // intentionally obsolete generation prevents native gameplay from using
 // this synthetic snapshot; no real account or server game is touched.
 await page.evaluate(()=>{
  const activity=mode=>dispatchEvent(new CustomEvent('gostop-player-activity',{detail:{mode,active:mode!=='menu',twoPlayer:mode==='competitive-online'}}));
  globalThis.__oldRankedSnapshot=()=>dispatchEvent(new CustomEvent('gostop-online-snapshot',{detail:{
   sessionGeneration:-1,presentationEpoch:-1,snapshot:{ranked:true,opponentProfile:{
    nickname:'SonGoku',accountId:'dev-opponent',walletCoins:293,countryCode:'US'},
    sessionFlow:{rankedMode:'online',ended:true}},events:[]}}));
  activity('competitive-online');globalThis.__oldRankedSnapshot();activity('menu');
 });
 const identity=page.locator('.cpu-chip .player-identity');
 await expect(identity.locator('strong')).toContainText('SonGoku');
 await expect(identity.locator('.ranked-opponent-wallet')).toContainText('293');
 await page.locator('#friendlyGamingBtn').click();
 await page.locator('#trainingModeBtn').click();
 await expect(identity.locator('strong')).toHaveText('Computer');
 await expect(identity.locator('.ranked-opponent-wallet')).toHaveCount(0);
 await expect(page.locator('.cpu-avatar')).toHaveText('COM');
 await page.evaluate(()=>globalThis.__oldRankedSnapshot());
 await expect(identity.locator('strong')).toHaveText('Computer');
 await expect(identity.locator('.ranked-opponent-wallet')).toHaveCount(0);
 expect(errors).toEqual([]);
});
