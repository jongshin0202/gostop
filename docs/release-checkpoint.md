# Release checkpoint

The candidate adds an authenticated POST at `/api/admin/release-checkpoint`.
The administrator uses the existing bearer authorization on the matching
environment. GET at the same path verifies the saved data and returns counts
and the creation time. No endpoint returns private records or restores live data.

Run on an isolated development deployment first. Drain all matches, pause writes
and keep them paused through validation. A pending deletion, detected active
ranked room, missing room binding for a referenced room, or inconsistent capture
blocks the operation. Compare the returned counts with independently recorded
totals. Repeat GET after any uncertain response before considering another POST.
A successful POST replaces the previous release checkpoint, so keep independent
archives. Neither reset slot is used. A failed transaction leaves its prior
contents in place. If post-commit verification fails, stop and inspect the stored
state. Never trigger system reset as a backup.

The checkpoint covers the account store and registered rooms only. It shares
the existing BackupStore and the Cloudflare account. It excludes unregistered
rooms, ephemeral state, lobby and invitation databases. The capture uses two
reads without a distributed transaction. Changes after the second read can be
absent. Deletion cleanup covers checkpoint records. Keep the compatible cleanup
implementation active while retaining checkpoints, including during rollback.

This is supplementary protection. It does not establish an external recovery
point, authorize publication or replace the independent encrypted backup and
isolated restore rehearsal. Before use, qualify at actual storage scale against
Worker memory, transaction and subrequest limits. The supplemental capture reads 32 entries per page and stops at 1 MiB
of serialized entries plus rooms. HTTP 413 leaves the existing checkpoint
in place. The BackupStore still requires enough memory to verify the stored
snapshots. Use the separate encrypted recovery process for full-scale data.
The internal capture generation is consumed on commit or invalidated on
deletion. A failed attempt can leave a single disposable generation marker
which the next attempt replaces.
