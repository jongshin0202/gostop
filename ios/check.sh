#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
xcodebuild -version
xcrun simctl list devices available | head -45 || true
id=$(xcrun simctl list devices available -j | python3 -c 'import sys,json; ds=[d for k,v in json.load(sys.stdin)["devices"].items() if "iOS-" in k for d in v if d["name"].startswith("iPhone")]; print(next((d for d in ds if d["name"]=="iPhone 16 Pro"),ds[0])["udid"])')
xcrun simctl boot "$id" || true
args=(-project GoStopLive.xcodeproj -scheme GoStopLive -derivedDataPath "$RUNNER_TEMP/out" CODE_SIGNING_ALLOWED=NO)
xcodebuild "${args[@]}" -configuration Release -destination 'generic/platform=iOS' -quiet build
xcodebuild "${args[@]}" -configuration Debug -destination "platform=iOS Simulator,id=$id" -quiet build
app="$RUNNER_TEMP/out/Build/Products/Debug-iphonesimulator/GoStopLive.app"
cp Smoke.js "$app/"
xcrun simctl bootstatus "$id" -b
xcrun simctl install "$id" "$app"
xcrun simctl launch "$id" com.gostoplive.game -GoStopSmoke
dir=$(xcrun simctl get_app_container "$id" com.gostoplive.game data)
sleep 5
xcrun simctl io "$id" screenshot menu.png
for i in {1..70}; do if [ -s "$dir/tmp/smoke.txt" ]; then break; fi; sleep 1; done
xcrun simctl io "$id" screenshot game.png
cat "$dir/tmp/smoke.txt"
grep -q '^PASS https://gostoplive.com' "$dir/tmp/smoke.txt"
