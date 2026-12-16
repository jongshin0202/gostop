import {test,expect} from '@playwright/test';

async function setup(page,{otherCapture=false}={}){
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
 <div id="floor"><button class="floor-card" data-card-id="m5-4">Iris Single</button>${otherCapture?'<button class="floor-card" data-card-id="m3-3">Cherry Single</button>':''}</div>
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
 {id:'m5-4',month:5,type:'pi',flags:[]},
 {id:'m3-3',month:3,type:'pi',flags:[]},{id:'m3-4',month:3,type:'pi',flags:[]}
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
  globalThis.GoStopTrainingRecommendationDev.getStatus().locked)).toBe(true);
 expect(await page.evaluate(()=>globalThis.GoStopTrainingRecommendationDev.getStatus().bombPriority)).toBe(!otherCapture);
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

for(const viewport of [{name:'PC',width:1440,height:900},{name:'Android',width:390,height:844}]){
 test('shaken Hill gives only a normal capture recommendation on '+viewport.name,async({page})=>{
  await page.setViewportSize(viewport);
  await page.goto('/',{waitUntil:'domcontentloaded'});
  await page.setContent(`<!doctype html><html lang="en"><body>
   <button id="trainingModeBtn">Training</button>
   <aside id="trainingCoachPanel" hidden><strong id="trainingCoachTitle">RECOMMENDED MOVE</strong>
   <p id="trainingCoachText">Play Hill Picture onto Hill Bright.</p></aside>
   <div class="human-chip active-turn">Player</div><div class="cpu-chip">Computer</div>
   <div id="playerHand">
    <button class="hand-card" data-card-id="m8-2">Hill Picture</button>
    <button class="hand-card" data-card-id="m8-3">Hill Single</button>
    <button class="hand-card" data-card-id="m8-4">Hill Single</button>
   </div><div id="floor"><button class="floor-card" data-card-id="m8-1">Hill Bright</button></div>
   <div id="playerCaptured"></div><div id="aiCaptured"></div>
   <dialog id="shakeDialog"></dialog><dialog id="bombDialog"></dialog>
   <dialog id="resultDialog"></dialog></body></html>`);
  await page.evaluate(()=>{globalThis.GoStopEngine={masterDeck:[
   {id:'m8-1',month:8,type:'bright',flags:[]},
   {id:'m8-2',month:8,type:'animal',flags:[]},
   {id:'m8-3',month:8,type:'pi',flags:[]},
   {id:'m8-4',month:8,type:'pi',flags:[]}
  ]};});
  await page.addScriptTag({path:'dev-site/training-advice-logic.js'});
  await page.addScriptTag({path:'dev-site/training-recommendation-preserver.js'});
  await page.locator('#trainingModeBtn').click();
  await page.evaluate(()=>{
   document.querySelector('[data-card-id="m8-2"]').classList.add('matchable');
   document.querySelector('[data-card-id="m8-1"]').classList.add('training-recommended');
   document.querySelector('#trainingCoachPanel').hidden=false;
  });
  await expect(page.locator('#trainingCoachText')).toHaveText('Play Hill Picture onto Hill Bright. A Bomb is not allowed for this family.');
  await expect(page.locator('#playerHand .dev-training-bomb-group')).toHaveCount(0);
  await expect(page.locator('#playerHand .matchable')).toHaveCount(1);
  await expect(page.locator('[data-card-id="m8-2"]')).toHaveClass(/matchable/);
  await expect(page.locator('[data-card-id="m8-1"]')).toHaveClass(/training-recommended/);
  await page.evaluate(()=>document.dispatchEvent(new CustomEvent('gostop-hand-activate',{bubbles:true,detail:{cardId:'m8-2'}})));
  expect(await page.evaluate(()=>globalThis.GoStopTrainingRecommendationDev.getStatus().bombTransition)).toBe(false);
 });
}
test('native readiness loss invalidates stale Bomb advice with identical card IDs',async({page})=>{
 await setup(page);
 await page.evaluate(()=>document.querySelectorAll('#playerHand .armed-bomb-card').forEach(el=>el.classList.remove('armed-bomb-card')));
 await expect.poll(()=>page.evaluate(()=>globalThis.GoStopTrainingRecommendationDev.getStatus().bombPriority)).toBe(false);
 await expect(page.locator('#playerHand .dev-training-bomb-group')).toHaveCount(0);
 await expect(page.locator('#trainingCoachText')).toContainText('A Bomb is not allowed for this family.');
 await expect(page.locator('#playerHand .matchable')).toHaveCount(1);
});

for(const viewport of [{name:'PC',width:1440,height:900},{name:'Android',width:390,height:844}]){
 test('owner Star equivalent table targets both highlight on '+viewport.name,async({page})=>{
  await page.setViewportSize(viewport);
  await page.goto('/',{waitUntil:'domcontentloaded'});
  await page.setContent(`<!doctype html><html lang="en"><body>
   <button id="trainingModeBtn">Training</button><aside id="trainingCoachPanel" hidden>
    <strong id="trainingCoachTitle">RECOMMENDED MOVE</strong><p id="trainingCoachText">Play Star Blue Stripe onto Star Single.</p>
    <button id="trainingCoachDismiss">Close</button></aside>
   <div id="playerHand"><button class="hand-card" data-card-id="m10-1">Star Picture</button>
    <button class="hand-card" data-card-id="m10-2">Star Blue Stripe</button></div>
   <div id="floor"><button class="floor-card" data-card-id="m10-3">Star Single</button>
    <button class="floor-card" data-card-id="m10-4">Star Single</button></div>
   <div id="playerCaptured"></div><div id="aiCaptured"></div></body></html>`);
  await page.evaluate(()=>{globalThis.GoStopEngine={masterDeck:[
   {id:'m10-1',month:10,type:'animal',flags:[]},{id:'m10-2',month:10,type:'ribbon',ribbonSet:'blue',flags:[]},
   {id:'m10-3',month:10,type:'pi',flags:[]},{id:'m10-4',month:10,type:'pi',flags:[]}
  ]};});
  await page.addScriptTag({path:'dev-site/training-advice-logic.js'});
  await page.addScriptTag({path:'dev-site/training-recommendation-preserver.js'});
  await page.locator('#trainingModeBtn').click();
  await page.evaluate(()=>{
   document.querySelector('[data-card-id="m10-2"]').classList.add('matchable');
   document.querySelector('[data-card-id="m10-3"]').classList.add('training-recommended');
   document.getElementById('trainingCoachPanel').hidden=false;
   globalThis.__chosen=[];
   document.querySelectorAll('#floor button').forEach(el=>el.addEventListener('click',()=>globalThis.__chosen.push(el.dataset.cardId)));
  });
  await expect(page.locator('#trainingCoachText')).toContainText('onto either Star Single');
  await expect(page.locator('#floor .training-recommended')).toHaveCount(2);
  await expect(page.locator('#playerHand .matchable')).toHaveCount(1);
  for(const id of ['m10-3','m10-4'])await page.locator('#floor [data-card-id="'+id+'"]').click();
  expect(await page.evaluate(()=>globalThis.__chosen)).toEqual(['m10-3','m10-4']);
  await page.locator('#trainingCoachDismiss').click();
  await expect(page.locator('#floor .dev-training-equivalent-target')).toHaveCount(0);
 });
}

test('isolated presentation observer records the five-bird milestone and captured art failures',async({page})=>{
 await page.goto('/',{waitUntil:'domcontentloaded'});
 await page.setContent(`<!doctype html><html><body><button id="trainingModeBtn">Training</button>
 <div id="aiCaptured"><img class="captured-mini" data-card-id="m8-3" src="data:image/png;base64,invalid"></div>
 <div id="playerCaptured"></div><div class="cpu-chip active-turn">Computer</div>
 <div id="milestoneOverlay"><div id="milestoneTitle">5-BIRDIES!</div><div id="milestoneCards"><div data-card-id="m8-2"></div></div>
 <div id="milestoneBirds"><span>🐦</span><span>🐦</span><span>🐦</span><span>🐦</span><span>🐦</span></div></div></body></html>`);
 await page.addScriptTag({path:'dev-site/training-presentation-diagnostics.js'});
 await page.locator('#trainingModeBtn').click();
 await page.evaluate(()=>document.getElementById('milestoneOverlay').classList.add('show'));
 await expect.poll(()=>page.evaluate(()=>globalThis.GoStopDevTrainingPresentationDiagnostics.getRecentEvents().some(x=>x.type==='captured-art-error'&&x.cardId==='m8-3'))).toBe(true);
 await expect.poll(()=>page.evaluate(()=>globalThis.GoStopDevTrainingPresentationDiagnostics.getRecentEvents().some(x=>x.type==='milestone'&&x.birds===5&&x.activeSide==='computer'))).toBe(true);
});

for(const viewport of [{name:'PC',width:1440,height:900},{name:'Android',width:390,height:844}]){
 test('defer a ready Bomb when another family can be captured on '+viewport.name,async({page})=>{
  await page.setViewportSize(viewport);
  await setup(page,{otherCapture:true});
  await expect(page.locator('#trainingCoachText')).toContainText('Save the locked Bomb until no other capture is available');
  await expect(page.locator('#playerHand .matchable')).toHaveCount(1);
  await expect(page.locator('#playerHand [data-card-id="m3-4"]')).toHaveClass(/matchable/);
  await expect(page.locator('#floor [data-card-id="m3-3"]')).toHaveClass(/training-recommended/);
  await expect(page.locator('#floor [data-card-id="m5-4"]')).not.toHaveClass(/training-recommended/);
  await expect(page.locator('#playerHand .dev-training-bomb-group')).toHaveCount(0);
  await expect(page.locator('#playerHand .armed-bomb-card')).toHaveCount(3);
 });
}
