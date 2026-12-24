// Included by the existing node --test tests/*.test.js CI step. All records are synthetic.
const test = require('node:test');
const assert = require('node:assert/strict');
const {execFileSync} = require('node:child_process');
const {readFile, mkdtemp, rm} = require('node:fs/promises');
const {tmpdir} = require('node:os');
const {join, resolve} = require('node:path');
const {pathToFileURL} = require('node:url');
const root = resolve(__dirname, '..');
const python = (...args) => execFileSync('python3', ['-B', ...args], {cwd:root, encoding:'utf8'});

test('release storage, migration and service contracts reject deliberate drift', () => {
  python('-m', 'unittest', 'discover', '-s', 'tests', '-p', 'test_release_parity.py');
});

test('DEV rehearsal uses release implementations and isolated origins, invitation state and auth', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'gostop-upgrade-'));
  t.after(() => rm(dir, {recursive:true, force:true}));
  const out = join(dir, 'candidate');
  python('scripts/release_parity.py', '--build-dev', out);
  const load = path => import(pathToFileURL(join(out,path)).href);
  for (const path of ['server/release-worker.mjs','server/worker.mjs','server/development-account-store.mjs',
                      'server/release-game-room.mjs','server/backup-store.mjs','game-engine.js','session-authority.js'])
    assert.deepEqual(await readFile(join(out,path)),await readFile(join(root,path)),path);
  const dev = await load('server/release-worker.mjs');
  const live = await import('../server/release-worker.mjs');
  const devWeb = 'https://gostop-dev.vercel.app', liveWeb = 'https://gostoplive.com';
  const devAdmin = 'https://gostop-admin-dev.vercel.app';
  const env = {ALLOWED_ORIGINS:liveWeb+','+devWeb, ADMIN_ORIGINS:devAdmin};
  const preflight = (worker, origin, path='/api/me') => worker.fetch(new Request('https://fixture.invalid'+path,
    {method:'OPTIONS', headers:{Origin:origin, 'access-control-request-method':'GET'}}), env);
  assert.equal((await preflight(dev.default, devWeb)).status, 204);
  assert.equal((await preflight(dev.default, liveWeb)).status, 403);
  assert.equal((await preflight(dev.default, devWeb, '/api/admin/health')).status, 403);
  assert.equal((await preflight(dev.default, devAdmin, '/api/admin/health')).status, 204);
  assert.equal((await preflight(live.default, devWeb)).status, 403);
  assert.equal((await preflight(live.default, liveWeb)).status, 204);
  // Only stub the external push library. Verify the real edge routes never contact a live service.
  const source = await readFile(join(out,'offline-invites/production-worker.mjs'), 'utf8');
  const local = source.replace("import {buildPushPayload} from '@block65/webcrypto-web-push';",
    'const buildPushPayload = () => { throw Error("unexpected push"); };');
  const push = (await import('data:text/javascript;base64,'+Buffer.from(local).toString('base64'))).default;
  const seen = [];
  const bindings = {
    PRODUCTION_AUTH:{fetch: async req => {
      seen.push(req.url);
      return Response.json({account:{id:'test-player',nickname:'Demo'}});
    }},
    INVITES:{idFromName:name=>name, get:name=>{
      assert.equal(name,'development-only-invite-state');
      return {fetch:async req=>Response.json({actor:req.headers.get('x-actor-id')})};
    }}
  };
  const request = origin => new Request('https://fixture.invalid/api/invites/state',
    {headers:{Origin:origin, Authorization:'Bearer syntheticTokenOnly'}});
  assert.equal((await push.fetch(request(liveWeb),bindings)).status, 403);
  assert.deepEqual(seen, []);
  assert.deepEqual(await (await push.fetch(request(devWeb),bindings)).json(), {actor:'test-player'});
  assert.deepEqual(seen, ['https://gostop-authority-dev.jwshin1.workers.dev/api/me']);
});

function storage() {
  const rows = new Map();
  return {rows, get:async k=>structuredClone(rows.get(k)), put:async(k,v)=>rows.set(k,structuredClone(v)),
    delete:async k=>rows.delete(k), deleteAll:async()=>rows.clear(),
    list:async({prefix='' }={})=>structuredClone(new Map([...rows].filter(([k])=>k.startsWith(prefix)))),
    setAlarm: async()=>{}, deleteAlarm:async()=>{}};
}

test('legacy → release → rollback preserves sessions, balances, stats, friends, room and both backup slots', async t=>{
  const legacy = await import('../server/worker.mjs'), release = await import('../server/release-worker.mjs');
  let accounts=storage(), rooms=storage(), copies=storage();
  const inspect=()=>structuredClone([accounts.rows,rooms.rows,copies.rows]);
  const open = version => ({
    accounts:new version.AccountStore({storage:accounts},{EMAIL_VERIFICATION_REQUIRED:'true'},{now:()=>new Date('2026-12-18T12:00:00Z').toISOString()}),
    room:new version.GameRoom({storage:rooms},{}).core,
    backup:new version.BackupStore({storage:copies},{})
  });
  const initial=open(legacy);
  const a={id:'player-one', nickname:'One', email:'one@example.invalid', emailVerified:true, walletCoins:417,
    stats:{global:{gamesPlayed:15,wins:11,totalCoinsWon:99,totalCoinsLost:26}}, friends:['player-two']};
  const b={...a,id:'player-two',nickname:'Two',email:'two@example.invalid',walletCoins:293,friends:[a.id]};
  for (const player of [a,b]) {
    await accounts.put('account:'+player.id,player);
    await accounts.put('email:'+player.email,player.id);
  }
  await accounts.put('ledger:player-one:1',{amount:17,accountId:a.id});
  await accounts.put('unknown:future',{preserve:true});
  const {token}=await initial.accounts.createSession(a);
  const code='ABCD23456789XY';
  const host=await initial.room.create(code,a);
  await initial.room.join(null,null);
  const originalRoom=await rooms.get('room');
  await accounts.put('roomRegistry:'+code,{roomCode:code});
  const snapshot={accountEntries:[...accounts.rows].map(([key,value])=>({key,value})),rooms:[{roomCode:code,room:originalRoom}]};
  for(const slot of ['primary','safety']) await initial.backup.write(slot,snapshot);
  const expected=inspect();
  const candidate=open(release);
  async function verify(version, expectedB=b) {
    assert.deepEqual(await version.accounts.accountByEmail(a.email),a);
    assert.deepEqual(await version.accounts.accountById(b.id),expectedB);
    assert.deepEqual(await version.accounts.accountFromToken(token),a);
    const room=await version.room.load();
    assert.equal(room.matchId,originalRoom.matchId);
    assert.ok(room.participants.some(p=>p.playerId===host.playerId));
    for(const slot of ['primary','safety']) {
      const restored=await version.backup.read(slot);
      assert.deepEqual(restored.rooms,snapshot.rooms);
      assert.deepEqual(restored.accountEntries,[...snapshot.accountEntries].sort((a,b)=>a.key.localeCompare(b.key)));
    }
  }
  await verify(candidate);
  assert.deepEqual(inspect(),expected);
  // A code rollback must also retain a session issued after upgrading.
  const second=await candidate.accounts.createSession(b);
  const rewarded=await candidate.accounts.accountById(b.id);
  const request=new Request('https://fixture.invalid',{headers:{'x-gostop-timezone':'UTC'}});
  assert.equal(await candidate.accounts.awardDaily(rewarded,request),true);
  assert.equal(rewarded.walletCoins,b.walletCoins+100);
  assert.deepEqual(rewarded.stats,b.stats);
  assert.deepEqual(rewarded.friends,b.friends);
  const afterWrite=inspect();
  assert.equal(accounts.rows.size,expected[0].size+2);
  for(const [key,value] of expected[0]) assert.deepEqual(accounts.rows.get(key),key==='account:'+b.id ? rewarded : value);
  // Test direct rollback first. Then repeat it with only the recovered rows.
  for (const recovered of [false,true]) {
    if (recovered) {
      const f=await require('./archive-fixture.cjs').fixture(t,code);
      f.accounts.rows=accounts.rows;
      f.rooms.rows=rooms.rows;
      f.backups.rows=copies.rows;
      const receipt=await f.capture();
      assert.deepEqual(inspect(),afterWrite);
      accounts=storage();
      rooms=storage();
      copies=storage();
      await f.verify(receipt,async db=>{
        const rows=db.prepare('SELECT name,payload FROM recovery WHERE section=? AND room=?');
        for (const [section,store] of Object.entries({accounts,rooms,backups:copies})) {
          for (const row of rows.all(section,section==='rooms'?code:'')) {
            await store.put(row.name, JSON.parse(row.payload));
          }
        }
      });
      assert.deepEqual(inspect(),afterWrite);
      await verify(open(release),rewarded);
    }
    const rollback=open(legacy);
    await verify(rollback,rewarded);
    assert.deepEqual(await rollback.accounts.accountFromToken(second.token),rewarded);
    assert.equal(await rollback.accounts.awardDaily(await rollback.accounts.accountById(b.id),request),false);
    assert.deepEqual(inspect(),afterWrite);
  }
});
