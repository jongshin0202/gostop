"""Synthetic release interlock tests. No tokens, API requests or customer data."""
import copy
import importlib.util
from pathlib import Path
import tomllib
import unittest

spec = importlib.util.spec_from_file_location("parity", Path(__file__).resolve().parents[1] / "scripts/release_parity.py")
p = importlib.util.module_from_spec(spec)
spec.loader.exec_module(p)


class ParityTests(unittest.TestCase):
    def test_release_configs_and_negative_controls(self):
        p.build()
        auth = tomllib.loads((p.ROOT / p.AUTH_PATH).read_text())
        push = tomllib.loads((p.ROOT / p.INVITE_PATH).read_text())
        changes = [
            ("authority", ("vars", "PLAYER_STORE_GENERATION"), "players-v2"),
            ("authority", ("main",), "server/release-worker.mjs"),
            ("authority", ("vars", "ABANDONMENT_TIMEOUT_SECONDS"), "181"),
            ("authority", ("vars", "EMAIL_VERIFICATION_REQUIRED"), "false"),
            ("authority", ("vars", "ALLOWED_ORIGINS"), p.DEV_WEB),
            ("authority", ("exports", "GameRoom", "storage"), "kv"),
            ("authority", ("durable_objects", "bindings", 1, "class_name"), "ReplacementAccounts"),
            ("authority", ("durable_objects", "bindings", -1, "script_name"), p.INVITES+"-dev"),
            ("authority", ("migrations",), [{"tag":"bad", "deleted_classes":["AccountStore"]}]),
            ("authority", ("kv_namespaces",), [{"binding":"STAGING"}]),
            ("invite", ("services", 0, "service"), p.AUTH+"-dev"),
            ("invite", ("compatibility_flags",), []),
            ("invite", ("migrations",), []),
            ("invite", ("main",), "worker.mjs"),
        ]
        for target, path, value in changes:
            with self.subTest(target=target, path=path):
                a, i = copy.deepcopy(auth), copy.deepcopy(push)
                node = a if target == "authority" else i
                for key in path[:-1]:
                    node = node[key]
                node[path[-1]] = value
                with self.assertRaises(ValueError):
                    p.validate(a, i)

    def test_inventory_rejects_replacement_alias_or_missing_store(self):
        def inventory(dev):
            return {cls:{"script":(p.INVITES if cls == "OfflineInviteStore" else p.AUTH)+("-dev" if dev else ""),
                         "use_sqlite":True, "id":f"{n + 10 * dev:032x}"}
                    for n, cls in enumerate([*p.LOCAL.values(), "OfflineInviteStore"], 1)}
        report = {"baseline":inventory(False), "live":inventory(False), "dev":inventory(True)}
        p.verify_namespaces(report)
        live = [tomllib.loads((p.ROOT / path).read_text()) for path in (p.AUTH_PATH, p.INVITE_PATH)]
        evidence = {"namespaces":report, "deployments":{}, "authority_secret_names":{}}
        for env in ("dev", "live"):
            evidence["authority_secret_names"][env] = ["ADMIN_TOKEN", "RESEND_API_KEY", "RECOVERY_PUBLIC_SPKI"]
            evidence["deployments"][env] = {
                key:{"revision":"a"*40, "id":env+"-"+key, "target":name+("-dev" if env=="dev" else "")}
                for key,name in {"web":"gostop","admin":"gostop-admin","authority":p.AUTH,"invites":p.INVITES}.items()}
        for target, pair in (("dev", p.build()), ("live", live)):
            evidence[target] = dict(zip(("authority","invites"), map(p.runtime, pair)))
        p.verify_observed(evidence)
        for service in ("web", "admin", "authority", "invites"):
            for field,value in (("revision","b"*40), ("target","wrong"), ("id","live-"+service)):
                altered = copy.deepcopy(evidence)
                altered["deployments"]["dev"][service][field] = value
                with self.assertRaises(ValueError):
                    p.verify_observed(altered)
        missing = copy.deepcopy(evidence)
        missing["authority_secret_names"]["dev"].remove("RESEND_API_KEY")
        with self.assertRaises(ValueError):
            p.verify_observed(missing)
        evidence["dev"]["authority"]["vars"]["EMAIL_VERIFICATION_REQUIRED"] = "false"
        with self.assertRaises(ValueError):
            p.verify_observed(evidence)
        for mutation in ("missing", "replaced", "alias", "wrong-owner", "non-sqlite"):
            with self.subTest(mutation=mutation):
                bad = copy.deepcopy(report)
                if mutation == "missing":
                    del bad["dev"]["OfflineInviteStore"]
                elif mutation == "replaced":
                    bad["live"]["AccountStore"]["id"] = "f"*32
                elif mutation == "alias":
                    bad["dev"]["GameRoom"]["id"] = bad["live"]["AccountStore"]["id"]
                elif mutation == "wrong-owner":
                    bad["dev"]["AccountStore"]["script"] = p.AUTH
                else:
                    bad["dev"]["AccountStore"]["use_sqlite"] = False
                with self.assertRaises(ValueError):
                    p.verify_namespaces(bad)
