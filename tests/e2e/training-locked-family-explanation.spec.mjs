import {test,expect} from '@playwright/test';
async function setup(page,{locked=true,language='en'}={}){
 await page.goto('/training-learning/test-fixture.html',{waitUntil:'domcontentloaded'});
 await page.setContent(`<!doctype html><html lang="${language}"><body>
 <button id="trainingModeBtn">Training</button>
 <button id="playSoloBtn">Solo</button>
 <div id="trainingCoachPanel" hidden>
  <strong id="trainingCoachTitle">Recommended Move</strong>
  <p id="trainingCoachText"></p>
 </div>
 <div id="playerHand">
  <button class="hand-card matchable" data-card-id="m6-1" title="Rose Picture">Rose Picture</button>
  <button class="hand-card" data-card-id="m12-2" title="Willow Picture">Willow Picture</button>
 </div>
 <div id="floor">
  <button class="floor-card" data-card-id="m6-3" title="Rose Single">Rose Single</button>
  <button class="floor-card" data-card-id="m12-3" title="Willow Stripe">Willow Stripe</button>
 </div>
 <div id="playerCaptured">
  ${['m1-3','m2-3','m3-3','m4-3','m5-3','m7-3','m8-3','m9-3','m10-3']
    .map(id=>'<img class="captured-mini" data-card-id="'+id+'">').join('')}
 </div>
 <div id="aiCaptured">
  <img class="captured-mini" data-card-id="m12-1">
  ${locked?'<img class="captured-mini" data-card-id="m12-4">':''}
 </div></body></html>`);
 await page.addScriptTag({path:'game-engine.js'});
 await page.addScriptTag({path:'dev-site/training-advice-logic.js'});
 await page.addScriptTag({path:'dev-site/training-context-coach.js'});
 await page.locator('#trainingModeBtn').click();
 await page.evaluate(()=>{
  const coach=document.getElementById('trainingCoachPanel');
  const copy=document.getElementById('trainingCoachText');
  copy.textContent='Play Rose Picture onto Rose Single. This reaches 10 Singles and starts Single scoring. Take Rose Picture onto Rose Single now; it advances your score more than Willow Picture onto Willow Stripe.';
  coach.hidden=false;
 });
}
for(const viewport of [{name:'PC',width:1450,height:960},{name:'Android portrait',width:390,height:844}]){
 test('Willow safe-to-wait explanation replaces redundant score comparison on '+viewport.name,async({page})=>{
  await page.setViewportSize({width:viewport.width,height:viewport.height});
  await setup(page);
  const copy=page.locator('#trainingCoachText');
  await expect(copy).toContainText('Willow can wait');
  await expect(copy).toContainText('This reaches 10 Singles and starts Single scoring.');
  await expect(copy).toContainText('all four cards in that family are accounted for');
  await expect(copy).not.toContainText('unlocked');
  await expect(copy).not.toContainText('advances your score more than');
  await page.waitForTimeout(250);
  const text=await copy.textContent();
  expect((text.match(/Willow can wait/g)||[]).length).toBe(1);
  expect((text.match(/This reaches 10 Singles/g)||[]).length).toBe(1);
 });
}
test('no false safe-to-wait claim with fourth Willow card unaccounted for',async({page})=>{
 await setup(page,{locked:false});
 await page.waitForTimeout(230);
 await expect(page.locator('#trainingCoachText')).not.toContainText('Willow can wait');
});
test('non-Training Solo advice is not rewritten',async({page})=>{
 await setup(page);
 await page.locator('#playSoloBtn').click();
 await page.locator('#trainingCoachText').evaluate(e=>{e.textContent='Play Rose Picture onto Rose Single. This reaches 10 Singles.';});
 await page.waitForTimeout(130);
 await expect(page.locator('#trainingCoachText')).toHaveText('Play Rose Picture onto Rose Single. This reaches 10 Singles.');
});

for(const viewport of [{name:'PC',width:1450,height:960},{name:'Android portrait',width:390,height:844}]){
 test('three Star hand cards and Star table card: Rose Blue Stripe advice uses plain language on '+viewport.name,async({page})=>{
  await page.setViewportSize(viewport);
  await page.goto('/training-learning/test-fixture.html',{waitUntil:'domcontentloaded'});
  await page.setContent(`<!doctype html><html lang="en"><body>
   <button id="trainingModeBtn">Training</button><div id="trainingCoachPanel" hidden>
   <strong id="trainingCoachTitle">Recommended Move</strong><p id="trainingCoachText"></p></div>
   <div id="playerHand">
   <button class="hand-card matchable" data-card-id="m6-3">Rose Single</button>
   <button class="hand-card" data-card-id="m10-2">Star Stripe</button>
   <button class="hand-card" data-card-id="m10-3">Star Single</button>
   <button class="hand-card" data-card-id="m10-4">Star Single</button></div>
   <div id="floor">
   <button class="floor-card" data-card-id="m6-2">Rose Blue Stripe</button>
   <button class="floor-card" data-card-id="m10-1">Star Picture</button></div>
   <div id="playerCaptured"></div><div id="aiCaptured"></div></body></html>`);
  await page.addScriptTag({path:'game-engine.js'});
  await page.addScriptTag({path:'dev-site/training-advice-logic.js'});
  await page.addScriptTag({path:'dev-site/training-context-coach.js'});
  await page.locator('#trainingModeBtn').click();
  await page.evaluate(()=>{
   document.getElementById('trainingCoachText').textContent=
    'Play Rose Single onto Rose Blue Stripe. This takes a Blue Stripe and keeps the Blue 3-Stripe set within reach.';
   document.getElementById('trainingCoachPanel').hidden=false;
  });
  const copy=page.locator('#trainingCoachText');
  await expect(copy).toContainText('Star can wait: all four cards in that family are accounted for');
  await expect(copy).not.toContainText('unlocked');
  await expect(copy).not.toContainText('locked in');
  await expect(copy).toContainText('Rose Single onto Rose Blue Stripe');
  await page.waitForTimeout(180);
  await expect(copy).not.toContainText('unlocked');
 });
}
