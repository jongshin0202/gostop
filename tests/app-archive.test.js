const {test}=require('node:test');
const assert=require('node:assert/strict');
const {randomBytes}=require('node:crypto');
const {readFile,writeFile,stat,readdir}=require('node:fs/promises');
const {fixture}=require('./archive-fixture.cjs');
test('encrypted archive restores all five sources without touching either backup slot',async t=>{
  const f=await fixture(t);
  const receipt=await f.capture();
  const {AccountStore}=await import('../server/release-worker.mjs');
  assert.equal((await stat(f.path)).mode&0o777,0o600);
  const text=await readFile(f.path,'utf8');
  assert.doesNotMatch(text,/walletCoins|secret|private-code|private-endpoint|fake-key/);
  const result=await f.verify(receipt,async db=>{
    const get=db.prepare('SELECT payload FROM recovery WHERE section=? AND name=?');
    const restored=new AccountStore({storage:{get:async k=>JSON.parse(get.get('accounts',k).payload)}},{});
    assert.equal((await restored.accountById('p1')).walletCoins,417);
    assert.deepEqual((await restored.accountById('p1')).friends,['p2']);
    for(const name of ['accounts','rooms','backups','lobby','invites']){
      for(const [k,v] of f[name].rows)assert.deepEqual(JSON.parse(get.get(name,k).payload),v);
    }
  });
  assert.deepEqual(result.counts,{accounts:5,rooms:2,backups:2,lobby:1,invites:2});
  await assert.rejects(f.capture());
  assert.equal(await readFile(f.path,'utf8'),text);
  await assert.rejects(f.verify({...receipt,sha256:'wrong'}));
  await assert.rejects(f.verify({...receipt,target:'dev'}));
  const lines=text.trim().split('\n');
  for(const bad of [lines.slice(0,-1),[lines[1],lines[0],...lines.slice(2)],lines.concat(lines.at(-1)),[lines[0].slice(0,-5)+'x',...lines.slice(1)]]){
    await writeFile(f.path,bad.join('\n')+'\n');
    await assert.rejects(f.verify(receipt));
  }
});
test('authorization, changing sources, missing bindings and partial failures cannot publish archives',async t=>{
  const f=await fixture(t);
  await assert.rejects(f.capture({token:'wrong'}),/401/);
  const saved=f.env.RECOVERY_PUBLIC_SPKI;
  delete f.env.RECOVERY_PUBLIC_SPKI;
  await assert.rejects(f.capture(),/503/);
  f.env.RECOVERY_PUBLIC_SPKI=saved;
  for(const k of ['deletionPending:p1','account:busy','gameSession:live']){
    f.accounts.rows.set(k,{activeRanked:{roomCode:'ABCDEFGHJK2345'},roomCode:'ABCDEFGHJK2345'});
    await assert.rejects(f.capture(),/503/);
    f.accounts.rows.delete(k);
  }
  await assert.rejects(f.capture({transport:async (u,o)=>{
    const r=await f.transport(u,o);
    f.accounts.rows.set('rank:top','changed');
    return r;
  }}),/503/);
  await assert.rejects(f.capture({transport:async (u,o)=>{
    if(JSON.parse(o.body).cursor)o.body=JSON.stringify({cursor:'tampered'});
    return f.transport(u,o);
  }}),/503/);
  f.invites.rows.set('not-json',new Map());
  await assert.rejects(f.capture(),/503/);
  f.invites.rows.delete('not-json');
  f.accounts.rows.set('unknown',new Date());
  await assert.rejects(f.capture(),/503/);
  f.accounts.rows.delete('unknown');
  delete f.env.PRODUCTION_INVITES;
  await assert.rejects(f.capture(),/503/);
  assert.deepEqual(await readdir(f.dir),[]);
});
test('large two-pass archive verifies every row with at most four records fetched per read',async t=>{
  const f=await fixture(t);
  const blocks=Number(process.env.GOSTOP_SCALE_MIB||(process.env.CI?'64':'6'))*8;
  const expected=[];
  for(let i=0;i<blocks;i++){
    const payload=randomBytes(16).toString('hex').repeat(4096);
    const name='data:'+i;
    (i%2?f.accounts:f.rooms).rows.set(name,payload);
    expected.push(payload.slice(0,32));
  }
  const receipt=await f.capture();
  const result=await f.verify(receipt,db=>{
    const get=db.prepare('SELECT payload FROM recovery WHERE name=?');
    for(let i=0;i<blocks;i++)assert.equal(JSON.parse(get.get('data:'+i).payload),expected[i].repeat(4096));
  });
  assert.equal(result.counts.accounts+result.counts.rooms,blocks+7);
  assert.ok(f.accounts.max<=4&&f.rooms.max<=4);
  console.log({logicalMiB:blocks/8,archiveBytes:receipt.bytes,pages:receipt.pages,peakKiB:process.resourceUsage().maxRSS});
});
