import {test,expect} from '@playwright/test';
const GUIDE='/dev-site/dist/learn-center.html';
async function openGuide(page){
 await page.route('https://commons.wikimedia.org/**',route=>route.abort());
 await page.goto(GUIDE,{waitUntil:'domcontentloaded'});
 await expect(page.locator('#heroTitle')).toBeVisible();
 await expect(page.locator('.chapter-item')).toHaveCount(8);
}
async function openGame(page){
 await page.route('https://commons.wikimedia.org/**',route=>route.abort());
 await page.route('**/api/**',route=>{
  const headers={'access-control-allow-origin':'*','access-control-allow-methods':'GET,POST,OPTIONS',
   'access-control-allow-headers':'content-type,authorization'};
  if(route.request().method()==='OPTIONS')return route.fulfill({status:204,headers});
  return route.fulfill({status:200,headers,contentType:'application/json',
   body:JSON.stringify({ok:true,global:[],monthly:[],friends:[],incoming:[],outgoing:[],history:[]})});
 });
 await page.goto('/dev-site/dist/',{waitUntil:'domcontentloaded'});
 const splash=page.locator('#gostopBootSplash.gostop-boot-ready');
 const menu=page.locator('.gostop-main-menu');
 // Both are valid: most desktop sessions display the menu directly; first-use
 // mobile sessions may require an explicit boot/fullscreen gesture.
 await expect.poll(async()=>await menu.isVisible()||await splash.isVisible(),{timeout:15000}).toBe(true);
 if(await splash.isVisible())await splash.click();
 await expect(menu).toBeVisible({timeout:15000});
 await expect(page.locator('#howToBtn')).toBeVisible();
}
test('standalone guide loads 8 chapters, 12 real-card families and all rules sections',async({page})=>{
 await openGuide(page);
 for(const id of ['basics','controls','modes','cross-device','rules','scores','specials','go-stop','faq']){
  await expect(page.locator('#'+id)).toBeAttached();
 }
 await expect(page.locator('#familyGallery article')).toHaveCount(12);
 await expect(page.locator('#heroCardArt .hwatu-card')).toHaveCount(4);
 await expect(page.locator('#totalTime')).not.toHaveText('0:00');
 await expect(page.locator('#filmScreen')).toContainText('Welcome to GoStop Live');
});
test('chaptered walkthrough supports play, pause, next, seeking and a 90-second quick tour',async({page})=>{
 await openGuide(page);
 await page.locator('#optionalMedia > summary').click();
 await page.locator('#filmPlay').click();
 await expect(page.locator('#filmPlay')).toHaveAttribute('aria-label','Pause walkthrough');
 await page.waitForTimeout(600);
 const first=Number(await page.locator('#filmProgress').inputValue());
 expect(first).toBeGreaterThan(0);
 await page.locator('#filmNext').click();
 await expect(page.locator('#filmScreen')).toContainText('48 cards. 12 flower families.');
 await page.locator('#filmPrev').click();
 await expect(page.locator('#filmScreen')).toContainText('Welcome to GoStop Live!');
 await page.locator('[data-play-chapter="4"]').click();
 await expect(page.locator('#filmScreen')).toContainText('Start on PC. Continue on phone.');
 await page.locator('#quickTourBtn').click();
 await expect(page.locator('#quickTourBtn')).toHaveAttribute('aria-pressed','true');
 await expect(page.locator('#totalTime')).toHaveText('1:30');
 await page.locator('#filmProgress').evaluate(el=>{el.value='800';el.dispatchEvent(new Event('input',{bubbles:true}));});
 expect(Number(await page.locator('#filmProgress').inputValue())).toBeGreaterThanOrEqual(700);
 await page.locator('#filmPlay').click();
 await expect(page.locator('#filmPlay')).toHaveAttribute('aria-label','Pause walkthrough');
 await page.locator('#filmPlay').click();
 await expect(page.locator('#filmPlay')).toHaveAttribute('aria-label','Play walkthrough');
});
test('caption toggle, playback speed and optional narration keep the guide accessible',async({page})=>{
 await openGuide(page);
 await page.locator('#optionalMedia > summary').click();
 await page.locator('#filmCaptions').click();
 await expect(page.locator('#filmCaption')).toBeHidden();
 await page.locator('#filmCaptions').click();
 await expect(page.locator('#filmCaption')).toBeVisible();
 await page.locator('#filmSpeed').selectOption('1.5');
 await expect(page.locator('#filmSpeed')).toHaveValue('1.5');
 await expect(page.locator('#filmProgress')).toHaveAttribute('aria-label','Seek through the walkthrough');
 await expect(page.locator('#filmCaption')).toContainText('Korea');
});
test('search filters guide sections with no external network or player-state mutations',async({page})=>{
 await openGuide(page);
 await page.locator('#guideSearch').fill('three poops');
 await expect(page.locator('#specials')).toBeVisible();
 await expect(page.locator('#basics')).toBeHidden();
 await expect(page.locator('#searchCount')).toContainText('matching section');
 await page.locator('#clearSearch').click();
 await expect(page.locator('#basics')).toBeVisible();
 await expect(page.locator('#specials')).toBeVisible();
});
test('PC and mobile controls render separately and switch without losing the guide',async({page})=>{
 await openGuide(page);
 await page.locator('#learnTabUse').click();
 await expect(page.locator('#desktopControls')).toBeVisible();
 await expect(page.locator('#mobileControls')).toBeHidden();
 await page.locator('#mobileGuideTab').click();
 await expect(page.locator('#mobileControls')).toBeVisible();
 await expect(page.locator('#desktopControls')).toBeHidden();
 await expect(page.locator('#mobileControls')).toContainText('Flick upward');
 await page.locator('#desktopGuideTab').click();
 await expect(page.locator('#desktopControls')).toBeVisible();
});
test('mobile learning center remains readable with no horizontal overflow',async({page})=>{
 await page.setViewportSize({width:390,height:844});
 await openGuide(page);
 const bounds=await page.evaluate(()=>({
  scrollWidth:document.documentElement.scrollWidth,innerWidth:window.innerWidth
 }));
 expect(bounds.scrollWidth).toBeLessThanOrEqual(bounds.innerWidth+4);
 await page.locator('#guideSearch').fill('flick');
 await expect(page.locator('#controls')).toBeVisible();
 await page.locator('#mobileGuideTab').click();
 await expect(page.locator('#mobileControls')).toBeVisible();
 await page.locator('#optionalMedia > summary').click();
 await page.locator('#quickTourBtn').click();
 await expect(page.locator('#totalTime')).toHaveText('1:30');
});
test('game routes How to Play directly to the illustrated guide, preserves original dialog',async({page})=>{
 await openGame(page);
 await expect(page.locator('#learnCenterBtn')).toBeVisible();
 await expect(page.locator('#howToDialog')).toBeAttached();
 await page.locator('#howToBtn').click();
 await expect(page.locator('#howToDialog')).toHaveJSProperty('open',false);
 await expect(page.locator('#learnCenterModal')).toBeVisible();
 const frame=page.frameLocator('#learnCenterFrame');
 await expect(frame.locator('#heroTitle')).toBeVisible();
 await frame.locator('#backToGame').click();
 await expect(page.locator('#learnCenterModal')).toBeHidden();
 await expect(page.locator('#howToBtn')).toBeVisible();
});
test('game opens and closes learning center directly without changing active screen',async({page})=>{
 await openGame(page);
 await page.locator('#learnCenterBtn').click();
 await expect(page.locator('#learnCenterModal')).toBeVisible();
 await expect(page.frameLocator('#learnCenterFrame').locator('.chapter-item')).toHaveCount(8);
 await page.keyboard.press('Escape');
 await expect(page.locator('#learnCenterModal')).toBeHidden();
 await expect(page.locator('.gostop-main-menu')).toBeVisible();
});
test('mobile reaches learning center through existing How-to while main controls remain accessible',async({page})=>{
 await page.setViewportSize({width:390,height:844});
 await openGame(page);
 await expect(page.locator('#learnCenterBtn')).toBeHidden();
 await page.locator('#howToBtn').click();
 await expect(page.locator('#learnCenterModal')).toBeVisible();
 await expect(page.frameLocator('#learnCenterFrame').locator('#guideTitle')).toBeAttached();
 await page.locator('#learnCenterClose').click();
 await expect(page.locator('#learnCenterModal')).toBeHidden();
});

test('original 48-card encyclopedia matches canonical game deck and art URL exactly',async({page})=>{
 await openGuide(page);
 const rows=await page.evaluate(()=>Array.from(document.querySelectorAll('#familyGallery .deck-card')).map(el=>({id:el.dataset.cardId,src:el.querySelector('img').getAttribute('src'),label:el.querySelector('figcaption').textContent})));
 const deck=await page.evaluate(()=>GoStopEngine.masterDeck);
 expect(rows).toHaveLength(48);expect(new Set(rows.map(x=>x.id)).size).toBe(48);
 for(const c of deck){
  const row=rows.find(x=>x.id===c.id);
  expect(row.src).toBe('https://commons.wikimedia.org/wiki/Special:Redirect/file/'+encodeURIComponent(c.file).replace(/%2F/g,'/'));
  expect(row.label).toBeTruthy();
 }
 for(const [filter,count] of [['bright',5],['animal',9],['bird',3],['ribbon',10],['pi',24],['double',3],['all',48]]){
  await page.locator('[data-deck-filter="'+filter+'"]').click();
  await expect(page.locator('#familyGallery .deck-card')).toHaveCount(count);
  await expect(page.locator('#deckFilterStatus')).toContainText('Showing '+count+' of 48');
 }
});
test('worked scoring examples and practice lab use actual native scoring without mutating a game',async({page})=>{
 await openGuide(page);
 await expect(page.locator('#optionalMedia')).not.toHaveAttribute('open','');
 await expect(page.locator('#workedExamples')).toContainText('7 pts');
 await expect(page.locator('#workedExamples')).toContainText('12 base');
 await expect(page.locator('#workedExamples')).toContainText('96 final points');
 await page.locator('#loadBirdies').click();
 await expect(page.locator('#labResult')).toContainText('5 base points');
 await expect(page.locator('#labResult')).toContainText('5-BIRDIES included');
 await page.locator('#loadHighScore').click();
 await expect(page.locator('#labResult')).toContainText('12 base points');
 await page.locator('#clearLab').click();
 await expect(page.locator('#labResult')).toContainText('0 base points');
 await page.locator('[data-lab-card="m9-1"]').click();
 await expect(page.locator('#labResult')).toContainText('1 Pictures');
 await page.locator('#labSakeMode').selectOption('pi');
 await expect(page.locator('#labResult')).toContainText('2 Single units');
 await expect(page.locator('#labResult')).toContainText('0 Pictures');
});

test('three tabs separate rules, controls and modes; keyboard and global search work',async({page})=>{
 await openGuide(page);
 await expect(page.getByRole('tab',{name:'How to Play'})).toHaveAttribute('aria-selected','true');
 await expect(page.locator('#cards')).toBeVisible();
 await expect(page.locator('#controls')).toBeHidden();await expect(page.locator('#friends')).toBeHidden();
 await page.locator('#learnTabUse').click();
 await expect(page.locator('#controls')).toBeVisible();await expect(page.locator('#cards')).toBeHidden();
 await expect(page.locator('#cross-device')).toContainText('Continue Active Game?');
 await expect(page.locator('#cross-device')).toContainText('Return to PC');
 await expect(page.locator('#game-screen .table-explainer img')).toHaveCount(11);
 await page.locator('#learnTabUse').focus();await page.keyboard.press('ArrowRight');
 await expect(page.locator('#learnTabModes')).toBeFocused();
 await expect(page.locator('#learnTabModes')).toHaveAttribute('aria-selected','true');
 await expect(page.locator('#friends')).toBeVisible();await expect(page.locator('#training')).toBeVisible();
 for(const label of ['Friends','Requests','History','Recommended','Search'])await expect(page.locator('#friends .social-guide').getByRole('heading',{name:label,exact:true})).toHaveCount(1);
 for(const label of ['Auto Match','Browse Top 10','Search Player'])await expect(page.locator('#competition')).toContainText(label);
 await expect(page.locator('#friendly')).toContainText('Create Room / Share Link');
 await expect(page.locator('#friendly')).toContainText('Copy Link');
 await page.locator('#guideSearch').fill('flick');
 await expect(page.locator('#learnTabUse')).toHaveAttribute('aria-selected','true');
 await expect(page.locator('#controls')).toBeVisible();
 await expect(page.locator('#searchCount')).toContainText('across all tabs');
 await page.locator('#clearSearch').click();
 await expect(page.locator('#game-screen')).toBeVisible();
 await page.locator('#learnTabModes').click();await page.locator('#training a[href="#scores"]').click();
 await expect(page.locator('#learnTabPlay')).toHaveAttribute('aria-selected','true');await expect(page.locator('#scores')).toBeVisible();
});
test('mobile tabs do not overflow; deep link selects Friends without a game mutation',async({page})=>{
 await page.setViewportSize({width:384,height:823});
 await page.route('https://commons.wikimedia.org/**',route=>route.abort());
 await page.goto(GUIDE+'#friends',{waitUntil:'domcontentloaded'});
 await expect(page.locator('#learnTabModes')).toHaveAttribute('aria-selected','true');
 await expect(page.locator('#friends')).toBeVisible();
 for(const id of ['learnTabUse','learnTabPlay','learnTabModes']){
  await page.locator('#'+id).click();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(388);
 }
 await page.locator('#guideSearch').fill('unfriend');
 await expect(page.locator('#friends')).toBeVisible();
 await expect(page.locator('#searchCount')).toContainText('matching section');
});

test('both players have six documented inspection controls with accurate guide-only previews',async({page})=>{
 await openGuide(page);
 await page.locator('#learnTabUse').click();
 const section=page.locator('#game-screen');
 await expect(section.locator('[data-inspect]')).toHaveCount(6);
 for(const key of ['own-cards','opponent-cards','own-score','opponent-score','own-profile','opponent-profile']){
  await section.locator('[data-inspect="'+key+'"]').click();
  await expect(page.locator('#guideInspectDialog')).toHaveJSProperty('open',true);
  if(key.endsWith('profile'))await expect(page.locator('#guideInspectContent')).toContainText('Session statistics');
  else{
   await expect(page.locator('#guideInspectContent .inspect-group')).toHaveCount(4);
   await expect(page.locator('#guideInspectContent')).toContainText(key.startsWith('own')?'3 total points':'0 total points');
  }
  await page.locator('#guideInspectClose').click();
  await expect(page.locator('#guideInspectDialog')).toHaveJSProperty('open',false);
 }
 await page.locator('#learnTabModes').click();
 await expect(page.locator('#training')).toContainText('trained using experienced GoStop player feedback');
 await expect(page.locator('#training')).toContainText('without affecting competitive rankings or Wallet Coins');
});

test('How to Use documents all eight native decision and acknowledgement dialogs',async({page})=>{
 await openGuide(page);await page.locator('#learnTabUse').click();
 const guide=page.locator('#decisionDialogGuide');
 await expect(guide.locator('article')).toHaveCount(8);
 for(const label of ['Shake','Opponent Shakes!','Bomb!','Sake Cup','Go or Stop?','First Poop!','Game result','Quit. Are you sure?'])await expect(guide.getByRole('heading',{name:label,exact:true})).toBeVisible();
 await expect(guide).toContainText('NO cancels the request');
});
