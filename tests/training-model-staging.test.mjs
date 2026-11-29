import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {prepareReleaseSnapshot,snapshotDigest} from '../training-learning/release-snapshot.mjs';
import {stageTrainingRelease} from '../scripts/stage-training-model-release.mjs';
const zeros=()=>Array(16).fill(0);
const active={card:{examples:12,weights:zeros()},special:{examples:1,weights:zeros()},
 opening:{examples:1,weights:Array.from({length:8},()=>Array(12).fill(0))},
 goStop:{examples:1,weights:zeros()}};
const summary={developmentModelVersion:7,lastDevelopmentModelUpdateAt:'2026-11-29T22:00:00Z',
 lastDevelopmentModelUpdateAtGame:45,completedGames:49};
async function setup(pending=false){
 const dir=await mkdtemp(join(tmpdir(),'gostop-release-test-'));
 const draft=structuredClone(active);
 if(pending)draft.card.examples++;
 const generated=prepareReleaseSnapshot(summary,active,draft);
 assert.equal(generated.ok,true);
 const file=join(dir,'input.json');
 const snapshot={...generated.payload,sha256:await snapshotDigest(generated.payload)};
 await writeFile(file,JSON.stringify(snapshot));
 return {dir,file,snapshot};
}
test('staging emits only immutable candidate assets; production authorization false',async()=>{
 const t=await setup();
 try{
  const r=await stageTrainingRelease(t.file,join(t.dir,'staged'));
  const manifest=JSON.parse(await readFile(r.manifestPath,'utf8'));
  const stored=JSON.parse(await readFile(r.path,'utf8'));
  assert.deepEqual(stored,t.snapshot);
  assert.equal(manifest.sourceSnapshotSha256,t.snapshot.sha256);
  assert.equal(manifest.modelVersion,7);
  assert.equal(manifest.productionDeploymentAuthorized,false);
  assert.equal(manifest.ownerApproval,'NOT_GRANTED');
  assert.equal(manifest.evaluation,'NOT_RUN');
  assert.equal(JSON.stringify(manifest).includes('private-game'),false);
  await assert.rejects(()=>stageTrainingRelease(t.file,join(t.dir,'staged')),/EEXIST/);
 }finally{await rm(t.dir,{recursive:true,force:true});}
});
test('tampering is refused; no candidate produced',async()=>{
 const t=await setup();
 try{
  t.snapshot.models.card.weights[0]=5;
  await writeFile(t.file,JSON.stringify(t.snapshot));
  await assert.rejects(()=>stageTrainingRelease(t.file,join(t.dir,'staged')),/TAMPERED/);
 }finally{await rm(t.dir,{recursive:true,force:true});}
});
test('extra sensitive fields cannot enter the candidate bundle',async()=>{
 const t=await setup();
 try{
  t.snapshot.accountId='private-identity';
  await writeFile(t.file,JSON.stringify(t.snapshot));
  await assert.rejects(()=>stageTrainingRelease(t.file,join(t.dir,'staged')),/EXTRA_OR_MISSING/);
 }finally{await rm(t.dir,{recursive:true,force:true});}
});
test('never stage proprietary model weights inside source repository',async()=>{
 const t=await setup();
 try{
  await assert.rejects(()=>stageTrainingRelease(t.file,new URL('..',import.meta.url).pathname),
   /IN_REPOSITORY_STAGING/);
 }finally{await rm(t.dir,{recursive:true,force:true});}
});
test('new draft requires explicit decision; opt-in still stages only active weights',async()=>{
 const t=await setup(true);
 try{
  await assert.rejects(()=>stageTrainingRelease(t.file,join(t.dir,'staged')),/PENDING_DRAFT/);
  const result=await stageTrainingRelease(t.file,join(t.dir,'staged'),{allowPendingDraft:true});
  const manifest=JSON.parse(await readFile(result.manifestPath,'utf8'));
  assert.equal(manifest.pendingDraftExcluded,true);
  assert.equal(manifest.productionDeploymentAuthorized,false);
 }finally{await rm(t.dir,{recursive:true,force:true});}
});
