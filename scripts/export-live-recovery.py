#!/usr/bin/env python3
"""Operator-only, read-only production DO export. No Worker deployment or DB writes."""
import argparse
import base64
import datetime as dt
import getpass
import hashlib
import io
import json
import os
from pathlib import Path
import re
import ssl
import subprocess
import tarfile
import time
import urllib.error
import urllib.parse
import urllib.request
import zipfile

ACCOUNT = "ceb7f77b8b96dc027aa33486dba890f4"
WORKER = "gostop-authority"
CLASSES = {"AccountStore", "GameRoom", "Lobby", "BackupStore"}
INVITE_WORKER = "gostop-offline-invites"
INVITE_CLASS = "OfflineInviteStore"
V1_CLASSES = CLASSES | {INVITE_CLASS}
ACCOUNT_NAMESPACE = "cd15ba10cd8f41fe99b2018677bb61f0"
ACCOUNT_OBJECT = "15f67f99c2f9e7d2fec9350e9b7175311b91a08785870ef0e3573837441b0202"
HEX32 = re.compile(r"[0-9a-f]{32}")
HEX64 = re.compile(r"[0-9a-f]{64}")
BOOKMARK = re.compile(r"[0-9a-f]{8}-[0-9a-f]{8}-[0-9a-f]{8}-[0-9a-f]{32}")

class BackupError(Exception):
    pass

class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None

def http_failure(operation, exc):
    # Never print request paths, headers, free-form provider messages or object IDs.
    detail = f"Cloudflare HTTP {exc.code} during {operation}"
    ray = (exc.headers or {}).get("CF-Ray", "")
    if re.fullmatch(r"[a-fA-F0-9]{16,32}(?:-[A-Z]{3})?", ray):
        detail += f" (Cloudflare Ray {ray})"
    try:
        body = json.loads(exc.read(16384))
        code = body["errors"][0]["code"]
        if type(code) is int and 0 <= code <= 99999999:
            detail += f" (provider code {code})"
    except (OSError, ValueError, TypeError, IndexError, KeyError, RecursionError):
        pass
    finally:
        exc.close()
    return BackupError(detail)

class Api:
    def __init__(self, token):
        self.token = token
        self.opener = urllib.request.build_opener(NoRedirect())
        self.starts = []

    def pace_export(self):
        # Cloudflare permits ten starts per rolling minute, including retries.
        now = time.monotonic()
        self.starts = [t for t in self.starts if now - t < 61]
        if len(self.starts) >= 10:
            time.sleep(61 - (now - self.starts[0]))
            self.starts.pop(0)
        self.starts.append(time.monotonic())

    def get(self, suffix="", **query):
        base = f"https://api.cloudflare.com/client/v4/accounts/{ACCOUNT}/workers/durable_objects/namespaces"
        url = base + suffix + "?" + urllib.parse.urlencode(query)
        operation = ("database export" if suffix.endswith("/export") else
                     "object listing" if suffix.endswith("/objects") else "namespace listing")
        for attempt in range(5):
            try:
                if operation == "database export":
                    self.pace_export()
                request = urllib.request.Request(url, headers={"Authorization": "Bearer " + self.token}, method="GET")
                with self.opener.open(request, timeout=180) as resp:
                    return resp.read()
            except urllib.error.HTTPError as exc:
                if exc.code not in (409, 429, 503) or attempt == 4:
                    raise http_failure(operation, exc) from None
                retry = (exc.headers or {}).get("Retry-After", "").strip()
                exc.close()
                delay = 2 ** attempt
                if exc.code == 429:
                    delay = max(delay, int(retry) if re.fullmatch(r"[0-9]{1,6}", retry) else 61)
                    if delay > 300:
                        raise BackupError(f"Cloudflare HTTP 429 during {operation}, retry later") from None
                time.sleep(delay)
            except urllib.error.URLError as exc:
                kind = "TLS certificate verification failed" if isinstance(
                    exc.reason, ssl.SSLCertVerificationError) else "connection failed"
                raise BackupError(f"Cloudflare {kind} during {operation}") from None
    def page(self, suffix="", **query):
        data = json.loads(self.get(suffix, **query))
        if data.get("success") is not True or not isinstance(data.get("result"), list):
            raise BackupError("Invalid API listing")
        return data["result"], data.get("result_info") or {}

def namespaces(api, *, require_invites=False):
    found = {}
    page = 1
    while True:
        rows, info = api.page(page=page, per_page=100)
        for row in rows:
            if row.get("script") not in (WORKER, INVITE_WORKER):
                continue
            cls, ns = row.get("class"), row.get("id")
            allowed = CLASSES if row["script"] == WORKER else {INVITE_CLASS}
            if cls not in allowed or cls in found or ns in found.values() or not isinstance(ns, str) or not HEX32.fullmatch(ns) or row.get("use_sqlite") is not True:
                raise BackupError("Unexpected or ambiguous production namespace")
            found[cls] = ns
        total = info.get("total_pages")
        if isinstance(total, int) and page >= total:
            break
        if total is None and len(rows) < 100:
            break
        page += 1
        if page > 10000:
            raise BackupError("Namespace pagination limit")
    expected = V1_CLASSES if require_invites or INVITE_CLASS in found else CLASSES
    if set(found) != expected or found["AccountStore"] != ACCOUNT_NAMESPACE:
        raise BackupError("Live production namespace identity mismatch")
    return found

# SHA-256 of the ASCII object ID observed for players-v1:global, 2026-12-25.
# Preserve the original check for historical four-class archives.
V1_ACCOUNT_DIGEST = "7c5e476c1d965efd05c8f884d15a53dcc0bb7e66cc22aa2a4f99fccb80a1a950"


def check_account_inventory(ids, mapping):
    if ACCOUNT_OBJECT not in ids:
        raise BackupError("Live account object absent")
    if INVITE_CLASS in mapping and not any(
        hashlib.sha256(oid.encode("ascii")).hexdigest() == V1_ACCOUNT_DIGEST for oid in ids
    ):
        raise BackupError("V1 account object absent")


def inventory(api, mapping):
    result = {}
    for cls, ns in sorted(mapping.items()):
        ids = set()
        all_ids = set()
        cursor = None
        seen_cursors = set()
        while True:
            query = {"limit": 1000}
            if cursor:
                query["cursor"] = cursor
            rows, info = api.page(f"/{ns}/objects", **query)
            for row in rows:
                oid = row.get("id")
                stored = row.get("hasStoredData")
                if not isinstance(oid, str) or not HEX64.fullmatch(oid) or oid in all_ids or not isinstance(stored, bool):
                    raise BackupError("Invalid or duplicate object")
                all_ids.add(oid)
                if stored:
                    ids.add(oid)
            cursor = info.get("cursor")
            if not cursor:
                if len(rows) >= 1000:
                    raise BackupError("Full page without continuation; cannot confirm complete inventory")
                break
            if not isinstance(cursor, str) or cursor in seen_cursors:
                raise BackupError("Invalid pagination cursor")
            seen_cursors.add(cursor)
        result[cls] = sorted(ids)
    check_account_inventory(result["AccountStore"], mapping)
    return result

def verify_zip(data):
    try:
        with zipfile.ZipFile(io.BytesIO(data)) as z:
            names = z.namelist()
            if len(names) != len(set(names)) or "INCOMPLETE.txt" in names or not {"main.sqlite", "BOOKMARK.txt"}.issubset(names) or set(names) - {"main.sqlite", "main.sqlite-wal", "BOOKMARK.txt"}:
                raise BackupError("Incomplete or unexpected export")
            if z.testzip() is not None:
                raise BackupError("ZIP integrity failed")
            with z.open("main.sqlite") as f:
                if f.read(16) != b"SQLite format 3\x00":
                    raise BackupError("Invalid SQLite header")
            bookmark = z.read("BOOKMARK.txt").decode("ascii").strip()
            if not BOOKMARK.fullmatch(bookmark):
                raise BackupError("Invalid bookmark")
            return bookmark
    except (zipfile.BadZipFile, UnicodeError, KeyError):
        raise BackupError("Invalid export ZIP") from None

def add_bytes(tar, name, data):
    item = tarfile.TarInfo(name)
    item.size = len(data)
    item.mode = 0o600
    tar.addfile(item, io.BytesIO(data))

def export_archive(api, tar, timestamp, *, require_invites=False):
    mapping = namespaces(api, require_invites=require_invites)
    objects = inventory(api, mapping)
    manifest = {"schema": "gostop-live-native-export/v1", "worker": WORKER, "account": ACCOUNT,
                "requested_timestamp": timestamp, "namespaces": mapping, "objects": [], "counts": {k: len(v) for k, v in objects.items()}}
    if INVITE_CLASS in mapping:
        manifest.update(schema="gostop-live-native-export/v2", invite_worker=INVITE_WORKER)
    for cls, ids in objects.items():
        for oid in ids:
            data = api.get(f"/{mapping[cls]}/export", durable_object_id=oid, timestamp=timestamp)
            bookmark = verify_zip(data)
            name = f"{cls}/{oid}.zip"
            add_bytes(tar, name, data)
            manifest["objects"].append({"path": name, "bookmark": bookmark, "sha256": hashlib.sha256(data).hexdigest(), "bytes": len(data)})
        print(f"{cls}: {len(ids)} exports validated", flush=True)
    if namespaces(api, require_invites=require_invites) != mapping or inventory(api, mapping) != objects:
        raise BackupError("Object inventory changed; retry during quiet period")
    add_bytes(tar, "manifest.json", json.dumps(manifest, indent=2).encode())
    return manifest["counts"]

# Public certificate fingerprint only. Existing archives remain readable.
RETIRED_CERT = "f69e1e6f503f896c2e67386dec8fe9d94ff2efaefe70b1d7893647c131e51cef"

def check_recipient(recipient, openssl="openssl"):
    try:
        pem = recipient.read_text(encoding="ascii").strip()
        if pem.count("-----BEGIN") != 1 or pem.count("-----END") != 1:
            raise ValueError
        der = ssl.PEM_cert_to_DER_cert(pem)
    except (OSError, ValueError):
        raise BackupError("Expected a single public PEM certificate") from None
    if hashlib.sha256(der).hexdigest() == RETIRED_CERT:
        raise BackupError("Retired recovery certificate. Use a fresh local key pair.")

    # Block reissued certificates with the same retired public key too.
    result = subprocess.run([openssl, "x509", "-inform", "DER", "-pubkey", "-noout"],
                            input=der, capture_output=True)
    if result.returncode:
        raise BackupError("Invalid public certificate")
    spki = base64.b64decode(b"".join(result.stdout.splitlines()[1:-1]), validate=True)
    if not spki or base64.urlsafe_b64encode(hashlib.sha256(spki).digest()).rstrip(b"=") == b"DIcy_6hss6Usyb_D2WoIrDANMjsLYLSw_fTWmq2dUOs":
        raise BackupError("Retired or missing recovery key")

def run(api, output, recipient, timestamp, openssl="openssl", *, require_invites=False):
    recipient = Path(recipient).expanduser().resolve(strict=True)
    if not recipient.is_file():
        raise BackupError("Use your own public encryption certificate")
    check_recipient(recipient, openssl)
    output = Path(output).expanduser().resolve()
    repo = Path(__file__).resolve().parent.parent
    if output == repo or repo in output.parents:
        raise BackupError("Backup must be outside the repository")
    if output.exists():
        raise BackupError("Output already exists")
    os.umask(0o077)
    # No plaintext DB file: the tar stream flows directly into encryption.
    partial = output.with_name(output.name + ".partial")
    fd = os.open(partial, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    try:
        with os.fdopen(fd, "wb") as target:
            process = subprocess.Popen([openssl, "cms", "-encrypt", "-binary", "-stream", "-aes-256-gcm", "-outform", "DER", str(recipient)], stdin=subprocess.PIPE, stdout=target)
            try:
                with tarfile.open(fileobj=process.stdin, mode="w|") as tar:
                    counts = export_archive(api, tar, timestamp, require_invites=require_invites)
                process.stdin.close()
                if process.wait() != 0:
                    raise BackupError("Encryption failed")
                target.flush()
                os.fsync(target.fileno())
            except BaseException:
                if process.poll() is None:
                    process.kill()
                process.wait()
                try:
                    process.stdin.close()
                except OSError:
                    pass
                raise
        os.link(partial, output)  # No overwrite even if created during export.
        partial.unlink()
        return counts
    except BaseException:
        partial.unlink(missing_ok=True)
        raise

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--recipient", required=True, help="Path to your public PEM encryption certificate")
    parser.add_argument("--output", required=True, help="New .tar.cms path, outside repository")
    parser.add_argument("--openssl", default="openssl", help="OpenSSL 3 executable")
    parser.add_argument("--require-invites", action="store_true", help="Fail if the V1 invitation store is missing. Use after V1 provisioning.")
    args = parser.parse_args()
    check_recipient(Path(args.recipient).expanduser(), args.openssl)
    token = getpass.getpass("Temporary GoStop backup API token (not echoed): ")
    if not token:
        raise BackupError("Empty token")
    timestamp = (dt.datetime.now(dt.timezone.utc) - dt.timedelta(minutes=5)).isoformat(timespec="seconds").replace("+00:00", "Z")
    counts = run(Api(token), args.output, args.recipient, timestamp, args.openssl, require_invites=args.require_invites)
    print("Encrypted archive created; counts:", json.dumps(counts))
    print("Requested UTC timestamp:", timestamp)
    print("A decrypt-and-restore drill in isolation is still required.")
if __name__ == "__main__":
    try:
        main()
    except (BackupError, OSError, ValueError) as exc:
        print("Backup failed:", exc if isinstance(exc, BackupError) else type(exc).__name__)
        raise SystemExit(1) from None
