/* Standalone offline browser smoke of a private V1 candidate.
 * Public host is emulated via Playwright routing; never contacts live services. */
import {createRequire} from 'node:module';
const {chromium}=createRequire(import.meta.url)('playwright');
import {readFile} from 'node:fs/promises';
import {resolve,extname,relative} from 'node:path';
import assert from 'node:assert/strict';
const directory=resolve(process.argv[2]||'');
if(!process.argv[2])throw Error('Usage: node tests/v1-candidate-browser-smoke.mjs <private-bundle>');
const mime={'.html':'text/html','.js':'application/javascript','.css':'text/css'};
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox','--host-resolver-rules=MAP * ~NOTFOUND']});
const account={id:'offline-test',nickname:'GoStopper QA',emailVerified:true,walletCoins:500,stats:{global:{gamesPlayed:3,wins:1}},activeRanked:null};
const errors=[],blocked=[],requests=[];
try{
 const ctx=await browser.newContext({serviceWorkers:'block',viewport:{width:1280,height:900}});
 await ctx.addInitScript(a=>{localStorage.setItem('gostop-auth-token','offline-test-token');localStorage.setItem('gostop-account-cache',JSON.stringify(a));},account);
 await ctx.route('**/*',async route=>{
  const req=route.request(),u=new URL(req.url());
  requests.push({host:u.hostname,path:u.pathname});
  if(u.pathname.startsWith('/api/')){
   const headers={'access-control-allow-origin':'*','access-control-allow-methods':'GET,POST,OPTIONS','access-control-allow-headers':'content-type,authorization'};
   if(req.method()==='OPTIONS')return route.fulfill({status:204,headers});
   let body={ok:true};
   if(u.pathname==='/api/me')body={ok:true,account,notices:[]};
   if(u.pathname==='/api/leaderboards')body={ok:true,global:[],monthly:[]};
   if(u.pathname==='/api/social')body={ok:true,friends:[],incoming:[],outgoing:[],history:[],recommendations:[]};
   if(u.pathname==='/api/invites/preference')body={ok:true,enabled:true,subscribedDevices:0,invites:[]};
   return route.fulfill({status:200,headers,contentType:'application/json',body:JSON.stringify(body)});
  }
  if(u.hostname!=='gostoplive.com'){blocked.push(u.hostname);return route.abort();}
  const path=resolve(directory,'.'+(u.pathname==='/'?'/index.html':u.pathname));
  if(relative(directory,path).startsWith('..'))return route.abort();
  try{return route.fulfill({status:200,contentType:mime[extname(path)]||'application/octet-stream',body:await readFile(path)});}
  catch{return route.fulfill({status:404,body:'missing'});}
 });
 await ctx.routeWebSocket('**/*',socket=>socket.onMessage(()=>{}));
 const page=await ctx.newPage();page.on('pageerror',e=>errors.push(e.message));
 await page.goto('https://gostoplive.com/',{waitUntil:'domcontentloaded'});
 await page.locator('#friendlyGamingBtn').waitFor({state:'visible',timeout:15000});
 // Guide is complete without video/animated player and can return to menu.
 await page.locator('#howToBtn').click();
 const frame=page.frameLocator('#learnCenterFrame');
 await frame.locator('.deck-card').first().waitFor({state:'attached'});
 assert.ok(await frame.locator('.deck-card').count()>0);
 assert.equal(await frame.locator('video,#optionalMedia,#filmPlayer').count(),0);
 await page.locator('#learnCenterClose').click();
 // Replay obsolete ranked opponent identity as in the established regression.
 await page.evaluate(()=>{
  const activity=mode=>dispatchEvent(new CustomEvent('gostop-player-activity',{detail:{mode,active:mode!=='menu',twoPlayer:mode==='competitive-online'}}));
  globalThis.__oldRankedSnapshot=()=>dispatchEvent(new CustomEvent('gostop-online-snapshot',{detail:{sessionGeneration:-1,presentationEpoch:-1,snapshot:{ranked:true,opponentProfile:{nickname:'SonGoku',accountId:'offline-opponent',walletCoins:293,countryCode:'US'},sessionFlow:{rankedMode:'online',ended:true}},events:[]}}));
  activity('competitive-online');globalThis.__oldRankedSnapshot();activity('menu');
 });
 await page.locator('#friendlyGamingBtn').click();await page.locator('#trainingModeBtn').click();
 await page.waitForFunction(()=>globalThis.GoStopDevTrainingModelInference?.getStatus?.().version===8);
 const model=await page.evaluate(()=>({api:Object.keys(GoStopTrainingCloud),model:GoStopDevTrainingModelInference.getStatus(),opening:GoStopDevOpeningReview.getStatus(),expert:!!globalThis.GoStopTrainingFeedbackDev}));
 assert.deepEqual(model.api,['inference']);assert.equal(model.model.version,8);assert.equal(model.expert,false);
 const identity=page.locator('.cpu-chip .player-identity strong');
 assert.equal(await identity.textContent(),'Computer');
 await page.evaluate(()=>globalThis.__oldRankedSnapshot());assert.equal(await identity.textContent(),'Computer');
 assert.equal(await page.locator('#devOpeningReview').count(),0);
 assert.equal(requests.some(x=>/gostop.*-dev/.test(x.host)),false);
 assert.deepEqual(errors,[]);
 console.log(JSON.stringify({passed:true,modelVersion:model.model.version,openingActive:model.opening.active,guide:true,identity:true,expertInterfaceAbsent:true,liveNetworkContacts:0,blockedExternalImageHosts:[...new Set(blocked)]}));
}finally{await browser.close();}
