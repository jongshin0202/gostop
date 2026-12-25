// Permanent V1 storage identities. Never rotate these names with a code update.
// The original objects remain in their namespaces, outside the new routing.
import authority, * as release from './release-worker.mjs';

const generation='players-v1';
const prefix=generation+':';
const rooms=/^[A-Z2-9]{14}$/;
function valid(binding,name){
  return binding==='GAME_ROOMS' ? typeof name==='string' && rooms.test(name) : name==='global';
}

function scoped(binding,namespace){
  // Only accept IDs issued here. No idFromString or fallback into the old generation.
  const ids=new WeakSet();
  return Object.freeze({
    idFromName(name){
      if(!valid(binding,name))throw Error('Unexpected player storage identity');
      const id=namespace.idFromName(prefix+name);
      ids.add(id);
      return id;
    },
    get(id){
      if(!ids.has(id))throw Error('Unscoped player storage ID');
      return namespace.get(id);
    }
  });
}
function bindings(env){
  if(env.PLAYER_STORE_GENERATION!==generation)throw Error('Player storage generation mismatch');
  const result={...env};
  for(const binding of ['ACCOUNT_STORE','GAME_ROOMS','LOBBY','BACKUP_STORE']){
    if(!env[binding])throw Error('Missing player storage binding');
    result[binding]=scoped(binding,env[binding]);
  }
  // The invitation service already has its own dedicated V1 namespace.
  return result;
}
function isolated(Base,binding){
  return class extends Base {
    constructor(state,env){
      // Block stale alarms and hibernated sockets before adapters touch storage.
      const name=state.id?.name;
      if(typeof name!=='string'||!name.startsWith(prefix)||!valid(binding,name.slice(prefix.length)))
        throw Error('Inactive player storage identity');
      super(state,bindings(env));
    }
  };
}
export class AccountStore extends isolated(release.AccountStore,'ACCOUNT_STORE'){}
export class GameRoom extends isolated(release.GameRoom,'GAME_ROOMS'){}
export class Lobby extends isolated(release.Lobby,'LOBBY'){}
export class BackupStore extends isolated(release.BackupStore,'BACKUP_STORE'){}
export default {
  fetch(request,env,ctx){
    return authority.fetch(request,bindings(env),ctx);
  }
};
