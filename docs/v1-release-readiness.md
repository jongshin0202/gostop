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
| Public frontend packaging | BLOCKED: root vercel.json builds the old public entrypoint and dev-site/build.mjs emits dev-only host guards and dev Worker configuration. Prepare a separate allowlisted generated release artifact; do not change frozen main-game source. Exclude expert feedback/status/learner/diagnostics and deferred MP4/video entry points, use the immutable inference shim for every account, preserve all tested UI and game behavior. Adapt reviewed modules for production host(s) without editing protected source files. |
| Opening strategy and notifications | BLOCKED: release-only opening coach is prepared in `release-site/training-opening-inference.js`; parity tests compare its visible recommendation, goals and model status against the existing inference-only development coach across seven languages. The static gate requires this exact read-only file at the bundle's opening-review path. Not wired to an actual production build yet. Offline invitations have a dev-only Worker, auth binding and dev origin checks. Provision and verify an isolated production-compatible counterpart before enabling the feature publicly; never send production tokens to development. No feature silently removed. |
| Backend parity | BLOCKED: development worker exports distinct game-room, lobby and account-store adapters. Review behavioral differences and production-compatible bindings without altering frozen Worker/game sources or data namespaces. Verify current production CORS, credential configuration, auth/email, admin-origin policy, account deletion/privacy and backups. No live writes during preparation. |
| Asset rights and launch materials | BLOCKED: README explicitly calls for final art/audio licensing audit (including embedded prototype sounds). Inventory rights and public attribution; resolve unknowns before redistribution. Privacy notice, terms/support and clear virtual-coin policy required for release review; no professional video. |
| Historical defects and regression | Pending: reconcile #305, #300, #299, #297, #278, #263, #251, #235, #232 against actual evidence. #274 professional tutorial video is deferred, not a V1 blocker. Run full suite against exact release artifact with isolated QA data, then targeted physical device confirmation on PC/S22/A17. |
| Preview and rollback | Pending: validate static bundle with scripts/audit-v1-production-bundle.mjs using the verified private snapshot and manifest. Run full E2E on protected preview; verify actual deployment hash, production configuration without exposing secret values, rollback target and backend export/restore readiness. Stage a production build without assigning the live domain only after separate release integration review. |
| Owner publication approval | Pending: review exact candidate and all gates; explicit go/no-go before main merge, live alias promotion or production Worker deployment. |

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
