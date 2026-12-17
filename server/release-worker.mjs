/* Production-compatible candidate entrypoint; NOT deployed.
 * Original authority routing, protected rules and data bindings unchanged.
 * Use reviewed room/lobby/account adapters verified in development; production
 * launch requires active-match drain, backup/restore and rollback verification. */
import worker from './worker.mjs';
import {wrapProductionAuthority} from './release-authority-boundary.mjs';
export {BackupStore} from './worker.mjs';
export {GameRoom} from './release-game-room.mjs';
export {AccountStore} from './development-account-store.mjs';
export {Lobby} from './lobby-development.mjs';
export default wrapProductionAuthority(worker);
