import {test,expect} from '@playwright/test';
async function setup(page,{training=true,disabled=false,withRealCard=false,lang='en'}={}){
 await page.goto('/',{waitUntil:'domcontentloaded'});
 const html='<!doctype html><html lang="LANG"><head></head><body>'+
 '<button id="trainingModeBtn">Training</button><button id="playSoloBtn">Solo</button>'+
 '<button id="quitYesBtn">Quit</button>'+
 '<aside id="trainingCoachPanel" hidden><strong id="trainingCoachTitle">Old advice</strong>'+
 '<p id="trainingCoachText"></p><button id="trainingCoachDismiss">Close</button></aside>'+
 '<div id="playerHand">REALCARD'+
 '<div class="hand-card-slot"><button class="card hand-card blank-turn-card" BLANKDISABLED>—</button></div>'+
 '<div class="hand-card-slot"><button class="card hand-card blank-turn-card" BLANKDISABLED>—</button></div>'+
 '</div><div id="floor"><div class="floor-card" data-card-id="m12-1">Willow</div></div>'+
 '<div id="playerCaptured"></div><div id="aiCaptured"></div>'+
 '<dialog id="shakeDialog"></dialog><dialog id="bombDialog"></dialog>'+
 '<dialog id="gukjinDialog"></dialog><dialog id="decisionDialog"></dialog>'+
 '<dialog id="resultDialog"></dialog></body></html>';
 await page.setContent(html.replace('LANG',lang).replace('REALCARD',withRealCard?
  '<button class="card hand-card" data-card-id="m4-4">Vine</button>':'')
  .replaceAll('BLANKDISABLED',disabled?'disabled':''));
 await page.addStyleTag({path:'styles.css'});
 await page.addStyleTag({path:'dev-site/training-recommendation-preserver.css'});
 await page.addScriptTag({path:'dev-site/training-advice-logic.js'});
 await page.addScriptTag({path:'dev-site/training-recommendation-preserver.js'});
 await page.evaluate(()=>{
  globalThis.__blankClicks=0;
  document.querySelector('#playerHand .blank-turn-card').addEventListener(
   'click',()=>{globalThis.__blankClicks++;});
 });
 if(training)await page.locator('#trainingModeBtn').click();
}
for(const viewport of [{name:'PC',width:1440,height:900},{name:'Android portrait',width:390,height:844}]){
 test('two Bomb blanks with zero real cards get a visible recommendation on '+viewport.name,async({page})=>{
  await page.setViewportSize(viewport);
  await setup(page);
  await expect(page.locator('#trainingCoachPanel')).toBeVisible();
  await expect(page.locator('#trainingCoachTitle')).toHaveText('RECOMMENDED MOVE');
  await expect(page.locator('#trainingCoachText')).toHaveText(
   'You have no hand cards left. Play a blank Bomb card to flip a card from the deck.');
  const blanks=page.locator('#playerHand .blank-turn-card');
  await expect(blanks).toHaveCount(2);
  await expect(blanks.nth(0)).toHaveClass(/matchable/);
  await expect(blanks.nth(1)).not.toHaveClass(/matchable/);
  expect((await page.evaluate(()=>globalThis.GoStopTrainingRecommendationDev.getStatus())).bombBlankOverride).toBe(true);
  await blanks.nth(0).click();
  expect(await page.evaluate(()=>globalThis.__blankClicks)).toBe(1);
  expect(await blanks.nth(0).isDisabled()).toBe(false);
  expect(await blanks.nth(1).isDisabled()).toBe(false);
 });
}
test('no blank-only advice if a real hand card remains',async({page})=>{
 await setup(page,{withRealCard:true});
 await expect(page.locator('#trainingCoachPanel')).toBeHidden();
 expect((await page.evaluate(()=>globalThis.GoStopTrainingRecommendationDev.getStatus())).locked).toBe(false);
});
test('disabled Bomb blanks do not create a false instruction',async({page})=>{
 await setup(page,{disabled:true});
 await expect(page.locator('#trainingCoachPanel')).toBeHidden();
 expect((await page.evaluate(()=>globalThis.GoStopTrainingRecommendationDev.getStatus())).locked).toBe(false);
});
test('non-Training games do not receive the development-only blank coach',async({page})=>{
 await setup(page,{training:false});
 await expect(page.locator('#trainingCoachPanel')).toBeHidden();
 await expect(page.locator('#playerHand .blank-turn-card.matchable')).toHaveCount(0);
});
test('blank-only coach stays dismissed until hand or floor state changes',async({page})=>{
 await setup(page);
 await expect(page.locator('#trainingCoachPanel')).toBeVisible();
 await page.locator('#trainingCoachDismiss').click();
 await page.evaluate(()=>document.getElementById('trainingCoachPanel').hidden=true);
 await page.waitForTimeout(130);
 await expect(page.locator('#trainingCoachPanel')).toBeHidden();
 expect((await page.evaluate(()=>globalThis.GoStopTrainingRecommendationDev.getStatus())).locked).toBe(false);
 await page.evaluate(()=>document.getElementById('floor').innerHTML=
  '<div class="floor-card" data-card-id="m12-2"></div>');
 await expect(page.locator('#trainingCoachPanel')).toBeVisible();
});
test('used or disabled blanks prevent a stale recommendation',async({page})=>{
 await setup(page);
 await expect(page.locator('#trainingCoachPanel')).toBeVisible();
 await page.evaluate(()=>{
  document.querySelectorAll('#playerHand .blank-turn-card').forEach(el=>el.disabled=true);
  document.getElementById('trainingCoachPanel').hidden=true;
 });
 await expect.poll(()=>page.evaluate(()=>
  globalThis.GoStopTrainingRecommendationDev.getStatus().locked)).toBe(false);
 await expect(page.locator('#trainingCoachPanel')).toBeHidden();
});
