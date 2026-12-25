import hashlib
import importlib.util
import io
import json
from pathlib import Path
import sqlite3
import subprocess
import tarfile
import tempfile
import unittest
import zipfile
from unittest.mock import patch

spec = importlib.util.spec_from_file_location("backup", Path(__file__).resolve().parents[1] / "scripts/export-live-recovery.py")
b = importlib.util.module_from_spec(spec)
spec.loader.exec_module(b)
vspec = importlib.util.spec_from_file_location("verify", Path(__file__).resolve().parents[1] / "scripts/verify-live-recovery.py")
v = importlib.util.module_from_spec(vspec)
vspec.loader.exec_module(v)
STAMP = "2026-12-17T12:00:00Z"
MARK = "00000001-00000002-00000003-" + "4" * 32
def fake_zip(incomplete=False):
    with tempfile.TemporaryDirectory() as d:
        p = Path(d) / "test.sqlite"
        with sqlite3.connect(p) as c:
            c.execute("CREATE TABLE fake (value text)")
            c.execute("INSERT INTO fake VALUES ('synthetic only')")
        buf = io.BytesIO()
        with zipfile.ZipFile(buf, "w") as z:
            z.write(p, "main.sqlite")
            z.writestr("BOOKMARK.txt", MARK)
            if incomplete:
                z.writestr("INCOMPLETE.txt", "bad")
        return buf.getvalue()

class FakeApi:
    def __init__(self, incomplete=False):
        self.mapping = {c: str(i)*32 for i,c in enumerate(sorted(b.CLASSES),1)}
        self.mapping["AccountStore"] = b.ACCOUNT_NAMESPACE
        self.data = fake_zip(incomplete)
        self.passes = 0
    def page(self, suffix="", **query):
        if not suffix:
            return ([{"script": b.WORKER, "class": c, "id": n, "use_sqlite": True} for c,n in self.mapping.items()] +
                    [{"script": "gostop-authority-dev", "class": "AccountStore", "id": "f"*32, "use_sqlite": True}], {"total_pages": 1})
        if suffix.startswith("/"+b.ACCOUNT_NAMESPACE):
            return [{"id": b.ACCOUNT_OBJECT, "hasStoredData": True}], {}
        if suffix.startswith("/"+self.mapping["GameRoom"]):
            if not query.get("cursor"):
                return [{"id": "a"*64, "hasStoredData": True}], {"cursor": "next"}
            return [{"id": "b"*64, "hasStoredData": True},{"id":"c"*64,"hasStoredData":False}], {}
        return [], {}
    def get(self, suffix="", **query):
        assert query["timestamp"] == STAMP
        assert suffix.endswith("/export")
        return self.data

class BackupTests(unittest.TestCase):
    def test_v1_archive_discovers_invites_and_excludes_dev(self):
        class WithInvites(FakeApi):
            def page(self, suffix="", **query):
                if suffix == "/"+"9"*32+"/objects":
                    return [{"id":"8"*64,"hasStoredData":True}], {}
                rows, info = super().page(suffix, **query)
                if suffix.startswith("/"+b.ACCOUNT_NAMESPACE):
                    rows.append({"id":"d"*64,"hasStoredData":True})
                if not suffix:
                    for worker, char in [(b.INVITE_WORKER, "9"), (b.INVITE_WORKER+"-dev", "8")]:
                        rows.append({"script":worker, "class":b.INVITE_CLASS, "id":char*32, "use_sqlite":True})
                return rows, info
        digest = hashlib.sha256(b"d"*64).hexdigest()
        buf = io.BytesIO()
        with patch.object(b, "V1_ACCOUNT_DIGEST", digest), tarfile.open(fileobj=buf,mode="w") as tar:
            counts = b.export_archive(WithInvites(),tar,STAMP)
        self.assertEqual(counts["AccountStore"], 2)
        with tempfile.TemporaryDirectory() as d, self.assertRaisesRegex(v.BackupError, "V1 account object absent"):
            buf.seek(0)
            v.verify_tar(buf, d, require_invites=True)
        self.assertEqual(counts[b.INVITE_CLASS], 1)
        with tempfile.TemporaryDirectory() as d, patch.object(v.exporter, "V1_ACCOUNT_DIGEST", digest):
            buf.seek(0)
            self.assertEqual(v.verify_tar(buf, d, require_invites=True)["counts"], counts)

    def test_v1_inventory_rejects_only_prelaunch_accounts(self):
        api = FakeApi()
        api.mapping[b.INVITE_CLASS] = "9"*32
        with self.assertRaisesRegex(b.BackupError, "V1 account object absent"):
            b.inventory(api, api.mapping)

    def test_post_launch_guard_rejects_pre_launch_scope(self):
        with self.assertRaises(b.BackupError):
            b.namespaces(FakeApi(), require_invites=True)
        buf = io.BytesIO()
        with tarfile.open(fileobj=buf, mode="w") as tar:
            b.export_archive(FakeApi(), tar, STAMP)
        with tempfile.TemporaryDirectory() as d:
            buf.seek(0)
            with self.assertRaises(v.BackupError):
                v.verify_tar(buf, d, require_invites=True)

    def test_namespace_alias_rejected(self):
        api = FakeApi()
        api.mapping["Lobby"] = api.mapping["GameRoom"]
        with self.assertRaises(b.BackupError):
            b.namespaces(api)

    def test_complete_archive(self):
        buf = io.BytesIO()
        with tarfile.open(fileobj=buf,mode="w") as tar:
            counts = b.export_archive(FakeApi(),tar,STAMP)
        self.assertEqual(counts, {"AccountStore":1,"GameRoom":2,"Lobby":0,"BackupStore":0})
        with tarfile.open(fileobj=io.BytesIO(buf.getvalue()),mode="r") as tar:
            manifest = json.load(tar.extractfile("manifest.json"))
            self.assertEqual(len(manifest["objects"]),3)
            for obj in manifest["objects"]:
                self.assertEqual(b.verify_zip(tar.extractfile(obj["path"]).read()),MARK)
    def test_encrypted_archive_and_failure_cleanup(self):
        with tempfile.TemporaryDirectory() as d:
            d = Path(d)
            key, cert = d / "synthetic.key", d / "synthetic.pem"
            subprocess.run(["openssl", "req", "-x509", "-newkey", "rsa:2048", "-nodes",
                            "-subj", "/CN=synthetic", "-keyout", str(key),
                            "-out", str(cert), "-days", "1"], check=True,
                           stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            out = d / "backup.tar.cms"
            counts = b.run(FakeApi(), out, cert, STAMP)
            data = subprocess.check_output(["openssl", "cms", "-decrypt", "-binary", "-inform",
                                            "DER", "-in", str(out), "-recip", str(cert), "-inkey", str(key)])
            with tarfile.open(fileobj=io.BytesIO(data)) as tar:
                self.assertEqual(json.load(tar.extractfile("manifest.json"))["counts"], counts)
            report = v.verify_encrypted(out, cert, key, d)
            self.assertEqual(report["counts"], counts)
            self.assertEqual(report["requested_timestamp"], STAMP)
            self.assertEqual(len(report["encrypted_sha256"]),64)
            corrupted = d / "corrupt.tar.cms"
            broken = bytearray(out.read_bytes()); broken[len(broken)//2] ^= 0xff
            corrupted.write_bytes(broken)
            with self.assertRaises((v.BackupError, tarfile.TarError, zipfile.BadZipFile, ValueError)):
                v.verify_encrypted(corrupted, cert, key, d)
            bad = d / "bad.tar.cms"
            with self.assertRaises(b.BackupError):
                b.run(FakeApi(True), bad, cert, STAMP)
            self.assertFalse(bad.exists())
            self.assertFalse(bad.with_name(bad.name + ".partial").exists())

    def test_verifier_rejects_missing_manifest(self):
        with tempfile.TemporaryDirectory() as d:
            buf = io.BytesIO()
            with tarfile.open(fileobj=buf, mode="w") as t:
                b.add_bytes(t, f"AccountStore/{b.ACCOUNT_OBJECT}.zip", fake_zip())
            buf.seek(0)
            with self.assertRaises(v.BackupError):
                v.verify_tar(buf, d)

    def test_verifier_rejects_corrupt_sqlite(self):
        buf = io.BytesIO()
        with zipfile.ZipFile(buf, "w") as z:
            z.writestr("main.sqlite", b"SQLite format 3\x00" + b"bad"*100)
            z.writestr("BOOKMARK.txt", MARK)
        with tempfile.TemporaryDirectory() as d:
            with self.assertRaises(v.BackupError):
                v.check_database(buf.getvalue(), d)

    def test_incomplete_rejected(self):
        with self.assertRaises(b.BackupError):
            b.verify_zip(fake_zip(True))
    def test_bad_namespace_rejected(self):
        api = FakeApi()
        api.mapping["AccountStore"] = "e"*32
        with self.assertRaises(b.BackupError):
            b.namespaces(api)
    def test_corrupt_zip_rejected(self):
        with self.assertRaises(b.BackupError):
            b.verify_zip(b"not a zip")
    def test_inventory_change_rejected(self):
        api = FakeApi()
        first = b.inventory(api,api.mapping)
        second = dict(first, Lobby=["d"*64])
        with patch.object(b,"inventory",side_effect=[first,second]):
            with tarfile.open(fileobj=io.BytesIO(),mode="w") as tar:
                with self.assertRaises(b.BackupError):
                    b.export_archive(api,tar,STAMP)

class DiagnosticTests(unittest.TestCase):
    def test_retired_recipient_and_mixed_pem_fail_before_api(self):
        with tempfile.TemporaryDirectory() as d:
            cert = Path(d) / "public.pem"
            pem = b.ssl.DER_cert_to_PEM_cert(b"synthetic")
            cert.write_text(pem)
            with patch.object(b, "RETIRED_CERT", b.hashlib.sha256(b"synthetic").hexdigest()):
                with self.assertRaisesRegex(b.BackupError, "Retired"):
                    b.run(None, Path(d)/"new.cms", cert, STAMP)
            cert.write_text(pem + pem)
            with self.assertRaisesRegex(b.BackupError, "single public"):
                b.run(None, Path(d)/"new.cms", cert, STAMP)
            self.assertFalse((Path(d)/"new.cms").exists())

    def test_rolling_window_and_burst_recovery(self):
        api = b.Api("synthetic")
        with patch.object(b.time, "monotonic", return_value=10), patch.object(b.time, "sleep") as sleep:
            for _ in range(10):
                api.pace_export()
            sleep.assert_not_called()
            api.pace_export()
            sleep.assert_called_once_with(61)
        api = b.Api("synthetic")
        err = b.urllib.error.HTTPError("private", 429, "", {"Retry-After":"57"}, io.BytesIO())
        with patch.object(api.opener, "open", side_effect=[err,io.BytesIO(b"ok")]), patch.object(b.time, "sleep") as sleep:
            self.assertEqual(api.get("/synthetic/export"), b"ok")
            sleep.assert_called_once_with(57)
            self.assertEqual(len(api.starts), 2)

    def test_ray_reference_is_strictly_filtered(self):
        for ray in ["abc1234567890def-ORD", "malformed-private-value"]:
            err = b.urllib.error.HTTPError("private", 403, "", {"CF-Ray":ray}, io.BytesIO())
            result = str(b.http_failure("database export", err))
            self.assertEqual(ray in result, ray.endswith("-ORD"))

    def test_denied_stages_are_distinct_and_redacted(self):
        for suffix, stage in [("", "namespace listing"), ("/secret/objects", "object listing"),
                              ("/secret/export", "database export")]:
            api = b.Api("fake-token")
            err = b.urllib.error.HTTPError("private-url", 403, "private", {},
                io.BytesIO(b'{"errors":[{"code":10000,"message":"private"}]}'))
            with patch.object(api.opener, "open", side_effect=err) as call:
                with self.assertRaises(b.BackupError) as caught:
                    api.get(suffix, durable_object_id="private")
                self.assertEqual(str(caught.exception), f"Cloudflare HTTP 403 during {stage} (provider code 10000)")
                self.assertEqual(call.call_count, 1)

    def test_untrusted_error_body_is_not_echoed(self):
        for body in (b"private", b'{"errors":[{"code":"private"}]}', b'{}'):
            err = b.urllib.error.HTTPError("private", 403, "private", {}, io.BytesIO(body))
            self.assertEqual(str(b.http_failure("database export", err)),
                             "Cloudflare HTTP 403 during database export")

    def test_certificate_failure_is_distinct(self):
        api = b.Api("fake-token")
        err = b.urllib.error.URLError(b.ssl.SSLCertVerificationError("private"))
        with patch.object(api.opener, "open", side_effect=err):
            with self.assertRaisesRegex(b.BackupError, "^Cloudflare TLS certificate verification failed during namespace listing$"):
                api.get()


if __name__ == "__main__":
    unittest.main()
