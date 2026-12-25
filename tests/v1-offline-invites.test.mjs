import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import authority,{OfflineInviteStore} from '../offline-invites/production-worker.mjs';
const origin='https://gostoplive.com';
const url='https://push.example';
const bearer='Bearer sender-session-long123';
const sample=(account,target='acct-receiver-123')=>({
 id:account,nickname:account.startsWith('acct-sender')?'Sender':'Receiver',
 friendState:'friend',target
});
function fixture(){
 const data=new Map();let alarm=null;let current='acct-sender-123',isFriend=true;
 const store={
  get:async k=>structuredClone(data.get(k)),
  put:async(k,v)=>{data.set(k,structuredClone(v))},
  setAlarm:async at=>{alarm=at},
  getAlarm:async()=>alarm
 };
 const db=new OfflineInviteStore({storage:store},{});
 // The test simulates push gateway acknowledgment without network I/O.
 db.push=async target=>data.get('subscriptions:'+target)?.length?1:0;
 const env={
  PRODUCTION_AUTH:{fetch:async req=>{
   assert.equal(new URL(req.url).origin,'https://gostop-authority.jwshin1.workers.dev');
   assert.ok([origin,'https://www.gostoplive.com'].includes(req.headers.get('Origin')));
   const path=new URL(req.url).pathname;
   if(path==='/api/me')return new Response(JSON.stringify({ok:true,account:sample(current)}),{status:200});
   if(path==='/api/social')return new Response(JSON.stringify({ok:true,friends:isFriend?[{accountId:'acct-receiver-123',friendState:'friend'}]:[]}),{status:200});
   return new Response('{}',{status:404});
  }},
  INVITES:{idFromName:x=>{assert.equal(x,'production-v1-invite-state');return x},get:()=>({fetch:req=>db.fetch(req)})}
 };
 const req=(path,{method='GET',body,auth=bearer,from=origin}={})=>{
  const hdr={Origin:from,...(auth?{Authorization:auth}:{}),...(body?{'content-type':'application/json'}:{})};
  return authority.fetch(new Request(url+path,{method,headers:hdr,...(body?{body:JSON.stringify(body)}:{})}),env);
 };
 return {data,db,req,alarm:()=>alarm,register:()=>data.set('subscriptions:acct-receiver-123',[{endpoint:'https://fcm.googleapis.com/fcm/send/test'}]),switchUser:id=>{current=id},setFriend:value=>{isFriend=value}};
}
test('push invitations are isolated from development site and require login',async()=>{
 const s=fixture();
 assert.equal((await s.req('/api/invites/state',{from:'https://gostop-dev.vercel.app'})).status,403);
 assert.equal((await s.req('/api/invites/state',{auth:null})).status,401);
 const publicKey=await s.req('/api/invites/public-key');
 assert.equal(publicKey.status,200);
 const data=await publicKey.json();
 assert.ok(data.publicKey.length>70);
});
test('default-on preference and explicit opt-out prevent offline requests',async()=>{
 const s=fixture();
 s.switchUser('acct-receiver-123');
 let r=await(await s.req('/api/invites/state')).json();
 assert.equal(r.enabled,true);
 r=await(await s.req('/api/invites/preference',{method:'POST',body:{enabled:false}})).json();
 assert.equal(r.enabled,false);
 s.switchUser('acct-sender-123');
 r=await s.req('/api/invites/request',{method:'POST',body:{targetId:'acct-receiver-123'}});
 assert.equal(r.status,403);
 assert.equal((await r.json()).error,'OFFLINE_REQUESTS_DISABLED');
});
test('only actual friends can invite and sender can cancel',async()=>{
 const s=fixture();s.setFriend(false);
 s.register();
 assert.equal((await s.req('/api/invites/request',{method:'POST',body:{targetId:'acct-receiver-123'}})).status,403);
 s.setFriend(true);
 const sent=await s.req('/api/invites/request',{method:'POST',body:{targetId:'acct-receiver-123'}});
 assert.equal(sent.status,200,await sent.clone().text());
 const invite=(await sent.json()).invite;
 assert.equal(invite.status,'pending');
 assert.equal(invite.expiresAt-invite.createdAt,30000);
 assert.ok(s.alarm()<=invite.expiresAt);
 s.switchUser('acct-receiver-123');
 assert.equal((await s.req('/api/invites/cancel',{method:'POST',body:{requestId:invite.requestId}})).status,404);
 s.switchUser('acct-sender-123');
 assert.equal((await s.req('/api/invites/cancel',{method:'POST',body:{requestId:invite.requestId}})).status,200);
 assert.equal((await(await s.req('/api/invites/status?requestId='+invite.requestId)).json()).invite.status,'cancelled');
});
test('accepted invite launches via a server-validated room code, never before acceptance',async()=>{
 const s=fixture();
 s.register();
 const invitation=(await(await s.req('/api/invites/request',{method:'POST',body:{targetId:'acct-receiver-123'}})).json()).invite;
 const id=invitation.requestId;
 assert.equal((await s.req('/api/invites/room',{method:'POST',body:{requestId:id,roomCode:'ABCDEFGHIJKLMN'}})).status,409);
 s.switchUser('acct-receiver-123');
 const accepted=await s.req('/api/invites/accept',{method:'POST',body:{requestId:id}});
 assert.equal(accepted.status,200);
 s.switchUser('acct-sender-123');
 const room=await s.req('/api/invites/room',{method:'POST',body:{requestId:id,roomCode:'ABCDEFGHJKLMNP'}});
 assert.equal(room.status,200,await room.clone().text());
 s.switchUser('acct-receiver-123');
 const ready=await(await s.req('/api/invites/status?requestId='+id)).json();
 assert.equal(ready.invite.roomCode,'ABCDEFGHJKLMNP');
 assert.equal(ready.invite.status,'room-ready');
});
test('expired invites cannot be accepted and are expired by alarm',async()=>{
 const s=fixture();
 s.register();
 const invitation=(await(await s.req('/api/invites/request',{method:'POST',body:{targetId:'acct-receiver-123'}})).json()).invite;
 const entry=s.data.get('invite:'+invitation.requestId);
 entry.expiresAt=Date.now()-1000;
 s.data.set('invite:'+invitation.requestId,entry);
 await s.db.alarm();
 s.switchUser('acct-receiver-123');
 assert.equal((await s.req('/api/invites/accept',{method:'POST',body:{requestId:invitation.requestId}})).status,409);
 assert.equal((await(await s.req('/api/invites/status?requestId='+invitation.requestId)).json()).invite.status,'expired');
});
test('enabled preference preflight supports browser subscription and rejects development origin',async()=>{
 const s=fixture();
 const pre=await authority.fetch(new Request(url+'/api/invites/preference',{method:'OPTIONS',headers:{
  Origin:origin,'Access-Control-Request-Method':'POST','Access-Control-Request-Headers':'authorization,content-type'
 }}),{});
 assert.equal(pre.status,204);
 assert.equal(pre.headers.get('access-control-allow-origin'),origin);
 const denied=await authority.fetch(new Request(url+'/api/invites/preference',{method:'OPTIONS',headers:{Origin:'https://gostop-dev.vercel.app'}}),{});
 assert.equal(denied.status,403);
});

test('offline Search Player request button eligibility follows target push subscriptions and preference',async()=>{
 const s=fixture();
 let resp=await s.req('/api/invites/eligibility',{method:'POST',body:{targetId:'acct-receiver-123'}});
 assert.equal(resp.status,200);
 assert.equal((await resp.json()).canRequest,false,'default enabled is insufficient without a subscribed device');
 s.data.set('subscriptions:acct-receiver-123',[{endpoint:'https://fcm.googleapis.com/fcm/send/test'}]);
 resp=await s.req('/api/invites/eligibility',{method:'POST',body:{targetId:'acct-receiver-123'}});
 assert.equal((await resp.json()).canRequest,true);
 s.switchUser('acct-receiver-123');
 await s.req('/api/invites/preference',{method:'POST',body:{enabled:false}});
 s.switchUser('acct-sender-123');
 resp=await s.req('/api/invites/eligibility',{method:'POST',body:{targetId:'acct-receiver-123'}});
 assert.equal((await resp.json()).canRequest,false);
 s.setFriend(false);
 resp=await s.req('/api/invites/eligibility',{method:'POST',body:{targetId:'acct-receiver-123'}});
 assert.equal(resp.status,403,'only verified friends may read offline invite eligibility');
});

test('candidate enables Workers redirect rejection and only counts accepted encrypted pushes',async t=>{
 // Node supports this fetch mode even when a dated Worker rejects it before sending.
 const config=readFileSync(new URL('../offline-invites/wrangler.production-candidate.toml',import.meta.url),'utf8');
 const top=config.split(/^\s*\[/m,1)[0];
 const flags=top.match(/^compatibility_flags\s*=\s*(\[[^\n]*\])/m);
 assert.ok(flags && JSON.parse(flags[1]).includes('fetch_redirect_error'),'Enable fetch_redirect_error on the invitation Worker');

 const s=fixture(),targetId='acct-receiver-123';
 delete s.db.push; // Use the real encryption and delivery code instead of the fixture stub.
 const key=await crypto.subtle.generateKey({name:'ECDH',namedCurve:'P-256'},true,['deriveBits']);
 const endpoint='https://fcm.googleapis.com/fcm/send/synthetic';
 const keys={
  auth:Buffer.from(crypto.getRandomValues(new Uint8Array(16))).toString('base64url'),
  p256dh:Buffer.from(await crypto.subtle.exportKey('raw',key.publicKey)).toString('base64url')
 };
 s.data.set('subscriptions:'+targetId,[{endpoint,keys}]);
 const calls=[];
 t.mock.method(globalThis,'fetch',async (destination,init)=>{
  calls.push({destination,mode:init.redirect,signed:new Headers(init.headers).has('authorization'),
   encrypted:new Headers(init.headers).get('content-encoding')==='aes128gcm' && init.body.byteLength>0});
  return calls.length===1 ? Response.redirect('https://redirect.invalid/',302) : new Response(null,{status:201});
 });
 const send=()=>s.req('/api/invites/request',{method:'POST',body:{targetId}});
 const rejected=await send();
 assert.equal(rejected.status,503);
 assert.equal((await rejected.json()).error,'PUSH_DELIVERY_FAILED');
 assert.equal(calls.length,1);
 const accepted=await send();
 assert.equal(accepted.status,200);
 assert.equal((await accepted.json()).deliveredDevices,1);
 assert.equal(calls.length,2);
 for(const call of calls)assert.deepEqual(call,{destination:endpoint,mode:'error',signed:true,encrypted:true});
});

test('no phone registration or no accepted Web Push delivery never reports a sent request',async()=>{
 const s=fixture();
 let r=await s.req('/api/invites/request',{method:'POST',body:{targetId:'acct-receiver-123'}});
 assert.equal(r.status,409);
 assert.equal((await r.json()).error,'PHONE_NOT_SUBSCRIBED');
 s.register();s.db.push=async()=>0;
 r=await s.req('/api/invites/request',{method:'POST',body:{targetId:'acct-receiver-123'}});
 assert.equal(r.status,503);
 const error=await r.json();assert.equal(error.error,'PUSH_DELIVERY_FAILED');
 const invites=[...s.data.entries()].filter(([key])=>key.startsWith('invite:')).map(([,item])=>item);
 assert.equal(invites.length,1);assert.equal(invites[0].status,'undeliverable');
 assert.equal(invites[0].deliveredDevices,0);
});

test('both production web hosts are accepted; development and lookalike origins are rejected',async()=>{
 const s=fixture();
 const response=await s.req('/api/invites/state',{from:'https://www.gostoplive.com'});
 assert.equal(response.status,200);
 for(const from of ['https://gostop-dev-jwshin1-5345s-projects.vercel.app','https://gostoplive.com.example.org','https://evil.example','http://gostoplive.com']){
  assert.equal((await s.req('/api/invites/state',{from})).status,403);
 }
 const preflight=await authority.fetch(new Request(url+'/api/invites/state',{method:'OPTIONS',headers:{Origin:origin,'Access-Control-Request-Method':'GET','Access-Control-Request-Headers':'x-unapproved'}}),{});
 assert.equal(preflight.status,403);
});

import {Lobby as ReleaseLobby} from '../server/release-lobby.mjs';
import {AccountStore} from '../server/development-account-store.mjs';
function deletionFixture(){
 const s=fixture(),id='acct-receiver-123',other='acct-sender-123';
 const records=new Map([['account:'+id,{id}],['account:'+other,{id:other}]]);
 const binding=target=>({idFromName:key=>key,get:()=>target});
 const env={ADMIN_TOKEN:'mock-token',PRODUCTION_INVITES:binding(s.db)};
 env.LOBBY=binding(new ReleaseLobby({},env));
 env.BACKUP_STORE=binding({fetch:async()=>Response.json({ok:true,purged:true})});
 const accounts=new AccountStore({storage:{get:async k=>records.get(k),list:async()=>new Map(records),delete:async k=>records.delete(k)}},env);
 s.db.ctx.blockConcurrencyWhile=fn=>fn();
 Object.assign(s.db.ctx.storage,{
  list:async({prefix,startAfter='',limit})=>new Map([...s.data].filter(([k])=>k.startsWith(prefix)&&k>startAfter).sort(([a],[b])=>a<b?-1:1).slice(0,limit)),
  delete:async keys=>{for(const k of keys)s.data.delete(k);}
 });
 s.register();s.data.set('pref:'+id,{enabled:false});s.data.set('pref:'+other,{enabled:true});
 const remove=(confirmPassword='mock-token')=>accounts.fetch(new Request('https://accounts/admin/players/'+id+'/delete',{
  method:'POST',headers:{'x-gostop-admin':'1'},body:JSON.stringify({reason:'Test deletion',confirmPassword})
 }));
 return {...s,records,env,id,other,remove};
}
test('confirmed admin deletion purges both directions, including historical pages, without touching unrelated accounts',async()=>{
 const s=deletionFixture();
 for(let i=0;i<205;i++)s.data.set('invite:'+i,i%2?{senderId:s.id}:{targetId:s.id});
 s.data.set('invite:keep',{senderId:s.other,targetId:'third-account'});
 s.data.set('pending',['0','1','keep']);
 assert.equal((await s.remove('incorrect')).status,403);
 assert.equal(s.data.has('subscriptions:'+s.id),true);
 assert.equal((await s.remove()).status,200);
 assert.deepEqual([...s.data.keys()].sort(),['invite:keep','pending','pref:'+s.other]);
 assert.deepEqual(s.data.get('pending'),['keep']);
 assert.deepEqual([...s.records.keys()],['account:'+s.other]);
});
test('missing notification service blocks deletion and preserves the account for retry',async()=>{
 const s=deletionFixture();delete s.env.PRODUCTION_INVITES;
 const res=await s.remove();assert.equal(res.status,503);
 assert.equal((await res.json()).error.code,'INVITE_PURGE_FAILED');
 assert.ok(s.records.has('account:'+s.id));
});
test('partial notification purge fails closed and a retry repairs the pending queue',async()=>{
 const s=deletionFixture(),storage=s.db.ctx.storage,drop=storage.delete;
 s.data.set('invite:gone',{senderId:s.id,targetId:s.other});
 s.data.set('invite:keep',{senderId:s.other,targetId:'third-account'});
 s.data.set('pending',['gone','keep']);
 storage.delete=keys=>drop(keys.filter(k=>k!=='subscriptions:'+s.id));
 assert.equal((await s.remove()).status,503);
 assert.ok(s.records.has('account:'+s.id));
 assert.ok(s.data.has('subscriptions:'+s.id));
 storage.delete=drop;
 assert.equal((await s.remove()).status,200);
 assert.equal(s.data.has('subscriptions:'+s.id),false);
 assert.deepEqual(s.data.get('pending'),['keep']);
 assert.ok(s.data.has('invite:keep'));
});
test('hibernation cannot rehydrate deleted lobby identity or peer match pointers',()=>{
 const id='acct-removed',peer='acct-other';
 function socket(key){
  let state={version:1,clientId:key,account:{id:key},autoMatchTried:[id,'third'],autoMatchCandidateId:id};
  return {deserializeAttachment:()=>state,serializeAttachment:v=>{state=v},close(){}};
 }
 const gone=socket(id),keep=socket(peer),state={getWebSockets:()=>[gone,keep]};
 const lobby=new ReleaseLobby(state,{});
 lobby.rowsCache=[{accountId:id}];
 assert.equal(lobby.removeAccountRuntime(id).ok,true);
 assert.equal(lobby.rowsCache,null);
 const restored=new ReleaseLobby(state,{});
 assert.equal(restored.clients.has(gone),false);
 assert.deepEqual([...restored.clients.get(keep).autoMatchTried],['third']);
 assert.equal(restored.clients.get(keep).autoMatchCandidateId,null);
});
test('notification cleanup has no public endpoint and requires the private admin request',async()=>{
 const s=deletionFixture();
 assert.equal((await s.req('/api/invites/system-purge',{method:'POST',body:{accountId:s.id}})).status,404);
 assert.equal((await s.db.fetch(new Request('https://invite.internal/system-purge',{method:'POST',headers:{'x-actor-id':s.id}}))).status,403);
 assert.ok(s.data.has('subscriptions:'+s.id));
});
test('in-flight push completion cannot restore a deleted invite',async()=>{
 const s=deletionFixture();
 s.db.push=async()=>{assert.equal((await s.remove()).status,200);return 1};
 s.data.delete('pref:'+s.id);
 const res=await s.req('/api/invites/request',{method:'POST',body:{targetId:s.id}});
 assert.equal(res.status,409);assert.equal((await res.json()).error,'REQUEST_ENDED');
 assert.equal([...s.data.keys()].some(k=>k.startsWith('invite:')),false);
});
