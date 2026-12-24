import {Lobby as TestedLobby} from './lobby-development.mjs';

export const inviteName='production-v1-invite-state';

// Only the authenticated account administrator sends this private DO request.
// Clean up before the account disappears so failed operations can be retried.
export class Lobby extends TestedLobby {
  removeAccountRuntime(accountId) {
    for (const client of this.clients.values()) {
      if (client.account.id === accountId) {
        // A hibernated socket must not be able to recreate the session.
        client.socket.serializeAttachment?.(null);
        continue;
      }
      const changed = client.autoMatchTried?.delete(accountId);
      if (client.autoMatchCandidateId === accountId || changed) {
        if (client.autoMatchCandidateId === accountId) client.autoMatchCandidateId = null;
        if (client.socket.serializeAttachment && !this.syncClientAttachment(client))
          throw new Error('Lobby cleanup incomplete');
      }
    }
    this.rowsCache = null;
    this.rowsCacheAt = 0;
    return super.removeAccountRuntime(accountId);
  }

  async fetch(request) {
    if (new URL(request.url).pathname === '/system-delete-account' &&
        request.method === 'POST' && request.headers.get('x-gostop-system-admin') === '1') {
      const {accountId} = await request.clone().json().catch(() => ({})) || {};
      if (typeof accountId !== 'string' || !/^[a-z0-9:_-]{5,130}$/i.test(accountId))
        return Response.json({ok:false,error:{code:'INVALID_ACCOUNT'}},{status:400});
      try {
        const binding = this.env.PRODUCTION_INVITES;
        const stub = binding.get(binding.idFromName(inviteName));
        const reply = await stub.fetch(new Request('https://invite.internal/system-purge', {
          method:'POST', headers:{'x-gostop-system-admin':'1','x-actor-id':accountId}
        }));
        const result = await reply.json();
        if (!reply.ok || result?.ok !== true || result?.purged !== true) throw new Error();
      } catch {
        return Response.json({ok:false,error:{code:'INVITE_PURGE_FAILED',
          message:'Notification cleanup failed. Retry account deletion.'}},{status:503});
      }
    }
    return super.fetch(request);
  }
}
