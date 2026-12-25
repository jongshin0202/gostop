const {test}=require('node:test');
const assert=require('node:assert/strict');
const {fixture}=require('./archive-fixture.cjs');
const code='ABCDEF23456789';
const classes={ACCOUNT_STORE:'AccountStore',GAME_ROOMS:'GameRoom',LOBBY:'Lobby',BACKUP_STORE:'BackupStore'};
async function setup(t){
  const f=await fixture(t,code);
  const launch=await import('../server/launch-worker.mjs');
  const env={...f.env,PLAYER_STORE_GENERATION:'players-v1'};
  const stores=new Map();
  for(const [binding,cls] of Object.entries(classes)){
    const old=binding==='GAME_ROOMS'?code:'global';
    stores.set(binding+old,new Map([['legacy','old record']]));
    env[binding]={
      idFromName:name=>({name}),
      get(id){
        const k=binding+id.name;
        if(!stores.has(k))stores.set(k,new Map());
        const rows=stores.get(k);
        const storage={
          get:async k=>structuredClone(rows.get(k)),
          put:async(k,v)=>rows.set(k,structuredClone(v)),
          list:async({prefix='',startAfter='',limit=Infinity}={})=>new Map(
            [...rows].filter(([k])=>k.startsWith(prefix)&&k>startAfter).sort(([a],[b])=>a<b?-1:1).slice(0,limit))
        };
        return new launch[cls]({id,storage,getWebSockets:()=>[]},env);
      }
    };
  }
  const transport=(url,options)=>launch.default.fetch(new Request(url,options),env,{});
  return {f,launch,env,stores,transport};
}
test('clean V1 starts empty, rejects old sessions and keeps new players through restart and export',async t=>{
  const {env,f,stores,transport}=await setup(t);
  const legacy=await import('../server/release-worker.mjs');
  const oldRows=stores.get('ACCOUNT_STOREglobal');
  const oldAccount={id:'prelaunch',email:'old@example.invalid',walletCoins:710};
  const storage={get:async k=>oldRows.get(k),put:async(k,v)=>oldRows.set(k,v)};
  const old=new legacy.AccountStore({storage},env);
  await storage.put('account:prelaunch',oldAccount);
  const session=await old.createSession(oldAccount);
  assert.deepEqual(await old.accountFromToken(session.token),oldAccount);
  const before=structuredClone(stores);
  const me=await transport('https://fixture.invalid/api/me',{headers:{Origin:'https://gostoplive.com',Authorization:'Bearer '+session.token}});
  assert.equal(me.status,401);
  const account=()=>env.ACCOUNT_STORE.get(env.ACCOUNT_STORE.idFromName('players-v1:global'));
  assert.equal(await account().accountById('prelaunch'),undefined);
  const v1=account(), player={id:'new-player',email:'player@example.invalid',walletCoins:100};
  await v1.storage.put('account:'+player.id,player);
  const fresh=await v1.createSession(player);
  assert.deepEqual(await account().accountFromToken(fresh.token),player);
  await v1.storage.put('roomRegistry:'+code,{roomCode:code});
  const room=v1.env.GAME_ROOMS.get(v1.env.GAME_ROOMS.idFromName(code));
  await room.state.storage.put('room',{roomCode:code});
  const receipt=await f.capture({transport});
  const result=await f.verify(receipt,db=>{
    const rows=db.prepare('SELECT name,payload FROM recovery').all();
    assert.ok(rows.some(r=>r.name==='account:new-player'));
    assert.doesNotMatch(JSON.stringify(rows),/prelaunch|old record/);
  });
  assert.equal(result.counts.rooms,1);
  for(const [key,data] of before)assert.deepEqual(stores.get(key),data);
  for(const binding of Object.keys(classes))assert.ok(stores.has(binding+'players-v1:'+(binding==='GAME_ROOMS'?code:'global')));
});
test('legacy events, raw IDs and changed generation cannot route to player storage',async t=>{
  const {env,launch,transport}=await setup(t);
  for(const [binding,cls] of Object.entries(classes)){
    for(const name of ['global',code,undefined,'players-v2:global','players-v1:players-v1:global']){
      assert.throws(()=>new launch[cls]({id:{name},get storage(){throw Error('read old records')}},env),/Inactive/);
    }
  }
  const account=new launch.AccountStore({id:{name:'players-v1:global'},storage:{}},env);
  assert.throws(()=>account.env.ACCOUNT_STORE.get(env.ACCOUNT_STORE.idFromName('global')),/Unscoped/);
  assert.throws(()=>account.env.GAME_ROOMS.idFromName('global'),/Unexpected/);
  for(const value of [undefined,'players-v2']){
    env.PLAYER_STORE_GENERATION=value;
    assert.throws(()=>transport('https://fixture.invalid/api/me'),/generation mismatch/);
  }
});
