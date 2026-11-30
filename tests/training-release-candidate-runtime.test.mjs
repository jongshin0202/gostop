import test from 'node:test';
import assert from 'node:assert/strict';
import {prepareReleaseSnapshot,snapshotDigest} from '../training-learning/release-snapshot.mjs';
import {verifyStagedRelease,guardedCardAdvice,openingShadow,guardedGoStop,
 specialShadow,RELEASE_FAMILY_MINIMUMS} from '../training-learning/release-candidate-runtime.mjs';
const zeros=()=>Array(16).fill(0);
const active={card:{examples:59,weights:zeros()},opening:{examples:56,
 weights:Array.from({length:8},()=>Array(12).fill(0))},
 goStop:{examples:5,weights:zeros()},special:{examples:2,weights:zeros()}};
async function fixture(){
 const p=prepareReleaseSnapshot({developmentModelVersion:5,
 lastDevelopmentModelUpdateAt:'2026-11-28T00:08:55.304Z',
 lastDevelopmentModelUpdateAtGame:60,completedGames:64},active,
 {...active,card:{...active.card,examples:60}}).payload;
 const sha=await snapshotDigest(p),snapshot={...p,sha256:sha};
 const manifest={schema:'gostop-training-release-candidate/v1',
  sourceSnapshotSha256:sha,modelVersion:5,activatedAt:p.activatedAt,
  modelExamples:Object.fromEntries(Object.entries(p.models).map(([key,m])=>[key,m.examples])),
  pendingDraftExcluded:true,modelFile:'gostop-training-v5-'+sha.slice(0,16)+'.json',
  evaluation:'NOT_RUN',ownerApproval:'NOT_GRANTED',productionDeploymentAuthorized:false};
 return {snapshot,manifest};
}
test('candidate is verified and shadow-only; 5 and 2 examples cannot override safety',async()=>{
 const {snapshot,manifest}=await fixture();
 const x=await verifyStagedRelease(snapshot,manifest);
 assert.equal(x.mode,'OFFLINE_SHADOW_ONLY');
 assert.equal(x.version,5);
 assert.deepEqual(x.enabled,{card:true,opening:true,goStop:false,special:false});
 assert.equal(x.excludedNewerDraft,true);
 assert.deepEqual(RELEASE_FAMILY_MINIMUMS,{card:10,opening:20,goStop:20,special:10});
 assert.equal(guardedGoStop(x,'stop',null),'stop');
 assert.equal(guardedGoStop(x,'go','stop'),'stop');
 assert.equal(guardedGoStop(x,'stop','go'),'go');
 assert.equal(specialShadow(x,{kind:'bomb',bombReady:true},['bomb','playOne']),null);
 assert.throws(()=>x.models.card.weights.push(8),TypeError);
});
test('candidate can call trusted card evaluator but cannot bypass it',async()=>{
 const x=await verifyStagedRelease(...Object.values(await fixture()));
 assert.equal(guardedCardAdvice(x,{floorIds:['m1-1']},()=>null),null);
 const chosen=guardedCardAdvice(x,{floorIds:['m1-1']},input=>{
  assert.equal(input.model.version,5);return {handId:'m1-3'};
 });
 assert.deepEqual(chosen,{handId:'m1-3'});
 assert.equal(guardedCardAdvice(x,{},null),null);
});
test('opening ranking is evidence-valid and limited to legal strategies',async()=>{
 const x=await verifyStagedRelease(...Object.values(await fixture()));
 assert.equal(openingShadow(x,[0],['brights']),null);
 assert.equal(openingShadow(x,Array(12).fill(.5),['bogus']),null);
 const good=openingShadow(x,Array(12).fill(.5),['brights','singles']);
 assert.ok(good&&['brights','singles'].includes(good.strategy));
 assert.equal(openingShadow(x,Array(12).fill(.5),[]),null);
});
test('tampered model or misleading approval in manifest fails before use',async()=>{
 const {snapshot,manifest}=await fixture();
 await assert.rejects(()=>verifyStagedRelease({...snapshot,version:6},manifest),/TAMPERED/);
 await assert.rejects(()=>verifyStagedRelease(snapshot,{...manifest,modelVersion:6}),/INVALID_RELEASE_MANIFEST/);
 await assert.rejects(()=>verifyStagedRelease(snapshot,{...manifest,productionDeploymentAuthorized:true}),/INVALID_RELEASE_MANIFEST/);
 await assert.rejects(()=>verifyStagedRelease(snapshot,{...manifest,modelExamples:{...manifest.modelExamples,card:60}}),/MODEL_COUNTS_MISMATCH/);
});
