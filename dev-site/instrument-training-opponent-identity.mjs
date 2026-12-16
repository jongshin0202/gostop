/* Training-only identity isolation for the generated development client.
 * Frozen ranked-client.js is never edited. No account data or game rules change. */
export function instrumentDevTrainingOpponentIdentity(source){
 const replace=(before,after)=>{
  if(source.split(before).length!==2)throw new Error('Unsafe Training identity instrumentation anchor');
  source=source.replace(before,after);
 };
 replace("    if(friendlyOpponentProfile!==null){",`    if(playerPresenceMode==='training'){
      const computer=globalThis.GoStopI18n?.dictionaries?.[rankedLocale()]?.computer||'Computer';
      opponentName.textContent=computer;
      if(opponentAvatar)opponentAvatar.textContent=computer.slice(0,3).toUpperCase();
      opponentIdentity?.querySelector('.ranked-opponent-wallet')?.remove();
    }else if(friendlyOpponentProfile!==null){`);
 replace("const snapshot=event.detail?.snapshot;if(!snapshot)return;if(snapshot.matchId)","const snapshot=event.detail?.snapshot;if(!snapshot||playerPresenceMode==='training')return;if(snapshot.matchId)");
 replace("playerPresenceMode=String(event.detail?.mode||'menu');if(playerPresenceMode==='menu')",`playerPresenceMode=String(event.detail?.mode||'menu');if(playerPresenceMode==='training'){
      currentSnapshot=null;friendlyOpponentProfile=null;
      renderRankedFlow(null);stopFlowClockIfIdle();patchGameIdentity();
    }if(playerPresenceMode==='menu')`);
 return source;
}
