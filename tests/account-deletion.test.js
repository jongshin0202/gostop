import test from 'node:test';
import assert from 'node:assert/strict';
import {AccountStore,BackupStore,GameRoom} from '../server/release-worker.mjs';
import {fingerprintSnapshot} from '../server/snapshot-fingerprint.mjs';

const target='acct-123',friend='acct-1234',peer='acct-third',code='ABCD23456789XY';
const auth={confirmPassword:'synthetic-only',reason:'Isolated deletion regression'};
const bind=service=>({idFromName:key=>key,get:()=>service});
const call=(store,path,body=auth)=>store.fetch(new Request('https://fixture/admin/'+path,{
  method:'POST',headers:{'x-gostop-admin':'1'},body:JSON.stringify(body)
}));
class Memory {
  constructor(rows=[]){this.data=structuredClone(new Map(rows));}
  async get(k){return structuredClone(this.data.get(k));}
  async put(k,v){this.data.set(k,structuredClone(v));}
  async delete(k){this.data.delete(k);}
  async deleteAll(){this.data.clear();}
  async list({prefix='',startAfter='',limit=1000}={}){
    return structuredClone(new Map([...this.data].filter(([k])=>k.startsWith(prefix)&&k>startAfter)
      .sort(([a],[b])=>a<b?-1:1).slice(0,limit)));
  }
  async transaction(fn){
    const tx=new Memory(this.data);
    this.inject?.(tx);
    await fn(tx);
    this.data=tx.data;
  }
}
const stats={global:{gamesPlayed:1,wins:1,totalCoinsWon:17,milestones:{}},monthly:{'2026-12':{wins:1}}};
const survivor={id:friend,nickname:'Friend',walletCoins:517,stats,rank:7,friendIds:[peer],
  friendRequestsIncoming:[{accountId:peer}],friendRequestsOutgoing:[peer],
  friendlyReferralInvites:[{friendAccountId:peer,referralId:'other'}],
  pendingNotices:[{id:'reward',gameId:'quit',rewardCoins:7}],acknowledgedNoticeIds:['friendly-referral-ready:other:'+peer]};
const unaffected={accountId:peer,referralId:'other'};
async function fixture() {
  const linked={accountId:target,referralId:'ref1'};
  const players=new Memory([
    ['account:'+target,{id:target,email:'gone@example.invalid',nickname:'Gone',friendIds:[friend,peer]}],
    ['account:'+friend,{...survivor,friendIds:[target,peer],friendRequestsIncoming:[target,{accountId:peer}],
      friendRequestsOutgoing:[{accountId:target},peer],friendlyReferralInvites:[...survivor.friendlyReferralInvites,{friendAccountId:target,friendNickname:'Gone',referralId:'ref1'}],
      pendingNotices:[{id:'reward',gameId:'quit',rewardCoins:7,opponentNickname:'Gone'},{friendAccountId:target,referralId:'ref1'}],
      acknowledgedNoticeIds:[...survivor.acknowledgedNoticeIds,'friendly-referral-ready:ref1:'+target]}],
    ['account:'+peer,{id:peer,nickname:'Third',friendIds:[friend,{accountId:target}],walletCoins:92,
      pendingFriendlyReferral:{inviterAccountId:target},friendlyReferralQualification:{inviterAccountId:target,referralId:'ref2'}}],
    ['email:gone@example.invalid',target],['nickname:gone',target],['nickname:friend',friend],
    ['email:friend@example.invalid',friend],['auth:gone',{accountId:target}],['auth:keep',{accountId:friend}],
    ['verify:gone',{accountId:target,email:'gone@example.invalid'}],['verify:keep',{accountId:friend}],
    ['emailVerification:legacy',{email:'gone@example.invalid'}],['passwordReset:gone',{accountId:target}],
    ['connection:'+target+':1',{accountId:target}],['ledger:'+target+':1',{accountId:target,amount:90}],
    ['ledger:'+friend+':1',{accountId:friend,amount:17,friendAccountId:target,referralId:'ref1'}],
    ['referral:t1',{id:'ref1',inviterAccountId:friend,usedByAccountId:target}],
    ['referral:t2',{id:'ref2',inviterAccountId:target,usedByAccountId:peer}],
    ['referral:t3',{id:'other',inviterAccountId:friend,usedByAccountId:peer}],
    ['friendlyReferralDevice:gone',linked],['friendlyReferralEmail:gone',linked],
    ['friendlyReferralGame:ref2:g',{accountId:peer,referralId:'ref2'}],
    ['friendlyReferralNetwork:shared',{claims:[linked,unaffected]}],
    ['leaderboardArchive:shared',{before:[{accountId:target},{accountId:friend,stats}]}],
    ['adminAudit:own',{target:'account:'+target,before:{email:'gone@example.invalid'}}],
    ['adminAudit:keep',{target:'account:'+friend,reason:'unrelated text '+target}],
    ['game:win',{gameId:'win',participants:[{accountId:target,nickname:'Gone',playerId:'p1'},{accountId:friend,won:true,coinsWon:17}],
      scores:{p1:{rawScore:2},p2:{rawScore:17}},history:{nickname:'Gone'}}],
    ['forceQuit:quit',{accountId:target,account:{id:target,email:'gone@example.invalid'},opponentAccountId:friend,
      adminConnections:{quitter:{accountId:target},opponent:{accountId:friend}}}],
    ['gameSession:ended',{accountIds:[target,friend],endedAt:'yesterday'}],
    ['gameSession:keep',{accountIds:[friend,peer],endedAt:'yesterday'}],
    ['roomRegistry:'+code,{roomCode:code}],['unknown:opaque',{text:target}]
  ]);
  const copies=new Memory(),backup=new BackupStore({storage:copies},{}),room={roomCode:code,participants:[{accountId:target},{accountId:friend}]};
  const roomStorage=new Memory([['room',room]]);
  const env={ADMIN_TOKEN:auth.confirmPassword,BACKUP_STORE:bind(backup),GAME_ROOMS:bind(new GameRoom({storage:roomStorage},{})),
    LOBBY:bind({fetch:async()=>Response.json({ok:true})})};
  const store=new AccountStore({storage:players,blockConcurrencyWhile:fn=>fn()},env);
  for(const slot of ['primary','safety']){
    const snapshot={accountEntries:[...players.data].map(([key,value])=>({key,value})),rooms:[{roomCode:code,room}]};
    snapshot.accountEntries.push({key:'fixture:slot',value:slot});
    await backup.write(slot,snapshot,{fingerprint:await fingerprintSnapshot(backup,snapshot)});
  }
  return {store,players,copies,backup,env,roomStorage,remove:()=>call(store,'players/'+target+'/delete')};
}
function verify(rows){
  for(const key of ['account:'+target,'verify:gone','auth:gone','email:gone@example.invalid','nickname:gone',
    'emailVerification:legacy','passwordReset:gone','connection:'+target+':1','ledger:'+target+':1',
    'referral:t1','referral:t2','friendlyReferralGame:ref2:g','friendlyReferralDevice:gone','friendlyReferralEmail:gone',
    'adminAudit:own','gameSession:ended','roomRegistry:'+code])assert.equal(rows.has(key),false,key);
  assert.deepEqual(rows.get('account:'+friend),survivor);
  assert.deepEqual(rows.get('account:'+peer),{id:peer,nickname:'Third',friendIds:[friend],walletCoins:92});
  assert.deepEqual(rows.get('ledger:'+friend+':1'),{accountId:friend,amount:17});
  assert.deepEqual(rows.get('friendlyReferralNetwork:shared'),{claims:[unaffected]});
  assert.deepEqual(rows.get('leaderboardArchive:shared').before,[{accountId:friend,stats}]);
  assert.deepEqual(rows.get('game:win'),{gameId:'win',participants:[{accountId:friend,won:true,coinsWon:17}],scores:{p2:{rawScore:17}}});
  assert.deepEqual(rows.get('forceQuit:quit'),{opponentAccountId:friend,adminConnections:{opponent:{accountId:friend}}});
  assert.equal(rows.get('adminAudit:keep').reason,'unrelated text '+target);
  assert.equal(rows.get('unknown:opaque').text,target);
  assert.equal(rows.get('referral:t3').usedByAccountId,peer);
  assert.equal(rows.get('auth:keep').accountId,friend);
  assert.equal(rows.get('verify:keep').accountId,friend);
  assert.equal(rows.get('nickname:friend'),friend);
  assert.equal(rows.get('email:friend@example.invalid'),friend);
  assert.deepEqual(rows.get('gameSession:keep').accountIds,[friend,peer]);
}

test('linked players survive deletion, independent restores and a standings rebuild',async()=>{
  const s=await fixture(),prior=await s.backup.status();
  assert.equal((await s.remove()).status,200);
  verify(s.players.data);
  assert.equal(s.roomStorage.data.size,0);
  assert.equal((await s.remove()).status,404);
  for(const slot of ['primary','safety']){
    const snap=await s.backup.read(slot),m=snap.metadata;
    assert.equal(m.id,prior[slot].id);assert.equal(m.createdAt,prior[slot].createdAt);
    assert.equal(m.accountEntries,snap.accountEntries.length);
    assert.deepEqual([m.rooms,m.accountCount,m.gameCount,m.sessionCount],[0,2,1,1]);
    assert.equal(m.fingerprint,await fingerprintSnapshot(s.backup,snap));
    const fresh=new Memory(),copy=new BackupStore({storage:new Memory()},{});
    await copy.write('primary',snap,m);
    const restored=new AccountStore({storage:fresh},{...s.env,BACKUP_STORE:bind(copy)});
    assert.equal((await call(restored,'system-restore')).status,200);
    assert.equal(fresh.data.get('fixture:slot'),slot);
    verify(fresh.data);
    assert.equal((await call(restored,'leaderboards/rebuild',{scope:'global',reason:'Isolated rebuild'})).status,200);
    assert.deepEqual(fresh.data.get('account:'+friend).stats,stats);
  }
});
test('late account failure leaves the target retryable after both slots and room were cleaned',async()=>{
  const s=await fixture(),initial=structuredClone(s.players.data);
  s.players.inject=tx=>{const drop=tx.delete.bind(tx);tx.delete=k=>k==='verify:gone'?false:drop(k);};
  assert.equal((await s.remove()).status,503);
  initial.set('deletionPending:'+target,{roomCodes:[code]});
  assert.deepEqual(s.players.data,initial);
  assert.equal((await call(s.store,'system-restore')).ok,false);
  const cleaned=structuredClone(s.copies.data);
  delete s.players.inject;
  assert.equal((await s.remove()).status,200);
  verify(s.players.data);assert.deepEqual(s.copies.data,cleaned);
  assert.equal(s.players.data.has('deletionPending:'+target),false);
});
test('transaction failure in the safety slot rolls back both slots and permits retry',async()=>{
  const s=await fixture(),initial=structuredClone(s.copies.data),safety=await s.backup.pointer('safety');
  s.copies.inject=tx=>{const put=tx.put.bind(tx);tx.put=(k,v)=>{
    if(k==='snapshotMeta:'+safety)throw new Error('injected');
    return put(k,v);
  }};
  assert.equal((await s.remove()).ok,false);assert.deepEqual(s.copies.data,initial);
  assert.ok(s.players.data.has('account:'+target));assert.ok(s.roomStorage.data.has('room'));
  delete s.copies.inject;assert.equal((await s.remove()).status,200);verify(s.players.data);
});
test('rejects corrupted safety contents without re-signing or touching the primary',async()=>{
  const s=await fixture(),id=await s.backup.pointer('safety');
  s.copies.data.get('snapshot:'+id+':account:00000001').value.walletCoins=0;
  const initial=structuredClone(s.copies.data);
  assert.equal((await s.remove()).ok,false);assert.deepEqual(s.copies.data,initial);
  assert.ok(s.players.data.has('account:'+target));
});
test('missing bindings, invalid acknowledgments and unsuccessful room resets fail closed',async()=>{
  const s=await fixture();
  for(const name of ['LOBBY','BACKUP_STORE','GAME_ROOMS']){
    const orig=s.env[name];
    for(const invalid of [undefined,bind({fetch:async()=>Response.json({})}),bind({fetch:async()=>Response.json({ok:false})})]){
      s.env[name]=invalid;
      assert.equal((await s.remove()).ok,false);assert.ok(s.players.data.has('account:'+target));
    }
    s.env[name]=orig;
  }
  const real=s.env.GAME_ROOMS;
  s.env.GAME_ROOMS=bind({fetch:r=>r.method==='POST'?Response.json({ok:true,purged:true}):real.get().fetch(r)});
  assert.equal((await s.remove()).ok,false);assert.ok(s.players.data.has('account:'+target));
  s.env.GAME_ROOMS=real;assert.equal((await s.remove()).status,200);verify(s.players.data);
});
test('paginated records and partial backup writes are included',async()=>{
  const s=await fixture();
  for(let i=0;i<1010;i++)s.players.data.set('misc:'+i,i);
  s.copies.data.set('snapshot:partial:account:00000001',{key:'verify:gone',value:{accountId:target}});
  assert.equal((await s.remove()).status,200);verify(s.players.data);
  assert.equal(s.copies.data.has('snapshot:partial:account:00000001'),false);
  assert.equal([...s.players.data.keys()].filter(k=>k.startsWith('misc:')).length,1010);
});
test('a replacement room is protected during cleanup and on retry',async()=>{
  const s=await fixture(),replacement={roomCode:code,participants:[{accountId:friend},{accountId:peer}]};
  s.env.LOBBY=bind({fetch:async()=>{
    await s.roomStorage.put('room',replacement);
    return Response.json({ok:true});
  }});
  assert.equal((await s.remove()).status,409);
  assert.deepEqual(await s.roomStorage.get('room'),replacement);
  assert.equal((await s.remove()).status,200);
  assert.deepEqual(await s.roomStorage.get('room'),replacement);
  assert.deepEqual(await s.players.get('roomRegistry:'+code),{roomCode:code});
});
test('concurrent survivor balance updates cannot be overwritten by a stale plan',async()=>{
  const s=await fixture(),lobby=s.env.LOBBY;
  s.env.LOBBY=bind({fetch:async()=>{
    s.players.data.get('account:'+friend).walletCoins=900;
    return Response.json({ok:true});
  }});
  assert.equal((await s.remove()).status,503);
  assert.ok(await s.players.get('account:'+target));
  s.env.LOBBY=lobby;
  assert.equal((await s.remove()).status,200);
  assert.equal((await s.players.get('account:'+friend)).walletCoins,900);
});
