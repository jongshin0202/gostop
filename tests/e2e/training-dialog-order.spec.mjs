import {test,expect} from '@playwright/test';

async function mount(page,{training=true}={}){
 await page.goto('/',{waitUntil:'domcontentloaded'});
 await page.setContent(`<!doctype html><html lang="en"><head></head><body>
  <button id="trainingModeBtn">Training</button><button id="playSoloBtn">Free Solo</button>
  <div id="soloStartOverlay" hidden>Main menu</div>
  <dialog id="quitConfirmDialog">
   <h2>Quit game?</h2><button id="quitNoBtn">No</button><button id="quitYesBtn">Yes</button>
  </dialog>
  <dialog id="resultDialog"><section class="result-card">Terminal score<button id="resultQuitBtn">Quit Game</button><button id="playAgainBtn">Play Again?</button></section></dialog>
 </body></html>`);
 await page.evaluate(()=>{
  let quitFromResult=false;
  document.getElementById('resultQuitBtn').addEventListener('click',()=>{
   quitFromResult=true;document.getElementById('resultDialog').close();document.getElementById('quitConfirmDialog').showModal();
  });
  document.getElementById('quitYesBtn').addEventListener('click',()=>{
   document.getElementById('quitConfirmDialog').close();
   document.getElementById('soloStartOverlay').hidden=false;
  });
  document.getElementById('quitNoBtn').addEventListener('click',()=>{
   document.getElementById('quitConfirmDialog').close();
   if(quitFromResult){quitFromResult=false;document.getElementById('resultDialog').showModal();}
  });
 });
 await page.addScriptTag({path:'dev-site/training-dialog-order.js'});
 if(training)await page.locator('#trainingModeBtn').click();
}
const overlap=page=>page.evaluate(()=>{
 document.getElementById('quitConfirmDialog').showModal();
 document.getElementById('resultDialog').showModal();
});

for(const viewport of [{name:'PC',width:1440,height:900},{name:'Android',width:393,height:852}]){
 test('Training Quit remains clickable above an overlapping terminal result on '+viewport.name,async({page})=>{
  await page.setViewportSize(viewport);
  await mount(page);
  await overlap(page);
  await expect(page.locator('#quitConfirmDialog')).toHaveJSProperty('open',true);
  await expect(page.locator('#resultDialog')).toHaveJSProperty('open',false);
  await expect.poll(()=>page.evaluate(()=>
   globalThis.GoStopDevTrainingDialogOrder.getStatus().deferred)).toBe(true);
  await page.locator('#quitNoBtn').click();
  await expect(page.locator('#quitConfirmDialog')).toHaveJSProperty('open',false);
  await expect(page.locator('#resultDialog')).toHaveJSProperty('open',true);
  await expect(page.locator('#soloStartOverlay')).toBeHidden();
  await expect.poll(()=>page.evaluate(()=>
   globalThis.GoStopDevTrainingDialogOrder.getStatus().deferred)).toBe(false);
 });
 test('Training Quit YES discards the deferred result and goes to menu on '+viewport.name,async({page})=>{
  await page.setViewportSize(viewport);
  await mount(page);
  await overlap(page);
  await expect(page.locator('#resultDialog')).toHaveJSProperty('open',false);
  await page.locator('#quitYesBtn').click();
  await expect(page.locator('#quitConfirmDialog')).toHaveJSProperty('open',false);
  await expect(page.locator('#soloStartOverlay')).toBeVisible();
  await expect(page.locator('#resultDialog')).toHaveJSProperty('open',false);
 });
}
test('No overlapping dialog: normal Training result remains visible',async({page})=>{
 await mount(page);
 await page.evaluate(()=>document.getElementById('resultDialog').showModal());
 await expect(page.locator('#resultDialog')).toHaveJSProperty('open',true);
});
test('No Training: never modify the native dialog ordering',async({page})=>{
 await mount(page,{training:false});
 await overlap(page);
 await expect(page.locator('#resultDialog')).toHaveJSProperty('open',true);
 await expect(page.locator('#quitConfirmDialog')).toHaveJSProperty('open',true);
 await expect.poll(()=>page.evaluate(()=>globalThis.GoStopDevTrainingDialogOrder.getStatus().active)).toBe(false);
});
test('Training Quit ESC restores a deferred terminal result',async({page})=>{
 await mount(page);
 await overlap(page);
 await expect(page.locator('#resultDialog')).toHaveJSProperty('open',false);
 await page.evaluate(()=>document.getElementById('quitConfirmDialog').close());
 await expect(page.locator('#resultDialog')).toHaveJSProperty('open',true);
});

test('cancelled result Quit keeps Training active; confirmed Quit exits',async({page})=>{
 await mount(page);
 await page.evaluate(()=>document.getElementById('resultDialog').showModal());
 await page.locator('#resultQuitBtn').click();
 await expect.poll(()=>page.evaluate(()=>GoStopDevTrainingDialogOrder.getStatus().active)).toBe(true);
 await page.locator('#quitNoBtn').click();
 await expect(page.locator('#resultDialog')).toHaveJSProperty('open',true);
 await page.locator('#resultQuitBtn').click();await page.locator('#quitYesBtn').click();
 await expect.poll(()=>page.evaluate(()=>GoStopDevTrainingDialogOrder.getStatus().active)).toBe(false);
});
