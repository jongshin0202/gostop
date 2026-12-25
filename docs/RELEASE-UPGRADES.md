# GoStop Live upgrade checks

## Current status and remaining work

The offline release rehearsal uses the V1 authority and invitation implementations with development identities. It preserves the existing training site, its separate feedback store and the frozen public training model. The interactive trainer still uses a different entry point and relaxed email verification. A passing source check does **not** establish deployed parity.

The pre-launch export was waived for an empty first launch on December 24. The export requirement applies before every subsequent upgrade. Device testing, invitation delivery and verification of active settings remain open. Preserve existing web, admin and Worker rollback versions.

## Repeat for every release

1. Pin the currently deployed web, admin, authority and invitation versions, immutable source revisions, artifact hashes and live namespace IDs in the private release record. Save the original inventory before making any changes. Keep it separate from the new inventory. Never put account rows, credentials, private keys or archives in Git or CI.
2. Run the GitHub **Test** job on the exact proposed revision. Its existing JS glob runs the release parity and legacy → candidate → rollback tests. Its recovery step exercises both backup schemas. Require this job in branch protection and in the release process. A PR run alone cannot enforce provider permissions or block a manual dashboard deployment. The legacy bare Wrangler command is not the V1 release procedure.
3. Use the same reviewed Worker implementations and build inputs for release testing and promotion. The ordinary trainer is not the promotion artifact. Run the isolated rehearsal with Node 22+ and Python 3.11+ using the command below. The temporary development pair uses the existing development names to exercise routing and storage identity. Its non-default local-only TOMLs are test fixtures. **Never deploy these fixtures over either environment.** Use synthetic accounts, isolated storage and mocked mail and push for offline tests.

    ~~~sh
    node --test tests/v1-upgrade.test.js tests/v1-authority.test.mjs
    python3 -m unittest discover -s tests -p 'test_live_recovery_export.py'
    ~~~

4. Compare actual settings and effective bindings from provider read-only data. Check the exact Worker versions, routing, admin and frontend targets, mail and push provisioning, independently scoped secret identities, storage and migration history. Never copy secret values or production player data to development. Validate the V1-equivalent development target and live settings against the checked-in contract with the private report described below. A difference must be reconciled and retested before sign-off.
5. Before upgrades with real users, drain active matches and establish a controlled write pause before the recovery timestamp. The exporter currently requests a timestamp five minutes in the past. Keep writes paused long enough to cover the selected timestamp, export and verification, or use an independently validated replay strategy. A list of object IDs alone cannot detect changed values. Preserve both existing application backup slots. Use the encrypted independent export and verify it in an isolated environment, including application-level reads. SQLite integrity checks alone cannot prove restoration.
6. Before first provisioning, the original four-class archive remains readable. As soon as the invitation namespace exists, the exporter includes it automatically. **After provisioning, pass --require-invites to both scripts/export-live-recovery.py and scripts/verify-live-recovery.py.** The v2 manifest covers AccountStore, GameRoom, Lobby and BackupStore on gostop-authority plus OfflineInviteStore on gostop-offline-invites. The verifier rejects a v1 archive in this mode. A present but unused namespace can legitimately contain zero objects. Confirm expected counts and reconcile inventory against the private baseline.
7. Use a protected preview and a separate authenticated release approval. Promote the exact qualified artifacts with environment-specific endpoints and bindings. Never reset, restore, seed, rename or replace an existing live store during ordinary code promotion. Require explicit review for any new binding, persistent key format, migration or storage change. Use additive, backward-compatible changes first and retain old readers through the rollback window.
8. Compare pre- and post-release account counts and privacy-preserving checksums, balances, histories, sessions, friendships, rankings, invitation records and both backup snapshots. Check login, PC-to-phone continuity, competitive play, deletion of synthetic linked accounts and physical push delivery on the protected target. Verify no development request reaches a live data store. Stop on any unexplained difference.
9. Rehearse code rollback against records written by the candidate. The synthetic test verifies a newly issued session and a daily coin grant survive rollback without a duplicate award. It exercises repository adapters using in-memory storage. Also test the actual previously deployed artifact against isolated restored data before sign-off. Roll back code while retaining current live data. Restoring a stale archive can erase newer writes and requires a separate recovery decision and reconciliation.

## Private effective-settings report

After both invitation namespaces are provisioned, run the following for each upgrade and again after activation. For first provisioning record the existing four live namespace IDs first and verify that only the new invitation namespace is added before establishing the five-class baseline. Do not invent a missing ID or copy a live target into the development report.

~~~sh
npm run release:check -- /private/path/observed.json
~~~

The command performs no deployment. It fails without evidence. Supply a JSON object with exactly five keys. Before promotion, compare the hosted dev candidate with the staged, traffic-free release versions for live. Keep the currently serving live rollback inventory separately. After promotion collect fresh evidence from the serving deployments. A pre-provisioning inventory cannot pass as a completed rehearsal.

- **deployments** contains **dev** and **live**. Each contains **web**, **admin**, **authority** and **invites**. For each service supply its immutable provider deployment or Worker version **id**, the attested 40-character lowercase Git commit **revision** and the **target** project or script name. Live targets are gostop, gostop-admin, gostop-authority and gostop-offline-invites. Dev targets append -dev. Each pair must use the same source revision with distinct deployment IDs. Compare built artifacts separately because identical Git revisions can use different build settings.
- **authority_secret_names** contains **dev** and **live** arrays with ADMIN_TOKEN, RESEND_API_KEY and RECOVERY_PUBLIC_SPKI. Pin a separate recovery recipient for each environment. See [encrypted application archive](app-archive.md). Use names only. Test mail delivery separately and keep secret values distinct.

- **namespaces** contains **baseline**, **live** and **dev**. Each is keyed by all five class names. Each value contains only **script**, **id** (32 hex characters) and **use_sqlite** (true). The baseline must be an independently saved live inventory. The check rejects renamed or shared namespaces and requires all live IDs to match that baseline.
- **live** and **dev** each contain **authority** and **invites**. Include the effective non-secret **name**, **compatibility_date**, **compatibility_flags**, **vars**, **services** and **durable_objects** fields for each Worker. Use the Wrangler TOML structure with binding names, class names and target script names, in configuration order. Use empty arrays for absent flags and services and an empty object for absent variables. Collect the effective values from provider settings. Do not populate the evidence from the expected templates.

The report checker validates supplied data. It cannot authenticate its provenance or independently verify the provider deployment IDs, credentials, frontend routes or data contents. Record those checks separately. Missing evidence or an HTTP 403 leaves the release unverified. No code here grants production deployment authority.

## December 24 first launch and later upgrades

Use the launch-worker entry point with PLAYER_STORE_GENERATION set to
players-v1 in both qualified environments. These values stay fixed across
future releases. Keep all four existing namespace bindings separate by
environment. All new global and room lookups use the players-v1: prefix.
Existing records remain under the old object names. The invitation Worker
requires its own new production namespace. Never copy development records.
The old native exporter includes prior objects and pins the old account ID.
Before the next upgrade, record the new account ID independently and update
the native recovery inventory checks. The scoped application archive
exercises the new records only. Test a full export, isolated restore and
verified player reads before upgrading.

For first cutover, verify the new object IDs and empty state in isolation,
drain all old sessions and alarms, confirm the old accounts cannot authenticate
and validate registration, verification, room creation and push delivery.
Halt on preexisting V1 player data. Never clear or reseed on redeploy.
Old account credentials, scores and purchases do not carry over. Keep access
closed until those checks pass. Before admitting players, reverting the old
entry point returns to the prelaunch records. After admitting players, roll
back only to a build that retains the same players-v1 routing. Reverting to
the original unscoped entry point would hide all new players.
