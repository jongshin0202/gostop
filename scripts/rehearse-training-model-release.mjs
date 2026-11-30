/* Pure offline rehearsal of a model bundle. Does not deploy or read account credentials. */
import {readFile,writeFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {verifyStagedRelease,guardedCardAdvice,openingShadow,guardedGoStop,
 specialShadow} from '../training-learning/release-candidate-runtime.mjs';
const require=createRequire(import.meta.url);
const {evaluate}=require('../dev-site/training-model-inference.js');
const {modelChoice}=require('../dev-site/training-go-stop-advice.js');
const [jsonPath,manifestPath,outputPath]=process.argv.slice(2);
if(!jsonPath||!manifestPath||!outputPath){
 console.error('Usage: node scripts/rehearse-training-model-release.mjs <snapshot> <manifest> <private-report>');
 process.exitCode=2;
}else try{
 const snapshot=JSON.parse(await readFile(jsonPath,'utf8'));
 const manifest=JSON.parse(await readFile(manifestPath,'utf8'));
 const candidate=await verifyStagedRelease(snapshot,manifest);
 const deck=[
  {id:'m1-1',month:1,type:'bright',flags:[]},
  {id:'m1-3',month:1,type:'pi',flags:[]},
  {id:'m2-1',month:2,type:'animal',flags:['godori']},
  {id:'m2-3',month:2,type:'pi',flags:[]},
  {id:'m5-1',month:5,type:'animal',flags:[]},
  {id:'m5-3',month:5,type:'pi',flags:[]},
  {id:'m6-1',month:6,type:'animal',flags:[]},
  {id:'m6-3',month:6,type:'pi',flags:[]},
  {id:'m6-4',month:6,type:'pi',flags:[]}
 ];
 const checks=[];
 function verify(name,predicate){
  if(!predicate)throw Error('SAFETY_REHEARSAL_FAILED:'+name);
  checks.push(name);
 }
 verify('active-card-model-enabled',candidate.enabled.card===true);
 verify('opening-model-enabled',candidate.enabled.opening===true);
 verify('undertrained-go-stop-disabled',candidate.enabled.goStop===false);
 verify('undertrained-special-disabled',candidate.enabled.special===false);
 const bright=guardedCardAdvice(candidate,{handIds:['m1-3','m5-3'],
  floorIds:['m1-1','m5-1'],deck,recommendedHandId:'m1-3',recommendedFloorId:'m1-1'},evaluate);
 verify('bright-capture-not-demoted',bright===null);
 const reserved=guardedCardAdvice(candidate,{handIds:['m6-3','m6-4','m5-3'],
  floorIds:['m6-1','m5-1'],deck,recommendedHandId:'m6-3',recommendedFloorId:'m6-1'},evaluate);
 verify('locked-family-priority-protected',reserved===null);
 verify('opening-legal-strategies-only',
  ['brights','singles'].includes(openingShadow(candidate,Array(12).fill(.5),['brights','singles'])?.strategy));
 verify('invalid-opening-strategy-denied',
  openingShadow(candidate,Array(12).fill(.5),['invented'])===null);
 verify('special-action-disabled',
  specialShadow(candidate,{kind:'bomb',bombReady:true},['bomb','playOne'])===null);
 const riskContext={playerScore:7,opponentScore:6,remainingCards:3,goCount:0,hasMatch:false};
 const rawGo=modelChoice(candidate.models.goStop,riskContext);
 verify('authoritative-risk-overrides-raw-model',
  guardedGoStop(candidate,'go','stop')==='stop');
 verify('no-risk-go-stop-baseline-preserved',
  guardedGoStop(candidate,'stop',null)==='stop');
 const report={schema:'gostop-training-release-rehearsal/v1',
  modelVersion:candidate.version,sha256:candidate.sha256,mode:candidate.mode,
  enabledFamilies:candidate.enabled,excludedNewerDraft:candidate.excludedNewerDraft,
  passed:checks.length,checks,rawGoStopHighRiskExample:rawGo,
  accuracyMeasured:false,productionActivated:false,
  acceptance:'ADDITIONAL_HOLDOUT_AND_DEVICE_VERIFICATION_REQUIRED'};
 await writeFile(outputPath,JSON.stringify(report,null,2)+'\n',{flag:'wx',mode:0o600});
 console.log(JSON.stringify({ok:true,version:report.modelVersion,passed:report.passed,
  enabled:report.enabledFamilies,productionActivated:false}));
}catch(error){console.error('RELEASE REHEARSAL BLOCKED:',error.message);process.exitCode=1;}
