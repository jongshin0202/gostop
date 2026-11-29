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
 await page.locator('#quickTourBtn').click();
 await expect(page.locator('#totalTime')).toHaveText('1:30');
});
test('game retains existing How-to dialog and provides new learning center entry',async({page})=>{
 await openGame(page);
 await expect(page.locator('#learnCenterBtn')).toBeVisible();
 await page.locator('#howToBtn').click();
 await expect(page.locator('#howToDialog')).toHaveJSProperty('open',true);
 await expect(page.locator('[data-tutorial-film="app"]')).toBeVisible();
 await expect(page.locator('#learnCenterOpenFromTutorial')).toBeVisible();
 await page.locator('#learnCenterOpenFromTutorial').click();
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
 await page.locator('#learnCenterOpenFromTutorial').click();
 await expect(page.locator('#learnCenterModal')).toBeVisible();
 await expect(page.frameLocator('#learnCenterFrame').locator('#guideTitle')).toBeAttached();
 await page.locator('#learnCenterClose').click();
 await expect(page.locator('#learnCenterModal')).toBeHidden();
});
