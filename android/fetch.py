import hashlib, json, pathlib, urllib.request, concurrent.futures, time
files=json.load(open("game-sha256.json"))
assert len(files)==52
def fetch(name):
    for attempt in range(3):
        try:
            with urllib.request.urlopen("https://gostoplive.com/"+name,timeout=25) as r:
                data=r.read()
            assert hashlib.sha256(data).hexdigest()==files[name], "V1 digest mismatch for "+name
            path=pathlib.Path("out/assets/game")/name
            path.parent.mkdir(exist_ok=True,parents=True)
            path.write_bytes(data)
            return
        except Exception:
            if attempt==2: raise
            time.sleep(1+attempt)
with concurrent.futures.ThreadPoolExecutor(6) as pool:
    list(pool.map(fetch,files))
print("Verified all 52 production files")
