const {test}=require('node:test');
const assert=require('node:assert/strict');
const {generateKeyPairSync,randomBytes}=require('node:crypto');
const {mkdtemp,readFile,writeFile,rm,stat,readdir}=require('node:fs/promises');
const {join}=require('node:path');
const {tmpdir}=require('node:os');
const {DatabaseSync}=require('node:sqlite');
const {publicKey,privateKey:key}=generateKeyPairSync('rsa',{modulusLength:3072});
const cert=publicKey.export({format:'pem',type:'spki'});
const code='ABCDEFGHJK2345',token='strictly-synthetic-admin-only';
class Storage{
  constructor(rows=[]){this.rows=new Map(rows);this.max=0;}
  async get(k){return structuredClone(this.rows.get(k));}
  async list({limit,startAfter='',prefix=''}={}){
    assert.ok(limit<=4);
    const page=new Map();
    for(const name of [...this.rows.keys()].sort()){
      if(name>startAfter&&name.startsWith(prefix))page.set(name,structuredClone(this.rows.get(name)));
      if(page.size===limit)break;
    }
    this.max=Math.max(this.max,page.size);
    return page;
  }
}
function bind(object,name){
  return {idFromName:n=>{assert.equal(n,name);return n},get:()=>object};
}
async function fixture(t){
  const {collect,rehearse}=await import('../scripts/app-archive.mjs');
  const dir=await mkdtemp(join(tmpdir(),'archive-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const path=join(dir,'checkpoint.jwe');
  const {default:worker,AccountStore,BackupStore,GameRoom,Lobby}=await import('../server/release-worker.mjs');
  const source=await readFile('offline-invites/production-worker.mjs','utf8');
  const {OfflineInviteStore}=await import('data:text/javascript;base64,'+Buffer.from(
    source.replace("import {buildPushPayload} from '@block65/webcrypto-web-push';",'const buildPushPayload=()=>{throw Error()};')
  ).toString('base64'));
  const env={ADMIN_TOKEN:token,EMAIL_VERIFY_BASE_URL:'https://gostoplive.com',
    RECOVERY_PUBLIC_SPKI:publicKey.export({format:'der',type:'spki'}).toString('base64url')};
  const player={id:'p1',walletCoins:417,friends:['p2'],stats:{wins:11}};
  const accounts=new Storage([['account:p1',player],['session:secret','p1'],['roomRegistry:'+code,{roomCode:code}],
    ['rank:top','p1'],['ledger:p1:1',17]]);
  const rooms=new Storage([['room',{roomCode:code,players:['p1','p2']}],['resume','private-code']]);
  const backups=new Storage([['pointer:primary','previous'],['pointer:safety','fallback']]);
  const lobby=new Storage([['preference:1',true]]);
  const invites=new Storage([['subscriptions:p1',['private-endpoint']],['vapid',{privateKey:'fake-key'}]]);
  env.ACCOUNT_STORE=bind(new AccountStore({storage:accounts},env),'global');
  env.BACKUP_STORE=bind(new BackupStore({storage:backups},env),'global');
  env.GAME_ROOMS=bind(new GameRoom({storage:rooms},env),code);
  env.LOBBY=bind(new Lobby({storage:lobby},env),'global');
  env.PRODUCTION_INVITES=bind(new OfflineInviteStore({storage:invites},env),'production-v1-invite-state');
  const transport=async (url,init)=>worker.fetch(new Request(url,init),env,{});
  const capture=options=>collect({target:'live',cert,path,token,transport,...options});
  async function verify(receipt,inspect){
    const db=new DatabaseSync(':memory:');
    try{return await rehearse({path,key,receipt,db,inspect});}
    catch(error){assert.equal(db.prepare("SELECT count(*) n FROM sqlite_master WHERE name='recovery'").get().n,0);throw error;}
    finally{db.close();}
  }
  return {accounts,rooms,backups,lobby,invites,env,transport,path,dir,capture,verify};
}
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
    f.accounts.rows.set(k,{activeRanked:{roomCode:code},roomCode:code});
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
