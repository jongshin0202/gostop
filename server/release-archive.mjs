// Candidate-only application archive. No database writes or reset/restore routes.
// Each authenticated call reads a bounded page. The configured recipient cannot
// be overridden by a caller. The continuation token holds no plaintext keys.
const utf8 = new TextEncoder(), decode = new TextDecoder();
const bytes = value => utf8.encode(JSON.stringify(value));
const check = value => { if (!value) throw Error('Archive precondition failed'); };
const enc = data => {
  const a = data instanceof Uint8Array ? data : new Uint8Array(data);
  if(a.toBase64)return a.toBase64({alphabet:"base64url",omitPadding:true});
  let s = '';
  for (let i=0;i<a.length;i+=8192) s+=String.fromCharCode(...a.subarray(i,i+8192));
  return btoa(s).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
};
const dec = data => Uint8Array.from(atob(data.replaceAll('-','+').replaceAll('_','/')),c=>c.charCodeAt(0));
const hash = async data => enc(await crypto.subtle.digest('SHA-256',data));
const reply = (body,status=200) => Response.json(body,{status,headers:{'cache-control':'no-store'}});
const randomIV = () => crypto.getRandomValues(new Uint8Array(12));
const protectedHeader = enc(bytes({alg:'RSA-OAEP-256',enc:'A256GCM'}));

// Compact JWE, independent content key per record.
async function encryptPage(key, body){
  const cek=await crypto.subtle.generateKey({name:'AES-GCM',length:256},true,['encrypt']);
  const wrapped=await crypto.subtle.wrapKey('raw',cek,key,{name:'RSA-OAEP'});
  const iv=randomIV();
  const c=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:utf8.encode(protectedHeader)},cek,bytes(body)));
  return [protectedHeader,enc(wrapped),enc(iv),enc(c.subarray(0,-16)),enc(c.subarray(-16))].join('.');
}

async function cursorKey(env,kid){
  const secret=await crypto.subtle.importKey('raw',utf8.encode(env.ADMIN_TOKEN),'HKDF',false,['deriveKey']);
  return crypto.subtle.deriveKey({name:'HKDF',hash:'SHA-256',salt:utf8.encode(kid),
    info:bytes(['gostop-archive-cursor-v1',env.EMAIL_VERIFY_BASE_URL])},secret,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
}
async function seal(key,state){
  const iv=randomIV();
  return enc(iv)+'.'+enc(await crypto.subtle.encrypt({name:'AES-GCM',iv},key,bytes(state)));
}
async function unseal(key,token){
  const parts=token.split('.');
  check(parts.length===2);
  const [iv,cipher]=parts.map(dec);
  check(enc(iv)===parts[0]&&enc(cipher)===parts[1]);
  const state=JSON.parse(decode.decode(await crypto.subtle.decrypt({name:'AES-GCM',iv},key,cipher)));
  check(Date.now()<state.expires);
  return state;
}

// Reject unsupported structured-clone values rather than losing data to JSON.
function requireJSON(value){
  if(value===null||typeof value==='boolean'||typeof value==='string')return;
  if(typeof value==='number'&&Number.isFinite(value)&&!Object.is(value,-0))return;
  if(typeof value!=='object')throw Error('Unsupported archive value');
  if(Array.isArray(value)){
    if(Object.keys(value).length!==value.length)throw Error('Sparse archive array');
    for(const child of value)requireJSON(child);
  }else{
    if(Object.getPrototypeOf(value)!==Object.prototype&&Object.getPrototypeOf(value)!==null)
      throw Error('Unsupported archive object');
    for(const child of Object.values(value))requireJSON(child);
  }
}

export async function storagePage(storage,after){
  // Bound the number of values fetched and the serialized size of each page.
  const keys=await storage.list({allowConcurrency:false,noCache:true,limit:4,...(after?{startAfter:after}:{})});
  const rows=[];
  let size=0;
  for(const [key,value] of keys){
    check(key&&key!==after);
    requireJSON(value);
    const item=[key,value];
    const length=bytes(item).length;
    check(length<=2*1024*1024);
    if(rows.length && size+length>384*1024)break;
    rows.push(item);
    size+=length;
  }
  return {rows,more:keys.size===4||rows.length<keys.size};
}

export function withArchiveReader(Base){
  return class extends Base {
    async fetch(request){
      if(new URL(request.url).pathname!=='/system-archive-page')return super.fetch(request);
      if(request.method!=='POST'||request.headers.get('x-gostop-system-admin')!=='1')return reply({ok:false},403);
      try{
        const {after}=await request.json();
        return reply(await storagePage(this.state.storage,after));
      }catch{return reply({ok:false},503);}
    }
  };
}
async function remote(binding,name,after){
  const response=await binding.get(binding.idFromName(name)).fetch(new Request('https://internal/system-archive-page',{
    method:'POST',headers:{'x-gostop-system-admin':'1'},body:JSON.stringify({after})
  }));
  check(response.ok);
  const result=await response.json();
  check(Array.isArray(result.rows)&&typeof result.more==='boolean'&&(!result.more||result.rows.length));
  return result;
}
const sections=['accounts','rooms','lobby','backups','invites'];
async function readPage(store,s){
  const section=sections[s.phase],env=store.env;
  let page,room=null;
  if(section==='accounts'){
    page=await storagePage(store.storage,s.after);
    for(const [key,value] of page.rows){
      check(!key.startsWith('deletionPending:'));
      if(key.startsWith('account:'))check(!value?.activeRanked?.roomCode);
      if(key.startsWith('gameSession:'))check(!value?.roomCode||value.endedAt);
      if(key.startsWith('roomRegistry:'))check(value?.roomCode===key.slice(13)&&/^[A-Z2-9]{14}$/.test(value.roomCode));
    }
  }else if(section==='rooms'){
    const registry=await store.storage.list({prefix:'roomRegistry:',limit:1,...(s.registry?{startAfter:s.registry}:{})});
    if(!registry.size){
      s.phase++;
      s.registry='';
      return readPage(store,s);
    }
    const [key,entry]=registry.entries().next().value;
    room=entry.roomCode;
    check(key==='roomRegistry:'+room&&/^[A-Z2-9]{14}$/.test(room));
    page=await remote(env.GAME_ROOMS,room,s.after);
    if(!page.more)s.registry=key;
  }else if(section==='invites'){
    page=await remote(env.PRODUCTION_INVITES,store.archiveInviteName(),s.after);
  }else{
    page=await remote(section==='backups'?env.BACKUP_STORE:env.LOBBY,'global',s.after);
  }
  if(page.more){
    const next=page.rows.at(-1)[0];
    check(typeof next==='string'&&next&&next!==s.after);
    s.after=next;
  }else{
    s.after='';
    if(section!=='rooms')s.phase++;
  }
  return {section,room,rows:page.rows};
}
export async function releaseArchive(store,request){
  const env=store.env;
  if(request.method!=='POST'||request.headers.get('x-gostop-admin')!=='1')return reply({ok:false},403);
  if(!env.RECOVERY_PUBLIC_SPKI||!env.ADMIN_TOKEN||!env.EMAIL_VERIFY_BASE_URL)return reply({ok:false,error:'ARCHIVE_DISABLED'},503);
  try{
    check(Number(request.headers.get("content-length")||0)<32768);
    const body=await request.text();
    check(body.length<32768);
    const args=JSON.parse(body);
    check(Object.keys(args).length===1&&typeof args.cursor==='string');
    const spki=dec(env.RECOVERY_PUBLIC_SPKI),kid=await hash(spki);
    // Retired public key fingerprint. Never issue new frames for this recipient.
    check(kid!=='DIcy_6hss6Usyb_D2WoIrDANMjsLYLSw_fTWmq2dUOs');
    const recipient=await crypto.subtle.importKey('spki',spki,{name:'RSA-OAEP',hash:'SHA-256'},false,['wrapKey']);
    check(recipient.algorithm.modulusLength>=3072);
    const key=await cursorKey(env,kid);
    const s=args.cursor?await unseal(key,args.cursor):{
      id:crypto.randomUUID(),expires:Date.now()+3600000,phase:0,index:0,after:'',registry:'',chain:'',pass:1
    };
    const source=env.EMAIL_VERIFY_BASE_URL;
    const frames=[];
    // Bound each invocation as well as each Durable Object read.
    let length=0;
    for(let i=0;i<12&&length<512*1024;i++){
      const data=await readPage(store,s);
      const packed=bytes(data);
      check(packed.length<3*1024*1024);
      length+=packed.length;
      s.chain=await hash(bytes([s.chain,s.index,await hash(packed)]));
      if(s.pass===1)frames.push(await encryptPage(recipient,{id:s.id,source,index:s.index,data}));
      s.index++;
      if(s.phase===sections.length){
        if(s.pass===2){
          check(s.root===s.chain&&s.count===s.index);
          frames.push(await encryptPage(recipient,{id:s.id,source,index:s.index,root:s.root,complete:true}));
          return reply({ok:true,kid,frames,cursor:null});
        }
        Object.assign(s,{root:s.chain,count:s.index,pass:2,chain:'',index:0,phase:0,after:'',registry:''});
        break;
      }
    }
    return reply({ok:true,kid,frames,cursor:await seal(key,s)});
  }catch{return reply({ok:false,error:'ARCHIVE_UNVERIFIED'},503);}
}
