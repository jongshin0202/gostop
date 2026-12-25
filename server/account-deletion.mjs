// AccountStore and BackupStore must apply the same rules to the same schema.
// All transformations operate on copies. Unknown keys and free text are opaque.
const same = (a,b) => JSON.stringify(a) === JSON.stringify(b);
export function requireCleanup(condition) {
  if (!condition) throw Object.assign(new Error('Cleanup could not be verified. Retry account deletion.'),
    {status:503,code:'ACCOUNT_PURGE_INCOMPLETE'});
}

export async function readRows(storage) {
  const rows = new Map();
  let startAfter;
  for (;;) {
    const page = await storage.list({limit:1000,...(startAfter ? {startAfter} : {})});
    for (const [key,value] of page) {
      requireCleanup(!rows.has(key));
      rows.set(key,value);
      startAfter = key;
    }
    if (page.size < 1000) return rows;
  }
}

function checkRows(actual,expected) {
  requireCleanup(actual.size === expected.size);
  for (const [key,value] of expected) requireCleanup(actual.has(key) && same(actual.get(key),value));
}

// No network or crypto inside the retryable Durable Object transaction.
// Reject stale plans and verify the entire postimage, including unchanged peers.
export async function commitCleanup(storage,before,after) {
  const puts = [...after].filter(([key,value]) => !same(value,before.get(key)));
  const drops = [...before.keys()].filter(key => !after.has(key));
  let writing = false;
  const apply = async tx => {
    checkRows(await readRows(tx),before);
    writing = true;
    for (const [key,value] of puts) await tx.put(key,value);
    for (const key of drops) await tx.delete(key);
    checkRows(await readRows(tx),after);
  };
  if (storage.transaction) return storage.transaction(apply);
  // In-memory adapters without transactions. Restore any changed rows on error.
  try { await apply(storage); }
  catch (error) {
    if (!writing) throw error;
    for (const key of [...drops,...puts.map(([key])=>key)].reverse()) {
      if (!before.has(key)) await storage.delete(key);
      else if (!same(await storage.get(key),before.get(key))) await storage.put(key,before.get(key));
    }
    throw error;
  }
}

const list = value => {
  requireCleanup(value == null || Array.isArray(value));
  return value || [];
};
const player = (row,id) => row === id || row?.accountId === id || (row?.accountId == null && row?.id === id);
const involved = (game,id) => game?.accountId === id || game?.opponentAccountId === id ||
  player(game?.account,id) || player(game?.opponent,id) ||
  list(game?.participants).some(p=>player(p,id)) || list(game?.accountIds).includes(id);

function context(rows,rooms,id) {
  const referrals = new Set(), games = new Set(), codes = new Set();
  const account = rows.get('account:'+id);
  const addReferral = value => { if (value) referrals.add(value); };
  const addRoom = code => { if (code) codes.add(code); };
  addRoom(account?.activeRanked?.roomCode);
  for (const code of list(rows.get('deletionPending:'+id)?.roomCodes)) addRoom(code);
  for (const [key,row] of rows) {
    if (key.startsWith('referral:') && (row.inviterAccountId===id || row.usedByAccountId===id)) addReferral(row.id);
    if (key.startsWith('account:')) {
      for (const link of [row.pendingFriendlyReferral,row.friendlyReferralQualification,...list(row.friendlyReferralInvites)]) {
        if (row.id===id || link?.inviterAccountId===id || link?.friendAccountId===id) addReferral(link?.referralId);
      }
    }
    if ((key.startsWith('game:') || key.startsWith('forceQuit:')) && involved(row,id))
      games.add(row.gameId || key.slice(key.indexOf(':')+1));
    if (key.startsWith('gameSession:') && !row.endedAt && involved(row,id)) addRoom(row.roomCode);
  }
  for (const {roomCode,room} of rooms) {
    if (room && involved(room,id)) addRoom(roomCode);
    else if (room) codes.delete(roomCode); // A stale pointer must never reset another match.
  }
  return {id,referrals,games,codes,account};
}

function cleanPeer(row,{id,referrals,games,codes}) {
  const linked = item => item?.friendAccountId===id || item?.inviterAccountId===id || referrals.has(item?.referralId);
  const notice = key => {
    const match = /^friendly-referral-(?:signup|ready):([^:]+):(.+)$/.exec(key);
    return match && (referrals.has(match[1]) || match[2]===id);
  };
  for (const field of ['friendIds','friendRequestsIncoming','friendRequestsOutgoing'])
    if (row[field]) row[field] = list(row[field]).filter(item=>!player(item,id));
  for (const field of ['pendingFriendlyReferral','friendlyReferralQualification'])
    if (linked(row[field])) delete row[field];
  if (row.friendlyReferralInvites) row.friendlyReferralInvites = list(row.friendlyReferralInvites).filter(item=>!linked(item));
  if (row.acknowledgedNoticeIds) row.acknowledgedNoticeIds = list(row.acknowledgedNoticeIds).filter(key=>!notice(key));
  if (row.pendingNotices) row.pendingNotices = list(row.pendingNotices).filter(n=>!linked(n) && !notice(n?.id)).map(n=>{
    if (games.has(n?.gameId) || n?.opponentAccountId===id) {
      delete n.opponentNickname;
      delete n.opponentAccountId;
    }
    return n;
  });
  if (codes.has(row.activeRanked?.roomCode)) row.activeRanked = null;
  return row;
}

// Shared settlements remain available to leaderboard rebuild and duplicate
// settlement checks. Discard the deleted seat and identifying replay material.
function cleanGame(row,id) {
  const related = edit => involved(edit?.patch,id) || list(edit?.walletAdjustments).some(item=>player(item,id));
  if (row.adminCorrections) row.adminCorrections = list(row.adminCorrections).filter(edit=>!related(edit));
  if (involved(row.adminOverride,id)) delete row.adminOverride;
  if (!involved(row,id)) return row;
  if (row.participants) row.participants = list(row.participants).filter(p=>{
    if (!player(p,id)) return true;
    if (p.playerId) delete row.scores?.[p.playerId];
    return false;
  });
  if (row.accountIds) row.accountIds = list(row.accountIds).filter(key=>key!==id);
  for (const [side,role] of [['account','quitter'],['opponent','opponent']]) {
    const field = side==='account' ? 'accountId' : 'opponentAccountId';
    if (row[field]===id || player(row[side],id)) {
      delete row[field];
      delete row[side];
      delete row[role+'Nickname'];
      delete row[role+'PlayerId'];
      delete row.adminConnections?.[role];
      delete row.adminLocations?.[role];
    }
  }
  if (!row.accountId && !row.opponentAccountId && !row.account?.id && !row.opponent?.id &&
      !row.participants?.some(p=>p.accountId) && !row.accountIds?.length) return;
  for (const field of ['history','eventHistory','winnerPlayerId','adminCorrections','adminOverride','sessionId','playerId','nickname'])
    delete row[field];
  return row;
}

function cleanRow(key,value,ctx) {
  const {id,account,referrals,codes} = ctx;
  const kind = key.split(':',1)[0];
  const row = structuredClone(value);
  switch (kind) {
    case 'deletionPending':
      if (key==='deletionPending:'+id) return;
      break;
    case 'account':
      if (key==='account:'+id) return;
      return cleanPeer(row,ctx);
    case 'email': case 'nickname':
      if (player(row,id)) return;
      break;
    case 'verify': case 'emailVerification': case 'passwordReset':
      if (player(row,id) || (!row?.accountId && account?.email && row?.email?.toLowerCase()===account.email.toLowerCase())) return;
      break;
    case 'auth': case 'session': case 'connection': case 'ledger':
      if (row===id || row?.accountId===id || (!row?.accountId && key.startsWith(kind+':'+id+':'))) return;
      if (kind==='ledger' && (row.inviterAccountId===id || row.friendAccountId===id || referrals.has(row.referralId))) {
        for (const field of ['referralId','friendAccountId','friendNickname','inviterAccountId','inviterNickname']) delete row[field];
      }
      break;
    case 'referral':
      if (row.inviterAccountId===id || row.usedByAccountId===id || referrals.has(row.id)) return;
      break;
    case 'friendlyReferralGame': case 'friendlyReferralDevice': case 'friendlyReferralEmail':
      if (row.accountId===id || referrals.has(row.referralId)) return;
      break;
    case 'friendlyReferralNetwork':
      row.claims = list(row.claims).filter(c=>c.accountId!==id && !referrals.has(c.referralId));
      if (!row.claims.length && value.claims?.length) return;
      break;
    case 'roomRegistry':
      if (codes.has(row.roomCode || key.slice('roomRegistry:'.length))) return;
      break;
    case 'gameSession':
      if (involved(row,id) || involved(row.summary,id) || (!row.endedAt && codes.has(row.roomCode))) return;
      break;
    case 'game': case 'forceQuit': return cleanGame(row,id);
    case 'leaderboardArchive':
      if (row.accountId===id) return;
      if (row.before) row.before = list(row.before).filter(item=>!player(item,id));
      break;
    case 'adminAudit':
      if (row.target==='account:'+id || row.details?.accountId===id ||
          involved(row.details?.patch,id) || list(row.details?.walletAdjustments).some(item=>player(item,id)) ||
          [row.before,row.after].some(item=>player(item,id) || involved(item,id))) return;
      for (const item of [row.before,row.after]) {
        if (item?.pendingNotices) cleanPeer(item,ctx);
        if (item?.adminCorrections) cleanGame(item,id);
      }
      break;
    default: return value;
  }
  return row;
}

export function deletionPlan(rows,rooms,id) {
  const ctx = context(rows,rooms,id), retained = new Map();
  for (const [key,value] of rows) {
    const clean = cleanRow(key,value,ctx);
    if (clean!==undefined) retained.set(key,clean);
  }
  return {retained,codes:ctx.codes};
}
