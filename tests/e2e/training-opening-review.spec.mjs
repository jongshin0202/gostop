import {test,expect} from '@playwright/test';
const cards=[
 ...[1,3,8,11,12].map(month=>({id:'m'+month+'-1',month,type:'bright',flags:[]})),
 ...[[1,'red'],[2,'red'],[3,'red'],[6,'blue'],[9,'blue'],[10,'blue'],[4,'grass'],[5,'grass'],[7,'grass']].map(([month,ribbonSet])=>({id:'m'+month+'-2',month,type:'ribbon',ribbonSet,flags:[]})),
 ...[2,4,8].map(month=>({id:'m'+month+'-3',month,type:'animal',flags:['godori']})),
 {id:'m2-4',month:2,type:'pi',flags:[]},
 ...[4,5,6,7,8].map(month=>({id:'m'+month+'-4',month,type:'pi',flags:[]}))
];
async function setup(page,{authorized=true,locale='en',scenario=null,liveAdvice=false,inference=null}={}){
 await page.goto('/training-learning/test-fixture.html',{waitUntil:'domcontentloaded'});
 await page.setContent(`<!DOCTYPE html><html lang="${locale}"><body>
 <button id="trainingModeBtn">Training</button><button id="playSoloBtn">Solo</button><button id="quitYesBtn">Quit</button>
 <div id="trainingCoachPanel"><b id="trainingCoachTitle">Opening Strategy</b>
 <p id="trainingCoachText">Best strategy: Singles. No Bright set has two cards within reach.</p></div>
 <main class="game-stage" style="display:block;width:100%">
 <section class="table" style="height:320px"><div id="floor"></div></section>
 <section class="hand" id="playerHand"></section>
 <div id="playerCaptured"></div><div id="aiCaptured"></div>
 </main></body></html>`);
 await page.evaluate(({cards,authorized,scenario,inference})=>{
  window.GoStopEngine={masterDeck:cards};
  window.__sent=[];
  window.GoStopTrainingFeedbackDev={getStatus:()=>({gameId:'dev-opening-test-game',authorized})};
  window.GoStopTrainingCloud={...(inference?{inference:async()=>inference}:{}),openingFeedback:async payload=>{
   window.__sent.push(payload);return {ok:true};
  }};
  const card=(id)=>'<button class="hand-card" data-card-id="'+id+'">'+id+'</button>';
  const deal=scenario||{hand:['m1-1','m4-4','m5-4','m6-4','m7-4'],floor:['m8-1']};
  document.getElementById('playerHand').innerHTML=deal.hand.map(card).join('');
  document.getElementById('floor').innerHTML=deal.floor.map(id=>'<div class="floor-card" data-card-id="'+id+'">'+id+'</div>').join('');
  if(deal.coachText)document.getElementById('trainingCoachText').textContent=deal.coachText;
 },{cards,authorized,scenario,inference});
 await page.addScriptTag({path:'dev-site/training-opening-evidence.js'});
 await page.addScriptTag({path:'dev-site/training-opening-review.js'});
 await page.addStyleTag({path:'dev-site/training-opening-review.css'});
 if(liveAdvice){
  for(const path of ['game-engine.js','dev-site/training-card-labels.js','dev-site/training-advice-logic.js',
   'dev-site/training-family-capture-priority.js','dev-site/training-recommendation-preserver.js'])
   await page.addScriptTag({path});
 }
 await page.locator('#trainingModeBtn').click();
 await page.evaluate(()=>{
  const layer=document.createElement('div');layer.className='training-opening-dismiss-layer';
  layer.addEventListener('click',()=>{window.__continued=(window.__continued||0)+1;layer.remove();});
  document.body.appendChild(layer);
 });
 if(authorized)await expect(page.locator('#devOpeningReview')).toBeVisible();
 else await expect(page.locator('#devOpeningReview')).toHaveCount(0);
}
test('opening confirmation asks if the expert agrees before exposing alternatives',async({page})=>{
 await setup(page);
 const review=page.locator('#devOpeningReview');
 await expect(review).toHaveAttribute('open','');
 await expect(review).toContainText('Do you agree with these opening strategies?');
 await expect(review).toContainText('Recommended opening strategies: Singles');
 await expect(review).not.toContainText('Recommended opening strategies: Brights');
 await expect(review.getByRole('button',{name:'Yes, I agree'})).toBeVisible();
 await expect(review.getByRole('button',{name:'No, change strategies'})).toBeVisible();
 await expect(review.locator('.dev-opening-review-options')).toBeHidden();
 await page.keyboard.press('Escape');
 await expect(review).toBeVisible(); // No silent dismissal / skipped feedback.
 await review.getByRole('button',{name:'Yes, I agree'}).click();
 await expect(review).toHaveCount(0);
 const received=await page.evaluate(()=>({sent:window.__sent,continued:window.__continued}));
 expect(received.sent).toHaveLength(1);
 expect(received.sent[0].choice).toBe('confirmed');
 expect(received.sent[0].selected).toEqual(received.sent[0].suggested);
 expect(received.continued).toBe(1);
});
test('choosing No reveals the seven scoring goals and saves expert corrections',async({page})=>{
 await setup(page);
 const review=page.locator('#devOpeningReview');
 await review.getByRole('button',{name:'No, change strategies'}).click();
 const options=review.locator('.dev-opening-review-options');
 await expect(options).toBeVisible();
 await expect(options.locator('input[type=checkbox]')).toHaveCount(7);
 await expect(options.locator('input[value="brights"]')).not.toBeChecked();
 await expect(options.locator('input[value="singles"]')).toBeChecked();
 await expect(options.locator('input[value="red-stripes"]')).not.toBeChecked();
 await options.locator('input[value="brights"]').check();
 await options.locator('input[value="blue-stripes"]').check();
 await options.locator('input[value="singles"]').uncheck();
 await review.getByRole('button',{name:'Submit my strategies'}).click();
 await expect(review).toHaveCount(0);
 const received=await page.evaluate(()=>({sent:window.__sent,continued:window.__continued}));
 expect(received.sent).toHaveLength(1);
 expect(received.sent[0].choice).toBe('confirmed');
 expect(received.sent[0].selected).toContain('brights');
 expect(received.sent[0].selected).toContain('blue-stripes');
 expect(received.sent[0].selected).not.toContain('singles');
 expect(received.sent[0].visible.hand).toHaveLength(5);
 expect(received.sent[0].evidence).toHaveLength(12);
 expect(received.continued).toBe(1);
});
test('phone opening dialog stays in the visible viewport and lets expert review options',async({page})=>{
 await page.setViewportSize({width:390,height:844});
 await setup(page);
 const review=page.locator('#devOpeningReview');
 const viewport=await review.evaluate(el=>{
  const rect=el.getBoundingClientRect();
  return {top:rect.top,bottom:rect.bottom,left:rect.left,right:rect.right,
   height:rect.height,viewportHeight:innerHeight,viewportWidth:innerWidth};
 });
 expect(viewport.top).toBeGreaterThanOrEqual(0);
 expect(viewport.bottom).toBeLessThanOrEqual(viewport.viewportHeight+1);
 expect(viewport.left).toBeGreaterThanOrEqual(0);
 expect(viewport.right).toBeLessThanOrEqual(viewport.viewportWidth+1);
 await review.getByRole('button',{name:'No, change strategies'}).click();
 await expect(review.locator('input[type=checkbox]')).toHaveCount(7);
 await review.getByRole('button',{name:'Back'}).click();
 await expect(review.locator('.dev-opening-review-options')).toBeHidden();
 await review.getByRole('button',{name:'Continue without saving'}).click();
 expect(await page.evaluate(()=>window.__sent.length)).toBe(0);
});
test('opening review does not cover the hand and leaves the board readable on Android-sized screens',async({page})=>{
 await page.setViewportSize({width:390,height:844});
 await setup(page);
 const bounds=()=>page.evaluate(()=>{
  const panel=document.getElementById('devOpeningReview');
  const hand=document.getElementById('playerHand');
  return {dialog:panel.getBoundingClientRect().toJSON(),hand:hand.getBoundingClientRect().toJSON(),
   backdrop:getComputedStyle(panel,'::backdrop').backgroundColor};
 });
 let result=await bounds();
 expect(result.dialog.bottom).toBeLessThanOrEqual(result.hand.top-5);
 expect(result.backdrop).toBe('rgba(0, 0, 0, 0.22)');
 await page.locator('#devOpeningReview').getByRole('button',{name:'No, change strategies'}).click();
 await expect(page.locator('#devOpeningReview input[type=checkbox]')).toHaveCount(7);
 result=await bounds();
 expect(result.dialog.bottom).toBeLessThanOrEqual(result.hand.top-5);
 await page.setViewportSize({width:390,height:670});
 result=await bounds();
 expect(result.dialog.bottom).toBeLessThanOrEqual(result.hand.top-5);
 await page.locator('#devOpeningReview').getByRole('button',{name:'Continue without saving'}).click();
 await expect(page.locator('#devOpeningReview')).toHaveCount(0);
});
test('Not sure is stored as uncertain, never as confirmed labels',async({page})=>{
 await setup(page);
 await page.getByRole('button',{name:'Not sure'}).click();
 await expect(page.locator('#devOpeningReview')).toHaveCount(0);
 const sent=await page.evaluate(()=>window.__sent);
 expect(sent).toHaveLength(1);
 expect(sent[0].choice).toBe('unsure');expect(sent[0].selected).toEqual([]);
});
test('inference-only account never receives the expert opening gate or sends feedback',async({page})=>{
 await setup(page,{authorized:false});
 await expect(page.locator('#devOpeningReview')).toHaveCount(0);
 // This layer belongs to the frozen game. Without an expert modal we
 // activate its existing click handler directly rather than fighting layout.
 await page.evaluate(()=>document.querySelector('.training-opening-dismiss-layer').click());
 expect(await page.evaluate(()=>window.__continued)).toBe(1);
 expect(await page.evaluate(()=>window.__sent.length)).toBe(0);
});
test('opening review and strategy feedback stay absent from ordinary Solo',async({page})=>{
 await setup(page);
 // The modal deliberately blocks the underlying game until an explicit answer.
 await page.getByRole('button',{name:'Continue without saving'}).click();
 await page.locator('#playSoloBtn').click();
 await expect(page.locator('#devOpeningReview')).toHaveCount(0);
 await page.evaluate(()=>{
  const layer=document.createElement('div');layer.className='training-opening-dismiss-layer';
  document.body.appendChild(layer);
 });
 await page.waitForTimeout(60);
 await expect(page.locator('#devOpeningReview')).toHaveCount(0);
});
test('Korean opening guidance and strategy labels are localized without changing card views',async({page})=>{
 await setup(page,{locale:'ko'});
 await expect(page.locator('#devOpeningReview')).toContainText('시작 전략 검토');
 await expect(page.locator('#devOpeningReview')).toContainText('추천된 시작 전략에 동의하십니까?');
 await page.getByRole('button',{name:'아니요, 전략 수정'}).click();
 await expect(page.locator('#devOpeningReview')).toContainText('광');
 await expect(page.locator('#devOpeningReview')).toContainText('홍단');
 await expect(page.locator('#playerHand .hand-card')).toHaveCount(5);
});

test('one Bright in hand plus one reachable Bright on table is never reported as two in hand',async({page})=>{
 await setup(page);
 // This reproduces the expert screenshot: the native opening strategy
 // aggregates hand + reachable floor cards into two potential Brights.
 await page.locator('#devOpeningReview').getByRole('button',{name:'Continue without saving'}).click();
 await page.evaluate(()=>{
  const eighth=document.createElement('button');
  eighth.className='hand-card';eighth.dataset.cardId='m8-4';
  document.getElementById('playerHand').append(eighth);
  document.getElementById('trainingCoachText').textContent=
   'Best strategy: Brights. Brights: 2 Brights are in hand, captured, or directly reachable; 1 can be acted on now. Tap or click anywhere when you are ready to continue.';
 });
 // Reset the review only through its ordinary Training entry point.
 await page.locator('#playSoloBtn').click();
 await page.locator('#trainingModeBtn').click();
 await page.evaluate(()=>{
  const layer=document.createElement('div');
  layer.className='training-opening-dismiss-layer';
  document.body.appendChild(layer);
 });
 await expect(page.locator('#devOpeningReview')).toBeVisible();
 await expect(page.locator('#devOpeningReview .dev-opening-review-recommendation')).toContainText('Brights');
 await expect(page.locator('#devOpeningReview .dev-opening-review-location-counts'))
  .toContainText('Brights: 1 in hand, 0 captured, 1 reachable on the table.');
 await expect(page.locator('#trainingCoachText'))
  .toContainText('Brights: 1 in hand, 0 captured, 1 reachable on the table.');
 await expect(page.locator('#trainingCoachText'))
  .not.toContainText('2 Brights are in hand, captured, or directly reachable');
 await page.locator('#devOpeningReview').getByRole('button',{name:'No, change strategies'}).click();
 await expect(page.locator('#devOpeningReview input[value="brights"]')).toBeChecked();
 await expect(page.locator('#devOpeningReview .dev-opening-review-evidence').first())
  .toContainText('1 in hand');
});

test('two actual birdies on table capturable from matching hand cards are recommended without claiming birds held',async({page})=>{
 await setup(page,{scenario:{
  hand:['m2-2','m4-2'],floor:['m2-3','m4-3'],
  coachText:'Best strategy: 5-BIRDIES. 2 birdie pictures are in hand.'
 }});
 const review=page.locator('#devOpeningReview');
 await expect(review.locator('.dev-opening-review-recommendation')).toContainText('5-BIRDIES');
 await expect(review.locator('.dev-opening-review-location-counts'))
   .toContainText('5-BIRDIES: 0 in hand, 0 captured, 2 reachable on the table.');
 await expect(review.locator('.dev-opening-review-location-counts'))
   .not.toContainText('Both birdie pictures are on the table');
 await expect(page.locator('#trainingCoachText')).not.toContainText('2 birdie pictures are in hand');
 await review.getByRole('button',{name:'No, change strategies'}).click();
 await expect(review.locator('input[value="godori"]')).toBeChecked();
 await expect(review.locator('.dev-opening-review-evidence').nth(1)).toContainText('0 in hand');
});
test('two birdie pictures in hand qualify and coach aligns with expert recommendation',async({page})=>{
 await setup(page,{scenario:{
  hand:['m2-3','m4-3'],floor:[],
  coachText:'Best strategy: Singles. No 5-BIRDIES route is immediately playable.'
 }});
 const review=page.locator('#devOpeningReview');
 await expect(review.locator('.dev-opening-review-recommendation')).toContainText('5-BIRDIES');
 await expect(review.locator('.dev-opening-review-location-counts'))
  .toContainText('5-BIRDIES: 2 in hand, 0 captured, 0 reachable on the table.');
 await expect(page.locator('#trainingCoachText')).toContainText('Best strategy: 5-BIRDIES.');
 await expect(page.locator('#trainingCoachText')).not.toContainText('Best strategy: Singles');
 await review.getByRole('button',{name:'Yes, I agree'}).click();
 const sent=await page.evaluate(()=>window.__sent[0]);
 expect(sent.suggested).toContain('godori');
});
test('two related-family nonbird cards without reachable birdies do not invent 5-BIRDIES',async({page})=>{
 await setup(page,{scenario:{
  hand:['m2-2','m4-2'],floor:[],
  coachText:'Best strategy: Singles. No birdie picture is currently available.'
 }});
 const review=page.locator('#devOpeningReview');
 await expect(review.locator('.dev-opening-review-recommendation')).toContainText('Singles');
 await expect(review.locator('.dev-opening-review-recommendation')).not.toContainText('5-BIRDIES');
});


for(const viewport of [{name:'PC',width:1440,height:900},{name:'Android portrait',width:390,height:844}]){
 test('repeated cards from two birdie families never create a false opening recommendation ('+viewport.name+')',async({page})=>{
  await page.setViewportSize(viewport);
  await setup(page,{scenario:{
   hand:['m2-2','m2-3','m2-4','m4-2'],floor:[],
   coachText:'Best strategy: 5-BIRDIES. Three related family cards make it viable.'
  }});
  const review=page.locator('#devOpeningReview');
  await expect(review.locator('.dev-opening-review-recommendation')).toContainText('Singles');
  await expect(review.locator('.dev-opening-review-recommendation')).not.toContainText('5-BIRDIES');
  await expect(page.locator('#trainingCoachText')).toContainText('Best strategy: Singles.');
  await expect(page.locator('#trainingCoachText')).not.toContainText('Three related family cards');
  await review.getByRole('button',{name:'No, change strategies'}).click();
  const birdieOption=review.locator('label.dev-opening-review-option:has(input[value="godori"])');
  await expect(birdieOption).toContainText('2 of 3 birdie families represented in your hand');
  await expect(birdieOption).toContainText('1 actual Bird Pictures');
  await review.getByRole('button',{name:'Back'}).click();
  await review.getByRole('button',{name:'Yes, I agree'}).click();
  const sent=await page.evaluate(()=>globalThis.__sent);
  expect(sent[0]?.suggested).not.toContain('godori');
 });
}

for(const viewport of [
 {name:'PC',width:1440,height:900},
 {name:'Android S22/A17-size',width:390,height:844}
]){
 test('Shake/Bomb is never a selectable opening goal in seven locales on '+viewport.name,async({page})=>{
  await page.setViewportSize(viewport);
  for(const lang of ['en','ko','es','fr','de','ja','zh']){
   await setup(page,{locale:lang,scenario:{
    // Three held Vine-family cards can trigger an actual Shake/Bomb action,
    // but this must NEVER create a selectable opening scoring goal.
    hand:['m4-2','m4-3','m4-4','m5-4'],floor:['m8-1'],
    coachText:'Best strategy: Singles.'
   }});
   const dialog=page.locator('#devOpeningReview');
   await expect(dialog).toBeVisible();
   await expect(dialog.locator('.dev-opening-review-recommendation'))
    .not.toContainText(/Shake|Bomb|흔들기|폭탄|振り|爆弾|摇牌|炸弹/);
   // All locales share the same seven legal strategy IDs and keep the
   // hidden model's existing 8-label/12-evidence schema unchanged.
   await dialog.locator('.dev-opening-review-actions button').nth(1).click();
   const checks=dialog.locator('.dev-opening-review-options input[type=checkbox]');
   await expect(checks).toHaveCount(7);
   const values=await checks.evaluateAll(nodes=>nodes.map(n=>n.value));
   expect(values).toEqual([
    'brights','godori','red-stripes','blue-stripes','plain-stripes','singles','pictures'
   ]);
   expect(values).not.toContain('shake-bomb');
   await dialog.locator('.dev-opening-review-actions button').last().click();
   await expect(dialog).toHaveCount(0);
   expect(await page.evaluate(()=>globalThis.__sent.length)).toBe(0);
  }
 });
}
test('confirmed opening feedback never saves a Shake/Bomb goal or changes evidence shape',async({page})=>{
 await setup(page,{scenario:{
  hand:['m4-2','m4-3','m4-4','m5-4'],floor:['m8-1'],
  coachText:'Best strategy: Singles.'
 }});
 const dialog=page.locator('#devOpeningReview');
 await dialog.getByRole('button',{name:'No, change strategies'}).click();
 const checks=dialog.locator('.dev-opening-review-options input[type=checkbox]');
 await expect(checks).toHaveCount(7);
 await dialog.locator('input[value="brights"]').check();
 await dialog.getByRole('button',{name:'Submit my strategies'}).click();
 const submissions=await page.evaluate(()=>globalThis.__sent);
 expect(submissions).toHaveLength(1);
 expect(submissions[0].suggested).not.toContain('shake-bomb');
 expect(submissions[0].selected).not.toContain('shake-bomb');
 expect(submissions[0].selected).toContain('brights');
 expect(submissions[0].evidence).toHaveLength(12);
});

test('confirmed Red Stripes override Bush and an unrelated single on consecutive turns',async({page})=>{
 await setup(page,{liveAdvice:true});
 const review=page.locator('#devOpeningReview');
 await review.getByRole('button',{name:'No, change strategies'}).click();
 await review.locator('input[value="singles"]').uncheck();
 await review.locator('input[value="red-stripes"]').check();
 await review.getByRole('button',{name:'Submit my strategies'}).click();
 await expect(review).toHaveCount(0);
 const render=async({hand,floor,captured,originalHand,originalFloor})=>{
  await page.evaluate(({hand,floor,captured,originalHand,originalFloor})=>{
   document.getElementById('playerHand').innerHTML=hand.map(id=>
    '<button class="hand-card '+(id===originalHand?'matchable':'')+'" data-card-id="'+id+'">'+id+'</button>').join('');
   document.getElementById('floor').innerHTML=floor.map(id=>
    '<div class="floor-card '+(id===originalFloor?'training-recommended':'')+'" data-card-id="'+id+'">'+id+'</div>').join('');
   document.getElementById('playerCaptured').innerHTML=captured.map(id=>
    '<span class="captured-mini" data-card-id="'+id+'"></span>').join('');
   document.getElementById('trainingCoachTitle').textContent='Recommended Move';
   document.getElementById('trainingCoachText').textContent='Original move.';
   document.getElementById('trainingCoachPanel').hidden=false;
  },{hand,floor,captured,originalHand,originalFloor});
 };
 await render({hand:['m2-3','m7-3','m7-4'],floor:['m2-2','m7-1'],captured:[],
  originalHand:'m7-3',originalFloor:'m7-1'});
 await expect(page.locator('#playerHand [data-card-id="m2-3"]')).toHaveClass(/matchable/);
 await expect(page.locator('#floor [data-card-id="m2-2"]')).toHaveClass(/training-recommended/);
 await expect(page.locator('#trainingCoachText')).toHaveText(
  'Play Plum Single onto Plum Red Stripe. It’s part of your opening strategy, and the computer could take it first.');
 await page.evaluate(()=>{document.getElementById('playerHand').replaceChildren();});
 await expect.poll(()=>page.evaluate(()=>GoStopTrainingRecommendationDev.getStatus().locked)).toBe(false);
 await render({hand:['m3-4','m7-3'],floor:['m3-2','m7-1'],captured:['m2-2','m2-3'],
  originalHand:'m7-3',originalFloor:'m7-1'});
 await expect(page.locator('#playerHand [data-card-id="m3-4"]')).toHaveClass(/matchable/);
 await expect(page.locator('#floor [data-card-id="m3-2"]')).toHaveClass(/training-recommended/);
 await expect(page.locator('#trainingCoachText')).toContainText('Cherry Red Stripe');
 await page.locator('#quitYesBtn').click();
 expect(await page.evaluate(()=>GoStopDevOpeningReview.getRoundGoals())).toEqual([]);
});

for(const authorized of [true,false])test('activated opening ranking is identical for expert and inference-only account '+authorized,async({page})=>{
 const weights=Array.from({length:8},()=>Array(12).fill(0));
 weights[2][0]=4;weights[3][0]=-4;
 await setup(page,{authorized,inference:{ok:true,developmentModelVersion:8,
  activeOpeningModel:{version:8,examples:86,weights}},
  scenario:{hand:['m1-2','m2-2','m6-2','m9-2'],floor:[],
   coachText:'Best strategies: Blue Stripes, Red Stripes.'}});
 await expect.poll(()=>page.evaluate(()=>GoStopDevOpeningReview.getStatus().modelVersion)).toBe(8);
 await expect(page.locator('#trainingCoachText')).toContainText('Best strategies: Red Stripes, Blue Stripes.');
 expect(await page.evaluate(()=>GoStopDevOpeningReview.getRoundGoals())).toEqual(['red-stripes','blue-stripes']);
 if(authorized){
  await page.locator('#devOpeningReview').getByRole('button',{name:'Yes, I agree'}).click();
  expect(await page.evaluate(()=>window.__sent[0].suggested)).toEqual(['red-stripes','blue-stripes']);
 }else{
  await expect(page.locator('#devOpeningReview')).toHaveCount(0);
  expect(await page.evaluate(()=>window.__sent)).toEqual([]);
 }
});
