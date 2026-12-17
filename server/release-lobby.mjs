import {Lobby as TestedLobby} from './lobby-development.mjs';

// Only the authenticated account administrator sends this private DO request.
// Clean up before the account disappears so failed operations can be retried.
export class Lobby extends TestedLobby {
  async fetch(request) {
    if (new URL(request.url).pathname === '/system-delete-account' &&
        request.method === 'POST' && request.headers.get('x-gostop-system-admin') === '1') {
      const {accountId} = await request.clone().json().catch(() => ({})) || {};
      if (typeof accountId !== 'string' || !/^[a-z0-9:_-]{5,130}$/i.test(accountId))
        return Response.json({ok:false,error:{code:'INVALID_ACCOUNT'}},{status:400});
      try {
        const binding = this.env.PRODUCTION_INVITES;
        const stub = binding.get(binding.idFromName('production-v1-invite-state'));
        const reply = await stub.fetch(new Request('https://invite.internal/system-purge', {
          method:'POST', headers:{'x-gostop-system-admin':'1','x-actor-id':accountId}
        }));
        if (!reply.ok || (await reply.json()).purged !== true) throw new Error();
      } catch {
        return Response.json({ok:false,error:{code:'INVITE_PURGE_FAILED',
          message:'Notification cleanup failed. Retry account deletion.'}},{status:503});
      }
    }
    return super.fetch(request);
  }
}
