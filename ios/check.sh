#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
args=(-project GoStopLive.xcodeproj -scheme GoStopLive -derivedDataPath "$RUNNER_TEMP/out" CODE_SIGNING_ALLOWED=NO)
if [ "$1" = release ]; then
xcodebuild -version
xcodebuild "${args[@]}" -configuration Release -destination 'generic/platform=iOS' -quiet build
exit 0
fi
if [ "$1" = simulator ]; then
xcrun simctl list devices available | head -45 || true
id=$(xcrun simctl list devices available -j | python3 -c 'import sys,json; ds=[d for k,v in json.load(sys.stdin)["devices"].items() if "iOS-26" in k for d in v if d["name"].startswith("iPhone")]; print(next((d for d in ds if d["name"]=="iPhone 17 Pro"),ds[0])["udid"])')
xcrun simctl boot "$id" || true
echo "id=$id" >> "$GITHUB_ENV"
xcodebuild "${args[@]}" -configuration Debug -destination "platform=iOS Simulator,id=$id" -quiet build
exit 0
fi
app="$RUNNER_TEMP/out/Build/Products/Debug-iphonesimulator/GoStopLive.app"
cp Smoke.js "$app/"
xcrun simctl bootstatus "$id" -b
xcrun simctl install "$id" "$app"
xcrun simctl launch "$id" com.gostoplive.game -GoStopSmoke
dir=$(xcrun simctl get_app_container "$id" com.gostoplive.game data)
for i in {1..40}; do if [ -s "$dir/tmp/menu.txt" ]; then break; fi; sleep 1; done
sleep 1
xcrun simctl io "$id" screenshot menu.png
for i in {1..70}; do if [ -s "$dir/tmp/smoke.txt" ]; then break; fi; sleep 1; done
xcrun simctl io "$id" screenshot game.png
cat "$dir/tmp/smoke.txt"
grep -q '^PASS https://gostoplive.com' "$dir/tmp/smoke.txt"
