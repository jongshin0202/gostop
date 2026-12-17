/* Offline-only V1 publication safety gate. Never writes or deploys anything.
 * The exact release snapshot stays outside Git. A green result validates the
 * bundle's isolation contract, NOT gameplay/device acceptance or authority to deploy. */
import {readFile,lstat,readdir} from 'node:fs/promises';
import {resolve,join,relative} from 'node:path';
import {pathToFileURL} from 'node:url';
import {prepareInferenceSource} from './build-training-inference-preview.mjs';
export const PRODUCTION_AUTHORITY='https://gostop-authority.jwshin1.workers.dev';
export const REQUIRED_FILES=Object.freeze([
 'index.html','app.js','game-engine.js','online-client.js','ranked-client.js',
 'session-authority.js','styles.css','runtime-config.js','training-learning-cloud.js',
 'dev-training-advice-logic.js','dev-training-card-labels.js','dev-training-model-inference.js',
 'dev-training-recommendation-preserver.js','dev-training-immediate-turn-advice.js',
 'dev-training-opening-evidence.js','dev-training-opening-review.js','dev-training-go-stop-advice.js',
 'dev-training-computer-go-stop.js','dev-training-family-capture-priority.js',
 'dev-training-context-coach.js','dev-training-safe-two-table.js','dev-training-shaken-priority.js',
 'dev-competitive-solo-peer-sync.js','dev-friendly-invite-ux.js','dev-competitive-join-proof.js',
 'dev-offline-invites.js','dev-invites/sw.js','learn-center.html','learn-center-launcher.js'
]);
const forbiddenFile=/^(?:admin(?:-dev-portal|\b|\/)|server\/|training-learning\/|training-model-status\.|training-learning-feedback\.js|dev-training-model-progress\.js|dev-training-presentation-diagnostics\.js|dev-training-sake-cup-learner\.js|\.git(?:\/|$)|\.env(?:\.|$)|.*\.(?:toml|map)$|media\/tutorial\/.*\.mp4$)/i;
const devNetwork=/https?:\/\/(?:gostop-(?:authority|training-learning|offline-invites)-dev\.[^/\s"'<>]+|gostop-dev(?:-[a-z0-9-]+)?\.vercel\.app)(?:[/:?#]|$)/i;
const learningMutation=/\bGoStopTrainingFeedbackDev\b|\/api\/training\/(?:feedback|special-feedback|opening-feedback|finish|state|release-snapshot|inference|go-stop-feedback|sake-cup-feedback)|\bGoStopTrainingCloud\s*\.\s*(?:state|feedback|finish|openingFeedback|specialFeedback|releaseSnapshot)\b/;
export function auditCandidateFiles(files,{expectedInference,expectedOpening}={}){
 const failures=[];
 const fail=(code,path)=>failures.push({code,path});
 for(const path of REQUIRED_FILES)if(!files.has(path))fail('MISSING_REQUIRED_RELEASE_FILE',path);
 if(typeof expectedInference!=='string'||!expectedInference.length)
  fail('PINNED_MODEL_NOT_VERIFIED','training-learning-cloud.js');
 else if(files.get('training-learning-cloud.js')!==expectedInference)
  fail('INFERENCE_SHIM_DIFFERS_FROM_VERIFIED_SNAPSHOT','training-learning-cloud.js');
 if(expectedOpening!==undefined&&(typeof expectedOpening!=='string'||files.get('dev-training-opening-review.js')!==expectedOpening))
  fail('OPENING_COACH_DIFFERS_FROM_REVIEWED_INFERENCE_ONLY_SOURCE','dev-training-opening-review.js');
 for(const [path,source] of files){
  if(forbiddenFile.test(path))fail('DEVELOPMENT_ADMIN_OR_DEFERRED_ASSET',path);
  if(typeof source!=='string')continue;
  if(devNetwork.test(source))fail('DEVELOPMENT_NETWORK_ORIGIN',path);
  if(learningMutation.test(source))fail('LEARNING_OR_EXPERT_INTERFACE',path);
  if(path.endsWith('.html')&&/media\/tutorial\/[^"'\s<>]+\.mp4/i.test(source))fail('DEFERRED_VIDEO_REFERENCE',path);
  // Existing module guards must be explicitly adapted for both public web hosts
  // before production use, rather than silently doing nothing on the live URL.
  if(path.endsWith('.js')&&path!=='runtime-config.js'&&/location\.hostname/.test(source)&&
    /gostop-dev/.test(source)&&!/gostoplive(?:\\?\.)com/.test(source))
   fail('DEVELOPMENT_ONLY_HOST_GATE',path);
 }
 const runtime=files.get('runtime-config.js')||'';
 const match=/globalThis\.GOSTOP_CONFIG\s*=\s*Object\.freeze\((\{[^;]*\})\);/.exec(runtime);
 let config=null;try{config=JSON.parse(match?.[1]||'null');}catch{}
 if(!config||Object.keys(config).length!==1||config.serverUrl!==PRODUCTION_AUTHORITY)
  fail('INVALID_PRODUCTION_AUTHORITY','runtime-config.js');
 const html=files.get('index.html')||'';
 for(const path of REQUIRED_FILES.filter(x=>x.endsWith('.js')&&!x.startsWith('dev-invites/')&&x!=='learn-center-launcher.js')){
  if(!html.includes(path))fail('RELEASE_SCRIPT_NOT_LOADED',path);
 }
 if(!html.includes('learn-center-launcher.js'))fail('LEARNING_CENTER_NOT_LOADED','index.html');
 for(const m of html.matchAll(/<(?:script|link)\b[^>]*?\b(?:src|href)=["']([^"']+)["']/gi)){
  const path=m[1].split(/[?#]/)[0].replace(/^\.\//,'').replace(/^\//,'');
  if(path&&!/^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(m[1])&&!files.has(path))
   fail('MISSING_REFERENCED_ASSET',path);
 }
 return {schema:'gostop-v1-static-preflight/v1',pass:failures.length===0,failures,
  productionDeploymentAuthorized:false};
}
async function collect(root,dir=root,result=new Map()){
 for(const name of await readdir(dir)){
  const path=join(dir,name),rel=relative(root,path).replaceAll('\\','/');
  const stat=await lstat(path);
  if(stat.isSymbolicLink())throw Error('SYMLINK_FORBIDDEN: '+rel);
  if(stat.isDirectory())await collect(root,path,result);
  else if(stat.isFile())result.set(rel,/\.(?:js|mjs|html|css|json|txt|vtt)$/i.test(name)?await readFile(path,'utf8'):null);
  else throw Error('UNEXPECTED_FILE_TYPE: '+rel);
 }
 return result;
}
export async function auditProductionBundle(directory,snapshot,manifest,{acceptLastActivated=false}={}){
 const expectedInference=await prepareInferenceSource(snapshot,manifest,{acceptLastActivated});
 const expectedOpening=await readFile(new URL('../release-site/training-opening-inference.js',import.meta.url),'utf8');
 return auditCandidateFiles(await collect(resolve(directory)),{expectedInference,expectedOpening});
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 const [dir,snapshotPath,manifestPath,flag,...extra]=process.argv.slice(2);
 if(!dir||!snapshotPath||!manifestPath||extra.length||(flag&&flag!=='--accept-last-activated')){console.error('Usage: node scripts/audit-v1-production-bundle.mjs <private-bundle-dir> <snapshot.json> <manifest.json> [--accept-last-activated]');process.exitCode=2;}
 else try{
  const result=await auditProductionBundle(dir,JSON.parse(await readFile(snapshotPath,'utf8')),JSON.parse(await readFile(manifestPath,'utf8')),{acceptLastActivated:flag==='--accept-last-activated'});
  console.log(JSON.stringify(result,null,2));if(!result.pass)process.exitCode=1;
 }catch(error){console.error('RELEASE GATE BLOCKED:',error.message);process.exitCode=1;}
}
