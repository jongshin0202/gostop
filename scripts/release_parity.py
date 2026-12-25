"""Build an isolated DEV release candidate from the same two V1 Workers. Never deploy."""
import argparse
import json
from pathlib import Path
import shutil
import tomllib

ROOT = Path(__file__).resolve().parents[1]
AUTH = "gostop-authority"
INVITES = "gostop-offline-invites"
WEB = "https://gostoplive.com,https://www.gostoplive.com,https://gostop.vercel.app,https://jongshin0202.github.io"
ADMIN = "https://gostop-admin.vercel.app,https://admin.gostoplive.com"
DEV_WEB = "https://gostop-dev.vercel.app,https://gostop-dev-jwshin1-5345s-projects.vercel.app"
DEV_ADMIN = "https://gostop-admin-dev.vercel.app"
LOCAL = {"GAME_ROOMS":"GameRoom", "ACCOUNT_STORE":"AccountStore", "LOBBY":"Lobby", "BACKUP_STORE":"BackupStore"}
AUTH_PATH = "wrangler.v1-candidate.toml"
INVITE_PATH = "offline-invites/wrangler.production-candidate.toml"
INVITE_ID = "production-v1-invite-state"
DEV_ID = "development-only-invite-state"


def require(ok, message):
    if not ok:
        raise ValueError(message)


def validate(authority, invites, dev=False):
    """Pin class identities, storage kind, binding direction and migration history."""
    suffix = "-dev" if dev else ""
    web, admin = (DEV_WEB, DEV_ADMIN) if dev else (WEB, ADMIN)
    legacy = tomllib.loads((ROOT / "wrangler.toml").read_text())
    require(legacy["name"] == AUTH and legacy["main"] == "server/worker.mjs", "Unexpected baseline")
    local = [{"name": k, "class_name": v} for k, v in LOCAL.items()]
    exports = {v: {"type":"durable-object", "storage":"sqlite"} for v in LOCAL.values()}
    require(legacy["durable_objects"] == {"bindings":local} and legacy["exports"] == exports,
            "Legacy SQLite binding drift")
    require(set(legacy) == {"name","main","compatibility_date","keep_vars","vars","durable_objects","exports","dev"},
            "Review new storage, migration or deployment options")
    require(legacy["compatibility_date"] == "2026-09-01" and legacy["keep_vars"] is True,
            "Review runtime compatibility and variable retention")
    config = legacy["vars"]
    require(config["EMAIL_VERIFICATION_REQUIRED"] == "true" and config["EMAIL_VERIFY_BASE_URL"] == WEB.split(",")[0],
            "Legacy verification policy changed")
    if dev:
        config.update(EMAIL_FROM="GoStop Live Dev <noreply@gostoplive.com>", EMAIL_VERIFY_BASE_URL=web.split(",")[0])
    config.update(PLAYER_STORE_GENERATION="players-v1", ALLOWED_ORIGINS=web, ADMIN_ORIGINS=admin, ABANDONMENT_TIMEOUT_SECONDS="180")
    legacy.update(name=AUTH+suffix, main="server/launch-worker.mjs", dev={"port":8788 if dev else 8787})
    legacy["durable_objects"]["bindings"].append({
        "name":"PRODUCTION_INVITES","class_name":"OfflineInviteStore","script_name":INVITES+suffix})
    require(authority == legacy, "Authority differs from reviewed configuration or storage contract")
    require(invites == {
        "name":INVITES+suffix, "main":"production-worker.mjs", "compatibility_date":legacy["compatibility_date"],
        "compatibility_flags":["fetch_redirect_error"], "workers_dev":True,
        "services":[{"binding":"PRODUCTION_AUTH","service":AUTH+suffix}],
        "durable_objects":{"bindings":[{"name":"INVITES","class_name":"OfflineInviteStore"}]},
        "migrations":[{"tag":"v1","new_sqlite_classes":["OfflineInviteStore"]}]},
        "Invitation Worker drift, unsafe service target or migration")


def replace(source, old, new, count=1):
    require(source.count(old) == count, "Review environment substitution for " + old)
    return source.replace(old, new)


def build(output=None):
    auth = (ROOT / AUTH_PATH).read_text()
    invites = (ROOT / INVITE_PATH).read_text()
    validate(tomllib.loads(auth), tomllib.loads(invites))
    dev = tomllib.loads((ROOT / "wrangler.dev.toml").read_text())
    # The interactive trainer is separate from the release rehearsal. Never
    # import its relaxed verification policy, custom entrypoint or any secrets.
    require(dev["name"] == AUTH+"-dev" and dev["exports"] == tomllib.loads(auth)["exports"] and
            dev["durable_objects"] == {"bindings":tomllib.loads(auth)["durable_objects"]["bindings"][:-1]},
            "Interactive development storage differs from release")
    for key, value in tomllib.loads(auth)["vars"].items():
        if key.endswith("_SECONDS"):
            require(dev["vars"].get(key) == value, "Development timer drift: " + key)
    for old, new in [(f'"{AUTH}"', f'"{AUTH}-dev"'), (f'"{INVITES}"', f'"{INVITES}-dev"'),
                     (WEB, DEV_WEB), (ADMIN, DEV_ADMIN), ('port = 8787','port = 8788'),
                     ('"https://gostoplive.com"', '"https://gostop-dev.vercel.app"'),
                     ('"GoStop Live <', '"GoStop Live Dev <')]:
        auth = replace(auth, old, new)
    for name in (AUTH, INVITES):
        invites = replace(invites, f'"{name}"', f'"{name}-dev"')
    validate(tomllib.loads(auth), tomllib.loads(invites), dev=True)
    edge = (ROOT / "server/release-authority-boundary.mjs").read_text()
    for group, replacement in [(WEB, DEV_WEB), (ADMIN, DEV_ADMIN)]:
        edge = replace(edge, ",".join(map(repr, group.split(","))), ",".join(map(repr, replacement.split(","))))
    # Only the exact development origin list can enter this copy, even if an
    # operator mistakenly supplies live origins through the dashboard.
    edge = replace(edge, r"&&!/(?:^|[.-])dev(?:[.-]|$)/i.test(url.hostname)", "")
    edge = replace(edge, "origins.has(origin)||listed(admin?env.ADMIN_ORIGINS:env.ALLOWED_ORIGINS,origin)",
                   "origins.has(origin)")
    lobby = replace((ROOT / "server/release-lobby.mjs").read_text(), INVITE_ID, DEV_ID)
    push = (ROOT / "offline-invites/production-worker.mjs").read_text()
    push = replace(push, INVITE_ID, DEV_ID)
    push = replace(push, "s==='https://gostoplive.com'||s==='https://www.gostoplive.com'",
                   "||".join("s==="+repr(origin) for origin in DEV_WEB.split(",")))
    push = replace(push, "https://gostop-authority.jwshin1.workers.dev/",
                   "https://gostop-authority-dev.jwshin1.workers.dev/", 2)
    require(DEV_ID in (ROOT / "offline-invites/worker.mjs").read_text(), "Existing dev invitation identity changed")
    require("https://gostoplive.com" not in edge+push+auth, "Live origin in development boundary")
    pair = (tomllib.loads(auth), tomllib.loads(invites))
    if output is None:
        return pair
    output = Path(output).resolve()
    require(output != ROOT and ROOT not in output.parents, "Build outside the repository")
    output.mkdir(mode=0o700, exist_ok=False)
    try:
        (output / "LOCAL-ONLY.txt").write_text(
            "Offline fixtures only. Never deploy these files over the development trainer or live Workers.\n")
        (output / "server").mkdir()
        (output / "offline-invites").mkdir()
        for src in (ROOT / "server").glob("*.mjs"):
            require(not src.is_symlink(), "Unexpected server symlink")
            shutil.copyfile(src, output / "server" / src.name)
        for path in ["game-engine.js", "session-authority.js", "offline-invites/package.json"]:
            shutil.copyfile(ROOT / path, output / path)
        for path, content in {"authority.local-only.toml":auth, "offline-invites/invites.local-only.toml":invites,
                              "server/release-authority-boundary.mjs":edge,
                              "server/release-lobby.mjs":lobby, "offline-invites/production-worker.mjs":push}.items():
            (output / path).write_text(content)
    except BaseException:
        shutil.rmtree(output)
        raise
    return pair


def verify_namespaces(observed):
    """Compare sanitized provider inventory with an independently recorded rollback baseline."""
    stores = set(LOCAL.values()) | {"OfflineInviteStore"}
    require(set(observed) == {"baseline","live","dev"}, "Missing inventory")
    for label, rows in observed.items():
        require(isinstance(rows, dict) and set(rows) == stores, "Missing or unexpected namespace in " + label)
        for cls, row in rows.items():
            owner = INVITES if cls == "OfflineInviteStore" else AUTH
            if label == "dev":
                owner += "-dev"
            ns = row.get("id", "")
            require(isinstance(ns, str) and len(ns) == 32 and all(c in "0123456789abcdef" for c in ns)
                    and row == {"script":owner, "id":ns, "use_sqlite":True}, "Wrong namespace in " + label)
    require(observed["baseline"] == observed["live"], "Live namespace replacement detected")
    ids = [row["id"] for label in ("live","dev") for row in observed[label].values()]
    require(len(set(ids)) == len(ids), "Storage shared between services or environments")


def runtime(config):
    # Only effective non-secret fields. Configured local working directories,
    # host ports, API keys and player data have no place in this report.
    return {key: config.get(key, default) for key, default in (
        ("name", None), ("compatibility_date", None), ("compatibility_flags", []),
        ("vars", {}), ("services", []), ("durable_objects", {"bindings":[]}))}


def verify_deployments(deployments):
    # Only non-secret deployment metadata belongs in the private report.
    require(isinstance(deployments, dict) and set(deployments) == {"dev", "live"},
            "Missing hosted deployment evidence")
    seen = set()
    for env in ("dev", "live"):
        services = deployments[env]
        require(isinstance(services, dict) and set(services) == {"web", "admin", "authority", "invites"},
                "Missing deployment in " + env)
        for name, info in services.items():
            require(isinstance(info, dict) and set(info) == {"revision", "id", "target"},
                    "Unexpected deployment fields")
            revision, ident = info["revision"], info["id"]
            require(isinstance(revision, str) and len(revision) == 40 and
                    all(ch in "0123456789abcdef" for ch in revision), "Invalid source revision")
            require(isinstance(ident, str) and ident.strip() == ident and ident and ident not in seen,
                    "Missing or shared deployment ID")
            seen.add(ident)
            target = {"web":"gostop", "admin":"gostop-admin", "authority":AUTH, "invites":INVITES}[name]
            require(info["target"] == target + ("-dev" if env == "dev" else ""),
                    "Unexpected deployment target for " + name)
    for name in deployments["dev"]:
        require(deployments["dev"][name]["revision"] == deployments["live"][name]["revision"],
                "Hosted source revision differs for " + name)


def verify_observed(report):
    require(isinstance(report, dict) and set(report) == {"namespaces", "dev", "live", "deployments", "authority_secret_names"},
            "Supply sanitized dev and live Worker settings and namespace inventory")
    verify_namespaces(report["namespaces"])
    verify_deployments(report["deployments"])
    secrets = report["authority_secret_names"]
    require(isinstance(secrets, dict) and set(secrets) == {"dev", "live"},
            "Missing authority secret names")
    for env in ("dev", "live"):
        require(isinstance(secrets[env], list) and len(secrets[env]) == 3 and
                set(secrets[env]) == {"RESEND_API_KEY", "ADMIN_TOKEN", "RECOVERY_PUBLIC_SPKI"},
                "Missing or unexpected authority secret names in " + env)
    live = [tomllib.loads((ROOT / path).read_text()) for path in (AUTH_PATH, INVITE_PATH)]
    for target, pair in (("dev", build()), ("live", live)):
        expected = {key:runtime(config) for key, config in zip(("authority", "invites"), pair)}
        require(report[target] == expected, "Effective Worker configuration drift in " + target)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--build-dev", type=Path, help="New private output directory outside the repo")
    parser.add_argument("--observed", type=Path, help="Private post-provisioning settings and namespace report")
    args = parser.parse_args()
    if args.observed:
        require(ROOT not in args.observed.resolve().parents, "Keep provider evidence outside Git")
        verify_observed(json.loads(args.observed.read_text()))
    build(args.build_dev)
    print("Source parity passed. No deployment performed.")
    print("Supplied Worker and namespace evidence passed." if args.observed else "Deployed settings and namespace identity remain unverified.")
