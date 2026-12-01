import {test,expect} from '@playwright/test';

async function setup(page){
 await page.goto('/',{waitUntil:'domcontentloaded'});
 await page.setContent(`<!doctype html><html lang="en"><head></head><body>
 <button id="trainingModeBtn">Training</button><button id="playSoloBtn">Solo</button>
 <button id="quitYesBtn">Quit</button>
 <aside id="trainingCoachPanel" hidden><strong id="trainingCoachTitle">RECOMMENDED MOVE</strong>
 <p id="trainingCoachText">Play Iris Plain Stripe onto Iris Single.</p>
 <button id="trainingCoachDismiss">Close</button></aside>
 <div class="human-chip active-turn">Player</div><div class="cpu-chip">Computer</div>
 <div id="playerHand">
  <button class="card hand-card armed-bomb-card" data-card-id="m5-1">Iris Picture</button>
  <button class="card hand-card armed-bomb-card" data-card-id="m5-2">Iris Plain Stripe</button>
  <button class="card hand-card armed-bomb-card" data-card-id="m5-3">Iris Single</button>
  <button class="card hand-card" data-card-id="m3-4">Cherry Single</button>
 </div>
 <div id="floor"><button class="floor-card" data-card-id="m5-4">Iris Single</button></div>
 <div id="playerCaptured"></div><div id="aiCaptured"></div>
 <dialog id="shakeDialog"></dialog><dialog id="bombDialog"></dialog>
 <dialog id="gukjinDialog"></dialog><dialog id="decisionDialog"></dialog>
 <dialog id="resultDialog"></dialog>
 </body></html>`);
 await page.addStyleTag({path:'styles.css'});
 await page.addStyleTag({path:'dev-site/training-recommendation-preserver.css'});
 await page.evaluate(()=>{globalThis.GoStopEngine={masterDeck:[
 {id:'m5-1',month:5,type:'animal',flags:[]},
 {id:'m5-2',month:5,type:'ribbon',ribbonSet:'grass',flags:[]},
 {id:'m5-3',month:5,type:'pi',flags:[]},
 {id:'m5-4',month:5,type:'pi',flags:[]}
 ]};});
 await page.addScriptTag({path:'dev-site/training-advice-logic.js'});
 await page.addScriptTag({path:'dev-site/training-recommendation-preserver.js'});
 await page.locator('#trainingModeBtn').click();
 await page.evaluate(()=>{
  document.querySelector('[data-card-id="m5-2"]').classList.add('matchable');
  document.querySelector('#floor [data-card-id="m5-4"]').classList.add('training-recommended');
  document.querySelector('#trainingCoachPanel').hidden=false;
 });
 await expect.poll(()=>page.evaluate(()=>
  globalThis.GoStopTrainingRecommendationDev.getStatus().bombPriority)).toBe(true);
}

for(const viewport of [{name:'PC',width:1440,height:900},
 {name:'Android',width:390,height:844}]){
 test('owner Iris Bomb: group all 3 cards, target and copy on '+viewport.name,async({page})=>{
  await page.setViewportSize(viewport);
  await setup(page);
  await expect(page.locator('#trainingCoachText')).toContainText('BOMB!');
  await expect(page.locator('#trainingCoachText')).toContainText('all four Iris cards');
  await expect(page.locator('#playerHand .dev-training-bomb-group')).toHaveCount(3);
  for(const id of ['m5-1','m5-2','m5-3']){
   await expect(page.locator('#playerHand [data-card-id="'+id+'"]'))
    .toHaveClass(/dev-training-bomb-group/);
   const outline=await page.locator('#playerHand [data-card-id="'+id+'"]')
    .evaluate(el=>getComputedStyle(el).outlineStyle);
   expect(outline).toBe('solid');
  }
  await expect(page.locator('#floor [data-card-id="m5-4"]'))
   .toHaveClass(/training-recommended/);
  if(viewport.name==='Android'){
   // The initial touch is a preview, NOT a committed Bomb turn.
   await page.evaluate(()=>{
    document.querySelector('#playerHand [data-card-id="m5-2"]')
     .dispatchEvent(new PointerEvent('click',{bubbles:true,pointerType:'touch'}));
   });
   expect((await page.evaluate(()=>globalThis.GoStopTrainingRecommendationDev.getStatus()))
    .bombTransition).toBe(false);
   await page.evaluate(()=>document.dispatchEvent(new CustomEvent('gostop-hand-activate',{
    bubbles:true,detail:{cardId:'m5-2'}
   })));
  }else await page.locator('#playerHand [data-card-id="m5-2"]').click();
  await expect.poll(()=>page.evaluate(()=>
   globalThis.GoStopTrainingRecommendationDev.getStatus().bombTransition)).toBe(true);
  await expect(page.locator('#trainingCoachPanel')).toBeHidden();
  await page.evaluate(()=>{
   document.querySelector('.human-chip').classList.remove('active-turn');
   document.querySelector('.cpu-chip').classList.add('active-turn');
  });
  await expect.poll(()=>page.evaluate(()=>
   globalThis.GoStopTrainingRecommendationDev.getStatus().bombTransition)).toBe(true);
  await page.evaluate(()=>{
   document.querySelector('.cpu-chip').classList.remove('active-turn');
   document.querySelector('.human-chip').classList.add('active-turn');
  });
  await expect.poll(()=>page.evaluate(()=>
   globalThis.GoStopTrainingRecommendationDev.getStatus().bombTransition)).toBe(false);
 });
}
