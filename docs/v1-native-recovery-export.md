# Native production recovery point — operator runbook
**December 24, 2026 — backup still outstanding.** On December 18 inventory
succeeded but export returned HTTP 403 with both read-only scopes. Those
credentials were revoked. The current [export API reference](https://developers.cloudflare.com/api/durable-objects/namespaces/methods/export/)
lists Individual Workers Editor as an accepted permission. Neither prior
read scope is listed. Inventory success alone cannot validate export access.

On December 24 a Mac TLS check passed after selecting Homebrew's CA bundle.
The subsequent Individual Workers Editor attempt returned HTTP 403. The old
helper did not record which operation failed. The token was revoked. No verified
backup exists from that attempt. Do not repeat the same manual credential loop.
The revised helper identifies the request stage and numeric provider code if
available. Keep access restricted and never disable certificate verification.
This is separate from the software rollback branches and deployment IDs. It does
not deploy a Worker, write a database, trigger system-reset, or access dev
training feedback.

Cloudflare documents a read-only SQLite Durable Object export:
https://developers.cloudflare.com/api/durable-objects/namespaces/methods/export/
and cursor-based object listing:
https://developers.cloudflare.com/api/durable-objects/namespaces/objects/methods/list/

## Prerequisites
- Run on a trusted device with encrypted storage, Python 3 and OpenSSL 3.
- Use a temporary credential restricted to the GoStop authority Worker
  (`gostop-authority`) for this pre-V1 backup only. Select Individual Workers
  Editor if available for this resource. Confirm the exact resource, expiry
  and ability to list the required inventory before proceeding. Stop if this
  requires broader access. Never use an account-wide editor or global key.
  If the invitation store exists, include it under separate appropriate
  authorization or stop. Never omit an existing store.
- The token can edit code. Use it only for the reviewed exporter's GET
  requests, even where its older prompt says "read-only API token". Enter it
  only at the trusted local hidden prompt. Never put it in chat, Git, logs
  or command arguments. Revoke immediately on success or failure and verify
  revocation. No deployment, reset or data mutation is part of this backup.
- Choose an independently controlled encrypted destination and keep the private
  key and its passphrase separately backed up. Never upload raw DB exports.
- Run during a quiet period, then perform a separate cutover-time refresh.
  A common timestamp is not a distributed transaction or guarantee of
  cross-object consistency. If absolute consistency is needed, coordinate an
  explicitly authorized maintenance window. Existing live traffic is unchanged.

## Alternatives and limits

- [Cloudflare CLI](https://developers.cloudflare.com/api/tooling/durable-objects/export/)
  supports `cf durable-objects export` by namespace and object ID with a
  timestamp or bookmark. It does not wake the object. Cold storage can lag.
  The output is a plaintext SQLite file with bookmark information reported
  separately. The verifier below requires native ZIPs. Do not assume CLI
  authorization or feed a flattened file to the ZIP verifier. A CLI workflow
  needs encrypted, unsynced staging, manifest and bookmark capture, independent
  verification, and cleanup. Avoid the default working-directory output.
- [Point-in-time recovery](https://developers.cloudflare.com/durable-objects/api/sqlite-storage-api/#point-in-time-recovery-api)
  covers SQL and KV data per SQLite object for 30 days. Scheduling a restore
  changes storage on restart. It is unavailable in local development and
  supplies no independent archive. Never schedule production recovery as a test.
- The in-app snapshot writer captures account entries and referenced rooms.
  Reusing a BackupStore slot can delete its prior snapshot. Do not write,
  promote, or reset slots during backup investigation.
- A synthetic encrypted test recovered a WAL-only row for each of the four
  classes on December 18. It did not exercise provider import or live data.

## Operator steps after authorization is resolved (Mac, with Homebrew)
Run from a checkout of the release preparation branch, not production main.
If OpenSSL 3 is not installed, install it with `brew install openssl@3`.
Choose a private local directory outside the checkout; for example:

```sh
umask 077
mkdir -p "$HOME/GoStopRecovery"
OPENSSL="$(brew --prefix openssl@3)/bin/openssl"
"$OPENSSL" req -x509 -newkey rsa:3072 -sha256 -days 365 \
  -subj '/CN=GoStop Recovery' \
  -keyout "$HOME/GoStopRecovery/recovery-private.pem" \
  -out "$HOME/GoStopRecovery/recovery-public.pem"
```

Choose a strong passphrase when prompted; do not share it. Do not overwrite
an existing key. Back it up separately from the archive; certificate expiration
does not extinguish the need to retain the decryption key.

```sh
python3 scripts/export-live-recovery.py \
  --openssl "$OPENSSL" \
  --recipient "$HOME/GoStopRecovery/recovery-public.pem" \
  --output "$HOME/GoStopRecovery/pre-v1-$(date +%Y%m%d-%H%M%S).tar.cms"
```

Enter the temporary Worker-scoped Cloudflare token at the hidden prompt. The utility verifies
the known production AccountStore namespace/object, enumerates all four live
SQLite classes (AccountStore, BackupStore, GameRoom, Lobby), excludes development
namespaces, requests a UTC timestamp five minutes in the past, verifies ZIP CRC,
SQLite header and bookmark, encrypts the tar stream with OpenSSL CMS AES-256-GCM,
and rejects incomplete export, changed inventory, unexpected namespace, duplicate
object and encryption failure. No plaintext SQLite file is written by the tool.
Only the manifest inside the encrypted archive contains object IDs and hashes.
The output lists counts and timestamp, not player records. A partial archive
is deleted on handled failure. If forcibly terminated, delete any .partial file.

## Verify before relying on the recovery point
- Confirm the encrypted archive exists and record its SHA-256 hash and export
  timestamp in the private operational log. Revoke the API token after use.
- On an isolated, encrypted test machine, decrypt the exact archive using
  OpenSSL CMS with the matching certificate and private key. Verify manifest
  SHA-256 for each original ZIP. Unpack each SQLite database and its WAL
  side-by-side and run SQLite integrity checks without printing records. Validate
  account/leaderboard/room cross-store invariants and rehearse restoration into
  an isolated environment, not the live binding. This provider-native export
  has not yet been tested against actual Cloudflare responses or imported into
  a live Durable Object. No automatic production restore is implemented here.
- Do not overwrite live state with the export. Provider PITR/restore and
  cross-store application recovery require a distinct, approved restoration
  procedure; current matches and newer player changes must be accounted for.
- Keep the archive and decryption key protected, restrict access, set a
  retention/purge schedule, and avoid public GitHub artifacts or chat uploads.

## Local operator helper (December 18)

The Mac helper `bash scripts/run-live-recovery-mac.sh` creates or reuses the
operator's passphrase-protected local encryption key, prompts for the scoped
temporary API token, exports and encrypts, and runs `verify-live-recovery.py`.
The verifier checks decryption authentication, ZIP integrity, every manifest
hash, object inventory and SQLite integrity including exported WAL. It creates
temporary SQLite files only on the operator's encrypted local volume; no
player records are printed. This still does not prove Cloudflare import/restore.
The owner selected the private GoStop Live! recovery folder in Google Drive for
**encrypted archives only**. Keep the private key/passphrase and token outside
Drive. The toolkit is not a backup; actual export and restore drill remain open.
