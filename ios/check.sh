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
xcodebuild "${args[@]}" -configuration Debug CODE_SIGNING_ALLOWED=YES ENABLE_DEBUG_DYLIB=NO -destination "platform=iOS Simulator,id=$id" -quiet build
exit 0
fi
app="$RUNNER_TEMP/out/Build/Products/Debug-iphonesimulator/GoStopLive.app"
cp Smoke.js "$app/"
codesign --force --sign - --timestamp=none "$app"
ls -la "$app"
plutil -p "$app/Info.plist"
xcrun simctl bootstatus "$id" -b
xcrun simctl install "$id" "$app"
xcrun simctl launch --console "$id" com.gostoplive.game -GoStopSmoke YES > "$RUNNER_TEMP/console.txt" 2>&1 &
pid=$!
diagnose() {
tail -c 2200 "$RUNNER_TEMP/console.txt" || true
if [ ! -s "$dir/tmp/smoke.txt" ]; then
  find "$HOME/Library/Logs/DiagnosticReports" -name 'GoStopLive*.ips' -exec head -c 4500 {} \; || true
  xcrun simctl spawn "$id" log show --last 3m --style compact --predicate 'process == "GoStopLive" AND (messageType == error OR messageType == fault)' | tail -20 || true
fi
}
trap diagnose EXIT
dir=$(xcrun simctl get_app_container "$id" com.gostoplive.game data)
for i in {1..40}; do if ! kill -0 "$pid" 2>/dev/null; then sleep 3;break;fi; if [ -s "$dir/tmp/menu.txt" ]; then break; fi; sleep 1; done
sleep 1
xcrun simctl io "$id" screenshot menu.png
for i in {1..70}; do if ! kill -0 "$pid" 2>/dev/null; then sleep 3;break;fi; if [ -s "$dir/tmp/smoke.txt" ]; then break; fi; sleep 1; done
xcrun simctl io "$id" screenshot game.png
cat "$dir/tmp/smoke.txt"
grep -q '^PASS https://gostoplive.com' "$dir/tmp/smoke.txt"
