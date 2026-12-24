# Encrypted application archive

This release-only route supplements the provider backup and the small in-app
checkpoint. It works through the application's private storage bindings without
a Cloudflare export token. It cannot run against an older authority that lacks
the route. Do not deploy a new authority over live solely to make a first backup.

## Provision and qualify

1. Use independent development and live RSA recovery certificates of at least
   3072 bits. Keep the private key and passphrase in the owner's encrypted
   recovery environment. Run `node scripts/app-archive.mjs recipient CERT`
   there and pin the resulting public SPKI in the corresponding authority's
   RECOVERY_PUBLIC_SPKI secret. The client cannot specify a different recipient.
   Confirm the public fingerprint against the owner's copy. Keep credentials
   and player records out of CI, build artifacts, chat and Git.
2. Deploy and exercise both candidate Workers in the isolated target. Confirm
   authority and invitation bindings, the selected invite object, and the
   registered room inventory. Drain sessions and pause writes through the
   second scan. Independently reconcile expected counts and check for orphan
   rooms outside the registry. The two scans cannot guarantee a distributed
   snapshot while writes continue.
3. A trusted Node 22+ runner invokes `node scripts/app-archive.mjs collect dev
   CERT NEW_FILE` with the matching admin bearer supplied via an inherited
   descriptor 3. The live target requires separate authorization and credentials.
   Only the two configured Worker hostnames are accepted. The collector refuses
   redirects, mismatched recipients and overwrites. Keep its stdout receipt in
   an independently trusted location, separately from the ciphertext. A receipt
   stored with an untrusted file cannot establish authenticity. Failure to
   receive a complete receipt leaves an unqualified file. Use a fresh name.
4. Run `node scripts/app-archive.mjs verify FILE PRIVATE_KEY RECEIPT` offline
   with the recovery passphrase on inherited descriptor 3. The verifier checks
   the receipt, decrypts standard compact JWE frames, validates the chain,
   source, sequence and trailer, then checks SQLite integrity in isolation.
   Provide enough private memory for the isolated database. Do not upload
   plaintext or import rows directly into live. Only authenticated ciphertext
   belongs in the private recovery folder.
5. Run application-level checks against a disposable restored store. Compare
   accounts, friendships, sessions, balances, invitations and rankings. Reconcile
   later deletions, opt-outs and newer writes before considering a recovery.
   Prefer rolling code back while retaining current data. No live restore or
   reset action is exposed by this tool.

## Boundaries

The archive covers JSON-compatible persisted key/value records in the global
account, lobby and backup stores, all registered rooms, and the bound invitation
store. It excludes development training, unregistered objects, runtime sockets,
alarms, private Worker settings and any native SQL tables outside the KV API.
Missing services, active ranked sessions, pending deletions, unsupported values,
changed data, failed page reads or an expired one-hour cursor abort collection.
A record over 2 MiB needs separate handling. Each read requests at most four
entries. Each admin request processes at most twelve pages and returns only
ciphertext and opaque continuation metadata. No endpoint accepts archive
contents for restoration. The application archive is not an exact SQLite image.

The synthetic tests use the candidate route and an isolated database. Increase
GOSTOP_SCALE_MIB to exercise larger payloads. They do not verify deployment,
provider limits or production recovery.
