// Node 22. Private collector and isolated verifier. Never writes to any Worker.
import {createHash,createPrivateKey,createPublicKey,privateDecrypt,createDecipheriv,randomUUID} from 'node:crypto';
import {open,link,unlink,readFile} from 'node:fs/promises';
import {createReadStream,readFileSync} from 'node:fs';
import {createInterface} from 'node:readline';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';

const targets={
  dev:['https://gostop-authority-dev.jwshin1.workers.dev','https://gostop-dev.vercel.app'],
  live:['https://gostop-authority.jwshin1.workers.dev','https://gostoplive.com']
};
const check=(v,msg='Invalid archive')=>{if(!v)throw Error(msg);};
const sha=x=>createHash('sha256').update(x).digest('base64url');
const pack=x=>Buffer.from(JSON.stringify(x));
const header=pack({alg:'RSA-OAEP-256',enc:'A256GCM'}).toString('base64url');
const publicBytes=pem=>createPublicKey(pem).export({format:'der',type:'spki'});
function newRecipient(pem){
  const text=String(pem).trim();
  check((text.match(/-----BEGIN /g)||[]).length===1);
  check(/^-----BEGIN (CERTIFICATE|PUBLIC KEY)-----/.test(text));
  const spki=publicBytes(pem);
  check(sha(spki)!=='DIcy_6hss6Usyb_D2WoIrDANMjsLYLSw_fTWmq2dUOs');
  return spki;
}
const decode=s=>{
  const buf=Buffer.from(s,'base64url');
  check(buf.toString('base64url')===s);
  return buf;
};
function decrypt(line,key){
  const parts=line.split('.');
  check(parts.length===5&&parts[0]===header);
  const [wrapped,iv,data,tag]=parts.slice(1).map(decode);
  check(iv.length===12&&tag.length===16);
  const cek=privateDecrypt({key,oaepHash:'sha256'},wrapped);
  const cipher=createDecipheriv('aes-256-gcm',cek,iv);
  cipher.setAAD(Buffer.from(header));
  cipher.setAuthTag(tag);
  return JSON.parse(Buffer.concat([cipher.update(data),cipher.final()]).toString('utf8'));
}
export async function collect({target,token,cert,path,transport=fetch}){
  check(Object.hasOwn(targets,target)&&token&&token===token.trim());
  const kid=sha(newRecipient(cert)),digest=createHash('sha256');
  const temp=path+'.partial-'+randomUUID();
  const fd=await open(temp,'wx',0o600);
  try{
    let cursor='',pages=0,calls=0,bytes=0;
    do{
      check(++calls<=100000,'Archive request limit');
      const response=await transport(targets[target][0]+'/api/admin/release-archive',{
        method:'POST',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(90000),
        headers:{authorization:'Bearer '+token,'content-type':'application/json'},
        body:JSON.stringify({cursor})
      });
      check(response.ok,'Archive request failed, HTTP '+response.status);
      const r=await response.json();
      check(r.ok===true&&r.kid===kid&&Array.isArray(r.frames)&&r.frames.length<=13);
      check(r.cursor===null?r.frames.length===1:typeof r.cursor==='string'&&r.cursor.length>0&&r.cursor!==cursor);
      for(const frame of r.frames){
        check(typeof frame==='string'&&frame.startsWith(header+'.')&&frame.length<5*1024*1024&&
              /^[A-Za-z0-9_-]+(?:\.[A-Za-z0-9_-]+){4}$/.test(frame));
        const line=frame+'\n';
        await fd.writeFile(line);
        digest.update(line);bytes+=line.length;pages++;
      }
      cursor=r.cursor;
    }while(cursor!==null);
    check(pages>=5);
    await fd.sync();
    await fd.close();
    const receipt={target,kid,sha256:digest.digest('base64url'),bytes,pages};
    await link(temp,path); // only publish complete files, never overwrite
    return receipt;
  }finally{
    await fd.close();
    await unlink(temp);
  }
}

// The caller must supply the trusted capture receipt separately. Rows are staged
// in a fresh isolated transaction until the final manifest and digest both match.
export async function rehearse({path,key,receipt,db,inspect}){
  check(Object.hasOwn(targets,receipt.target)&&receipt.kid===sha(publicBytes(key)));
  const source=targets[receipt.target][1],sections=['accounts','rooms','lobby','backups','invites'];
  const digest=createHash('sha256');
  let id,chain='',index=0,done=false,phase=-1,bytes=0;
  const counts=Object.fromEntries(sections.map(name=>[name,0]));
  db.exec('BEGIN; CREATE TABLE recovery(section TEXT, room TEXT, name TEXT, payload TEXT, PRIMARY KEY(section,room,name)) WITHOUT ROWID;');
  try{
    const add=db.prepare('INSERT INTO recovery VALUES(?,?,?,?)');
    const input=createReadStream(path);
    input.on('data',chunk=>{digest.update(chunk);bytes+=chunk.length;});
    const lines=createInterface({input,crlfDelay:Infinity});
    try{
      for await(const line of lines){
        check(!done&&line.length<5*1024*1024);
        const page=decrypt(line,key);
        if(!index)id=page.id;
        check(id&&page.id===id&&page.index===index&&page.source===source);
        if(page.complete===true){
          check(page.root===chain&&phase===4);
          done=true;
          continue;
        }
        const {section,room,rows}=page.data;
        const n=sections.indexOf(section);
        check(n>=0&&(n===phase+1||n===phase||(phase===0&&n===2))&&Array.isArray(rows));
        check(n===1?/^[A-Z2-9]{14}$/.test(room):room===null);
        phase=n;
        for(const [k,v] of rows){
          check(typeof k==='string'&&k&&v!==undefined);
          add.run(section,room||'',k,JSON.stringify(v));
          counts[section]++;
        }
        chain=sha(pack([chain,index,sha(pack(page.data))]));
        index++;
      }
    }finally{lines.close();input.destroy();}
    check(done&&index+1===receipt.pages&&bytes===receipt.bytes&&digest.digest('base64url')===receipt.sha256);
    check(db.prepare('PRAGMA integrity_check').get().integrity_check==='ok');
    if(inspect)await inspect(db);
    db.exec('COMMIT');
    return {verified:true,counts};
  }catch(error){db.exec('ROLLBACK');throw error;}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
  // Use only private inherited file descriptors for secrets. No token or
  // passphrase in argv, export files, environment variables or stdout.
  try{
    const [mode,a,b,c]=process.argv.slice(2);
    if(mode==='recipient')console.log(newRecipient(await readFile(a)).toString('base64url'));
    else if(mode==='collect'){
      console.log(JSON.stringify(await collect({target:a,cert:await readFile(b),path:c,token:readFileSync(3,'utf8').trim()})));
    }else if(mode==='verify'){
      const {DatabaseSync}=await import('node:sqlite');
      const key=createPrivateKey({key:await readFile(b),passphrase:readFileSync(3,'utf8').replace(/\r?\n$/,'')});
      const receipt=JSON.parse(await readFile(c,'utf8'));
      const db=new DatabaseSync(':memory:');
      try{console.log(JSON.stringify(await rehearse({path:a,key,receipt,db})));}
      finally{db.close();}
    }else throw Error();
  }catch(err){
    console.error(/^Archive request failed, HTTP \d{3}$/.test(err.message)?err.message:'Archive operation failed. No verified result.');
    process.exitCode=1;
  }
}
