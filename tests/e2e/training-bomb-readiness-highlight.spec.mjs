import {test,expect} from '@playwright/test';

// Regression: three Star cards are Bomb-ready at opening, but the Training
// coach recommends Bush Picture onto Bush Single (owner's Android screenshot).
async function setup(page,{training=true,recommended='m7-1'}={}){
 await page.goto('/',{waitUntil:'domcontentloaded'});
 await page.setContent(`<!doctype html><html lang="en"><head></head><body>
  <button id="trainingModeBtn">Training</button><button id="playSoloBtn">Solo</button>
  <button id="quitYesBtn">Quit</button>
  <aside id="trainingCoachPanel" hidden>
   <strong id="trainingCoachTitle">RECOMMENDED MOVE</strong>
   <p id="trainingCoachText">Play Bush Picture onto Bush Single. Star is locked in.</p>
   <button id="trainingCoachDismiss">Close</button>
  </aside>
  <div id="playerHand">
   <div class="hand-card-slot" data-hand-key="m7-1"><button class="card hand-card" data-card-id="m7-1">Bush Picture</button></div>
   <div class="hand-card-slot" data-hand-key="m10-2"><button class="card hand-card armed-bomb-card" data-card-id="m10-2">Star Stripe</button></div>
   <div class="hand-card-slot" data-hand-key="m10-3"><button class="card hand-card armed-bomb-card" data-card-id="m10-3">Star Picture</button></div>
   <div class="hand-card-slot" data-hand-key="m10-4"><button class="card hand-card armed-bomb-card" data-card-id="m10-4">Star Single</button></div>
  </div>
  <div id="floor"><div class="floor-card" data-card-id="m7-3">Bush Single</div></div>
  <dialog id="shakeDialog"></dialog><dialog id="bombDialog"></dialog>
  <dialog id="gukjinDialog"></dialog><dialog id="decisionDialog"></dialog>
  <dialog id="resultDialog"></dialog>
 </body></html>`);
 await page.addStyleTag({path:'styles.css'});
 await page.addStyleTag({path:'dev-site/training-recommendation-preserver.css'});
 await page.addScriptTag({path:'dev-site/training-recommendation-preserver.js'});
 if(training)await page.locator('#trainingModeBtn').click();
 await page.evaluate(recommendedId=>{
  globalThis.__alternativeClicks=0;
  document.querySelector('#playerHand [data-card-id="m10-2"]')
   .addEventListener('click',()=>globalThis.__alternativeClicks++);
  document.querySelector('#playerHand [data-card-id="'+recommendedId+'"]').classList.add('matchable');
  document.querySelector('#floor [data-card-id="m7-3"]').classList.add('training-recommended');
  document.getElementById('trainingCoachPanel').hidden=false;
  if(recommendedId!=='m7-1')document.getElementById('trainingCoachText').textContent=
   'Play Star Stripe. This is the recommended Bomb-ready card.';
 },recommended);
 if(training)await expect.poll(()=>
  page.evaluate(()=>globalThis.GoStopTrainingRecommendationDev.getStatus().locked)).toBe(true);
}
const style=async(page,id)=>page.locator('#playerHand [data-card-id="'+id+'"]')
 .evaluate(el=>({shadow:getComputedStyle(el).boxShadow,outline:getComputedStyle(el).outlineStyle}));
const hasBombHalo=value=>/255,\s*207,\s*51|255,\s*157,\s*0/.test(value);

for(const viewport of [{name:'PC',width:1440,height:900},{name:'Android portrait',width:390,height:844}]){
 test('Bush recommendation suppresses unrelated three-Star Bomb-ready halos on '+viewport.name,async({page})=>{
  await page.setViewportSize(viewport);
  await setup(page);
  expect(await page.locator('#trainingCoachText').textContent()).toContain('Bush Picture onto Bush Single');
  const recommended=await style(page,'m7-1');
  expect(recommended.outline).toBe('solid');
  for(const id of ['m10-2','m10-3','m10-4']){
   const star=await style(page,id);
   await expect.poll(async()=>hasBombHalo((await style(page,id)).shadow),{message:id+' still glows despite Bush advice'}).toBe(false);
   await expect(page.locator('#playerHand [data-card-id="'+id+'"]')).toHaveClass(/armed-bomb-card/);
   await expect(page.locator('#playerHand [data-card-id="'+id+'"]')).not.toHaveClass(/matchable/);
  }
  // Readiness is not deleted and alternative cards remain fully interactive.
  await page.locator('#playerHand [data-card-id="m10-2"]').click();
  expect(await page.evaluate(()=>globalThis.__alternativeClicks)).toBe(1);
 });
}

test('Bomb-ready recommended card keeps its own highlight, other ready cards do not',async({page})=>{
 await setup(page,{recommended:'m10-2'});
 const selected=await style(page,'m10-2');
 expect(hasBombHalo(selected.shadow)).toBe(true);
 for(const id of ['m10-3','m10-4'])
  await expect.poll(async()=>hasBombHalo((await style(page,id)).shadow),{message:id+' has stale Bomb halo'}).toBe(false);
});

test('outside Training, native Bomb-ready styling is untouched',async({page})=>{
 await setup(page,{training:false});
 expect(hasBombHalo((await style(page,'m10-2')).shadow)).toBe(true);
 expect(hasBombHalo((await style(page,'m10-3')).shadow)).toBe(true);
 await expect(page.locator('html')).not.toHaveClass(/dev-training-recommendation-lock/);
});

test('special Shake/Bomb dialog restores native readiness styling without changing card state',async({page})=>{
 await setup(page);
 await expect.poll(async()=>hasBombHalo((await style(page,'m10-2')).shadow)).toBe(false);
 await page.evaluate(()=>{
  document.getElementById('shakeDialog').showModal();
  document.getElementById('trainingCoachText').textContent='SHAKE ADVICE';
 });
 await expect.poll(()=>page.evaluate(()=>
  globalThis.GoStopTrainingRecommendationDev.getStatus().locked)).toBe(false);
 await expect.poll(async()=>hasBombHalo((await style(page,'m10-2')).shadow)).toBe(true);
 await expect(page.locator('#playerHand [data-card-id="m10-2"]')).toHaveClass(/armed-bomb-card/);
});
