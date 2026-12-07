/* Read-only release snapshot. No player identifiers, feedback or game IDs. */
export const SNAPSHOT_SCHEMA='gostop-training-weights/v1';
const specs={card:[16,8],special:[16,8],opening:[8,12,6],goStop:[16,8]};
const specsV2={...specs,sakeCup:[16,8]};
const SCHEMA_V2='gostop-training-weights/v2';
const count=n=>Number.isSafeInteger(n)&&n>=0;
const row=(r,n,b)=>Array.isArray(r)&&r.length===n&&r.every(x=>typeof x==='number'&&Number.isFinite(x)&&Math.abs(x)<=b);
function clean(m,type){
 const s=specsV2[type];if(!m||!count(m.examples))return null;
 const ok=type==='opening'?Array.isArray(m.weights)&&m.weights.length===s[0]&&m.weights.every(r=>row(r,s[1],s[2])):row(m.weights,s[0],s[1]);
 return ok?{examples:m.examples,weights:type==='opening'?m.weights.map(r=>[...r]):[...m.weights]}:null;
}
export function prepareReleaseSnapshot(summary={},active={},draft={}){
 const version=summary.developmentModelVersion;
 if(!Number.isSafeInteger(version)||version<1||typeof summary.lastDevelopmentModelUpdateAt!=='string'||!Number.isFinite(Date.parse(summary.lastDevelopmentModelUpdateAt)))return {ok:false,error:'NO_ACTIVATED_MODEL'};
 const models={};
 const extended=(active.sakeCup?.examples||0)>0||(draft.sakeCup?.examples||0)>0;
 const selectedSpecs=extended?specsV2:specs;
 for(const type of Object.keys(selectedSpecs)){models[type]=clean(active[type],type);if(!models[type])return {ok:false,error:'INVALID_ACTIVE_'+type.toUpperCase()};}
 if(!Object.values(models).some(m=>m.examples>0))return {ok:false,error:'NO_TRAINED_EXAMPLES'};
 const pending=Object.keys(selectedSpecs).some(type=>count(draft[type]?.examples)&&draft[type].examples>models[type].examples);
 const payload={schema:extended?SCHEMA_V2:SNAPSHOT_SCHEMA,source:'isolated-development-training',version,
  activatedAt:summary.lastDevelopmentModelUpdateAt,
  completedGamesAtActivation:summary.lastDevelopmentModelUpdateAtGame||0,
  completedGamesNow:count(summary.completedGames)?summary.completedGames:0,
  pendingUnactivatedWeights:pending,readyForValidation:!pending,models};
 if(!validateReleasePayload(payload))return {ok:false,error:'INVALID_SNAPSHOT_METADATA'};
 return {ok:true,payload};
}
export async function snapshotDigest(payload){
 const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(payload)));
 return [...new Uint8Array(hash)].map(b=>b.toString(16).padStart(2,'0')).join('');
}
export function validateReleasePayload(p){
 if(!p||![SNAPSHOT_SCHEMA,SCHEMA_V2].includes(p.schema)||p.source!=='isolated-development-training'||!Number.isSafeInteger(p.version)||p.version<1||
 typeof p.activatedAt!=='string'||!Number.isFinite(Date.parse(p.activatedAt))||
 !count(p.completedGamesAtActivation)||!count(p.completedGamesNow)||p.completedGamesNow<p.completedGamesAtActivation||
 typeof p.pendingUnactivatedWeights!=='boolean'||p.readyForValidation!==!p.pendingUnactivatedWeights)return false;
 const selectedSpecs=p.schema===SCHEMA_V2?specsV2:specs;
 if(!p.models||Object.keys(p.models).sort().join(',')!==Object.keys(selectedSpecs).sort().join(','))return false;
 return Object.keys(selectedSpecs).every(type=>clean(p.models[type],type)&&Object.keys(p.models[type]).sort().join(',')==='examples,weights')&&Object.values(p.models).some(m=>m.examples>0);
}
