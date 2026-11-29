/* Offline integrity + schema gate; no credentials, network or production actions. */
import {readFile} from 'node:fs/promises';
import {validateReleasePayload,snapshotDigest} from '../training-learning/release-snapshot.mjs';
const path=process.argv[2];
if(!path){console.error('Usage: node scripts/verify-training-release-snapshot.mjs <exported.json>');process.exit(2);}
try{
 const input=JSON.parse(await readFile(path,'utf8'));
 if(!input||Object.keys(input).sort().join(',')!=='activatedAt,completedGamesAtActivation,completedGamesNow,models,pendingUnactivatedWeights,readyForValidation,schema,sha256,source,version')
  throw Error('Unexpected snapshot fields');
 const {sha256,...payload}=input;
 if(!validateReleasePayload(payload))throw Error('Invalid snapshot schema or model dimensions');
 if(!/^[a-f0-9]{64}$/.test(sha256)||await snapshotDigest(payload)!==sha256)
  throw Error('SHA-256 mismatch: snapshot changed after export');
 if(!payload.readyForValidation)throw Error('Newer draft weights exist; not the latest trained model');
 console.log(JSON.stringify({ok:true,stage:'integrity-and-schema-validated',version:payload.version,
  activatedAt:payload.activatedAt,sha256,
  examples:Object.fromEntries(Object.entries(payload.models).map(([k,v])=>[k,v.examples]))},null,2));
}catch(error){console.error('RELEASE SNAPSHOT REJECTED:',error.message);process.exitCode=1;}
