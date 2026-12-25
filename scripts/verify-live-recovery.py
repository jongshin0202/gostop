#!/usr/bin/env python3
"""Verify an encrypted GoStop backup locally. Never calls Cloudflare or restores data."""
import argparse
import hashlib
import importlib.util
import io
import json
import os
from pathlib import Path
import sqlite3
import subprocess
import tarfile
import tempfile
import zipfile

spec = importlib.util.spec_from_file_location("export_live_recovery", Path(__file__).with_name("export-live-recovery.py"))
exporter = importlib.util.module_from_spec(spec)
spec.loader.exec_module(exporter)
BackupError = exporter.BackupError

def check_database(data, root):
    # SQLite needs the original WAL alongside the main database. Temporary files
    # are confined to an operator-provided encrypted volume, never the repo.
    with tempfile.TemporaryDirectory(prefix="verify-", dir=root) as temp:
        directory = Path(temp)
        with zipfile.ZipFile(io.BytesIO(data)) as z:
            for name in ("main.sqlite", "main.sqlite-wal"):
                if name in z.namelist():
                    with z.open(name) as src, (directory / name).open("xb") as dest:
                        while block := src.read(1024 * 1024):
                            dest.write(block)
        try:
            db = sqlite3.connect(str(directory / "main.sqlite"))
            try:
                result = db.execute("PRAGMA integrity_check").fetchall()
                if result != [("ok",)]:
                    raise BackupError("SQLite integrity check failed")
            finally:
                db.close()
        except sqlite3.Error:
            raise BackupError("SQLite integrity check failed") from None

def verify_tar(stream, root, *, require_invites=False):
    found = {}
    counts = {cls: 0 for cls in exporter.V1_CLASSES}
    manifest = None
    with tarfile.open(fileobj=stream, mode="r|") as archive:
        for item in archive:
            if manifest is not None or not item.isfile():
                raise BackupError("Unexpected archive member")
            data = archive.extractfile(item).read()
            if item.name == "manifest.json":
                manifest = json.loads(data)
                continue
            parts = item.name.split("/")
            if len(parts) != 2 or parts[0] not in counts or not parts[1].endswith(".zip") or not exporter.HEX64.fullmatch(parts[1][:-4]) or item.name in found:
                raise BackupError("Unexpected or duplicate object path")
            bookmark = exporter.verify_zip(data)
            check_database(data, root)
            counts[parts[0]] += 1
            found[item.name] = {"path": item.name, "sha256": hashlib.sha256(data).hexdigest(), "bytes": len(data), "bookmark": bookmark}
    if not isinstance(manifest, dict) or manifest.get("worker") != exporter.WORKER or manifest.get("account") != exporter.ACCOUNT:
        raise BackupError("Invalid backup manifest")
    schema = manifest.get("schema")
    if schema == "gostop-live-native-export/v2" and manifest.get("invite_worker") == exporter.INVITE_WORKER:
        expected = exporter.V1_CLASSES
    elif schema == "gostop-live-native-export/v1" and not require_invites and not counts[exporter.INVITE_CLASS] and "invite_worker" not in manifest:
        expected = exporter.CLASSES
        del counts[exporter.INVITE_CLASS]
    else:
        raise BackupError("Invalid or incomplete backup scope")
    ns = manifest.get("namespaces")
    if not isinstance(ns, dict) or set(ns) != expected or ns["AccountStore"] != exporter.ACCOUNT_NAMESPACE or any(not isinstance(x, str) or not exporter.HEX32.fullmatch(x) for x in ns.values()) or len(set(ns.values())) != len(ns):
        raise BackupError("Incorrect namespace manifest")
    objects = manifest.get("objects")
    if not isinstance(objects, list) or len(objects) != len(found) or any(not isinstance(obj, dict) or found.get(obj.get("path")) != obj for obj in objects) or len({obj["path"] for obj in objects}) != len(found):
        raise BackupError("Manifest object checksum or inventory mismatch")
    exporter.check_account_inventory(
        {path.split("/")[1][:-4] for path in found if path.startswith("AccountStore/")}, ns
    )
    if manifest.get("counts") != counts:
        raise BackupError("Missing expected live account data")
    return {"counts": counts, "requested_timestamp": manifest.get("requested_timestamp")}

def verify_encrypted(archive, cert, key, root, openssl="openssl", *, require_invites=False):
    archive, cert, key, root = map(lambda p: Path(p).expanduser().resolve(strict=True), (archive, cert, key, root))
    if not root.is_dir() or root == Path(__file__).resolve().parent.parent or Path(__file__).resolve().parent.parent in root.parents:
        raise BackupError("Use a private, encrypted working directory outside the repository")
    os.umask(0o077)
    proc = subprocess.Popen([openssl, "cms", "-decrypt", "-binary", "-inform", "DER", "-in", str(archive), "-recip", str(cert), "-inkey", str(key)], stdout=subprocess.PIPE)
    try:
        report = verify_tar(proc.stdout, root, require_invites=require_invites)
        while proc.stdout.read(65536):
            pass
        if proc.wait() != 0:
            raise BackupError("Archive authentication/decryption failed")
    finally:
        if proc.poll() is None:
            proc.kill()
            proc.wait()
        proc.stdout.close()
    with archive.open("rb") as f:
        digest = hashlib.sha256()
        while block := f.read(1024 * 1024):
            digest.update(block)
        report["encrypted_sha256"] = digest.hexdigest()
    return report

def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--archive", required=True)
    p.add_argument("--recipient", required=True)
    p.add_argument("--private-key", required=True)
    p.add_argument("--encrypted-workdir", required=True, help="Local private directory on an encrypted volume, not synced to cloud")
    p.add_argument("--openssl", default="openssl")
    p.add_argument("--require-invites", action="store_true", help="Require the V1 invitation namespace in addition to the authority.")
    args = p.parse_args()
    try:
        result = verify_encrypted(args.archive, args.recipient, args.private_key, args.encrypted_workdir, args.openssl, require_invites=args.require_invites)
    except (BackupError, OSError, ValueError, tarfile.TarError, zipfile.BadZipFile, TypeError, KeyError) as e:
        print("Verification failed:", e if isinstance(e, BackupError) else type(e).__name__)
        raise SystemExit(1) from None
    print("Archive authenticated; SQLite integrity checks and manifest hashes passed.")
    print(json.dumps(result, indent=2))
    print("This is not a Cloudflare restore drill; production was not changed.")

if __name__ == "__main__":
    main()
