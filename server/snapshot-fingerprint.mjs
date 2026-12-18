const snapshotEncoder=new TextEncoder();
const canonicalSnapshot=value=>Array.isArray(value)?value.map(canonicalSnapshot):value&&typeof value==='object'?Object.fromEntries(Object.keys(value).sort().map(key=>[key,canonicalSnapshot(value[key])])):value;
export async function fingerprintSnapshot(store,snapshot){
  const normalized={accountEntries:[...(snapshot.accountEntries||[])].sort((a,b)=>a.key.localeCompare(b.key)),rooms:[...(snapshot.rooms||[])].sort((a,b)=>a.roomCode.localeCompare(b.roomCode))};
  const digest=await store.crypto.subtle.digest('SHA-256',snapshotEncoder.encode(JSON.stringify(canonicalSnapshot(normalized))));
  return Array.from(new Uint8Array(digest),byte=>byte.toString(16).padStart(2,'0')).join('');
}
