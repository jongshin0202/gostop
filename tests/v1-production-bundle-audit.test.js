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
