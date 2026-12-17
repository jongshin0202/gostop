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
| Public frontend packaging | BUILT PRIVATELY: `scripts/build-v1-release.mjs` generates an allowlisted 52-file static frontend from the tested development output without editing protected sources or serving the result. Root production vercel.json remains unchanged. Real v8 shim, production host guards, read-only GO/STOP status, exact inference-only opening coach, local diagnostic exclusion, no expert learning or videos. Actual v8 static gate and all JS syntax checks passed; independent audit passed. Browser qualification pending. |
| Opening strategy and notifications | Opening coach integrated in the private candidate and pinned by static audit. Planned separate `offline-invites/production-worker.mjs` + `wrangler.production-candidate.toml` use production-only auth binding, production origins and a fresh invitation namespace. Nine mocked tests passed; actual Worker availability, service binding, VAPID setup, push subscription/delivery, and device acceptance NOT verified. Do not deploy or send live tokens until independently provisioned and approved. |
| Backend parity | BLOCKED: development worker exports distinct game-room, lobby and account-store adapters. Review behavioral differences and production-compatible bindings without altering frozen Worker/game sources or data namespaces. The shared production origin rule currently accepts any gostop-* Vercel hostname (including development); an explicit release-only isolation boundary is required before rollout. Existing ranked rooms may lack the development connection-confirmation marker; drain active matches and verify migration/rollback without resetting player data. Verify current production CORS, credential configuration, auth/email, admin-origin policy, account deletion/privacy and backups. No live writes during preparation. |
| Asset rights and launch materials | BLOCKED: README explicitly calls for final art/audio licensing audit (including embedded prototype sounds). Inventory rights and public attribution; resolve unknowns before redistribution. Privacy notice, terms/support and clear virtual-coin policy required for release review; no professional video. |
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
`94fc64e625c3833a7e429f23a4300435d605a7049fc6922b50d132b98e90c18e`.
No actual model files were uploaded or committed. The synthetic-model candidate
build and static checks passed too. The local browser executable was unavailable
(the system chromium launcher has no binary), so CI must execute the route-isolated
browser smoke. All mock smoke requests are intercepted, external network denied
and service workers blocked; no real production account is used. This is not
a real backend, device, or independent model-accuracy holdout test.

`node scripts/build-v1-release.mjs dev-site/dist <snapshot.json> <manifest.json> <new-private-dir> --accept-last-activated`

Do not serve the resulting bundle with real production credentials before
approval. The planned notification endpoint is not provisioned or verified.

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
