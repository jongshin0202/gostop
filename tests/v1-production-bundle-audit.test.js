import test from 'node:test';
import assert from 'node:assert/strict';
import {auditCandidateFiles,REQUIRED_FILES,PRODUCTION_AUTHORITY} from '../scripts/audit-v1-production-bundle.mjs';
const pin="globalThis.GoStopTrainingCloud=Object.freeze({inference:async()=>({ok:true,developmentModelVersion:8})});";
function fixture(){
 const files=new Map(REQUIRED_FILES.map(path=>[path,'']));
 files.set('index.html',REQUIRED_FILES.filter(x=>x.endsWith('.js')&&!x.startsWith('dev-invites/')).map(path=>'<script src="'+path+'"></script>').join('\n'));
 files.set('runtime-config.js','globalThis.GOSTOP_CONFIG=Object.freeze('+JSON.stringify({serverUrl:PRODUCTION_AUTHORITY})+');\n');
 files.set('training-learning-cloud.js',pin);return files;
}
test('offline gate accepts a structurally pinned synthetic candidate but never authorizes publication',()=>{
 const result=auditCandidateFiles(fixture(),{expectedInference:pin});
 assert.equal(result.pass,true,JSON.stringify(result.failures));assert.equal(result.productionDeploymentAuthorized,false);
});
test('audit rejects development authority, old training client, and dev-only host guards',()=>{
 const files=fixture();files.set('runtime-config.js','globalThis.GOSTOP_CONFIG=Object.freeze({"serverUrl":"https://gostop-authority-dev.jwshin1.workers.dev"});');
 files.set('dev-offline-invites.js',"fetch('https://gostop-offline-invites-dev.jwshin1.workers.dev/api/invites')");
 files.set('dev-training-opening-review.js',"if (!/gostop-dev/.test(location.hostname)) return; globalThis.GoStopTrainingFeedbackDev;");
 files.set('training-learning-feedback.js','');files.set('admin.html','');
 files.set('media/tutorial/video.mp4',null);files.delete('learn-center-launcher.js');
 const result=auditCandidateFiles(files,{expectedInference:pin});
 for(const code of ['MISSING_REQUIRED_RELEASE_FILE','DEVELOPMENT_NETWORK_ORIGIN','DEVELOPMENT_ONLY_HOST_GATE','LEARNING_OR_EXPERT_INTERFACE','DEVELOPMENT_ADMIN_OR_DEFERRED_ASSET','INVALID_PRODUCTION_AUTHORITY'])
 assert.ok(result.failures.some(f=>f.code===code),code);
 assert.equal(result.pass,false);
});
test('audit rejects a missing snapshot and mismatched immutable model shim',()=>{
 assert.equal(auditCandidateFiles(fixture()).pass,false);
 assert.ok(auditCandidateFiles(fixture(),{expectedInference:'other'}).failures.some(f=>f.code==='INFERENCE_SHIM_DIFFERS_FROM_VERIFIED_SNAPSHOT'));
});

import {prepareInferenceSource,buildInferencePreview} from '../scripts/build-training-inference-preview.mjs';
import {snapshotDigest} from '../training-learning/release-snapshot.mjs';
import {mkdtemp,mkdir,writeFile,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import vm from 'node:vm';
async function pendingFixture(){
 const models={card:{examples:84,weights:Array(16).fill(.1)},special:{examples:2,weights:Array(16).fill(.2)},opening:{examples:86,weights:Array.from({length:8},()=>Array(12).fill(.3))},goStop:{examples:9,weights:Array(16).fill(.4)}};
 const payload={schema:'gostop-training-weights/v1',source:'isolated-development-training',version:8,activatedAt:'2026-12-06T19:24:27.462Z',completedGamesAtActivation:90,completedGamesNow:92,pendingUnactivatedWeights:true,readyForValidation:false,models};
 const sha256=await snapshotDigest(payload);
 return {snapshot:{...payload,sha256},manifest:{schema:'gostop-training-release-candidate/v1',sourceSnapshotSha256:sha256,modelVersion:8,activatedAt:payload.activatedAt,modelExamples:Object.fromEntries(Object.entries(models).map(([k,v])=>[k,v.examples])),pendingDraftExcluded:true,modelFile:'gostop-training-v8-'+sha256.slice(0,16)+'.json',evaluation:'NOT_RUN',ownerApproval:'NOT_GRANTED',productionDeploymentAuthorized:false}};
}
test('pending snapshot stays blocked by default; explicit last-activated mode uses only permitted active arrays',async()=>{
 const {snapshot,manifest}=await pendingFixture();
 await assert.rejects(()=>prepareInferenceSource(snapshot,manifest),/PENDING_DRAFT_RELEASE_BLOCKED/);
 await assert.rejects(()=>prepareInferenceSource(snapshot,manifest,{acceptLastActivated:'true'}),/PENDING_DRAFT_RELEASE_BLOCKED/);
 await assert.rejects(()=>prepareInferenceSource({...snapshot,version:9},manifest,{acceptLastActivated:true}),/TAMPERED/);
 const source=await prepareInferenceSource(snapshot,manifest,{acceptLastActivated:true});
 const ctx=vm.createContext({});vm.runInContext(source,ctx);
 const api=ctx.GoStopTrainingCloud;
 assert.deepEqual(Object.keys(api),['inference']);
 const model=await api.inference();
 assert.equal(model.developmentModelVersion,8);
 assert.equal(model.activeCardModel.examples,84);
 assert.equal(model.activeOpeningModel.examples,86);
 assert.equal(model.activeSpecialModel,null);
 assert.equal(model.activeGoStopModel,null);
 model.activeCardModel.weights[0]=99;
 assert.equal((await api.inference()).activeCardModel.weights[0],.1);
});
test('explicitly accepted preview records draft exclusion without granting publication',async()=>{
 const {snapshot,manifest}=await pendingFixture();
 const root=await mkdtemp(join(tmpdir(),'gostop-preview-test-'));
 try{
  const dist=join(root,'dist'),out=join(root,'preview');await mkdir(dist);
  await writeFile(join(dist,'index.html'),'<script src="training-learning-cloud.js"></script><script src="training-learning-feedback.js?v=1"></script>');
  await writeFile(join(dist,'runtime-config.js'),'https://gostop-authority-dev.jwshin1.workers.dev');
  await writeFile(join(dist,'training-learning-feedback.js'),'synthetic');
  await buildInferencePreview(snapshot,manifest,out,{dist,acceptLastActivated:true});
  const metadata=JSON.parse(await readFile(join(out,'RELEASE-PREVIEW.json'),'utf8'));
  assert.equal(metadata.excludedNewerDraft,true);
  assert.equal(metadata.productionDeploymentAuthorized,false);
  assert.equal(metadata.ownerApproval,false);
 }finally{await rm(root,{recursive:true,force:true})}
});

test('release gate requires the reviewed inference-only opening coach when checking a real bundle',()=>{
 const files=fixture();
 const result=auditCandidateFiles(files,{expectedInference:pin,expectedOpening:'reviewed read-only coach'});
 assert.ok(result.failures.some(f=>f.code==='OPENING_COACH_DIFFERS_FROM_REVIEWED_INFERENCE_ONLY_SOURCE'));
 files.set('dev-training-opening-review.js','reviewed read-only coach');
 assert.equal(auditCandidateFiles(files,{expectedInference:pin,expectedOpening:'reviewed read-only coach'}).pass,true);
});
