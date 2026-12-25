/* Offline-only production frontend candidate. Never deploys or writes live data.
 * Inputs: exact generated development frontend, private activated weights,
 * reviewed read-only opening adapter. Output MUST be outside the source tree. */
import {readFile,writeFile,mkdir,rm,lstat,realpath} from 'node:fs/promises';
import {join,resolve,dirname,relative,isAbsolute} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {prepareInferenceSource} from './build-training-inference-preview.mjs';
import {auditCandidateFiles,PRODUCTION_AUTHORITY} from './audit-v1-production-bundle.mjs';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
export const PLANNED_INVITE_AUTHORITY='https://gostop-offline-invites.jwshin1.workers.dev';
export const RELEASE_FILES=Object.freeze([
 'app.js','audio-fanfare.js','audio-ppeok.js','audio-shake.js',
 'dev-competitive-join-proof.js','dev-competitive-solo-peer-sync.js','dev-competitive-waiting-overlay.js',
 'dev-friendly-invite-ux.js','dev-fullscreen-return-prompt.js','dev-invites/sw.js','dev-main-ui-integrity.js','dev-offline-invites.js',
 'dev-training-advice-logic.js','dev-training-card-labels.js','dev-training-computer-go-stop.js',
 'dev-training-context-coach.css','dev-training-context-coach.js','dev-training-cpu-go-visibility.css','dev-training-cpu-go-visibility.js',
 'dev-training-dialog-order.js','dev-training-family-capture-priority.js','dev-training-go-stop-advice.js','dev-training-immediate-turn-advice.js',
 'dev-training-model-inference.js','dev-training-opening-evidence.js','dev-training-opening-review.js',
 'dev-training-recommendation-preserver.css','dev-training-recommendation-preserver.js','dev-training-reserved-ppeok-priority.js',
 'dev-training-safe-two-table.js','dev-training-sake-cup-copy.js','dev-training-shaken-priority.js','dev-training-special-advice.css','dev-training-turn-outcomes.js',
 'game-engine.js','gostop-notifications-sw.js','i18n.js','index.html',
 'learn-center-launcher.js','learn-center.css','learn-center.html','learn-center.js','mobile-fullscreen.css','mobile-fullscreen.js',
 'online-client.js','presentation-plan.js','ranked-client.js','runtime-config.js','session-authority.js','styles.css','training-learning-cloud.js','training-locales.js'
]);
const devGuard=String.raw`gostop-dev(?:-[a-z0-9-]+)?\.vercel\.app`;
const releaseGuard=String.raw`(?:www\.)?gostoplive\.com`;
const removeScripts=['dev-training-model-progress.js','training-learning-feedback.js','dev-training-sake-cup-learner.js','dev-training-presentation-diagnostics.js','tutorial-video.js'];
function once(source,anchor,replacement,label){
 if(source.split(anchor).length!==2)throw Error('UNRECOGNIZED_RELEASE_INPUT:'+label);
 return source.replace(anchor,replacement);
}
function stripBetween(source,start,end,replacement,label,{includeEnd=false}={}){
 const a=source.indexOf(start),b=source.indexOf(end,a+start.length);
 if(a<0||b<0||source.indexOf(start,a+1)!==-1)throw Error('UNRECOGNIZED_RELEASE_INPUT:'+label);
 return source.slice(0,a)+replacement+source.slice(b+(includeEnd?end.length:0));
}
export function transformReleaseFiles(input,{inference,opening}){
 const out=new Map();
 if(!input.get('runtime-config.js')?.includes('https://gostop-authority-dev.jwshin1.workers.dev'))throw Error('NON_DEV_INPUT');
 for(const name of RELEASE_FILES){
  let s=input.get(name);
  if(typeof s!=='string')throw Error('MISSING_RELEASE_INPUT:'+name);
  if(name==='training-learning-cloud.js')s=inference;
  else if(name==='dev-training-opening-review.js')s=opening;
  else if(name==='runtime-config.js')s='// V1 public configuration.\nglobalThis.GOSTOP_CONFIG=Object.freeze('+JSON.stringify({serverUrl:PRODUCTION_AUTHORITY})+');\n';
  else if(name==='index.html'){
   for(const script of removeScripts){
    const rx=new RegExp('\\s*<script src="'+script.replaceAll('.','\\.')+'(?:\\?[^"]*)?"><\\/script>','g');
    if([...s.matchAll(rx)].length!==1)throw Error('UNRECOGNIZED_RELEASE_INPUT:'+script);
    s=s.replace(rx,'');
   }
   s=s.replace(/\s*<link rel="stylesheet" href="dev-training-opening-review\.css\?[^"]*">/g,'');
   s=stripBetween(s,'      <section id="tutorialVideoView"','      <nav class="tutorial-nav"','      <div class="tutorial-video-actions"></div>\n','legacy tutorial video');
  }else if(name==='learn-center.html'){
   s=stripBetween(s,'<details class="optional-media section-shell" id="optionalMedia">','\n </details>','', 'optional media',{includeEnd:true});
   s=once(s,'Card artwork: Spenĉjo after Marcus Richert and Louie Mantia Jr., CC BY-SA 4.0.','Card artwork: Spenĉjo after Marcus Richert and Louie Mantia Jr., <a href="https://commons.wikimedia.org/wiki/Category:SVG_Hwatu" target="_blank" rel="noopener noreferrer">source files</a> · <a href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noopener noreferrer">CC BY-SA 4.0</a>. Audio: <a href="https://freesound.org/people/BMacZero/sounds/96127/" target="_blank" rel="noopener noreferrer">BMacZero</a> and <a href="https://github.com/gynura/to_you" target="_blank" rel="noopener noreferrer">gynura / Ninja Adventure</a> (CC0).','art and audio credits');
  }else if(name==='learn-center.js'){
   s=stripBetween(s,'const chips=(items)=>','})();','', 'animated tutorial');
  }else if(name==='dev-training-go-stop-advice.js'){
   s=once(s,'root.GoStopTrainingFeedbackDev?.getStatus?.()?.active','root.GoStopDevOpeningReview?.getStatus?.()?.active','GO/STOP training status');
   s=once(s,'cloud?.inference?.()??cloud?.state?.()','cloud?.inference?.()','GO/STOP read-only model');
  }else if(name==='dev-training-model-inference.js'){
   s=once(s,'cloud?.inference?.()??cloud?.state?.()','cloud?.inference?.()','card read-only model');
  }else if(name==='dev-training-computer-go-stop.js'){
   // Keep the decision policy unchanged, do not persist dev diagnostics on public devices.
   s=once(s,"const localDev=/^(?:"+devGuard+String.raw`|localhost|127\.0\.0\.1)$/.test(root.location?.hostname||'');`,'const localDev=false;','computer trace');
  }else if(name==='dev-offline-invites.js'){
   // Planned production counterpart: package only, do NOT call or provision it.
   s=once(s,'https://gostop-offline-invites-dev.jwshin1.workers.dev',PLANNED_INVITE_AUTHORITY,'invite origin');
   s=once(s,'https://gostop-authority-dev.jwshin1.workers.dev',PRODUCTION_AUTHORITY,'invite social origin');
   s=s.replaceAll('development account','account').replaceAll('gostop-dev-request-','gostop-live-request-').replaceAll('gostop-dev-notification-test','gostop-live-notification-test').replaceAll('gostop-dev-invite-closed','gostop-live-invite-closed');
  }else if(name==='dev-invites/sw.js'){
   s=s.replaceAll('gostop-dev-request-','gostop-live-request-').replaceAll('gostop-dev-invite-closed','gostop-live-invite-closed');
  }
  if(name.endsWith('.js')&&s.includes(devGuard))s=s.replaceAll(devGuard,releaseGuard);
  out.set(name,s);
 }
 return out;
}
const inside=(a,b)=>{const r=relative(a,b);return r===''||(!r.startsWith('..')&&!isAbsolute(r));};
export async function buildV1Release(dist,snapshot,manifest,output,{acceptLastActivated=false}={}){
 const out=resolve(output),parent=await realpath(dirname(out));
 if(inside(await realpath(root),parent))throw Error('IN_REPOSITORY_RELEASE_FORBIDDEN');
 try{await lstat(out);throw Error('RELEASE_ALREADY_EXISTS');}catch(e){if(e.code!=='ENOENT')throw e;}
 const inference=await prepareInferenceSource(snapshot,manifest,{acceptLastActivated});
 const opening=await readFile(join(root,'release-site/training-opening-inference.js'),'utf8');
 const input=new Map();
 for(const name of RELEASE_FILES){const p=join(dist,name);if(!(await lstat(p)).isFile())throw Error('INVALID_RELEASE_INPUT:'+name);input.set(name,await readFile(p,'utf8'));}
 const files=transformReleaseFiles(input,{inference,opening});
 const report=auditCandidateFiles(files,{expectedInference:inference,expectedOpening:opening});
 if(!report.pass)throw Error('STATIC_PREFLIGHT_FAILED:'+JSON.stringify(report.failures));
 await mkdir(out,{mode:0o700});
 try{
  for(const [name,s] of files){const path=join(out,name);await mkdir(dirname(path),{recursive:true,mode:0o700});await writeFile(path,s,{mode:0o600,flag:'wx'});}
  return {output:out,fileCount:files.size,version:snapshot.version,staticPreflight:report,inviteEndpointProvisioningVerified:false,productionDeploymentAuthorized:false};
 }catch(e){await rm(out,{recursive:true,force:true});throw e;}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 const [dist,snap,man,out,flag,...extra]=process.argv.slice(2);
 if(!dist||!snap||!man||!out||extra.length||(flag&&flag!=='--accept-last-activated')){console.error('Usage: node scripts/build-v1-release.mjs <dev-dist> <snapshot> <manifest> <new-private-dir> [--accept-last-activated]');process.exitCode=2;}
 else try{console.log(JSON.stringify(await buildV1Release(dist,JSON.parse(await readFile(snap,'utf8')),JSON.parse(await readFile(man,'utf8')),out,{acceptLastActivated:flag==='--accept-last-activated'}),null,2));}
 catch(e){console.error('RELEASE CANDIDATE BLOCKED:',e.message);process.exitCode=1;}
}
