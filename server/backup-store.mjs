import {commitCleanup,deletionPlan,readRows,requireCleanup} from './account-deletion.mjs';
import {fingerprintSnapshot} from './snapshot-fingerprint.mjs';
const json=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:{'content-type':'application/json','cache-control':'no-store'}});
const clone=value=>value==null?value:JSON.parse(JSON.stringify(value));
const validSlot=value=>value==='primary'||value==='safety';
const randomId=cryptoApi=>{if(cryptoApi?.randomUUID)return cryptoApi.randomUUID();const bytes=new Uint8Array(16);cryptoApi.getRandomValues(bytes);return Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');};

export class BackupStore{
  constructor(state,env,{cryptoApi=globalThis.crypto,now=()=>new Date().toISOString()}={}){this.state=state;this.storage=state.storage;this.env=env;this.crypto=cryptoApi;this.now=now;}
  async pointer(slot){return validSlot(slot)?await this.storage.get(`pointer:${slot}`):null;}
  async metadataById(id){return id?await this.storage.get(`snapshotMeta:${id}`):null;}
  async metadata(slot){return this.metadataById(await this.pointer(slot));}
  async deleteSnapshot(id){
    if(!id)return;
    const entries=await this.storage.list({prefix:`snapshot:${id}:`});
    for(const key of entries.keys())await this.storage.delete(key);
    await this.storage.delete(`snapshotMeta:${id}`);
  }
  async write(slot,snapshot={},metadata={}){
    if(!validSlot(slot))throw Object.assign(new Error('Backup slot must be primary or safety.'),{status:400,code:'INVALID_BACKUP_SLOT'});
    const accountEntries=Array.isArray(snapshot.accountEntries)?snapshot.accountEntries:[],rooms=Array.isArray(snapshot.rooms)?snapshot.rooms:[],oldId=await this.pointer(slot),id=`backup_${randomId(this.crypto)}`,createdAt=this.now();
    let index=0;
    for(const entry of accountEntries){
      if(!entry||typeof entry.key!=='string')continue;
      await this.storage.put(`snapshot:${id}:account:${String(index++).padStart(8,'0')}`,{key:entry.key,value:clone(entry.value)});
    }
    let roomIndex=0;
    for(const room of rooms){
      if(!room?.roomCode)continue;
      await this.storage.put(`snapshot:${id}:room:${String(roomIndex++).padStart(8,'0')}`,{roomCode:String(room.roomCode),room:clone(room.room??null)});
    }
    const record={id,slot,createdAt,accountEntries:index,rooms:roomIndex,fingerprint:String(metadata.fingerprint||''),resetMode:metadata.resetMode||null,reason:metadata.reason||null,accountCount:Number(metadata.accountCount)||0,gameCount:Number(metadata.gameCount)||0,sessionCount:Number(metadata.sessionCount)||0};
    await this.storage.put(`snapshotMeta:${id}`,record);
    await this.storage.put(`pointer:${slot}`,id);
    if(oldId&&oldId!==id)await this.deleteSnapshot(oldId);
    return clone(record);
  }
  async read(slot){
    if(!validSlot(slot))throw Object.assign(new Error('Backup slot must be primary or safety.'),{status:400,code:'INVALID_BACKUP_SLOT'});
    const id=await this.pointer(slot),metadata=await this.metadataById(id);if(!id||!metadata)return null;
    const accountRows=[...(await this.storage.list({prefix:`snapshot:${id}:account:`})).values()].sort((a,b)=>String(a.key).localeCompare(String(b.key)));
    const roomRows=[...(await this.storage.list({prefix:`snapshot:${id}:room:`})).values()].sort((a,b)=>String(a.roomCode).localeCompare(String(b.roomCode)));
    return {metadata:clone(metadata),accountEntries:accountRows.map(item=>({key:item.key,value:clone(item.value)})),rooms:roomRows.map(item=>({roomCode:item.roomCode,room:clone(item.room)}))};
  }
  async promoteSafety(){
    const safetyId=await this.pointer('safety');if(!safetyId)throw Object.assign(new Error('Safety backup is not available.'),{status:409,code:'SAFETY_BACKUP_MISSING'});
    const primaryId=await this.pointer('primary');if(primaryId&&primaryId!==safetyId)await this.deleteSnapshot(primaryId);
    const meta=await this.metadataById(safetyId);if(!meta)throw Object.assign(new Error('Safety backup metadata is missing.'),{status:409,code:'SAFETY_BACKUP_MISSING'});
    meta.slot='primary';await this.storage.put(`snapshotMeta:${safetyId}`,meta);await this.storage.put('pointer:primary',safetyId);await this.storage.delete('pointer:safety');return clone(meta);
  }
  async status(){return {primary:await this.metadata('primary'),safety:await this.metadata('safety')};}
  // Private release checkpoint. Neither reset nor restore can select this slot.
  async releaseCheckpoint(rows){
    const id=rows.get('pointer:release');
    if(!id)return null;
    const metadata=rows.get('snapshotMeta:'+id);
    requireCleanup(metadata?.id===id && metadata.slot==='release');
    const accountEntries=[],rooms=[];
    for(const [key,item] of rows){
      if(key.startsWith('snapshot:'+id+':account:'))accountEntries.push(item);
      if(key.startsWith('snapshot:'+id+':room:'))rooms.push(item);
    }
    requireCleanup(accountEntries.length===metadata.accountEntries && rooms.length===metadata.rooms);
    const snapshot={accountEntries,rooms};
    requireCleanup(await fingerprintSnapshot(this,snapshot)===metadata.fingerprint);
    return {metadata,snapshot};
  }
  async saveRelease({generation,snapshot,fingerprint}){
    requireCleanup(typeof this.storage.transaction==='function');
    const before=await readRows(this.storage);
    requireCleanup(typeof generation==='string' && generation.length>0 && generation===before.get('releaseGeneration'));
    const prior=await this.releaseCheckpoint(before);
    const {accountEntries,rooms}=snapshot;
    requireCleanup(Array.isArray(accountEntries)&&Array.isArray(rooms)&&
      accountEntries.every(x=>typeof x.key==='string'&&!x.key.startsWith('deletionPending:')&&Object.hasOwn(x,'value'))&&
      new Set(accountEntries.map(x=>x.key)).size===accountEntries.length&&
      new Set(rooms.map(x=>x.roomCode)).size===rooms.length&&
      fingerprint===await fingerprintSnapshot(this,snapshot));
    const after=new Map(before);
    if(prior){
      const old=prior.metadata.id;
      requireCleanup(!['primary','safety'].some(slot=>before.get('pointer:'+slot)===old));
      for(const key of before.keys())if(key.startsWith('snapshot:'+old+':'))after.delete(key);
      after.delete('snapshotMeta:'+old);
    }
    const id='release_'+randomId(this.crypto);
    const count=prefix=>accountEntries.filter(x=>x.key.startsWith(prefix)).length;
    const metadata={id,slot:'release',createdAt:this.now(),fingerprint,
      accountEntries:accountEntries.length,rooms:rooms.length,accountCount:count('account:'),
      gameCount:count('game:'),sessionCount:count('gameSession:')};
    requireCleanup(!prior?.metadata.accountCount||metadata.accountCount>0);
    for(const [kind,items] of [['account',accountEntries],['room',rooms]]){
      items.forEach((item,i)=>after.set('snapshot:'+id+':'+kind+':'+String(i).padStart(8,'0'),item));
    }
    after.set('snapshotMeta:'+id,metadata);
    after.set('pointer:release',id);
    after.delete('releaseGeneration');
    await this.releaseCheckpoint(after);
    await commitCleanup(this.storage,before,after);
    const verified=await this.releaseCheckpoint(await readRows(this.storage));
    requireCleanup(verified?.metadata.id===id);
    return verified.metadata;
  }
  async purgeAccount(accountId){
    const id=String(accountId||'').trim();if(!id)throw Object.assign(new Error('Account ID is required.'),{status:400,code:'ACCOUNT_REQUIRED'});
    const before=await readRows(this.storage),after=new Map(before),updated=[];
    const groups=new Map();
    for(const [key,item] of before){
      if(!key.startsWith('snapshot:') && !key.startsWith('snapshotMeta:'))continue;
      const [,snapshotId,kind]=key.split(':');
      requireCleanup(snapshotId);
      if(!groups.has(snapshotId))groups.set(snapshotId,{account:[],room:[]});
      if(key.startsWith('snapshotMeta:'))continue;
      requireCleanup(kind==='account' ? typeof item?.key==='string' && Object.hasOwn(item,'value')
        : kind==='room' && item?.roomCode && Object.hasOwn(item,'room'));
      groups.get(snapshotId)[kind].push([key,item]);
    }
    for(const slot of ['primary','safety','release']){
      const pointer=before.get('pointer:'+slot);
      if(pointer)requireCleanup(before.get('snapshotMeta:'+pointer)?.slot===slot);
    }
    // Include unreferenced rows from interrupted writes, without promoting,
    // replacing or deleting a rollback point. Validate both slots before commit.
    for(const [snapshotId,group] of groups){
      const metaKey='snapshotMeta:'+snapshotId,meta=before.get(metaKey);
      const accountEntries=group.account.map(([,item])=>item),rooms=group.room.map(([,item])=>item);
      const rows=new Map(accountEntries.map(({key,value})=>[key,value]));
      requireCleanup(rows.size===accountEntries.length && new Set(rooms.map(r=>r.roomCode)).size===rooms.length);
      if(meta){
        requireCleanup(meta.id===snapshotId && meta.accountEntries===rows.size && meta.rooms===rooms.length);
        if(meta.fingerprint)requireCleanup(meta.fingerprint===await fingerprintSnapshot(this,{accountEntries,rooms}));
      }
      const {retained,codes}=deletionPlan(rows,rooms,id);
      let removed=0,rewritten=0;
      for(const [key,item] of group.account){
        if(!retained.has(item.key)){after.delete(key);removed++;continue;}
        const value=retained.get(item.key);
        if(JSON.stringify(value)!==JSON.stringify(item.value)){after.set(key,{key:item.key,value});rewritten++;}
      }
      for(const [key,item] of group.room)if(codes.has(item.roomCode)){after.delete(key);removed++;}
      if(!removed && !rewritten)continue;
      if(meta){
        const snapshot={accountEntries:Array.from(retained,([key,value])=>({key,value})),rooms:rooms.filter(r=>!codes.has(r.roomCode))};
        const count=prefix=>snapshot.accountEntries.filter(row=>row.key.startsWith(prefix)).length;
        after.set(metaKey,{...meta,accountEntries:retained.size,rooms:snapshot.rooms.length,
          accountCount:count('account:'),gameCount:count('game:'),sessionCount:count('gameSession:'),
          fingerprint:await fingerprintSnapshot(this,snapshot),redactedAt:this.now()});
      }
      updated.push({snapshotId,removed,rewritten});
    }
    // Invalidate any captures started before a deletion, even on an empty store.
    after.delete('releaseGeneration');
    await commitCleanup(this.storage,before,after);
    return {ok:true,purged:true,updated};
  }
  async fetch(request){
    const url=new URL(request.url),path=url.pathname;
    try{
      if(request.method==='POST'&&path==='/release/begin'){
        const generation=randomId(this.crypto);
        await this.storage.put('releaseGeneration',generation);
        return json({ok:true,generation});
      }
      if(request.method==='GET'&&path==='/release/status'){
        const rows=await readRows(this.storage);
        const saved=await this.releaseCheckpoint(rows);
        return json({ok:true,metadata:saved?.metadata??null});
      }
      if(request.method==='POST'&&path==='/release/save')return json({ok:true,metadata:await this.saveRelease(await request.json())},201);
      if(request.method==='GET'&&path==='/status')return json({ok:true,...await this.status()});
      if(request.method==='GET'&&(path==='/snapshot/primary'||path==='/snapshot/safety')){const slot=path.endsWith('safety')?'safety':'primary',snapshot=await this.read(slot);return snapshot?json({ok:true,snapshot}):json({ok:false,error:{code:'BACKUP_NOT_FOUND',message:'No backup is available.'}},404);}
      if(request.method==='POST'&&path==='/snapshot/write'){const body=await request.json().catch(()=>({})),metadata=await this.write(body.slot,body.snapshot,body.metadata);return json({ok:true,metadata},201);}
      if(request.method==='POST'&&path==='/promote-safety')return json({ok:true,primary:await this.promoteSafety()});
      if(request.method==='POST'&&path==='/purge-account'){const body=await request.json().catch(()=>({}));return json(await this.purgeAccount(body.accountId));}
      return json({ok:false,error:{code:'NOT_FOUND',message:'Backup endpoint not found.'}},404);
    }catch(error){return json({ok:false,error:{code:error.code||'INTERNAL_ERROR',message:error.message||'Backup request failed.'}},error.status||500);}
  }
}
