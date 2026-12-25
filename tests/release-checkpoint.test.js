const test=require('node:test');
const assert=require('node:assert/strict');
const {webcrypto}=require('node:crypto');
class Storage {
  constructor(rows=[]){this.rows=new Map(rows);}
  async get(k){return structuredClone(this.rows.get(k));}
  async put(k,v){this.rows.set(k,structuredClone(v));}
  async delete(k){this.rows.delete(k);}
  async list({startAfter='',limit=Infinity}={}){
    return structuredClone(new Map([...this.rows].filter(([k])=>k>startAfter).sort(([a],[b])=>a<b?-1:a>b?1:0).slice(0,limit)));
  }
  async transaction(fn){
    const draft=new Storage(structuredClone(this.rows));
    await fn(draft);
    if(this.fail)throw Error('synthetic private error');
    this.rows=draft.rows;
  }
}
const code='ABCDEFGHJK2345';
async function fixture(){
  const {BackupStore}=await import('../server/backup-store.mjs');
  const {handleAdminRequest}=await import('../server/admin-api.mjs');
  const storage=new Storage([['account:acct-1',{id:'acct-1',walletCoins:47}],['roomRegistry:'+code,{roomCode:code}],
    ['game:g1',{gameId:'g1'}],['gameSession:secret',{endedAt:'yesterday'}]]);
  const db=new Storage(), backup=new BackupStore({storage:db},{},{cryptoApi:webcrypto});
  const room={roomCode:code,participants:[]};
  const store={storage,crypto:webcrypto,env:{
    BACKUP_STORE:{idFromName:n=>n,get:()=>backup},
    GAME_ROOMS:{idFromName:n=>n,get:()=>({fetch:async req=>{
      assert.equal(req.method,'GET');
      assert.equal(new URL(req.url).pathname,'/system-snapshot');
      return Response.json({ok:true,room});
    }})}
  }};
  const api=(method='POST',authorized=true)=>handleAdminRequest(store,new Request('https://internal/admin/release-checkpoint',
    {method,headers:authorized?{'x-gostop-admin':'1'}:{}}));
  return {db,backup,api,store,storage,room};
}
test('only admins can save, no records leak, both reset slots survive and isolated readback matches',async()=>{
  const {api,backup,storage,db,room}=await fixture();
  assert.equal((await api('POST',false)).status,401);
  assert.equal((await api('GET',false)).status,401);
  assert.equal(db.rows.size,0);
  for(const slot of ['primary','safety'])await backup.write(slot,{accountEntries:[{key:'old',value:slot}]});
  const original=structuredClone(db.rows);
  for(let i=0;i<1001;i++)await storage.put('synthetic:'+i,i);
  const source=structuredClone(storage.rows);
  const res=await api();
  assert.equal(res.status,201);
  const result=await res.json();
  assert.doesNotMatch(JSON.stringify(result),/acct-1|47coins|walletCoins|secret|fingerprint|ABCDEFGH/);
  assert.equal(result.checkpoint.accountCount,1);
  assert.equal(result.checkpoint.rooms,1);
  assert.deepEqual(await (await api('GET')).json(),result);
  const {snapshot}=await backup.releaseCheckpoint(db.rows);
  const isolated=new Storage(snapshot.accountEntries.map(x=>[x.key,x.value]));
  assert.deepEqual(isolated.rows,source);
  assert.deepEqual(snapshot.rooms[0].room,room);
  assert.deepEqual(storage.rows,source);
  for(const [k,v] of original)assert.deepEqual(db.rows.get(k),v);
});
test('failed refresh rolls back, successful refresh retains current balances and rejects corrupt readback',async()=>{
  const {api,backup,storage,db}=await fixture();
  assert.equal((await api()).status,201);
  const old=structuredClone(db.rows);
  await storage.put('account:acct-1',{id:'acct-1',walletCoins:100});
  db.fail=true;
  const res=await api();
  assert.equal(res.status,503);
  assert.doesNotMatch(await res.text(),/synthetic private/);
  const savedRows=new Map(db.rows);
  savedRows.delete('releaseGeneration');
  assert.deepEqual(savedRows,old);
  db.fail=false;
  assert.equal((await api()).status,201);
  const saved=await backup.releaseCheckpoint(db.rows);
  assert.equal(saved.snapshot.accountEntries.find(r=>r.key==='account:acct-1').value.walletCoins,100);
  assert.equal(db.rows.has('snapshotMeta:'+old.get('pointer:release')),false);
  db.rows.delete([...db.rows.keys()].find(k=>k.startsWith('snapshot:')));
  assert.equal((await api('GET')).status,503);
  assert.equal((await api()).status,503);
});
test('deletion updates the checkpoint and rejects a stale capture',async()=>{
  const {api,backup,db}=await fixture();
  assert.equal((await api()).status,201);
  const {metadata,snapshot}=await backup.releaseCheckpoint(db.rows);
  const {generation}=await (await backup.fetch(new Request('https://backup/release/begin',{method:'POST'}))).json();
  assert.ok(generation);
  await backup.purgeAccount('acct-1');
  const once=structuredClone(db.rows);
  await backup.purgeAccount('acct-1');
  assert.deepEqual(db.rows,once);
  await assert.rejects(backup.saveRelease({generation,snapshot,fingerprint:metadata.fingerprint}));
  assert.equal((await backup.releaseCheckpoint(db.rows)).metadata.accountCount,0);
  assert.doesNotMatch(JSON.stringify([...db.rows]),/acct-1/);
});
test('active matches, pending deletions, missing room data and changing balances fail closed',async()=>{
  for(const cause of ['active','pending','missing','changing']){
    const {api,store,db,storage}=await fixture();
    if(cause==='active')await storage.put('account:acct-1',{activeRanked:{roomCode:code}});
    if(cause==='pending')await storage.put('deletionPending:acct-1',{});
    if(cause==='missing')delete store.env.GAME_ROOMS;
    if(cause==='changing'){
      let n=0;
      store.env.GAME_ROOMS.get=()=>({fetch:async()=>{
        await storage.put('counter',++n);
        return Response.json({ok:true,room:null});
      }});
    }
    assert.equal((await api()).status,503,cause);
    assert.deepEqual([...db.rows.keys()],['releaseGeneration']);
  }
});

test('oversized checkpoint halts before replacing the last verified checkpoint',async()=>{
  const {api,db,storage}=await fixture();
  assert.equal((await api()).status,201);
  const prior=db.rows.get('pointer:release');
  for(let n=0;n<128;n++)await storage.put('big:'+n,'x'.repeat(8192));
  const response=await api();
  assert.equal(response.status,413);
  assert.equal((await response.json()).error.code,'CHECKPOINT_SIZE_LIMIT');
  assert.equal(db.rows.get('pointer:release'),prior);
  assert.equal((await api('GET')).status,200);
});
