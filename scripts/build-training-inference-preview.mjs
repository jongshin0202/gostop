/* Offline release rehearsal ONLY. Builds an inference-only preview from
 * DEVELOPMENT dist, using the DEVELOPMENT backend. Never deploys anything. */
import {readFile,writeFile,mkdir,cp,rm,realpath,access,readdir} from 'node:fs/promises';
import {resolve,dirname,join,relative,isAbsolute} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {verifyStagedRelease} from '../training-learning/release-candidate-runtime.mjs';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const inside=(parent,child)=>{const rel=relative(parent,child);return rel===''||(!rel.startsWith('..')&&!isAbsolute(rel));};
export async function prepareInferenceSource(snapshot,manifest,{acceptLastActivated=false}={}){
 const candidate=await verifyStagedRelease(snapshot,manifest);
 if(candidate.excludedNewerDraft&&acceptLastActivated!==true)throw Error('PENDING_DRAFT_RELEASE_BLOCKED');
 const model=key=>candidate.enabled[key]?{version:candidate.version,examples:candidate.models[key].examples,weights:candidate.models[key].weights}:null;
 // Only Card and Opening are eligible for the current candidate validation.
 const response={ok:true,developmentModelVersion:candidate.version,
  activeCardModel:model('card'),activeOpeningModel:model('opening'),
  activeGoStopModel:null,activeSpecialModel:null,activeSakeCupModel:null};
 return "'use strict';\n(()=>{const snapshot="+JSON.stringify(response)+";"+
  "Object.defineProperty(globalThis,'GoStopTrainingCloud',{value:Object.freeze({"+
  "inference:async()=>JSON.parse(JSON.stringify(snapshot))}),writable:false,configurable:false});})();\n";
}
export async function buildInferencePreview(snapshot,manifest,output,{dist=join(root,'dev-site/dist'),acceptLastActivated=false}={}){
 const source=await prepareInferenceSource(snapshot,manifest,{acceptLastActivated});
 const out=resolve(output);
 if(inside(root,out))throw Error('IN_REPOSITORY_PREVIEW_FORBIDDEN');
 const parent=await realpath(dirname(out));
 if(inside(await realpath(root),parent))throw Error('IN_REPOSITORY_PREVIEW_FORBIDDEN');
 try{await access(out);throw Error('PREVIEW_ALREADY_EXISTS');}catch(error){if(error.code!=='ENOENT')throw error;}
 const html=await readFile(join(dist,'index.html'),'utf8'),config=await readFile(join(dist,'runtime-config.js'),'utf8');
 if(!config.includes('https://gostop-authority-dev.jwshin1.workers.dev')||!html.includes('training-learning-cloud.js'))
  throw Error('UNVERIFIED_DEVELOPMENT_BUILD');
 await mkdir(out,{mode:0o700});
 try{
  for(const name of await readdir(dist))await cp(join(dist,name),join(out,name),{recursive:true,force:false,errorOnExist:true,dereference:true});
  const rewritten=html.replace(/\s*<script src="(?:training-learning-feedback|dev-training-model-progress)\.js\?[^"]*"><\/script>/g,'');
  if(rewritten.includes('training-learning-feedback.js')||rewritten.includes('dev-training-model-progress.js'))
   throw Error('FEEDBACK_SCRIPT_REMOVAL_FAILED');
  await writeFile(join(out,'index.html'),rewritten);
  await writeFile(join(out,'training-learning-cloud.js'),source);
  for(const name of ['training-learning-feedback.js','dev-training-model-progress.js','training-model-status.html','training-model-status.js'])
   await rm(join(out,name),{force:true});
  await writeFile(join(out,'RELEASE-PREVIEW.json'),JSON.stringify({
   schema:'gostop-private-inference-preview/v1',version:snapshot.version,sourceSnapshotSha256:snapshot.sha256,
   mode:'DEVELOPMENT_BACKEND_INFERENCE_ONLY',excludedNewerDraft:snapshot.pendingUnactivatedWeights,ownerApproval:false,productionDeploymentAuthorized:false
  },null,2)+'\n');
  return {output:out,version:snapshot.version,productionDeploymentAuthorized:false};
 }catch(error){await rm(out,{recursive:true,force:true});throw error;}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 const [snapshot,manifest,out,flag,...extra]=process.argv.slice(2);
 if(!snapshot||!manifest||!out||extra.length||(flag&&flag!=='--accept-last-activated')){console.error('Usage: node dev-site/build.mjs then node scripts/build-training-inference-preview.mjs <snapshot> <manifest> <new-private-dir> [--accept-last-activated]');process.exitCode=2;}
 else try{console.log(await buildInferencePreview(JSON.parse(await readFile(snapshot,'utf8')),JSON.parse(await readFile(manifest,'utf8')),out,{acceptLastActivated:flag==='--accept-last-activated'}));}
 catch(error){console.error('PREVIEW BLOCKED:',error.message);process.exitCode=1;}
}
