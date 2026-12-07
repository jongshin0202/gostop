import test from 'node:test';
import assert from 'node:assert/strict';
import worker,{TrainingLearningStore} from '../training-learning/worker.mjs';
import {prepareReleaseSnapshot,snapshotDigest,validateReleasePayload} from '../training-learning/release-snapshot.mjs';
const origin='https://gostop-dev.vercel.app';
const weights=()=>Array(16).fill(0);
const zero={card:{examples:4,weights:weights()},special:{examples:0,weights:weights()},
 opening:{examples:0,weights:Array.from({length:8},()=>Array(12).fill(0))},
 goStop:{examples:0,weights:weights()}};
const summary={developmentModelVersion:3,lastDevelopmentModelUpdateAt:'2026-11-29T01:02:00.000Z',
 lastDevelopmentModelUpdateAtGame:25,completedGames:28};
const clone=x=>structuredClone(x);
function fixture(){
 const map=new Map(),storage={get:async k=>clone(map.get(k)),put:async(k,v)=>map.set(k,clone(v))};
 const durable=new TrainingLearningStore({storage},{});
 const env={DEV_AUTH_URL:'https://gostop-authority-dev.jwshin1.workers.dev/api/me',
  DEV_AUTH:{fetch:async()=>new Response(JSON.stringify({ok:true,account:{id:'valid-expert-account',email:'jwshin1@gmail.com'}}))},
  TRAINING_DATA:{idFromName:n=>n,get:n=>({fetch:req=>durable.fetch(req)})}};
 const req=(p,auth='Bearer development-account-demo-token',from=origin)=>worker.fetch(
  new Request('https://learning.dev/api/training/'+p,{headers:{origin:from,authorization:auth}}),env);
 return {map,req};
}
test('no activation: read-only snapshot rejects without changing storage',async()=>{
 const t=fixture();t.map.set('model',{examples:4,weights:weights()});
 const before=clone([...t.map]);const r=await t.req('release-snapshot');
 assert.equal(r.status,409);assert.deepEqual([...t.map],before);
});
test('all four ACTIVE weights exported only after verified version, no game IDs',async()=>{
 const t=fixture();t.map.set('summary',summary);
 for(const [key,name] of [['card','Card'],['special','Special'],['opening','Opening'],['goStop','GoStop']]){
  t.map.set('active'+name+'Model',{...clone(zero[key]),games:['private-game-id']});
  t.map.set(key==='card'?'model':key+'Model',clone(zero[key]));
 }
 const r=await t.req('release-snapshot');assert.equal(r.status,200);
 const obj=(await r.json()).snapshot;const {sha256,...payload}=obj;
 assert.equal(payload.version,3);assert.equal(payload.readyForValidation,true);
 assert.equal(payload.models.card.examples,4);assert.equal(payload.models.opening.weights.length,8);
 assert.equal(sha256,await snapshotDigest(payload));assert.equal(validateReleasePayload(payload),true);
 assert.equal(JSON.stringify(obj).includes('private-game-id'),false);
 assert.equal(JSON.stringify(obj).includes('valid-expert-account'),false);
 assert.equal((await t.req('release-snapshot','')).status,401);
 assert.equal((await t.req('release-snapshot','Bearer development-account-demo-token','https://gostoplive.com')).status,403);
 t.map.get('model').examples=5;
 const pending=(await (await t.req('release-snapshot')).json()).snapshot;
 assert.equal(pending.pendingUnactivatedWeights,true);
 assert.equal(pending.readyForValidation,false);
 assert.equal(pending.models.card.examples,4);
});
test('malformed or tampered active weights fail closed',async()=>{
 const invalid=clone(zero);invalid.card.weights[5]=Infinity;
 assert.equal(prepareReleaseSnapshot(summary,invalid,zero).ok,false);
 const valid=prepareReleaseSnapshot(summary,zero,zero).payload;
 assert.equal(validateReleasePayload(valid),true);
 assert.equal(validateReleasePayload({...valid,models:{...valid.models,card:{examples:4,weights:[0]}}}),false);
});

test('Sake Cup model expands snapshot only once examples exist, without corrupting legacy v1',()=>{
 const active={...zero,sakeCup:{examples:0,weights:weights()}};
 const base=prepareReleaseSnapshot(summary,active,active).payload;
 assert.equal(base.schema,'gostop-training-weights/v1');assert.equal(base.models.sakeCup,undefined);
 const pending=prepareReleaseSnapshot(summary,active,{...active,sakeCup:{examples:1,weights:weights()}}).payload;
 assert.equal(pending.schema,'gostop-training-weights/v2');assert.equal(pending.pendingUnactivatedWeights,true);
 assert.equal(pending.readyForValidation,false);assert.equal(pending.models.sakeCup.examples,0);
 assert.equal(validateReleasePayload(pending),true);
 const updated={...active,sakeCup:{examples:1,weights:weights()}};
 const ready=prepareReleaseSnapshot(summary,updated,updated).payload;
 assert.equal(ready.schema,'gostop-training-weights/v2');assert.equal(ready.readyForValidation,true);
 assert.equal(ready.models.sakeCup.examples,1);assert.equal(validateReleasePayload(ready),true);
 assert.deepEqual(ready.models.card,base.models.card);
 assert.deepEqual(ready.models.special,base.models.special);
 assert.equal(validateReleasePayload({...ready,schema:'gostop-training-weights/v1'}),false);
});
