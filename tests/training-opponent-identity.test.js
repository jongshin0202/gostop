const test=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {runInNewContext}=require('node:vm');
test('development Training identity bridge clears stale online identity and does not edit frozen source',async()=>{
 const {instrumentDevTrainingOpponentIdentity}=await import('../dev-site/instrument-training-opponent-identity.mjs');
 const original=readFileSync(require.resolve('../ranked-client.js'),'utf8');
 const generated=instrumentDevTrainingOpponentIdentity(original);
 assert.doesNotMatch(original,/playerPresenceMode==='training'\)\{\s*const computer=/);
 assert.throws(()=>instrumentDevTrainingOpponentIdentity(generated),/Unsafe Training identity/);
 const start=generated.indexOf('  function patchGameIdentity(){');
 const end=generated.indexOf('  playPractice.addEventListener',start);
 const activity=generated.match(/globalThis\.addEventListener\('gostop-player-activity',[\s\S]*?syncLobbyAvailability\(\);\}\);/)[0];
 const snapshot=generated.match(/globalThis\.addEventListener\('gostop-online-snapshot',event=>\{const snapshot=event\.detail\?\.snapshot;[^\n]+/)[0];
 const name={textContent:'SonGoku'},avatar={textContent:'S'},wallet={removed:false,remove(){this.removed=true;}};
 const identity={querySelector(selector){return selector==='strong'?name:selector==='.ranked-opponent-wallet'?wallet:null;}};
 const humanName={},humanIdentity={querySelector(selector){return selector==='strong'?humanName:null;}};
 const handlers={};const ctx={document:{querySelector(selector){return {
  '.human-chip .player-identity':humanIdentity,'.cpu-chip .player-identity':identity,
  '.cpu-chip .cpu-avatar':avatar}[selector]||null;}},
  currentSnapshot:{ranked:true,opponentProfile:{nickname:'SonGoku'},sessionFlow:{ended:true}},
  friendlyOpponentProfile:null,playerPresenceMode:'menu',playerTwoPlayerActive:false,
  account:null,rt:key=>key,rankedLocale:()=> 'ko',GoStopI18n:{dictionaries:{ko:{computer:'컴퓨터'}}},
  renderRankedFlow:flow=>assert.equal(flow,null),stopFlowClockIfIdle(){},syncLobbyAvailability(){},
  addEventListener:(event,callback)=>{handlers[event]=callback;}};
 runInNewContext(generated.slice(start,end)+'\n'+activity+'\n'+snapshot,ctx);
 handlers['gostop-player-activity']({detail:{mode:'training',active:true,twoPlayer:false}});
 assert.equal(name.textContent,'컴퓨터');assert.equal(avatar.textContent,'컴퓨터');assert.equal(wallet.removed,true);
 assert.equal(ctx.currentSnapshot,null);assert.equal(ctx.friendlyOpponentProfile,null);
 handlers['gostop-online-snapshot']({detail:{snapshot:{ranked:true,opponentProfile:{nickname:'SonGoku'}}}});
 assert.equal(ctx.currentSnapshot,null);
 runInNewContext('patchGameIdentity()',ctx);assert.equal(name.textContent,'컴퓨터');
});
