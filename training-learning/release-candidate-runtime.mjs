/* Offline-only, immutable, guarded release rehearsal. No live side effects. */
import {validateReleasePayload,snapshotDigest} from './release-snapshot.mjs';
import {OpeningStrategyRanker,validEvidence} from './opening-learner.mjs';
import {SpecialDecisionRanker,legalSpecialActions} from './special-learner.mjs';
export const RELEASE_FAMILY_MINIMUMS=Object.freeze({card:10,opening:20,goStop:20,special:10});
const fields=(o,keys)=>o&&Object.keys(o).sort().join(',')===keys.sort().join(',');
export async function verifyStagedRelease(snapshot,manifest){
 if(!fields(snapshot,['schema','source','version','activatedAt','completedGamesAtActivation',
   'completedGamesNow','pendingUnactivatedWeights','readyForValidation','models','sha256']))
  throw Error('INVALID_SNAPSHOT_FIELDS');
 const {sha256,...payload}=snapshot;
 if(typeof sha256!=='string'||!/^[0-9a-f]{64}$/.test(sha256)||
  !validateReleasePayload(payload)||sha256!==await snapshotDigest(payload))
  throw Error('INVALID_OR_TAMPERED_SNAPSHOT');
 if(!fields(manifest,['schema','sourceSnapshotSha256','modelVersion','activatedAt',
   'modelExamples','pendingDraftExcluded','modelFile','evaluation','ownerApproval',
   'productionDeploymentAuthorized'])||
  manifest.schema!=='gostop-training-release-candidate/v1'||
  manifest.sourceSnapshotSha256!==sha256||manifest.modelVersion!==payload.version||
  manifest.activatedAt!==payload.activatedAt||
  manifest.pendingDraftExcluded!==payload.pendingUnactivatedWeights||
  manifest.modelFile!=='gostop-training-v'+payload.version+'-'+sha256.slice(0,16)+'.json'||
  manifest.productionDeploymentAuthorized!==false||
  manifest.ownerApproval!=='NOT_GRANTED'||manifest.evaluation!=='NOT_RUN')
  throw Error('INVALID_RELEASE_MANIFEST');
 if(!fields(manifest.modelExamples,Object.keys(payload.models))||
  Object.entries(payload.models).some(([key,m])=>manifest.modelExamples[key]!==m.examples))
  throw Error('MODEL_COUNTS_MISMATCH');
 const enabled=Object.fromEntries(Object.entries({...RELEASE_FAMILY_MINIMUMS,...(payload.models.sakeCup?{sakeCup:10}:{})})
  .map(([key,minimum])=>[key,payload.models[key].examples>=minimum]));
 const models=Object.fromEntries(Object.entries(payload.models).map(([key,m])=>
  [key,Object.freeze({examples:m.examples,weights:Object.freeze(
   key==='opening'?m.weights.map(row=>Object.freeze([...row])):[...m.weights])})]));
 return Object.freeze({mode:'OFFLINE_SHADOW_ONLY',version:payload.version,sha256,
  activatedAt:payload.activatedAt,excludedNewerDraft:payload.pendingUnactivatedWeights,
  enabled:Object.freeze(enabled),models:Object.freeze(models)});
}
// Existing protected visible-card evaluator must decide legality and strategic tier.
export function guardedCardAdvice(candidate,visible,protectedEvaluator){
 if(candidate?.mode!=='OFFLINE_SHADOW_ONLY'||!candidate.enabled.card||
  typeof protectedEvaluator!=='function')return null;
 return protectedEvaluator({...visible,model:{version:candidate.version,...candidate.models.card}})||null;
}
// Opening model is an observation only, restricted to independently legal strategies.
export function openingShadow(candidate,evidence,legalStrategies){
 if(candidate?.mode!=='OFFLINE_SHADOW_ONLY'||!candidate.enabled.opening||
  !validEvidence(evidence)||!Array.isArray(legalStrategies)||!legalStrategies.length||
  new Set(legalStrategies).size!==legalStrategies.length)return null;
 const allow=new Set(legalStrategies);
 try{
  const matches=new OpeningStrategyRanker(candidate.models.opening).predict(evidence)
   .filter(x=>allow.has(x.strategy));
  return matches.length===allow.size?matches[0]||null:null;
 }catch{return null;}
}
// Preserve authoritative risk conclusion. Learned GO/STOP never overrides risk or baseline.
export function guardedGoStop(candidate,baseline,authoritativeRisk){
 if(!['go','stop'].includes(baseline))return null;
 if(['go','stop'].includes(authoritativeRisk))return authoritativeRisk;
 return baseline;
}
// Suggestions only. Never execute shake/bomb directly; require ample trained examples.
export function specialShadow(candidate,context,legalActions){
 if(candidate?.mode!=='OFFLINE_SHADOW_ONLY'||!candidate.enabled.special||
  !Array.isArray(legalActions)||legalActions.length!==2||
  new Set(legalActions).size!==2)return null;
 const legal=legalSpecialActions(context);
 if(legal.length!==2||legal.some(x=>!legalActions.includes(x)))return null;
 try{
  const action=new SpecialDecisionRanker(candidate.models.special).rank(context)?.action;
  return legal.includes(action)?action:null;
 }catch{return null;}
}
