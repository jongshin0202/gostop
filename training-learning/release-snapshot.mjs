/* Read-only release snapshot. No player identifiers, feedback or game IDs. */
export const SNAPSHOT_SCHEMA='gostop-training-weights/v1';
const specs={card:[16,8],special:[16,8],opening:[8,12,6],goStop:[16,8]};
const count=n=>Number.isSafeInteger(n)&&n>=0;
const row=(r,n,b)=>Array.isArray(r)&&r.length===n&&r.every(x=>typeof x==='number'&&Number.isFinite(x)&&Math.abs(x)<=b);
function clean(m,type){
 const s=specs[type];if(!m||!count(m.examples))return null;
 const ok=type==='opening'?Array.isArray(m.weights)&&m.weights.length===s[0]&&m.weights.every(r=>row(r,s[1],s[2])):row(m.weights,s[0],s[1]);
 return ok?{examples:m.examples,weights:type==='opening'?m.weights.map(r=>[...r]):[...m.weights]}:null;
}
export function prepareReleaseSnapshot(summary={},active={},draft={}){
 const version=summary.developmentModelVersion;
 if(!Number.isSafeInteger(version)||version<1||typeof summary.lastDevelopmentModelUpdateAt!=='string'||!Number.isFinite(Date.parse(summary.lastDevelopmentModelUpdateAt)))return {ok:false,error:'NO_ACTIVATED_MODEL'};
 const models={};
 for(const type of Object.keys(specs)){models[type]=clean(active[type],type);if(!models[type])return {ok:false,error:'INVALID_ACTIVE_'+type.toUpperCase()};}
 if(!Object.values(models).some(m=>m.examples>0))return {ok:false,error:'NO_TRAINED_EXAMPLES'};
 const pending=Object.keys(specs).some(type=>count(draft[type]?.examples)&&draft[type].examples>models[type].examples);
 const payload={schema:SNAPSHOT_SCHEMA,source:'isolated-development-training',version,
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
 if(!p||p.schema!==SNAPSHOT_SCHEMA||p.source!=='isolated-development-training'||!Number.isSafeInteger(p.version)||p.version<1||
 typeof p.activatedAt!=='string'||!Number.isFinite(Date.parse(p.activatedAt))||
 !count(p.completedGamesAtActivation)||!count(p.completedGamesNow)||p.completedGamesNow<p.completedGamesAtActivation||
 typeof p.pendingUnactivatedWeights!=='boolean'||p.readyForValidation!==!p.pendingUnactivatedWeights)return false;
 if(!p.models||Object.keys(p.models).sort().join(',')!==Object.keys(specs).sort().join(','))return false;
 return Object.keys(specs).every(type=>clean(p.models[type],type)&&Object.keys(p.models[type]).sort().join(',')==='examples,weights')&&Object.values(p.models).some(m=>m.examples>0);
}
