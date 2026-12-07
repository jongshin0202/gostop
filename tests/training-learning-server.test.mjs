import test from 'node:test';
import assert from 'node:assert/strict';
import worker,{TrainingLearningStore} from '../training-learning/worker.mjs';
const ORIGIN='https://gostop-dev.vercel.app';
const AUTH='Bearer development-account-demo-token';
const card=(id,month,type,flags=[])=>({id,month,type,flags});
const moves=[
 {card:card('m6-3',6,'pi'),target:card('m6-2',6,'ribbon'),moveId:'m6-3|m6-2'},
 {card:card('m6-4',6,'pi',['doublePi']),target:card('m6-2',6,'ribbon'),moveId:'m6-4|m6-2'}
];
const feedback=(gameId='dev-training-1')=>({
 gameId,feedbackId:'feedback-12345',choice:'mine',
 recommended:{hand:'m6-3',target:'m6-2'},
 played:{hand:'m6-4',target:'m6-2'},legalMoves:moves
});
function fixture(){
 const store=new Map();
 const storage={
  get:async k=>structuredClone(store.get(k)),
  put:async(k,v)=>{store.set(k,structuredClone(v));},
  delete:async k=>store.delete(k)
 };
 const durable=new TrainingLearningStore({storage},{});
 const sharedStore=new Map();
 const sharedStorage={
  get:async k=>structuredClone(sharedStore.get(k)),
  put:async(k,v)=>{sharedStore.set(k,structuredClone(v));},
  delete:async k=>sharedStore.delete(k)
 };
 const sharedDurable=new TrainingLearningStore({storage:sharedStorage},{});
 let email='jwshin1@gmail.com';
 const env={DEV_AUTH_URL:'https://gostop-authority-dev.jwshin1.workers.dev/api/me',
   DEV_AUTH:{fetch:async()=>new Response(JSON.stringify({ok:true,account:{id:'dev-account-id-123',email}}),{status:200,headers:{'content-type':'application/json'}})},
   TRAINING_DATA:{idFromName:name=>name,get:id=>({fetch:request=>
    id==='gostop-development-activated-training-inference-v1'?
     sharedDurable.fetch(request):durable.fetch(request)})}
 };
 const request=(path,{method='GET',body,origin=ORIGIN,authorization=AUTH}={})=>{
  const headers={origin,authorization};
  if(body)headers['content-type']='application/json';
  return worker.fetch(new Request('https://learning.dev'+path,{method,headers,...(body?{body:JSON.stringify(body)}:{})}),env);
 };
 return {store,sharedStore,request,setEmail:v=>{email=v;},restore:()=>{}};
}
test('learning Worker rejects production origins and unauthenticated requests',async()=>{
 const t=fixture();try{
  assert.equal((await t.request('/api/training/state',{origin:'https://gostoplive.com'})).status,403);
  const denied=await t.request('/api/training/state',{authorization:''});
  assert.equal(denied.status,401);
  assert.equal(denied.headers.get('x-gostop-training-cadence'),'10-5');
  t.setEmail('other@example.com');
  assert.equal((await t.request('/api/training/state')).status,403);
 }finally{t.restore();}
});
test('GoStopper alone trains while every other authenticated development account reads only activated inference',async()=>{
 const t=fixture();try{
  const cardWeights=Array(16).fill(0);cardWeights[11]=0.75;
  const draftWeights=Array(16).fill(0);draftWeights[11]=-0.75;
  t.store.set('summary',{developmentModelVersion:5,feedbackCount:44,completedGames:75,
   lastDevelopmentModelExamples:5});
  t.store.set('activeCardModel',{examples:5,weights:cardWeights,
   games:['private-expert-game-id']});
  t.store.set('model',{examples:8,weights:draftWeights,
   games:['private-draft-game-id']});
  // The expert's authenticated state read seeds the private shared snapshot.
  const expert=await(await t.request('/api/training/state')).json();
  assert.equal(expert.model.examples,8);
  assert.equal(t.sharedStore.get('sharedInference')?.developmentModelVersion,5);
  t.setEmail('ordinary-player@example.com');
  assert.equal((await t.request('/api/training/state')).status,403);
  assert.equal((await t.request('/api/training/release-snapshot')).status,403);
  assert.equal((await t.request('/api/training/history')).status,403);
  assert.equal((await t.request('/api/training/complete',{method:'POST',
   body:{gameId:'ordinary-player-game'}})).status,403);
  assert.equal((await t.request('/api/training/finalize',{method:'POST',
   body:{gameId:'ordinary-player-game',reviewVersion:'a',keptFeedbackIds:[]}})).status,403);
  assert.equal((await t.request('/api/training/feedback',{method:'POST',
   body:feedback('ordinary-player-game')})).status,403);
  const inference=await(await t.request('/api/training/inference')).json();
  assert.equal(inference.ok,true);
  assert.equal(inference.developmentModelVersion,5);
  assert.deepEqual(inference.activeCardModel,{version:5,examples:5,weights:cardWeights});
  for(const privateField of ['model','history','games','feedbackCount',
   'completedGames','accountId','email','lastDevelopmentModelExamples'])
   assert.equal(Object.hasOwn(inference,privateField),false,privateField+' must not leak');
  assert.equal(JSON.stringify(inference).includes('private-expert-game-id'),false);
  assert.equal(JSON.stringify(inference).includes('private-draft-game-id'),false);
  assert.equal(t.store.get('model').examples,8);
  // A subsequent authorized activation is immediately available to learners
  // without allowing them to train or retrieve the expert's draft state.
  t.setEmail('jwshin1@gmail.com');
  const nextWeights=[...cardWeights];nextWeights[11]=0.99;
  t.store.set('activeCardModel',{examples:6,weights:nextWeights});
  t.store.set('summary',{developmentModelVersion:6,feedbackCount:45,
   lastDevelopmentModelExamples:6});
  assert.equal((await t.request('/api/training/inference')).status,200);
  t.setEmail('ordinary-player@example.com');
  const next=await(await t.request('/api/training/inference')).json();
  assert.equal(next.developmentModelVersion,6);
  assert.deepEqual(next.activeCardModel.weights,nextWeights);
 }finally{t.restore();}
});
test('no one receives draft or inactive weights from the shared inference API',async()=>{
 const t=fixture();try{
  t.setEmail('other@example.com');
  const empty=await(await t.request('/api/training/inference')).json();
  assert.equal(empty.activeCardModel,null);
  assert.equal(empty.developmentModelVersion,null);
  t.setEmail('jwshin1@gmail.com');
  t.store.set('model',{examples:4,weights:Array(16).fill(0.3)});
  await t.request('/api/training/state');
  t.setEmail('other@example.com');
  const unchanged=await(await t.request('/api/training/inference')).json();
  assert.equal(unchanged.activeCardModel,null);
 }finally{t.restore();}
});
test('learning server publishes only versioned activated weights, never draft weights',async()=>{
 const t=fixture();try{
  const initial=await(await t.request('/api/training/state')).json();
  assert.equal(initial.activeCardModel,null);
  const draftWeights=Array(16).fill(0);draftWeights[2]=5;
  const activeWeights=Array(16).fill(0);activeWeights[11]=2;
  t.store.set('model',{weights:draftWeights,examples:22,games:[]});
  t.store.set('activeCardModel',{weights:activeWeights,examples:8,games:[]});
  // Until the server acknowledges the active version, no inference is allowed.
  const before=await(await t.request('/api/training/state')).json();
  assert.equal(before.activeCardModel,null);
  t.store.set('summary',{developmentModelVersion:7,lastDevelopmentModelExamples:8});
  const ready=await(await t.request('/api/training/state')).json();
  assert.deepEqual(ready.activeCardModel,{version:7,examples:8,weights:activeWeights});
  assert.equal(ready.model.examples,22);
  assert.notDeepEqual(ready.activeCardModel.weights,ready.model.weights);
  const broken=Array(16).fill(0);broken[5]=Infinity;
  t.store.set('activeCardModel',{weights:broken,examples:8});
  const failClosed=await(await t.request('/api/training/state')).json();
  assert.equal(failClosed.activeCardModel,null);
 }finally{t.restore();}
});
test('review returns readable card descriptors even for legacy opaque move identifiers',async()=>{
 const t=fixture();try{
  const entry={gameId:'legacy-review-card-label',feedbackId:'opaque-feedback-1',
   choice:'mine',reviewRequired:true,
   recommended:{hand:'M2-10',target:'m2-2'},
   played:{hand:'m2-4',target:'m2-2'},
   legalMoves:[
    {card:{id:'M2-10',month:2,type:'animal',flags:['godori']},
     target:{id:'m2-2',month:2,type:'ribbon',ribbonSet:'red'}},
    {card:{id:'m2-4',month:2,type:'pi',flags:[]},
     target:{id:'m2-2',month:2,type:'ribbon',ribbonSet:'red'}}
   ]};
  assert.equal((await t.request('/api/training/feedback',{method:'POST',body:entry})).status,200);
  const review=await(await t.request('/api/training/review?gameId='+entry.gameId)).json();
  assert.equal(review.items.length,1);
  assert.equal(review.items[0].recommendedId,'M2-10|m2-2');
  assert.deepEqual(review.items[0].recommendedMove.card,
   {id:'M2-10',month:2,type:'animal',flags:['godori']});
  assert.equal(review.items[0].recommendedMove.target.ribbonSet,'red');
  assert.equal(review.items[0].playedMove.card.type,'pi');
  assert.equal(review.items[0].legalMoves,undefined,'do not expose every candidate to the review UI');
  const done=await(await t.request('/api/training/finalize',{method:'POST',
   body:{gameId:entry.gameId,reviewVersion:review.reviewVersion,
    keptFeedbackIds:review.items.map(x=>x.id),hadDisagreement:true}})).json();
  assert.equal(done.ok,true);assert.equal(done.trained,1);
 }finally{t.restore();}
});
test('expert confirmed feedback persists across sessions and trains only at completion',async()=>{
 const t=fixture();try{
  const initial=await(await t.request('/api/training/state')).json();
  assert.equal(initial.model.examples,0);
  const saved=await t.request('/api/training/feedback',{method:'POST',body:feedback()});
  assert.equal(saved.status,200,await saved.text());
  const acrossDevice=await(await t.request('/api/training/state')).json();
  assert.equal(acrossDevice.feedbackCount,1);
  assert.equal(acrossDevice.confirmedCount,1);
  assert.equal(acrossDevice.model.examples,0);
  const done=await(await t.request('/api/training/complete',{method:'POST',body:{gameId:'dev-training-1'}})).json();
  assert.equal(done.trained,1);
  const model=await(await t.request('/api/training/state')).json();
  assert.equal(model.model.examples,1);
  const history=await(await t.request('/api/training/history')).json();
  assert.equal(history.feedback.length,1);
  assert.equal(history.feedback[0].choice,'mine');
  assert.equal((await(await t.request('/api/training/complete',{method:'POST',body:{gameId:'dev-training-1'}})).json()).duplicate,true);
  assert.equal((await(await t.request('/api/training/feedback',{method:'POST',body:feedback()})).json()).duplicate,true);
 }finally{t.restore();}
});
test('uncertain feedback is stored remotely but never trains model',async()=>{
 const t=fixture();try{
  const entry=feedback('dev-training-2');entry.choice='unsure';
  const saved=await t.request('/api/training/feedback',{method:'POST',body:entry});
  assert.equal(saved.status,200);
  const done=await(await t.request('/api/training/complete',{method:'POST',body:{gameId:entry.gameId}})).json();
  assert.equal(done.trained,0);
  assert.equal((await(await t.request('/api/training/state')).json()).model.examples,0);
 }finally{t.restore();}
});
test('server refuses invented move labels and other invalid positions',async()=>{
 const t=fixture();try{
  let entry=feedback('dev-training-3');
  entry.played={hand:'fake',target:'fake'};
  assert.equal((await t.request('/api/training/feedback',{method:'POST',body:entry})).status,400);
  entry=feedback('dev-training-4');entry.legalMoves=[...entry.legalMoves,moves[0]];
  assert.equal((await t.request('/api/training/feedback',{method:'POST',body:entry})).status,400);
 }finally{t.restore();}
});
test('preflight permits development origin without allowing other origins',async()=>{
 const t=fixture();try{
  const response=await worker.fetch(new Request('https://learning.dev/api/training/state',{method:'OPTIONS',headers:{
   origin:ORIGIN,'access-control-request-method':'POST','access-control-request-headers':'authorization,content-type'
  }}),{});
  assert.equal(response.status,204);
  assert.equal(response.headers.get('access-control-allow-origin'),ORIGIN);
 }finally{t.restore();}
});


test('every completed Training game counts exactly once even without feedback',async()=>{
 const t=fixture();try{
  for(let n=1;n<=10;n++){
   const response=await(await t.request('/api/training/complete',{
     method:'POST',body:{gameId:'clean-game-'+n,hadDisagreement:false}
   })).json();
   assert.equal(response.ok,true);
   assert.equal(response.publishedToLive,false);
   assert.equal(response.completedGames,n);
  }
  const summary=await(await t.request('/api/training/state')).json();
  assert.equal(summary.completedGames,10);
  assert.equal(summary.eligibilityReason,'10-completed-games');
  assert.equal(summary.pendingLiveUpdate,undefined,'No weights changed, so no candidate is published');
  const duplicate=await(await t.request('/api/training/complete',{
   method:'POST',body:{gameId:'clean-game-10',hadDisagreement:false}
  })).json();
  assert.equal(duplicate.duplicate,true);
  assert.equal((await(await t.request('/api/training/state')).json()).completedGames,10);
 }finally{t.restore();}
});
test('confirmed final review trains draft, activates after five clean games, and the next dev recommendation uses those exact active weights',async()=>{
 const {createRequire}=await import('node:module');
 const require=createRequire(import.meta.url);
 const {activeSnapshot,evaluate}=require('../dev-site/training-model-inference.js');
 const t=fixture();try{
  const gameId='full-lifecycle-expert-review';
  const deck=[
   card('m2-3',2,'pi'),card('m2-1',2,'animal',['godori']),
   card('m5-3',5,'pi'),card('m5-1',5,'animal')
  ];
  const legalMoves=[
   {card:deck[2],target:deck[3],moveId:'m5-3|m5-1'},
   {card:deck[0],target:deck[1],moveId:'m2-3|m2-1'}
  ];
  const dispute={
   gameId,feedbackId:'expert-birdie-preference-1',choice:'mine',
   recommended:{hand:'m5-3',target:'m5-1'},
   played:{hand:'m2-3',target:'m2-1'},legalMoves,reviewRequired:true,
   visible:{hand:['m2-3','m5-3'],floor:['m2-1','m5-1'],
    humanCaptured:[],computerCaptured:[]}
  };
  assert.equal((await t.request('/api/training/feedback',
   {method:'POST',body:dispute})).status,200);
  const before=await(await t.request('/api/training/state')).json();
  assert.equal(before.model.examples,0);
  assert.equal(activeSnapshot(before),null);
  const pending=await(await t.request('/api/training/review?gameId='+gameId)).json();
  assert.equal(pending.complete,false);
  assert.deepEqual(pending.items.map(i=>i.id),['card:expert-birdie-preference-1']);
  const finalized=await(await t.request('/api/training/finalize',{method:'POST',body:{
   gameId,reviewVersion:pending.reviewVersion,keptFeedbackIds:pending.items.map(i=>i.id),
   hadDisagreement:true
  }})).json();
  assert.equal(finalized.ok,true);
  assert.equal(finalized.reviewFinalized,true);
  assert.equal(finalized.trained,1);
  assert.equal(finalized.developmentModelUpdated,false);
  assert.equal((await(await t.request('/api/training/review?gameId='+gameId)).json()).complete,true);
  const draft=await(await t.request('/api/training/state')).json();
  assert.equal(draft.model.examples,1);
  assert.equal(activeSnapshot(draft),null,'draft weights cannot guide a live Training recommendation');
  for(let n=1;n<=4;n++){
   const finish=await(await t.request('/api/training/complete',
    {method:'POST',body:{gameId:'full-lifecycle-clean-'+n,hadDisagreement:false}})).json();
   assert.equal(finish.developmentModelUpdated,false,'four clean games are insufficient');
  }
  const activation=await(await t.request('/api/training/complete',
   {method:'POST',body:{gameId:'full-lifecycle-clean-5',hadDisagreement:false}})).json();
  assert.equal(activation.developmentModelUpdated,true);
  assert.equal(activation.developmentModelVersion,1);
  assert.equal(activation.publishedToLive,false);
  const active=await(await t.request('/api/training/state')).json();
  assert.equal(active.developmentModelVersion,1);
  assert.equal(active.activeCardModel.version,1);
  assert.equal(active.activeCardModel.examples,1);
  const result=evaluate({
   deck,handIds:['m2-3','m5-3'],floorIds:['m2-1','m5-1'],
   recommendedHandId:'m5-3',recommendedFloorId:'m5-1',
   model:activeSnapshot(active)
  });
  assert.equal(result?.handId,'m2-3');
  assert.equal(result?.floorId,'m2-1');
  assert.equal(result?.version,1);
  // A new confirmed judgment can update draft weights but must NOT alter
  // the currently active recommendation until another completed-game gate.
  const nextId='full-lifecycle-next-draft';
  const next={...dispute,gameId:nextId,feedbackId:'another-judgment',choice:'recommended'};
  assert.equal((await t.request('/api/training/feedback',{method:'POST',body:next})).status,200);
  const nextReview=await(await t.request('/api/training/review?gameId='+nextId)).json();
  const nextFinish=await(await t.request('/api/training/finalize',{method:'POST',body:{
   gameId:nextId,reviewVersion:nextReview.reviewVersion,
   keptFeedbackIds:nextReview.items.map(i=>i.id),hadDisagreement:true
  }})).json();
  assert.equal(nextFinish.developmentModelUpdated,false);
  const future=await(await t.request('/api/training/state')).json();
  assert.equal(future.model.examples,2);
  assert.deepEqual(future.activeCardModel,active.activeCardModel);
  assert.equal(future.developmentModelVersion,1);
  assert.equal((await(await t.request('/api/training/history')).json()).feedback.length,2);
 }finally{t.restore();}
});

test('a disagreement followed by five clean games stages a versioned candidate without claiming live deployment',async()=>{
 const t=fixture();try{
  await t.request('/api/training/feedback',{method:'POST',body:feedback('dispute-game-1')});
  const first=await(await t.request('/api/training/complete',{
   method:'POST',body:{gameId:'dispute-game-1',hadDisagreement:true}
  })).json();
  assert.equal(first.trained,1);
  for(let n=1;n<=4;n++){
   const r=await(await t.request('/api/training/complete',{
     method:'POST',body:{gameId:'agreement-'+n,hadDisagreement:false}
   })).json();
   assert.equal(r.promotionPending,false);
  }
  const fifth=await(await t.request('/api/training/complete',{
    method:'POST',body:{gameId:'agreement-5',hadDisagreement:false}
  })).json();
  assert.equal(fifth.promotionPending,true);
  assert.equal(fifth.updateTrigger,'5-agreement-games-after-disagreement');
  assert.equal(fifth.publishedToLive,false);
  assert.equal(fifth.developmentModelUpdated,true);
  assert.equal(fifth.developmentModelVersion,1);
  const state=await(await t.request('/api/training/state')).json();
  assert.equal(state.completedGames,6);
  assert.equal(state.pendingLiveUpdate.modelExamples,1);
  assert.equal(state.gamesSinceLiveUpdate,0,'cadence resets after acknowledged dev activation');
  assert.equal(state.developmentModelVersion,1);
  assert.equal(t.store.get('activeCardModel').examples,1);
  assert.equal(t.store.get('activeOpeningModel').examples,0);
  const candidate=t.store.get('promotionCandidate');
  assert.equal(candidate.reason,'5-agreement-games-after-disagreement');
  assert.equal(candidate.model.weights.length,16);
  assert.equal(candidate.model.examples,1);
 }finally{t.restore();}
});

const specialEntry=(gameId='special-game-1',kind='shake',bombReady=false,choice='mine')=>({
 gameId,feedbackId:'special-feedback-0001',choice,
 recommendedAction:kind==='shake'?(bombReady?'bomb':'shake'):'bomb',
 playedAction:kind==='shake'?(bombReady?'shake':'keepForBomb'):'playOne',
 legalActions:kind==='shake'?(bombReady?['shake','bomb']:['shake','keepForBomb']):['bomb','playOne'],
 context:{kind,bombReady:kind==='bomb'?true:bombReady,month:11,cardIds:['m11-1','m11-2','m11-3']},
 visible:{hand:['m11-1','m11-2','m11-3'],floor:['m6-2'],humanCaptured:[],computerCaptured:[]}
});
test('confirmed Shake-versus-Keep feedback is stored and trains only at completion',async()=>{
 const t=fixture();try{
  const x=specialEntry();
  assert.equal((await t.request('/api/training/special-feedback',{method:'POST',body:x})).status,200);
  const before=await(await t.request('/api/training/state')).json();
  assert.equal(before.feedbackCount,1);assert.equal(before.confirmedCount,1);
  assert.equal(before.specialModel.examples,0);
  const r=await(await t.request('/api/training/complete',{method:'POST',body:{gameId:x.gameId}})).json();
  assert.equal(r.trained,1);assert.equal(r.specialModelExamples,1);
  assert.equal(r.publishedToLive,false);
  const after=await(await t.request('/api/training/state')).json();
  assert.equal(after.specialModel.examples,1);
  const history=await(await t.request('/api/training/history')).json();
  assert.equal(history.feedback[0].kind,'special');
  assert.equal(history.feedback[0].recommendedAction,'shake');
  assert.equal(history.feedback[0].playedAction,'keepForBomb');
  assert.equal((await(await t.request('/api/training/complete',{method:'POST',body:{gameId:x.gameId}})).json()).duplicate,true);
 }finally{t.restore();}
});
test('Bomb-versus-Shake and Bomb-versus-Play One judgments train separately',async()=>{
 const t=fixture();try{
  const shake=specialEntry('special-game-shake','shake',true,'recommended');
  const bomb=specialEntry('special-game-bomb','bomb',true,'mine');
  for(const x of [shake,bomb]){
   const r=await t.request('/api/training/special-feedback',{method:'POST',body:x});
   assert.equal(r.status,200,await r.text());
   const done=await(await t.request('/api/training/complete',{method:'POST',body:{gameId:x.gameId}})).json();
   assert.equal(done.trained,1);
  }
  const state=await(await t.request('/api/training/state')).json();
  assert.equal(state.specialModel.examples,2);
  assert.equal(state.model.examples,0);
 }finally{t.restore();}
});
test('uncertain special feedback counts as disagreement but never trains',async()=>{
 const t=fixture();try{
  const x=specialEntry('special-uncertain','shake',true,'unsure');
  assert.equal((await t.request('/api/training/special-feedback',{method:'POST',body:x})).status,200);
  const done=await(await t.request('/api/training/complete',{method:'POST',body:{gameId:x.gameId}})).json();
  assert.equal(done.trained,0);assert.equal(done.specialModelExamples,0);
  const state=await(await t.request('/api/training/state')).json();
  assert.equal(state.consecutiveAgreementGames,0);
  assert.equal(state.disagreementObservedAfterUpdate,true);
  assert.equal(state.feedbackCount,1);assert.equal(state.confirmedCount,0);
 }finally{t.restore();}
});
test('server validates special action pairs, visible cards and duplicate feedback',async()=>{
 const t=fixture();try{
  const good=specialEntry('special-valid');
  assert.equal((await t.request('/api/training/special-feedback',{method:'POST',body:good})).status,200);
  assert.equal((await(await t.request('/api/training/special-feedback',{method:'POST',body:good})).json()).duplicate,true);
  const attempts=[
    {...specialEntry('special-bad-1'),playedAction:'invented'},
    {...specialEntry('special-bad-2'),legalActions:['shake','playOne']},
    {...specialEntry('special-bad-3'),context:{...good.context,month:12}},
    {...specialEntry('special-bad-4'),visible:{...good.visible,hand:[]}},
    {...specialEntry('special-bad-5'),recommendedAction:'keepForBomb',playedAction:'keepForBomb'},
    {...specialEntry('special-bad-6'),context:{...good.context,cardIds:['m11-1','m11-1','m11-2']}},
  ];
  for(const x of attempts)assert.equal((await t.request('/api/training/special-feedback',{method:'POST',body:x})).status,400);
  assert.equal((await t.request('/api/training/special-feedback',{method:'POST',body:specialEntry('special-noauth'),authorization:''})).status,401);
  await t.request('/api/training/complete',{method:'POST',body:{gameId:'special-valid'}});
  const late={...good,feedbackId:'special-feedback-late'};
  assert.equal((await t.request('/api/training/special-feedback',{method:'POST',body:late})).status,409);
 }finally{t.restore();}
});
test('special-only learning is included in staged weights after the update threshold',async()=>{
 const t=fixture();try{
  const x=specialEntry('special-trigger-game');
  await t.request('/api/training/special-feedback',{method:'POST',body:x});
  await t.request('/api/training/complete',{method:'POST',body:{gameId:x.gameId}});
  for(let n=1;n<5;n++){
   const r=await(await t.request('/api/training/complete',{method:'POST',body:{gameId:'special-clean-'+n}})).json();
   assert.equal(r.promotionPending,false);
  }
  const last=await(await t.request('/api/training/complete',{method:'POST',body:{gameId:'special-clean-5'}})).json();
  assert.equal(last.updateTrigger,'5-agreement-games-after-disagreement');
  assert.equal(last.promotionPending,true);
  assert.equal(last.publishedToLive,false);
  const candidate=t.store.get('promotionCandidate');
  assert.equal(candidate.specialModel.examples,1);
  assert.equal(candidate.specialModel.weights.length,16);
  assert.equal(candidate.model.examples,0);
 }finally{t.restore();}
});


const openingEntry=(gameId='opening-expert-1',choice='confirmed')=>({
 gameId,feedbackId:'opening-feedback-0001',choice,
 suggested:['singles'],selected:choice==='confirmed'?['singles','brights']:[],
 evidence:[1,.2,.2,.1,0,0,0,0,.5,.2,0,0],
 visible:{hand:['m1-1','m2-4','m3-4','m4-4'],floor:['m8-1'],
  humanCaptured:[],computerCaptured:[]}
});
test('opening expert can select multiple goals, saved on server and trained only on completion',async()=>{
 const t=fixture();try{
  const x=openingEntry();
  const first=await t.request('/api/training/opening-feedback',{method:'POST',body:x});
  assert.equal(first.status,200,await first.text());
  const before=await(await t.request('/api/training/state')).json();
  assert.equal(before.feedbackCount,1);assert.equal(before.confirmedCount,1);
  assert.equal(before.openingModel.examples,0);
  assert.equal(before.activeOpeningModel,null,'draft feedback cannot change active opening advice');
  const duplicate=await(await t.request('/api/training/opening-feedback',{method:'POST',body:{
   ...x,feedbackId:'opening-feedback-0002'}})).json();
  assert.equal(duplicate.duplicate,true);
  const result=await(await t.request('/api/training/complete',{method:'POST',body:{gameId:x.gameId}})).json();
  assert.equal(result.trained,1);assert.equal(result.openingModelExamples,1);
  assert.equal(result.publishedToLive,false);
  const state=await(await t.request('/api/training/state')).json();
  assert.equal(state.openingModel.examples,1);
  assert.equal(state.activeOpeningModel,null,'learning is draft until 20/10 trigger');
  assert.equal(state.disagreementObservedAfterUpdate,true);
  const history=await(await t.request('/api/training/history')).json();
  assert.equal(history.feedback[0].kind,'opening');
  assert.deepEqual(history.feedback[0].selected,['singles','brights']);
 }finally{t.restore();}
});
test('not-sure opening feedback never trains and does not count a disagreement',async()=>{
 const t=fixture();try{
  const x=openingEntry('opening-unsure','unsure');
  assert.equal((await t.request('/api/training/opening-feedback',{method:'POST',body:x})).status,200);
  const done=await(await t.request('/api/training/complete',{method:'POST',body:{gameId:x.gameId}})).json();
  assert.equal(done.trained,0);assert.equal(done.openingModelExamples,0);
  const state=await(await t.request('/api/training/state')).json();
  assert.equal(state.disagreementObservedAfterUpdate,false);
  assert.equal(state.confirmedCount,0);
 }finally{t.restore();}
});
test('opening endpoint refuses unknown goals, invalid features, blank selections, completed or unauthorized games',async()=>{
 const t=fixture();try{
  const good=openingEntry('opening-valid');
  const invalid=[
   {...openingEntry('opening-invalid-1'),selected:['brights','invented']},
   {...openingEntry('opening-invalid-2'),selected:[]},
   {...openingEntry('opening-invalid-3'),suggested:['singles','singles']},
   {...openingEntry('opening-invalid-4'),evidence:[1,10,0]},
   {...openingEntry('opening-invalid-5'),visible:{...good.visible,hand:['invalid card id']}},
   {...openingEntry('opening-invalid-6'),visible:{...good.visible,floor:[]},choice:'incorrect'},
  ];
  for(const x of invalid)assert.equal((await t.request('/api/training/opening-feedback',{method:'POST',body:x})).status,400);
  assert.equal((await t.request('/api/training/opening-feedback',{method:'POST',body:good,authorization:''})).status,401);
  await t.request('/api/training/complete',{method:'POST',body:{gameId:'opening-finished'}});
  assert.equal((await t.request('/api/training/opening-feedback',{method:'POST',body:openingEntry('opening-finished')})).status,409);
 }finally{t.restore();}
});
test('five agreement games after an opening-strategy correction stage separate opening weights only',async()=>{
 const t=fixture();try{
  const first=openingEntry('opening-threshold-1');
  await t.request('/api/training/opening-feedback',{method:'POST',body:first});
  const a=await(await t.request('/api/training/complete',{method:'POST',body:{gameId:first.gameId}})).json();
  assert.equal(a.openingModelExamples,1);
  for(let n=1;n<=4;n++){
   const result=await(await t.request('/api/training/complete',{method:'POST',body:{gameId:'opening-clean-'+n}})).json();
   assert.equal(result.promotionPending,false);
  }
  const result=await(await t.request('/api/training/complete',{method:'POST',body:{gameId:'opening-clean-5'}})).json();
  assert.equal(result.updateTrigger,'5-agreement-games-after-disagreement');
  assert.equal(result.publishedToLive,false);
  assert.equal(result.developmentModelUpdated,true);
  const current=await(await t.request('/api/training/state')).json();
  assert.equal(current.activeOpeningModel.examples,1);
  assert.equal(current.gamesSinceLiveUpdate,0);
  const afterNextGame=await(await t.request('/api/training/complete',{method:'POST',body:{gameId:'opening-after-update'}})).json();
  assert.equal(afterNextGame.developmentModelUpdated,false);
  assert.equal(afterNextGame.promotionPending,false);
  const candidate=t.store.get('promotionCandidate');
  assert.equal(candidate.openingModel.examples,1);
  assert.equal(candidate.openingModel.weights.length,8);
  assert.equal(candidate.model.examples,0);
  assert.equal(candidate.specialModel.examples,0);
 }finally{t.restore();}
});



test('reviewed disagreements are server-side drafts until Finish, and removed mistakes never train',async()=>{
 const t=fixture();try{
  const gameId='final-review-disputes';
  const bad={...feedback(gameId),feedbackId:'mistaken-judgment'};
  const good={...feedback(gameId),feedbackId:'corrected-judgment',choice:'recommended'};
  for(const draft of [bad,good]){
   draft.reviewRequired=true;
   assert.equal((await t.request('/api/training/feedback',{method:'POST',body:draft})).status,200);
  }
  const pending=await(await t.request('/api/training/state')).json();
  assert.equal(pending.model.examples,0,'draft labels have not trained anything');
  assert.equal((await t.request('/api/training/complete',{method:'POST',body:{gameId}})).status,409,
   'old automatic completion must not bypass expert review');
  const review=await(await t.request('/api/training/review?gameId='+gameId)).json();
  assert.equal(review.complete,false);
  assert.deepEqual(review.items.map(x=>x.id),
   ['card:mistaken-judgment','card:corrected-judgment']);
  assert.equal(review.items[0].choice,'mine');
  const before=t.store.get('history');assert.equal(before.length,2);
  const finish=await(await t.request('/api/training/finalize',{
   method:'POST',body:{gameId,reviewVersion:review.reviewVersion,
    keptFeedbackIds:['card:corrected-judgment'],hadDisagreement:true}
  })).json();
  assert.equal(finish.ok,true);assert.equal(finish.trained,1);
  assert.equal(finish.removedFeedbackCount,1);assert.equal(finish.keptFeedbackCount,1);
  const state=await(await t.request('/api/training/state')).json();
  assert.equal(state.model.examples,1);
  assert.equal(state.feedbackCount,1);
  assert.equal(state.confirmedCount,1);
  const history=await(await t.request('/api/training/history')).json();
  assert.equal(history.feedback.length,1);
  assert.equal(history.feedback[0].feedbackId,'corrected-judgment');
  assert.equal(t.store.has('feedback:'+gameId+':mistaken-judgment'),false);
  assert.equal(t.store.has('feedback:'+gameId+':corrected-judgment'),true);
  assert.deepEqual(t.store.get('game:'+gameId).finalReview.keptFeedbackIds,
    ['card:corrected-judgment']);
  const again=await(await t.request('/api/training/finalize',{method:'POST',body:{
   gameId,reviewVersion:review.reviewVersion,keptFeedbackIds:['card:corrected-judgment']
  }})).json();
  assert.equal(again.duplicate,true);
  assert.equal((await(await t.request('/api/training/state')).json()).model.examples,1);
 }finally{t.restore();}
});
test('Finish with no kept judgments records a clean training sample without training any weights',async()=>{
 const t=fixture();try{
  const gameId='all-rejected-review';
  const draft={...feedback(gameId),reviewRequired:true};
  assert.equal((await t.request('/api/training/feedback',{method:'POST',body:draft})).status,200);
  const review=await(await t.request('/api/training/review?gameId='+gameId)).json();
  const result=await(await t.request('/api/training/finalize',{method:'POST',
   body:{gameId,reviewVersion:review.reviewVersion,keptFeedbackIds:[]}})).json();
  assert.equal(result.ok,true);assert.equal(result.trained,0);
  const state=await(await t.request('/api/training/state')).json();
  assert.equal(state.model.examples,0);
  assert.equal(state.feedbackCount,0);assert.equal(state.confirmedCount,0);
  assert.equal(state.completedGames,1);
  assert.equal(state.disagreementObservedAfterUpdate,true,
   'the game still contained a differing move before the mistaken judgment was removed');
  assert.equal(t.store.get('history').length,0);
 }finally{t.restore();}
});
test('Finish rejects fabricated IDs, duplicates and stale versions, without training',async()=>{
 const t=fixture();try{
  const gameId='final-review-race';
  const first={...feedback(gameId),feedbackId:'original',reviewRequired:true};
  assert.equal((await t.request('/api/training/feedback',{method:'POST',body:first})).status,200);
  const snapshot=await(await t.request('/api/training/review?gameId='+gameId)).json();
  for(const ids of [['card:invented'],['card:original','card:original']]){
   assert.equal((await t.request('/api/training/finalize',{method:'POST',
    body:{gameId,reviewVersion:snapshot.reviewVersion,keptFeedbackIds:ids}})).status,400);
  }
  assert.equal((await t.request('/api/training/finalize',{method:'POST',
   body:{gameId,reviewVersion:'invalid',keptFeedbackIds:['card:original']}})).status,409);
  const second={...feedback(gameId),feedbackId:'late-ack',reviewRequired:true,choice:'recommended'};
  assert.equal((await t.request('/api/training/feedback',{method:'POST',body:second})).status,200);
  assert.equal((await t.request('/api/training/finalize',{method:'POST',
   body:{gameId,reviewVersion:snapshot.reviewVersion,keptFeedbackIds:['card:original']}})).status,409);
  assert.equal((await(await t.request('/api/training/state')).json()).model.examples,0);
 }finally{t.restore();}
});
test('opening and Shake judgments are independently removable at final review',async()=>{
 const t=fixture();try{
  const gameId='final-opening-special';
  const open={...openingEntry(gameId),reviewRequired:true};
  const special={...specialEntry(gameId),reviewRequired:true,feedbackId:'special-to-remove'};
  assert.equal((await t.request('/api/training/opening-feedback',{method:'POST',body:open})).status,200);
  assert.equal((await t.request('/api/training/special-feedback',{method:'POST',body:special})).status,200);
  const review=await(await t.request('/api/training/review?gameId='+gameId)).json();
  assert.deepEqual(review.items.map(x=>x.kind),['opening','special']);
  const kept=['opening:'+open.feedbackId];
  const result=await(await t.request('/api/training/finalize',{method:'POST',body:{
   gameId,reviewVersion:review.reviewVersion,keptFeedbackIds:kept
  }})).json();
  assert.equal(result.trained,1);
  const state=await(await t.request('/api/training/state')).json();
  assert.equal(state.openingModel.examples,1);
  assert.equal(state.specialModel.examples,0);
  assert.equal(t.store.has('special-feedback:'+gameId+':'+special.feedbackId),false);
  assert.equal(t.store.get('game:'+gameId).specialDecisions.length,0);
 }finally{t.restore();}
});

const goStopEntry=(gameId='go-stop-review-example',feedbackId='go-stop-judge-1',choice='mine')=>({
 gameId,feedbackId,choice,reviewRequired:true,
 recommendedAction:'stop',playedAction:'go',legalActions:['go','stop'],
 context:{kind:'go-stop',playerScore:8,opponentScore:0,remainingCards:1,goCount:0,hasMatch:true},
 visible:{hand:['m3-4'],floor:['m3-2'],humanCaptured:[],computerCaptured:[]}
});
test('GO against STOP is returned in endgame review and trains only after Finish',async()=>{
 const t=fixture(),gameId='go-stop-discrepancy-1';try{
  const entry=goStopEntry(gameId);
  const response=await t.request('/api/training/go-stop-feedback',{method:'POST',body:entry});
  assert.equal(response.status,200,await response.text());
  assert.equal((await(await t.request('/api/training/state')).json()).goStopModel.examples,0);
  assert.equal((await t.request('/api/training/complete',{method:'POST',body:{gameId}})).status,409);
  const review=await(await t.request('/api/training/review?gameId='+gameId)).json();
  assert.equal(review.items.length,1);
  assert.equal(review.items[0].kind,'go-stop');
  assert.equal(review.items[0].recommendedAction,'stop');
  assert.equal(review.items[0].playedAction,'go');
  const result=await(await t.request('/api/training/finalize',{method:'POST',body:{
   gameId,reviewVersion:review.reviewVersion,keptFeedbackIds:[review.items[0].id]
  }})).json();
  assert.equal(result.ok,true);assert.equal(result.goStopModelExamples,1);
  assert.equal(result.publishedToLive,false);
  const history=await(await t.request('/api/training/history')).json();
  assert.equal(history.feedback[0].kind,'go-stop');
  assert.equal(history.feedback[0].choice,'mine');
  const model=await(await t.request('/api/training/state')).json();
  assert.equal(model.specialModel.examples,0);
  assert.equal(model.goStopModel.examples,1);
 }finally{t.restore();}
});
test('GO STOP judgment can be removed and Never trains when marked uncertain',async()=>{
 const t=fixture(),gameId='go-stop-review-remove';try{
  const first=goStopEntry(gameId,'go-judge-remove','mine');
  const unsure=goStopEntry(gameId,'go-judge-unsure','unsure');
  for(const row of [first,unsure])
   assert.equal((await t.request('/api/training/go-stop-feedback',{method:'POST',body:row})).status,200);
  const pending=await(await t.request('/api/training/review?gameId='+gameId)).json();
  assert.equal(pending.items.length,2);
  const result=await(await t.request('/api/training/finalize',{method:'POST',body:{
   gameId,reviewVersion:pending.reviewVersion,
   keptFeedbackIds:['go-stop:go-judge-unsure']
  }})).json();
  assert.equal(result.ok,true);assert.equal(result.trained,0);
  assert.equal(result.removedFeedbackCount,1);
  const state=await(await t.request('/api/training/state')).json();
  assert.equal(state.goStopModel.examples,0);
  assert.equal(state.feedbackCount,1);
  assert.equal(state.confirmedCount,0);
  assert.equal(t.store.has('go-stop-feedback:'+gameId+':go-judge-remove'),false);
  const history=await(await t.request('/api/training/history')).json();
  assert.deepEqual(history.feedback.map(x=>x.feedbackId),['go-judge-unsure']);
 }finally{t.restore();}
});
test('GO STOP endpoint rejects fabricated contexts and conflicting card evidence',async()=>{
 const t=fixture();try{
  const valid=goStopEntry('go-stop-validate');
  assert.equal((await t.request('/api/training/go-stop-feedback',{method:'POST',body:valid})).status,200);
  assert.equal((await(await t.request('/api/training/go-stop-feedback',{method:'POST',body:valid})).json()).duplicate,true);
  const candidates=[
   {...goStopEntry('go-stop-invalid-1'),playedAction:'invented'},
   {...goStopEntry('go-stop-invalid-2'),legalActions:['go','go']},
   {...goStopEntry('go-stop-invalid-3'),context:{...valid.context,hasMatch:false}},
   {...goStopEntry('go-stop-invalid-4'),context:{...valid.context,remainingCards:2}},
   {...goStopEntry('go-stop-invalid-5'),context:{...valid.context,playerScore:0}},
   {...goStopEntry('go-stop-invalid-6'),visible:{...valid.visible,floor:['m9-1']}},
   {...goStopEntry('go-stop-invalid-7'),visible:{...valid.visible,floor:['m3-4']}},
  ];
  for(const row of candidates)assert.equal(
   (await t.request('/api/training/go-stop-feedback',{method:'POST',body:row})).status,400);
  assert.equal((await t.request('/api/training/go-stop-feedback',{
   method:'POST',body:goStopEntry('go-stop-unapproved'),authorization:''
  })).status,401);
 }finally{t.restore();}
});
test('GO STOP expert learning enters active DEVELOPMENT model after five clean games',async()=>{
 const t=fixture();try{
  const first=goStopEntry('go-stop-promotion');
  await t.request('/api/training/go-stop-feedback',{method:'POST',body:first});
  const review=await(await t.request('/api/training/review?gameId='+first.gameId)).json();
  await t.request('/api/training/finalize',{method:'POST',body:{
   gameId:first.gameId,reviewVersion:review.reviewVersion,
   keptFeedbackIds:review.items.map(x=>x.id)
  }});
  for(let i=1;i<=4;i++)
   await t.request('/api/training/complete',{method:'POST',body:{gameId:'go-stop-clean-'+i}});
  const final=await(await t.request('/api/training/complete',{method:'POST',
   body:{gameId:'go-stop-clean-5'}})).json();
  assert.equal(final.developmentModelUpdated,true);
  assert.equal(final.publishedToLive,false);
  const state=await(await t.request('/api/training/state')).json();
  assert.equal(state.activeGoStopModel.examples,1);
  assert.equal(t.store.get('promotionCandidate').goStopModel.examples,1);
 }finally{t.restore();}
});

test('GO STOP after playing last hand card is retained in final review and trained',async()=>{
 const t=fixture();try{
  const entry=goStopEntry('go-stop-zero-hand-review');
  entry.context.remainingCards=0;
  entry.context.hasMatch=false;
  entry.visible.hand=[];
  const saved=await t.request('/api/training/go-stop-feedback',{method:'POST',body:entry});
  assert.equal(saved.status,200,await saved.text());
  const review=await(await t.request('/api/training/review?gameId='+entry.gameId)).json();
  assert.deepEqual(review.items.map(x=>x.kind),['go-stop']);
  const finished=await(await t.request('/api/training/finalize',{method:'POST',body:{
   gameId:entry.gameId,reviewVersion:review.reviewVersion,
   keptFeedbackIds:review.items.map(x=>x.id)
  }})).json();
  assert.equal(finished.ok,true);
  assert.equal(finished.goStopModelExamples,1);
 }finally{t.restore();}
});

test('Sake Cup feedback is owner-only, reviewable, and trains separately on Finish',async()=>{
 const t=fixture();
 const body={gameId:'sake-cup-game-1',feedbackId:'sake-feedback-1',choice:'mine',reviewRequired:true,
  context:{kind:'sake-cup'},recommendedAction:'picture',playedAction:'single',legalActions:['picture','single'],
  visible:{hand:[],floor:[],humanCaptured:['m9-1','m2-1','m4-1','m5-1','m6-1','m7-1','m1-3','m1-4','m2-3','m2-4','m3-3','m3-4','m4-3'],computerCaptured:[]}};
 const post=(path,data)=>t.request('/api/training/'+path,{method:'POST',body:data});
 t.setEmail('other@example.com');assert.equal((await post('special-feedback',body)).status,403);
 t.setEmail('jwshin1@gmail.com');
 assert.equal((await post('special-feedback',{...body,visible:{...body.visible,humanCaptured:[]}})).status,400);
 assert.equal((await post('special-feedback',body)).status,200);
 assert.equal(t.store.get('sakeCupModel'),undefined);
 const review=await(await t.request('/api/training/review?gameId='+body.gameId)).json();
 assert.equal(review.items[0].context.kind,'sake-cup');assert.equal(review.items[0].context.pictures,5);assert.equal(review.items[0].context.singles,7);
 assert.equal((await post('complete',{gameId:body.gameId})).status,409);
 const result=await(await post('finalize',{gameId:body.gameId,reviewVersion:review.reviewVersion,keptFeedbackIds:review.items.map(x=>x.id)})).json();
 assert.equal(result.ok,true);assert.equal(result.sakeCupModelExamples,1);assert.equal(result.specialModelExamples,0);
 assert.equal(t.store.get('sakeCupModel').examples,1);
 assert.equal(t.store.get('specialModel').examples,0);
 assert.equal((await post('finalize',{gameId:body.gameId,reviewVersion:review.reviewVersion,keptFeedbackIds:review.items.map(x=>x.id)})).status,200);
 assert.equal(t.store.get('sakeCupModel').examples,1);
});
