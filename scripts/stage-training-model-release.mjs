/* Offline-only production CANDIDATE packager. NEVER deploys, uploads or changes live state. */
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {resolve,join,dirname} from 'node:path';
import {pathToFileURL,fileURLToPath} from 'node:url';
import {validateReleasePayload,snapshotDigest} from '../training-learning/release-snapshot.mjs';
export async function stageTrainingRelease(inputPath,outputDirectory,{allowPendingDraft=false}={}){
 const value=JSON.parse(await readFile(inputPath,'utf8'));
 if(!value||Object.keys(value).sort().join(',')!==
  'activatedAt,completedGamesAtActivation,completedGamesNow,models,pendingUnactivatedWeights,readyForValidation,schema,sha256,source,version')
  throw Error('REJECTED_EXTRA_OR_MISSING_SNAPSHOT_FIELDS');
 const {sha256,...payload}=value;
 if(!validateReleasePayload(payload)||!/^[a-f0-9]{64}$/.test(sha256)||
  sha256!==await snapshotDigest(payload))throw Error('REJECTED_INVALID_OR_TAMPERED_SNAPSHOT');
 if(payload.pendingUnactivatedWeights&&!allowPendingDraft)
  throw Error('REJECTED_PENDING_DRAFT_WEIGHTS: use explicit --accept-last-activated to stage only active weights');
 const out=resolve(outputDirectory),repoRoot=resolve(dirname(fileURLToPath(import.meta.url)),'..');
 if(out===repoRoot||out.startsWith(repoRoot+'/'))
  throw Error('REJECTED_IN_REPOSITORY_STAGING: use a safe directory outside the source repository');
 const short=sha256.slice(0,16),version=payload.version;
 const base='gostop-training-v'+version+'-'+short;
 const manifest={schema:'gostop-training-release-candidate/v1',
  sourceSnapshotSha256:sha256,modelVersion:version,activatedAt:payload.activatedAt,
  modelExamples:Object.fromEntries(Object.entries(payload.models).map(([k,v])=>[k,v.examples])),
  pendingDraftExcluded:payload.pendingUnactivatedWeights,
  modelFile:base+'.json',evaluation:'NOT_RUN',ownerApproval:'NOT_GRANTED',
  productionDeploymentAuthorized:false};
 await mkdir(out,{recursive:true,mode:0o700});
 await writeFile(join(out,base+'.json'),JSON.stringify(value,null,2)+'\n',{flag:'wx',mode:0o600});
 await writeFile(join(out,base+'.manifest.json'),JSON.stringify(manifest,null,2)+'\n',{flag:'wx',mode:0o600});
 return {manifest,path:join(out,base+'.json'),manifestPath:join(out,base+'.manifest.json')};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 const [input,output,flag]=process.argv.slice(2);
 if(!input||!output||flag&&!['--accept-last-activated'].includes(flag)){
  console.error('Usage: node scripts/stage-training-model-release.mjs <snapshot.json> <staging-dir> [--accept-last-activated]');
  process.exitCode=2;
 }else try{
  const staged=await stageTrainingRelease(input,output,{allowPendingDraft:flag==='--accept-last-activated'});
  console.log(JSON.stringify(staged,null,2));
 }catch(error){console.error('MODEL CANDIDATE NOT STAGED:',error.message);process.exitCode=1;}
}
