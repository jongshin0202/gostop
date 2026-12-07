'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm');
const {mkdtemp,writeFile,readFile,rm,mkdir,access}=require('node:fs/promises');
const {tmpdir}=require('node:os'),{join}=require('node:path');
async function bundle(){
 const {prepareReleaseSnapshot,snapshotDigest}=await import('../training-learning/release-snapshot.mjs');
 const models={card:{examples:84,weights:Array(16).fill(.5)},opening:{examples:86,weights:Array.from({length:8},()=>Array(12).fill(.2))},special:{examples:2,weights:Array(16).fill(0)},goStop:{examples:9,weights:Array(16).fill(0)}};
 const payload=prepareReleaseSnapshot({developmentModelVersion:8,lastDevelopmentModelUpdateAt:'2026-12-06T19:24:27.462Z',lastDevelopmentModelUpdateAtGame:90,completedGames:90},models,models).payload;
 const sha256=await snapshotDigest(payload),snapshot={...payload,sha256};
 const manifest={schema:'gostop-training-release-candidate/v1',sourceSnapshotSha256:sha256,modelVersion:8,activatedAt:payload.activatedAt,modelExamples:Object.fromEntries(Object.entries(models).map(([k,v])=>[k,v.examples])),pendingDraftExcluded:false,modelFile:'gostop-training-v8-'+sha256.slice(0,16)+'.json',evaluation:'NOT_RUN',ownerApproval:'NOT_GRANTED',productionDeploymentAuthorized:false};
 return {snapshot,manifest};
}
test('private release runtime exposes only immutable eligible Card/Opening inference, never feedback',async()=>{
 const {prepareInferenceSource}=await import('../scripts/build-training-inference-preview.mjs');
 const {snapshot,manifest}=await bundle(),source=await prepareInferenceSource(snapshot,manifest);
 const ctx=vm.createContext({});vm.runInContext(source,ctx);
 const api=ctx.GoStopTrainingCloud;
 assert.deepEqual(Object.keys(api),['inference']);
 const response=await api.inference();
 assert.equal(response.developmentModelVersion,8);
 assert.equal(response.activeCardModel.examples,84);assert.equal(response.activeOpeningModel.examples,86);
 assert.equal(response.activeGoStopModel,null);assert.equal(response.activeSpecialModel,null);assert.equal(response.activeSakeCupModel,null);
 response.activeCardModel.weights[0]=999;
 assert.equal((await api.inference()).activeCardModel.weights[0],.5);
 assert.doesNotMatch(source,/workers\.dev|authorization|localStorage|feedback|fetch\(/);
 await assert.rejects(()=>prepareInferenceSource({...snapshot,version:9},manifest),/TAMPERED/);
});
test('private preview strips learning writes and retains development backend; refuses repository output',async()=>{
 const {buildInferencePreview}=await import('../scripts/build-training-inference-preview.mjs');
 const {snapshot,manifest}=await bundle();
 const dir=await mkdtemp(join(tmpdir(),'gostop-inference-preview-')),dist=join(dir,'dist'),out=join(dir,'private');
 try{
  await mkdir(dist);
  await writeFile(join(dist,'index.html'),'<script src="training-learning-cloud.js?v=1"></script><script src="training-learning-feedback.js?v=1"></script><script src="dev-training-model-progress.js?v=1"></script>');
  await writeFile(join(dist,'runtime-config.js'),'globalThis.GOSTOP_CONFIG={serverUrl:"https://gostop-authority-dev.jwshin1.workers.dev"}');
  for(const name of ['training-learning-cloud.js','training-learning-feedback.js','dev-training-model-progress.js','training-model-status.html','training-model-status.js'])await writeFile(join(dist,name),'original');
  const result=await buildInferencePreview(snapshot,manifest,out,{dist});
  assert.equal(result.productionDeploymentAuthorized,false);
  assert.doesNotMatch(await readFile(join(out,'index.html'),'utf8'),/training-learning-feedback|dev-training-model-progress/);
  await assert.rejects(()=>access(join(out,'training-learning-feedback.js')),/ENOENT/);
  assert.equal(await readFile(join(dist,'training-learning-feedback.js'),'utf8'),'original');
  await assert.rejects(()=>buildInferencePreview(snapshot,manifest,out,{dist}),/PREVIEW_ALREADY_EXISTS/);
  await assert.rejects(()=>buildInferencePreview(snapshot,manifest,join(process.cwd(),'unsafe-preview'),{dist}),/IN_REPOSITORY_PREVIEW_FORBIDDEN/);
 }finally{await rm(dir,{recursive:true,force:true});}
});
