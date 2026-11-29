import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {instrumentDevLobbyAvailability} from '../dev-site/instrument-dev-lobby-availability.mjs';
import {Lobby} from '../dev-site/worker-dist/server/lobby-development.mjs';
const original=readFileSync(new URL('../server/lobby-development.mjs',import.meta.url),'utf8');
const generated=readFileSync(new URL('../dev-site/worker-dist/server/lobby-development.mjs',import.meta.url),'utf8');
const socket=()=>({messages:[],send(data){this.messages.push(JSON.parse(data));},serializeAttachment(){}});
const make=(id,nickname)=>({clientId:id+'-socket',account:{id,nickname,walletCoins:100},
 socket:socket(),available:true,twoPlayer:false,foreground:true,
 connectedAt:Date.now(),lastPresenceAt:Date.now(),lastActivityAt:Date.now(),
 autoMatching:false,autoMatchTried:new Set(),autoMatchCandidateId:null,
 tabId:'tab-'+id,searchQuery:'',messageQueue:Promise.resolve()});
const fixture=(fetch)=>{
 const lobby=new Lobby({waitUntil(p){p?.catch?.(()=>{});}},{ACCOUNT_STORE:{idFromName:()=> 'global',get:()=>({fetch})}});
 lobby.crypto={getRandomValues(arr){arr.fill(42);}};
 const sender=make('sender','SonGoku'),receiver=make('receiver','Vegeta');
 lobby.clients.set(sender.socket,sender);lobby.clients.set(receiver.socket,receiver);
 return {lobby,sender,receiver};
};
test('generated development-only patch remains pinned to exact original lobby',()=>{
 assert.equal(generated,instrumentDevLobbyAvailability(original));
 assert.notEqual(generated,original);
 assert.equal(original.includes('devBusyDeadline'),false);
 assert.match(generated,/AUTH_CHECK_TIMEOUT/);
});
test('dead account Durable Object cannot hang manual challenge or create a ghost request',async()=>{
 const {lobby,sender,receiver}=fixture(()=>new Promise(()=>{}));
 const start=Date.now();
 await lobby.handle(sender,JSON.stringify({type:'challenge',accountId:receiver.account.id}));
 const ms=Date.now()-start;
 assert.ok(ms>=1500&&ms<3000,'fail closed in 1.8 seconds, got '+ms+'ms');
 assert.equal(sender.socket.messages.findLast(m=>m.type==='challengeError')?.code,'PLAYER_UNAVAILABLE');
 assert.equal(receiver.socket.messages.some(m=>m.type==='playRequest'),false);
 assert.equal(lobby.challenges.size,0);
});
test('reachable authority can create and cancel a game invitation',async()=>{
 const {lobby,sender,receiver}=fixture(async()=>new Response(JSON.stringify({ok:true,busy:false}),
  {status:200,headers:{'content-type':'application/json'}}));
 await lobby.handle(sender,JSON.stringify({type:'challenge',accountId:receiver.account.id}));
 const id=sender.socket.messages.find(m=>m.type==='challengeSent')?.requestId;
 assert.ok(id);assert.ok(receiver.socket.messages.some(m=>m.type==='playRequest'&&m.requestId===id));
 await lobby.handle(sender,JSON.stringify({type:'challengeCancel',requestId:id}));
 assert.equal(lobby.challenges.has(id),false);
 assert.ok(receiver.socket.messages.some(m=>m.type==='challengeCancelled'&&m.requestId===id));
});
test('authoritative busy account is never offered a ghost match',async()=>{
 const {lobby,sender,receiver}=fixture(async req=>{
  const {accountId}=await req.json();
  return new Response(JSON.stringify({ok:true,busy:accountId===receiver.account.id}),
  {status:200,headers:{'content-type':'application/json'}});
 });
 await lobby.handle(sender,JSON.stringify({type:'challenge',accountId:receiver.account.id}));
 assert.equal(lobby.challenges.size,0);
 assert.equal(sender.socket.messages.findLast(m=>m.type==='challengeError')?.code,'PLAYER_UNAVAILABLE');
});
test('Auto Match Cancel is immediate during a stalled authority read and cannot resurrect the invite',async()=>{
 const {lobby,sender,receiver}=fixture(async()=>new Response(JSON.stringify({ok:true,busy:false}),{status:200}));
 sender.autoMatching=true;
 sender.autoMatchCandidateId=receiver.account.id;
 let release;
 lobby.accountsFreeForCompetitive=()=>new Promise(resolve=>{release=resolve;});
 const accepting=lobby.enqueueClientMessage(sender,JSON.stringify({type:'autoMatchAccept',accountId:receiver.account.id}));
 await new Promise(resolve=>setTimeout(resolve,15));
 assert.equal(typeof release,'function');
 const cancelled=Promise.race([
  lobby.enqueueClientMessage(sender,JSON.stringify({type:'autoMatchCancel'})),
  new Promise((_,reject)=>setTimeout(()=>reject(Error('Cancel queued behind stalled read')),250))
 ]);
 await cancelled;
 assert.equal(sender.autoMatching,false);
 release(true);await accepting;
 assert.equal(lobby.challenges.size,0);
 assert.equal(receiver.socket.messages.some(m=>m.type==='playRequest'),false);
});
test('Challenge Cancel bypasses slow social profile lookup without recreating a request',async()=>{
 const {lobby,sender,receiver}=fixture(async()=>new Response(JSON.stringify({ok:true,busy:false}),{status:200}));
 await lobby.enqueueClientMessage(sender,JSON.stringify({type:'challenge',accountId:receiver.account.id}));
 const id=sender.socket.messages.find(m=>m.type==='challengeSent')?.requestId;
 assert.ok(id);
 lobby.leaderboardRows=()=>new Promise(()=>{});
 const blocked=lobby.enqueueClientMessage(sender,JSON.stringify({type:'socialProfiles',accountIds:[receiver.account.id]}));
 await new Promise(resolve=>setTimeout(resolve,12));
 await Promise.race([
  lobby.enqueueClientMessage(sender,JSON.stringify({type:'challengeCancel',requestId:id})),
  new Promise((_,reject)=>setTimeout(()=>reject(Error('Challenge cancel was blocked')),250))
 ]);
 assert.equal(lobby.challenges.has(id),false);
 assert.ok(receiver.socket.messages.some(m=>m.type==='challengeCancelled'&&m.requestId===id));
 void blocked;
});
test('Cancel prevents an Auto Match start queued behind a stalled search from restarting itself',async()=>{
 const {lobby,sender}=fixture(async()=>new Response(JSON.stringify({ok:true,busy:false}),{status:200}));
 let release;
 lobby.queueRecommendations=()=>{};
 lobby.leaderboardRows=()=>new Promise(resolve=>{if(!release)release=resolve;});
 const stalled=lobby.enqueueClientMessage(sender,JSON.stringify({type:'socialProfiles',accountIds:['receiver']}));
 await new Promise(resolve=>setTimeout(resolve,12));
 const queued=lobby.enqueueClientMessage(sender,JSON.stringify({type:'autoMatchStart'}));
 await Promise.race([
  lobby.enqueueClientMessage(sender,JSON.stringify({type:'autoMatchCancel'})),
  new Promise((_,reject)=>setTimeout(()=>reject(Error('Cancel stuck')),250))
 ]);
 assert.equal(sender.autoMatching,false);
 assert.equal(typeof release,'function');
 release(new Map());
 await stalled;await queued;
 assert.equal(sender.autoMatching,false);
 assert.equal(sender.socket.messages.some(m=>m.type==='autoMatchCandidate'),false);
});
test('unresponsive directory search emits recoverable error rather than spinning indefinitely',async()=>{
 const {lobby,sender}=fixture(async()=>new Response(JSON.stringify({ok:true,busy:false}),{status:200}));
 lobby.search=()=>new Promise(()=>{});
 const deadline=lobby.devBusyDeadline.bind(lobby);
 lobby.devBusyDeadline=(promise)=>deadline(promise,40);
 await lobby.handle(sender,JSON.stringify({type:'search',query:'Jung'}));
 assert.ok(sender.socket.messages.some(m=>m.type==='searchResults'&&m.partial));
 await new Promise(resolve=>setTimeout(resolve,95));
 const error=sender.socket.messages.find(m=>m.type==='searchError');
 assert.equal(error?.query,'Jung');
 assert.match(error?.message||'',/temporarily unavailable/i);
});
test('stale directory-search failures never replace a newer player search',async()=>{
 const {lobby,sender}=fixture(async()=>new Response(JSON.stringify({ok:true,busy:false}),{status:200}));
 lobby.search=()=>new Promise(()=>{});
 const deadline=lobby.devBusyDeadline.bind(lobby);
 lobby.devBusyDeadline=(promise)=>deadline(promise,40);
 await lobby.handle(sender,JSON.stringify({type:'search',query:'Jung'}));
 await lobby.handle(sender,JSON.stringify({type:'search',query:'Veg'}));
 await new Promise(resolve=>setTimeout(resolve,95));
 const errors=sender.socket.messages.filter(m=>m.type==='searchError');
 assert.deepEqual(errors.map(m=>m.query),['Veg']);
});
