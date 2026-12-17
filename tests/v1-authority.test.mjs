import test from 'node:test';
import assert from 'node:assert/strict';
import {webcrypto} from 'node:crypto';
import {ReleaseFriendlyRoomCore} from '../server/release-friendly-room-core.mjs';
import {readFile} from 'node:fs/promises';
class Storage {
 constructor(){this.values=new Map();this.alarm=null;}
 async get(k){return structuredClone(this.values.get(k));}
 async put(k,v){this.values.set(k,structuredClone(v));}
 async setAlarm(at){this.alarm=at;}
 async deleteAlarm(){this.alarm=null;}
}
class Socket{
 constructor(){this.messages=[];this.closed=false;}
 send(data){this.messages.push(JSON.parse(data));}
 close(){this.closed=true;}
 last(type){return this.messages.findLast(m=>m.type===type);}
}
const clock=()=>new Date().toISOString();
const action=(socket,type)=>JSON.stringify({type:'action',protocolVersion:1,
 actionId:'action-'+type+'-'+Math.random(),expectedRevision:socket.last('snapshot').snapshot.revision,
 action:{type}});
test('Friendly opponent background WebSocket close preserves match, cards, and reconnect credential',async()=>{
 const core=new ReleaseFriendlyRoomCore({storage:new Storage(),cryptoApi:webcrypto,now:clock});
 const host=await core.create('FRND2345ABCDEF',{id:'host-1',nickname:'SonGoku',walletCoins:400});
 const guest=await core.join(null,null),pc=new Socket(),phone=new Socket();
 await core.connect(host.credential,pc);
 await core.connect(guest.credential,phone);
 assert.equal(core.isRanked(),false);
 assert.equal(core.room.sessionFlow.ended,false);
 const matchId=core.room.matchId;
 const revision=pc.last('snapshot').snapshot.revision;
 const result=await core.disconnect(phone);
 assert.equal(result,true);
 assert.equal(core.room.sessionFlow.ended,false);
 assert.equal(core.room.sessionFlow.forceEnded,false);
 assert.equal(core.room.matchId,matchId);
 assert.equal(pc.last('opponentDisconnected').type,'opponentDisconnected');
 assert.equal(pc.last('snapshot').snapshot.sessionFlow.ended,false);
 const resumed=await core.join(guest.credential,null);
 assert.equal(resumed.playerId,guest.playerId);
 assert.equal(resumed.credential,guest.credential);
 const returnedPhone=new Socket();
 await core.connect(resumed.credential,returnedPhone);
 assert.equal(core.room.sessionFlow.ended,false);
 assert.equal(core.room.matchId,matchId);
 assert.equal(returnedPhone.last('snapshot').snapshot.matchId,matchId);
 assert.equal(returnedPhone.last('snapshot').snapshot.revision,revision);
 assert.equal(pc.last('opponentConnected').type,'opponentConnected');
});
test('Friendly Quit Game still explicitly ends the same room',async()=>{
 const core=new ReleaseFriendlyRoomCore({storage:new Storage(),cryptoApi:webcrypto,now:clock});
 const host=await core.create('FRND2345ABCDEG',null);
 const guest=await core.join(null,null),pc=new Socket(),phone=new Socket();
 await core.connect(host.credential,pc);await core.connect(guest.credential,phone);
 const result=await core.handle(pc,action(pc,'quitGame'));
 assert.equal(result.type,'actionAccepted');
 assert.equal(core.room.sessionFlow.ended,true);
 assert.equal(core.room.sessionFlow.forceEnded,false);
});
test('Ranked disconnection retains existing protected reconnect/deadline behavior',async()=>{
 const accountStore={fetch:async()=>new Response(JSON.stringify({ok:true,session:{}}),
 {status:200,headers:{'content-type':'application/json'}})};
 const core=new ReleaseFriendlyRoomCore({storage:new Storage(),accountStore,cryptoApi:webcrypto,now:clock});
 const a=await core.create('RANK2345ABCDEF',{id:'rank-a',nickname:'A',walletCoins:300});
 const b=await core.join(null,{id:'rank-b',nickname:'B',walletCoins:300});
 const sa=new Socket(),sb=new Socket();await core.connect(a.credential,sa);await core.connect(b.credential,sb);
 assert.equal(core.isRanked(),true);
 await core.disconnect(sb);
 assert.equal(core.room.sessionFlow.ended,false);
 assert.ok(core.room.rankFlow.disconnectDeadlines[b.playerId]>Date.now());
});

test('V1 Competitive match cannot play until both real game sockets connect',async()=>{
 const accountStore={fetch:async()=>new Response(JSON.stringify({ok:true,session:{}}),{status:200,headers:{'content-type':'application/json'}})};
 const core=new ReleaseFriendlyRoomCore({storage:new Storage(),accountStore,cryptoApi:webcrypto,now:clock});
 const a=await core.create('COMP2345ABCDEF',{id:'real-host-1',nickname:'SonGoku',walletCoins:300});
 const b=await core.join(null,{id:'real-guest-1',nickname:'GoStopper',walletCoins:300});
 const pc=new Socket(),phone=new Socket();
 await core.connect(a.credential,pc);
 assert.equal(core.room.devBothConnectedEver,undefined,'room join alone cannot mark both sockets connected');
 assert.equal(pc.last('snapshot').snapshot.sessionFlow.waitingForOpponentConnection,true);
 const before=pc.last('snapshot').snapshot.revision;
 const rejected=await core.handle(pc,JSON.stringify({protocolVersion:1,type:'action',actionId:'ghost-attempt',expectedRevision:before,
   action:{type:'playCard',cardId:'m1-1'}}));
 assert.equal(rejected.type,'actionRejected');assert.equal(rejected.error.code,'OPPONENT_NOT_CONNECTED');
 assert.equal(pc.last('snapshot').snapshot.revision,before,'ghost play cannot advance any cards');
 await core.connect(b.credential,phone);
 assert.equal(core.room.devBothConnectedEver,true);
 assert.equal(pc.last('snapshot').snapshot.sessionFlow.waitingForOpponentConnection,false);
 const quit=await core.handle(pc,JSON.stringify({protocolVersion:1,type:'action',actionId:'real-quit',expectedRevision:pc.last('snapshot').snapshot.revision,
   action:{type:'quitGame'}}));
 assert.equal(quit.type,'actionAccepted');
 const trail=core.room.devActionAudit||[];
 assert.deepEqual(trail,[],'production must not retain development action history');
});

import releaseAuthority,* as bound from '../server/release-worker.mjs';
import {allowedReleaseOrigin,wrapProductionAuthority} from '../server/release-authority-boundary.mjs';
test('candidate exports the tested room, account and lobby adapters; frozen backend entry unchanged',async()=>{
 assert.deepEqual(Object.keys(bound).sort(),['AccountStore','BackupStore','GameRoom','Lobby','default'].sort());
 const [old,config]=await Promise.all([readFile(new URL('../wrangler.toml',import.meta.url),'utf8'),readFile(new URL('../wrangler.v1-candidate.toml',import.meta.url),'utf8')]);
 assert.match(old,/main = "server\/worker\.mjs"/);
 assert.match(config,/main = "server\/release-worker\.mjs"/);
 assert.match(config,/EMAIL_VERIFICATION_REQUIRED = "true"/);
 for(const name of ['GAME_ROOMS','ACCOUNT_STORE','LOBBY','BACKUP_STORE'])assert.match(config,new RegExp('name = "'+name+'"'));
});
test('production edge rejects development even when incorrectly configured and keeps admin separate',async()=>{
 const env={ALLOWED_ORIGINS:'https://gostop-dev.vercel.app,https://gostop-dev-jwshin1-5345s-projects.vercel.app',ADMIN_ORIGINS:'https://gostop-admin-dev.vercel.app,https://gostop-admin.vercel.app'};
 let calls=0;
 const wrapped=wrapProductionAuthority({fetch:async()=>{calls++;return new Response('ok')}});
 for(const origin of ['https://gostop-dev.vercel.app','https://gostop-dev-jwshin1-5345s-projects.vercel.app','https://gostoplive.com.evil.example','https://gostop-unknown.vercel.app','http://localhost:8080','https://gostop-admin.vercel.app']){
  const reply=await wrapped.fetch(new Request('https://authority.example/api/me',{headers:{Origin:origin}}),env);
  assert.equal(reply.status,403,origin);
 }
 assert.equal(calls,0);
 for(const origin of ['https://gostoplive.com','https://www.gostoplive.com','https://gostop.vercel.app','https://jongshin0202.github.io']){
  assert.ok(allowedReleaseOrigin(origin,env));
  const reply=await wrapped.fetch(new Request('https://authority.example/api/me',{headers:{Origin:origin}}),env);assert.equal(reply.status,200);
 }
 assert.equal(calls,4);
 assert.equal((await wrapped.fetch(new Request('https://authority.example/api/admin/health',{headers:{Origin:'https://gostoplive.com'}}),env)).status,403);
 assert.equal((await wrapped.fetch(new Request('https://authority.example/api/admin/health',{headers:{Origin:'https://gostop-admin-dev.vercel.app'}}),env)).status,403);
 assert.equal((await wrapped.fetch(new Request('https://authority.example/api/admin/health',{headers:{Origin:'https://gostop-admin.vercel.app'}}),env)).status,200);
 const realPreflight=await releaseAuthority.fetch(new Request('https://authority.example/api/me',{method:'OPTIONS',headers:{Origin:'https://gostoplive.com','Access-Control-Request-Method':'GET','Access-Control-Request-Headers':'authorization'}}),env);
 assert.equal(realPreflight.status,204);assert.equal(realPreflight.headers.get('Access-Control-Allow-Origin'),'https://gostoplive.com');
 const realDenial=await releaseAuthority.fetch(new Request('https://authority.example/api/me',{method:'OPTIONS',headers:{Origin:'https://gostop-dev.vercel.app','Access-Control-Request-Method':'GET'}}),env);
 assert.equal(realDenial.status,403);
 // Actual protected admin routing still requires the existing secret, even after the new edge accepts origin.
 const admin=await releaseAuthority.fetch(new Request('https://authority.example/api/admin/health',{headers:{Origin:'https://gostop-admin.vercel.app',Authorization:'Bearer invalid'}}),{...env,ADMIN_TOKEN:'fixture-password'});
 assert.equal(admin.status,401);
});


function restoreMemory(){
 const data=new Map();
 return {data,get:async k=>structuredClone(data.get(k)),put:async(k,v)=>data.set(k,structuredClone(v)),
  delete:async k=>data.delete(k),deleteAll:async()=>data.clear(),
  list:async({prefix=''}={})=>structuredClone(new Map([...data].filter(([k])=>k.startsWith(prefix))))};
}
function restoreFixture(){
 const accounts=restoreMemory(),rooms=restoreMemory(),copies=restoreMemory(),roomCode='ABCD23456789XY',id='acct-test-one';
 const bind=obj=>({get:()=>obj,idFromName:x=>x});
 const backup=new bound.BackupStore({storage:copies},{}),env={ADMIN_TOKEN:'fixture-only',BACKUP_STORE:bind(backup)};
 env.LOBBY=bind(new bound.Lobby({},env));
 env.GAME_ROOMS=bind(new bound.GameRoom({storage:rooms},env));
 const store=new bound.AccountStore({storage:accounts},env);
 accounts.data.set('account:'+id,{id,walletCoins:421,activeRanked:{roomCode},stats:{global:{wins:3}}});
 accounts.data.set('roomRegistry:'+roomCode,{roomCode});
 accounts.data.set('ledger:'+id+':1',{amount:21});
 accounts.data.set('gameSession:one',{roomCode,accountId:id});
 rooms.data.set('room',{roomCode,participants:[{playerId:id}],turn:9});
 const state=()=>structuredClone([accounts.data,rooms.data]);
 const run=async(action,password='fixture-only')=>{
  const response=await store.fetch(new Request('https://accounts/admin/system-'+action,{method:'POST',
   headers:{'x-gostop-admin':'1'},body:JSON.stringify({mode:'full',confirmPassword:password,reason:'Isolated rehearsal'})}));
  return {status:response.status,...await response.json()};
 };
 return {accounts,rooms,copies,backup,run,state};
}
test('release restore round trip recovers account, ledger, session and room, then reverses to safety copy',async()=>{
 const f=restoreFixture(),before=f.state();
 const reset=await f.run('reset');assert.equal(reset.status,200);assert.equal(reset.backup.rooms,1);
 assert.equal(f.accounts.data.size+f.rooms.data.size,0);
 f.accounts.data.set('account:later',{id:'later',walletCoins:52});const later=f.state();
 const result=await f.run('restore');assert.equal(result.status,200);
 assert.equal(result.restoredFrom.fingerprint,reset.backup.fingerprint);assert.deepEqual(f.state(),before);
 assert.equal((await f.run('restore')).status,200);assert.deepEqual(f.state(),later);
});
test('corrupt snapshot fails verification and rolls back current state',async()=>{
 const f=restoreFixture();await f.run('reset');
 const key=[...f.copies.data.keys()].find(k=>k.includes(':room:'));
 f.copies.data.get(key).room.turn=999;
 f.accounts.data.set('account:later',{id:'later',walletCoins:78});const current=f.state();
 const result=await f.run('restore');assert.equal(result.error.code,'RESTORE_VERIFY_FAILED');
 assert.deepEqual(f.state(),current);
});
test('wrong confirmation and missing restore point leave all storage intact',async()=>{
 const f=restoreFixture(),before=f.state();
 assert.equal((await f.run('reset','wrong')).status,403);
 assert.equal((await f.run('restore')).status,404);
 assert.deepEqual(f.state(),before);assert.equal(f.copies.data.size,0);
});
test('backup write failure leaves account and room data intact',async()=>{
 const f=restoreFixture(),before=f.state();f.copies.put=async()=>{throw new Error('fixture write failure')};
 assert.equal((await f.run('reset')).status,500);assert.deepEqual(f.state(),before);
});

test('isolated snapshot restores into a different store without resetting the source or overwriting its backup',async()=>{
 const source=restoreFixture(),destination=restoreFixture();
 const original=source.state();
 await source.backup.write('primary',{accountEntries:[{key:'existing',value:1}],rooms:[]});
 const prior=await source.backup.read('primary');
 const accountEntries=[...await source.accounts.list()].map(([key,value])=>({key,value}));
 const rooms=[];
 for(const {key,value} of accountEntries){
  if(!key.startsWith('roomRegistry:'))continue;
  const room=await source.rooms.get('room');
  assert.equal(room.roomCode,value.roomCode);
  rooms.push({roomCode:value.roomCode,room});
 }
 await destination.backup.write('primary',{accountEntries,rooms},{reason:'Isolated snapshot rehearsal'});
 destination.accounts.data.clear();destination.rooms.data.clear();
 assert.equal((await destination.run('restore')).status,200);
 assert.deepEqual(destination.state(),original);
 assert.deepEqual(source.state(),original);
 assert.deepEqual(await source.backup.read('primary'),prior);
});
