import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const source=name=>readFileSync(new URL('../'+name,import.meta.url),'utf8');
const engine=source('game-engine.js'),helper=source('dev-site/training-opening-evidence.js'),
 dev=source('dev-site/training-opening-review.js'),release=source('release-site/training-opening-inference.js');
const copy=x=>JSON.parse(JSON.stringify(x));
const model={ok:true,developmentModelVersion:8,activeOpeningModel:{version:8,examples:86,weights:Array.from({length:8},(_,i)=>Array(12).fill(i%2?.25:-.25))}};
function harness(script,host,language,{hand,floor,coachText=''},response=model){
 let click,observer,layer={},calls=0;
 const coach={textContent:coachText},timers=[];
 const doc={body:{},documentElement:{lang:language},getElementById:id=>id==='trainingCoachText'?coach:null,
  querySelector:s=>s==='main.game-stage'?{}:s==='.training-opening-dismiss-layer'?layer:null,
  querySelectorAll:s=>(s.startsWith('#playerHand')?hand:s.startsWith('#floor')?floor:[]).map(cardId=>({dataset:{cardId}})),
  addEventListener(type,fn){if(type==='click')click=fn},
  createElement(){throw Error('Inference-only must not create expert modal');}};
 const ctx=vm.createContext({document:doc,location:{hostname:host},GoStopTrainingCloud:Object.freeze({inference:async()=>{calls++;return response}}),
  MutationObserver:class{constructor(fn){observer=fn}observe(){}},setTimeout:(fn,ms)=>{timers.push({fn,ms})}});
 vm.runInContext(engine,ctx);vm.runInContext(helper,ctx);vm.runInContext(script,ctx);
 function tap(id){click({target:{closest:selector=>selector.split(',').includes(id)?{}:null}})}
 async function flush(){for(let n=0;n<12;n++){await Promise.resolve();for(const t of timers.splice(0).filter(x=>x.ms<1000))t.fn()}}
 return {ctx,coach,tap,flush,get calls(){return calls},endOpening(){layer=null;observer()},newOpening(){layer={};observer()}};
}
const hands=[
 {hand:['m1-1','m3-1','m8-3','m2-2','m4-2'],floor:['m8-1','m2-1','m4-1'],coachText:'Best strategies: Brights, 5-BIRDIES.'},
 {hand:['m1-2','m2-2','m3-3','m6-2','m7-3'],floor:['m3-2','m6-1'],coachText:'Best strategy: Red Stripes.'},
 {hand:['m8-3','m8-4','m4-2','m6-3'],floor:['m8-1','m6-1'],coachText:'Best strategy: 5-BIRDIES.'}
];
test('release opening coach matches existing inference-only development path in seven languages',async()=>{
 let observedModel=false;
 for(const lang of ['en','ko','es','fr','de','ja','zh'])for(const hand of hands){
  const d=harness(dev,'gostop-dev.vercel.app',lang,hand),r=harness(release,'gostoplive.com',lang,hand);
  for(const h of [d,r]){h.tap('#trainingModeBtn');await h.flush()}
  assert.equal(r.coach.textContent,d.coach.textContent,lang);
  assert.deepEqual(copy(r.ctx.GoStopDevOpeningReview.getStatus()),copy(d.ctx.GoStopDevOpeningReview.getStatus()));
  assert.deepEqual(copy(r.ctx.GoStopDevOpeningReview.getRoundGoals()),copy(d.ctx.GoStopDevOpeningReview.getRoundGoals()));
  if(r.ctx.GoStopDevOpeningReview.getStatus().modelVersion===8)observedModel=true;
  assert.equal(r.calls,1);
  assert.equal(r.ctx.GoStopDevOpeningReview.getStatus().visible,false);
 }
 assert.equal(observedModel,true,'model should be applied to an eligible opening');
});
test('release opening has no expert interface, isolates hosts, clears state on exit and reloads on replay',async()=>{
 assert.doesNotMatch(release,/GoStopTrainingFeedbackDev|openingFeedback|createElement|\/api\/training\//);
 const blocked=harness(release,'untrusted.example','en',hands[0]);assert.equal(blocked.ctx.GoStopDevOpeningReview,undefined);
 const r=harness(release,'www.gostoplive.com','en',hands[1]);
 r.tap('#trainingModeBtn');await r.flush();assert.equal(r.calls,1);
 r.endOpening();await r.flush();assert.ok(r.ctx.GoStopDevOpeningReview.getRoundGoals().length);
 r.newOpening();r.tap('#playAgainBtn');await r.flush();assert.equal(r.calls,2);
 r.tap('#quitYesBtn');await r.flush();assert.deepEqual(copy(r.ctx.GoStopDevOpeningReview.getRoundGoals()),[]);
 assert.equal(r.ctx.GoStopDevOpeningReview.getStatus().active,false);
});
