/* Dev-only patch. No changes to frozen main game or protected server source. */
import {createHash} from 'node:crypto';
const EXPECTED='b571961ef011fe01d0d16f7cfdd47b1f53175051';
export function instrumentDevLobbyAvailability(source){
 const b=Buffer.from(source);
 const sha=createHash('sha1').update('blob '+b.length+'\0').update(b).digest('hex');
 if(sha!==EXPECTED)throw Error('Dev lobby source changed; re-audit anchors');
 const start=source.indexOf('  async accountsFreeForCompetitive(...ids){');
 const end=source.indexOf('  accountTwoPlayerBusy(',start);
 if(start<0||end<start||end-start>2600)throw Error('Busy check anchor changed');
 const lines=[
 '  // Bound authoritative reads even if an internal fetch ignores AbortSignal.',
 '  async devBusyDeadline(promise,ms=1800){',
 '    let timer;',
 "    try{return await Promise.race([Promise.resolve(promise),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('AUTH_CHECK_TIMEOUT')),ms);})]);}",
 '    finally{clearTimeout(timer);}',
 '  }',
 '  async accountsFreeForCompetitive(...ids){',
 '    if(!this.env?.ACCOUNT_STORE)return true;',
 '    const accounts=[...new Set(ids.filter(Boolean))];',
 '    try{',
 '      const store=this.accountStore();',
 '      const verdicts=await Promise.all(accounts.map(async accountId=>{',
 "        const request=new Request('https://accounts/internal/lobby-online-busy',{",
 "          method:'POST',headers:{'content-type':'application/json'},",
 '          body:JSON.stringify({accountId}),signal:AbortSignal.timeout(1800)',
 '        });',
 '        const response=await this.devBusyDeadline(Promise.resolve().then(()=>store.fetch(request)));',
 '        if(!response?.ok)return false;',
 '        const data=await this.devBusyDeadline(response.json());',
 '        return data?.ok===true&&data.busy===false;',
 '      }));',
 '      return verdicts.every(Boolean);',
 '    }catch(_){return false;}',
 '  }',''
 ];
 let out=source.slice(0,start)+lines.join('\n')+source.slice(end);
 const once=(find,replacement)=>{
   if(out.split(find).length!==2)throw Error('Dev lobby cancellation anchor changed');
   out=out.replace(find,replacement);
 };
 const oldQueue='  enqueueClientMessage(client,data){const previous=client.messageQueue||Promise.resolve();const next=previous.catch(()=>{}).then(()=>this.handle(client,data)).finally(()=>this.syncAllClientAttachments());client.messageQueue=next;return next;}';
 const nextQueue=[
 '  enqueueClientMessage(client,data){',
 "    let type='';",
 "    try{type=JSON.parse(data)?.type||'';}catch(_){}",
 "    if(type==='autoMatchCancel'||type==='challengeCancel'){",
 "      if(type==='autoMatchCancel')client.devAutoMatchSeq=(client.devAutoMatchSeq||0)+1;",
 '      return Promise.resolve().then(()=>this.handle(client,data)).finally(()=>this.syncAllClientAttachments());',
 '    }',
 '    const previous=client.messageQueue||Promise.resolve();',
 '    const queuedSeq=client.devAutoMatchSeq||0;',
 '    const next=previous.catch(()=>{}).then(()=>{',
 "      if((type==='autoMatchStart'||type==='autoMatchAccept')&&(client.devAutoMatchSeq||0)!==queuedSeq)return;",
 '      return this.handle(client,data);',
 '    }).finally(()=>this.syncAllClientAttachments());',
 '    client.messageQueue=next;return next;',
 '  }'
 ].join('\n');
 once(oldQueue,nextQueue);
 once('  async acceptAutoMatchCandidate(client,requestedAccountId=null){',
 '  async acceptAutoMatchCandidate(client,requestedAccountId=null){\n    const acceptSeq=client.devAutoMatchSeq||0;');
 once('    if(!await this.accountsFreeForCompetitive(client.account.id,target.account.id)){',
 '    const isFree=await this.accountsFreeForCompetitive(client.account.id,target.account.id);\n    if(!client.autoMatching||(client.devAutoMatchSeq||0)!==acceptSeq)return false;\n    if(!isFree){');
 once('      const task=this.search(client,query).then(players=>{',
 '      const task=this.devBusyDeadline(this.search(client,query),2500).then(players=>{');
 return out;
}
