const assert=require('node:assert/strict');
const {generateKeyPairSync}=require('node:crypto');
const {mkdtemp,readFile,rm}=require('node:fs/promises');
const {join}=require('node:path');
const {tmpdir}=require('node:os');
const {DatabaseSync}=require('node:sqlite');
const {publicKey,privateKey:key}=generateKeyPairSync('rsa',{modulusLength:3072});
const cert=publicKey.export({format:'pem',type:'spki'});
const token='strictly-synthetic-admin-only';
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
async function fixture(t,code='ABCDEFGHJK2345'){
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
module.exports={fixture};
