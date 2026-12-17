/* CI fixture only. Generates synthetic model (never owner weights) and runs
 * exact production packaging and route-isolated browser smoke. */
import {mkdtemp,rm,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {execFileSync} from 'node:child_process';
import assert from 'node:assert/strict';
import {snapshotDigest} from '../training-learning/release-snapshot.mjs';
import {buildV1Release,RELEASE_FILES} from '../scripts/build-v1-release.mjs';
import {auditProductionBundle} from '../scripts/audit-v1-production-bundle.mjs';
const base=await mkdtemp(join(tmpdir(),'gostop-v1-ci-'));
try{
 const models={card:{examples:84,weights:Array(16).fill(.1)},opening:{examples:86,weights:Array.from({length:8},()=>Array(12).fill(.2))},goStop:{examples:9,weights:Array(16).fill(.3)},special:{examples:2,weights:Array(16).fill(.4)}};
 const payload={schema:'gostop-training-weights/v1',source:'isolated-development-training',version:8,activatedAt:'2026-12-06T19:24:27.462Z',completedGamesAtActivation:90,completedGamesNow:92,pendingUnactivatedWeights:true,readyForValidation:false,models};
 const sha256=await snapshotDigest(payload),snapshot={...payload,sha256},manifest={schema:'gostop-training-release-candidate/v1',sourceSnapshotSha256:sha256,modelVersion:8,activatedAt:payload.activatedAt,modelExamples:Object.fromEntries(Object.entries(models).map(([k,v])=>[k,v.examples])),pendingDraftExcluded:true,modelFile:'gostop-training-v8-'+sha256.slice(0,16)+'.json',evaluation:'NOT_RUN',ownerApproval:'NOT_GRANTED',productionDeploymentAuthorized:false};
 const out=join(base,'candidate');
 const dist=resolve(process.argv[2]||'dev-site/dist');
 await assert.rejects(()=>buildV1Release(dist,snapshot,manifest,out),/PENDING_DRAFT_RELEASE_BLOCKED/);
 const report=await buildV1Release(dist,snapshot,manifest,out,{acceptLastActivated:true});
 assert.equal(report.staticPreflight.pass,true);assert.equal(report.productionDeploymentAuthorized,false);assert.equal(report.inviteEndpointProvisioningVerified,false);
 const independently=await auditProductionBundle(out,snapshot,manifest,{acceptLastActivated:true});
 assert.deepEqual(independently.failures,[]);
 for(const name of RELEASE_FILES.filter(name=>name.endsWith('.js')))execFileSync(process.execPath,['--check',join(out,name)]);
 const html=await readFile(join(out,'index.html'),'utf8'),guide=await readFile(join(out,'learn-center.html'),'utf8');
 assert.doesNotMatch(html+guide,/<video\b|\.mp4\b|training-learning-feedback\.js|tutorial-video\.js|id="tutorialVideoView"|id="optionalMedia"/);
 console.log('Synthetic V1 candidate build, independent audit and syntax checks passed ('+report.fileCount+' files).');
 if(process.env.GOSTOP_STATIC_ONLY!=='1')execFileSync(process.execPath,[new URL('./v1-candidate-browser-smoke.mjs',import.meta.url).pathname,out],{stdio:'inherit'});
}finally{await rm(base,{recursive:true,force:true});}
