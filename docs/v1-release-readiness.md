# GoStop Live! V1 release readiness — 2026-12-16

This is a release-preparation ledger, not a production deployment authorization.
The owner froze V1 features and deferred the professional video. Release order:
gostoplive.com first; itch.io HTML5 release; Android APK (and Play AAB if
distributing through Google Play); iOS after Android. All use the same
production identity/room/coin/leaderboard authority. Do not change production
data, deploy or merge main without approval of the fully qualified candidate.

## Verified starting point

- Development: `caedbbfc47572597096cb77101149cffbe15d912` (PR #310), GitHub Test
  run 49921319326 and exact-SHA alias sync 49921319475 succeeded. Vercel
  development deployment `dpl_5id8rqmdpGjSrhLvhkfVeLYEsShC` is READY and resolves
  the development alias. Owner previously exercised PC-to-phone handoff and
  Competitive Online. SonGoku identity and locked Bomb bugs have automated
  coverage. Physical retest of those individual fixes has not been recorded.
- Production: `b4c75a12d63ab76ba64b610a01a4ad6a225e79f1` (Vercel
  `dpl_CpgdnPtyNCvocmxt4kHRoCU9dDHB`, READY; gostoplive.com and www bound).
  Keep this exact deployment as the frontend rollback target; this does not
  establish a verified backend backup or prove a backend rollback is safe.
- Develop is 863 commits ahead of main at this baseline. Do not merge the
  whole branch blindly or promote the development deployment.

## Blocking work — preserve scope and environment isolation

| Gate | Status / next action |
| --- | --- |
| Fixed model | STAGED PRIVATELY: owner supplied activated v8 on December 16 and explicitly selected last-activated v8 (90 games) for V1 without changing pending feedback from two subsequent games (92 completed). Schema and SHA-256 validate; read-only comparison matches the original 90-game v8 snapshot recorded in #251. Existing offline rehearsal passed 11 guards; Card (84 examples) and Opening (86) qualify, GO/STOP (9) and Special (2) stay rule-based. Actual immutable shim was verified against the active arrays, with only inference exposed. Independent holdout and release-device results remain pending. Never commit real weights, feedback or raw history to Git. |
| Public frontend packaging | BUILT PRIVATELY: `scripts/build-v1-release.mjs` generates an allowlisted 52-file static frontend from the tested development output without editing protected sources or serving the result. Root production vercel.json remains unchanged. Real v8 shim, production host guards, read-only GO/STOP status, exact inference-only opening coach, local diagnostic exclusion, no expert learning or videos. Actual v8 static gate and all JS syntax checks passed; independent audit passed. Synthetic-weight packaging and browser smoke passed in CI 49967416141. Real v8 device qualification pending. |
| Opening strategy and notifications | Opening coach integrated in the private candidate and pinned by static audit. Planned separate `offline-invites/production-worker.mjs` + `wrangler.production-candidate.toml` use production-only auth binding, production origins and a fresh invitation namespace. Thirteen local tests passed including four deletion cases; actual Worker availability, service binding, VAPID setup, push subscription/delivery, and device acceptance NOT verified. Do not deploy or send live tokens until independently provisioned and approved. |
| Backend parity | CANDIDATE SOURCE PREPARED: `server/release-worker.mjs` + `wrangler.v1-candidate.toml` preserve the production Durable Object class/binding names, verification setting, original frozen routing and game/economy logic; use tested development account/lobby adapters and isolated release room adapter without development action-history writes. Explicit public/admin origin boundary rejects development even when misconfigured, preserves existing known public legacy hosts, and requires separate approval for new origins. Six candidate backend tests plus 12 existing lobby/search/daily award regressions passed in isolated storage. Existing ranked rooms may lack the connection-confirmation marker; verify no ongoing matches at cutover, do not force-end them, and prove production-compatible backup/restore, storage compatibility and rollback before any deploy. Actual backend config, auth/email, admin identity, account deletion/privacy and backups are NOT verified. |
| Asset rights and launch materials | Art and audio source review documented in `docs/v1-asset-provenance.md` (48/48 individual card license pages, CC BY-SA 4.0; card-contact and explosion source records CC0; owner explicitly confirmed original prototype cues may be distributed). Packaged guide now links artwork/audio credits. Exact explosion-to-upstream-pack fingerprint not independently matched; original repo and pack explicitly list CC0. Privacy/terms/support not yet approved or published. Owner selected GoStop Live! as public-facing service name and support@gostoplive.com forwarding; actual operator identity where required, live deletion verification, policy review and outgoing support identity remain open. Incoming forwarding verified December 17 by Cloudflare and the receiving Gmail account. |
| Historical defects and regression | Pending: reconcile #305, #300, #299, #297, #278, #263, #251, #235, #232 against actual evidence. #274 professional tutorial video is deferred, not a V1 blocker. Run full suite against exact release artifact with isolated QA data, then targeted physical device confirmation on PC/S22/A17. |
| Preview and rollback | Static real-v8 bundle audit passed. Run full E2E against the protected preview; verify actual deployed artifact hash, production configuration without exposing secret values, rollback target and backend export/restore readiness. Stage a production build without assigning the live domain only after separate release integration review. |
| Owner publication approval | Pending: review exact candidate and all gates; explicit go/no-go before main merge, live alias promotion or production Worker deployment. |

## Private frontend build evidence

The exact tested development source was recovered from the release branch. For
local preparation only, the downloaded build script skipped copying the deferred
video files; all other generated files and instruments were unchanged. CI uses
the normal development build as input, then separately packages the release
artifact. The real v8 private frontend passed the independent static audit and
syntax checks; its sorted per-file SHA-256 list hashes to
`16284c99574da8d2aebc30bd2041c423c4fc70c4acea3e201aef249c449b8400`.
No actual model files were uploaded or committed. The synthetic-model candidate
build and static checks passed too. The local browser executable was unavailable
(the system chromium launcher has no binary), so the route-isolated browser smoke ran in GitHub CI. All mock smoke requests are intercepted, external network denied
and service workers blocked; no real production account is used. This is not
a real backend, device, or independent model-accuracy holdout test.

`node scripts/build-v1-release.mjs dev-site/dist <snapshot.json> <manifest.json> <new-private-dir> --accept-last-activated`

Do not serve the resulting bundle with real production credentials before
approval. The planned notification endpoint is not provisioned or verified.

## Candidate authority cutover constraints

The candidate Wrangler configuration is separate from the protected root
`wrangler.toml`. It must not be deployed merely because tests passed. The production
Worker name matches the existing service deliberately so that account/room/lobby
and backup Durable Object bindings remain intact. The release-room adapter is
the tested connection-gating/Friendly-resume code without development action
audit persistence; it does not alter the protected game rules. Before switching:
confirm no active ranked or Friendly matches that could be interrupted, validate
persisted-state compatibility using non-live test copies, ensure an independently
restorable backup and exact prior Worker version, verify prod secrets by status
not by disclosure, and agree on the maintenance window. The separate production
offline-invite Worker must have fresh Durable Object state and only production
authority binding. No development database, keys, subscriptions or training
history should be copied into live.

The edge allowlist retains the known legacy public origins `gostop.vercel.app`
and `jongshin0202.github.io` (already permitted by the frozen Worker), restricts
admin to the separate admin hosts and blocks development/localhost/lookalike
origins. The explicit production preview/itch.io origin choice is not made yet;
do not expand this list using a wildcard.

## Offline safety gate

`node scripts/audit-v1-production-bundle.mjs <private-bundle-dir> <snapshot.json> <manifest.json> --accept-last-activated`

The explicit flag is required for the owner-approved last-activated v8 export because newer feedback is still pending. The default stays blocked; the flag does not approve production deployment or change draft/active weights. The private development preview builder accepts the same explicit flag and records draft exclusion.

The gate checks required assets, production authority, known development
endpoints/host-only guards, admin/expert/learning files and the exact immutable
inference shim against the verified snapshot. It makes no network requests and
never authorizes or deploys. A static pass is necessary but not sufficient:
QA must verify actual feature behavior, credentials, backend parity, LICENSE
provenance and rollback independently.

## Post-web-release sequence

- Itch.io: package the tested HTML5 frontend, test hosted iframe/login,
  cross-origin WebSockets and cross-device handoff; do not permit arbitrary
  origins or send production tokens to unverified domains. Provide a direct
  web-play link until embedding is verified.
- Android: prepare signed APK for actual S22 Ultra and A17 installation,
  full-screen lifecycle, notifications, connectivity and account handoff;
  prepare signed AAB for Google Play release. Final asset and privacy review.
- iOS: real app experience, signing/TestFlight, iPhone device QA and App
  Store review (including account deletion requirements); no assumption that
  a website wrapper will be accepted.

## December 17 — private notification cleanup

The candidate Lobby uses an external Durable Object binding to the production
invite namespace. Provision the invite Worker before switching the authority.
A confirmed admin deletion now purges push subscriptions, preferences and all
requests involving the account before removing the account. No public purge
route is exposed. Cleanup failure returns an error and the account can be
retried. The two stores do not share a transaction. If a later step fails,
notification settings can already be gone. Retry the operation and verify both
stores. Exercise concurrent requests and deletion with isolated accounts before
release. The local suite uses simulated storage and delivery. No production
records were touched. Verify the binding, delivery, deletion and restoration
using isolated infrastructure before live rollout.

## December 17 — native encrypted recovery export

Software rollback points are pinned for the live web (b4c75a12), admin
(e335d75b) and authority Worker (dbeb570f-9dcf-4bdb-bd20-c3444cc569c3);
see PR #311 rollback evidence. A separate read-only provider-native SQLite
export utility is implemented in `scripts/export-live-recovery.py` with the
operator runbook `docs/v1-native-recovery-export.md`. Six synthetic tests pass,
including real AES-256-GCM CMS encryption/decryption of a mock snapshot,
rejection of bad namespace, corrupt or incomplete exports, inventory drift,
and cleanup of failed encrypted output. No real live player data has been
exported. Actual provider API authorization, secure operator-controlled key and
destination, export and isolated restore drill remain release gates. No live
configuration or data modified. Timestamp exports across objects are not atomic;
refresh and validate during an approved quiet cutover window.

## December 18 — owner decisions and backup qualification

Owner approved launch eligibility of ages 13+ (children's privacy review, not a
real-money gambling restriction) and private Google Drive storage for encrypted
production backups. Folder ownership and private permissions verified. Current
software rollback references are saved there. Actual live database export is
not yet created. Added local archive verification, SQLite integrity checks,
Mac helper and eight passing synthetic tests; isolated actual restore remains
required. Latest prior CI run 50223393556 passed. Privacy review includes 13+
wording; not a verified legal compliance determination or an age gate.

## December 18 — production recovery preflight

**Release gate open.** The Mac passed FileVault, Python, SQLite and OpenSSL 3
checks. The three recovery scripts matched the reviewed Git blobs at
`0080a35dbec6ba68039c8ea7f64b6165b93f64f0`. All eight synthetic tests passed.
An additional synthetic drill copied a restored SQLite database into memory,
checked its schema count and ran integrity and foreign-key checks. The selected
Drive folder listed only the owner's account. Python required the macOS CA
bundle for Cloudflare TLS validation. Keep certificate verification enabled.

Before closing this gate, record the production snapshot UTC time, per-class
counts, archive SHA-256, Drive readback digest and owner-only permissions in
the private operations record. Verify key recovery separately and revoke the
temporary token. Rehearse each database with its WAL in isolated storage.
SQLite checks alone cannot establish application invariants or provider import
compatibility. Confirm account, leaderboard and active-room consistency and
test the supported recovery procedure outside production. Refresh at quiet
cutover because separate object exports do not share an atomic transaction.
Preserve every prior rollback point.

### December 18 — production export blocked

The production namespace and stored-object inventory checks succeeded. Separate
account-scoped attempts with Workers Metadata Read-Only and Workers Scripts
Read each returned HTTP 403 on the beta Durable Object SQLite export endpoint.
All three temporary tokens were revoked. No verified archive was created or
uploaded. The replacement local key was unlocked and matched to its certificate.
No live restore, deployment or database mutation occurred.

Keep the launch gate open. Confirm export availability and read-only
authorization with Cloudflare before retrying. The denial alone does not
identify the underlying restriction. After access is resolved, repeat inventory
before and after export, authenticate the archive, validate hashes, bookmarks,
UTC timestamp and SQLite/WAL files, rehearse isolated recovery, then verify
the encrypted Drive copy and owner-only permissions. Do not rely on software
rollback references as database recovery evidence.

### December 18 — account deletion qualification

**Passed in isolation.** The original linked-player reproducer now passes.
The release authority applies the same schema rules to current records and
both application backup slots. Shared results retain surviving standings
inputs. Slot identifiers and creation times stay fixed. Updated contents
receive fresh counts and SHA-256 fingerprints. Each sanitized slot was
restored into a separate empty test store and the standings rebuilt.

The local run passed 1,063 Node tests and eight synthetic recovery tests.
Coverage includes partial notification cleanup, failed writes, corrupt
backups, room replacement, retries, stale balance changes and hibernation.
The pinned original → candidate → original compatibility exercise passed.
No live records, deployment or rollback points were changed.

**Before rollout**, verify the PR browser run, then repeat deletion on a
protected full-size synthetic deployment with the paired invitation service.
Confirm all room registrations and request limits. On a partial failure
retry for the same account before reset or restore. Never bypass a failed
fingerprint check. Keep external archives quarantined on recovery until
subsequent deletions and opt-outs have been reconciled. The independent
production export and recovery gate remains open.

### December 18 — invitation delivery compatibility

The [deletion revision](https://github.com/jongshin0202/gostop/actions/runs/50268985069)
passed all 306 browser cases. A separate paired Worker exercise found that
the September 1 compatibility date rejected the invitation sender's
`redirect: 'error'` before the request reached the mock gateway.

The invitation candidate now enables `fetch_redirect_error` at the same
compatibility date. The regression failed before the change and passed
afterward. Both local Workers ran with the candidate settings. Encrypted
delivery succeeded on HTTP 201. HTTP 302 produced a failed invitation
without following the redirect. All 1,064 local Node tests and eight
synthetic recovery tests passed. No live message was sent.

Before launch, check the new revision's CI and repeat opt-in, opt-out,
locked-device delivery, opening a request and expiry on protected test
devices. Confirm redirects remain blocked. No deployment is authorized.
