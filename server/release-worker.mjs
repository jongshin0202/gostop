/* Production-compatible candidate entrypoint; NOT deployed.
 * Original authority routing, protected rules and data bindings unchanged.
 * Use reviewed room/lobby/account adapters verified in development; production
 * launch requires active-match drain, backup/restore and rollback verification. */
import worker from './worker.mjs';
import {wrapProductionAuthority} from './release-authority-boundary.mjs';
import {BackupStore as BackupBase} from './worker.mjs';
import {GameRoom as RoomBase} from './release-game-room.mjs';
import {AccountStore as AccountBase} from './development-account-store.mjs';
import {Lobby as LobbyBase,inviteName} from './release-lobby.mjs';
import {withArchiveReader,releaseArchive} from './release-archive.mjs';

export class GameRoom extends withArchiveReader(RoomBase){}
export class Lobby extends withArchiveReader(LobbyBase){}
export class BackupStore extends withArchiveReader(BackupBase){}
export class AccountStore extends AccountBase {
  archiveInviteName(){return inviteName;}
  async fetch(request){
    if(new URL(request.url).pathname==='/admin/release-archive')return releaseArchive(this,request);
    return super.fetch(request);
  }
}
export default wrapProductionAuthority(worker);
