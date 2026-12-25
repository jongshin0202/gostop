# V1 clean launch

The approved first launch starts with empty player records. Retain the previous stores for prelaunch rollback. Do not import development data or reuse the original unscoped Worker after accepting new accounts.

- Tested source revision `11e296378a0c4d27e298f6b66816076613fcf256`
- Static package SHA-256 `61792996f5a87f61c769faf9b50566fe8ffa1d4d102b47a2abbafbfa135d5ee5`
- Protected frontend candidate `dpl_H7CWRnifzbPdsSgijK6wrqKKkhRf`
- GitHub run 51690519498 passed 801 regression tests and 306 browser tests.
- Activated v8 desktop and narrow browser checks passed in isolation. Synthetic registration, simulated mail delivery, verification, login, room creation and scoped recovery passed in the local Workers runtime.

Provision the invite service before switching the authority. Keep the production origin secret and email and administration credentials in Cloudflare. Verify each hosted result separately. Disable the temporary build connection and revoke its credential after this release attempt.

Keep the players-v1 identity fixed for all future upgrades. A full export and verified recovery are required before the next update. See RELEASE-UPGRADES.md for remaining provider and recovery work.

For a temporary Workers build, check that the GitHub installation explicitly lists the GoStop repository. A public repository can appear in the repository picker even when push events are unavailable. Restore the original installation selection after the release.

Workers Builds can override a second Wrangler configuration with the connected Worker name. Deploy the invitation service in its own environment with an explicit name. Stage the authority separately with versions upload. Verify both destinations before shifting traffic.
