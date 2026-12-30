#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
sdk="${ANDROID_HOME:-$ANDROID_SDK_ROOT}"
bt=$(find "$sdk/build-tools" -mindepth 1 -maxdepth 1 -type d |sort -V |tail -1)
platform="$sdk/platforms/android-36/android.jar"
test -s "$platform"
mkdir -p out/classes out/assets/game
python3 fetch.py
python3 prepare_menu.py
"$bt/aapt2" compile --dir res -o out/resources.zip
"$bt/aapt2" link -o out/base.apk --manifest AndroidManifest.xml -I "$platform" -A out/assets out/resources.zip
javac --release 11 -classpath "$platform" -d out/classes GameActivity.java
"$bt/d8" --lib "$platform" --min-api 26 --output out out/classes/com/shinbros/gostoplive/*.class
(cd out; zip -q base.apk classes.dex)
"$bt/zipalign" -f -p 4 out/base.apk out/aligned.apk
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
export SIGN_PASS=$(openssl rand -hex 30)
keytool -genkeypair -keystore "$tmp/test.p12" -alias apk -storepass:env SIGN_PASS -keyalg RSA -keysize 3072 -validity 7300 -dname "CN=GoStop Live Android Test"
apk=out/GoStopLive-1.2.apk
"$bt/apksigner" sign --ks "$tmp/test.p12" --ks-pass env:SIGN_PASS --out "$apk" out/aligned.apk
"$bt/apksigner" verify --verbose --print-certs "$apk"
"$bt/zipalign" -c -v 4 "$apk" | tail -1
"$bt/aapt2" dump badging "$apk" |grep -E "package:|launchable-activity:|sdkVersion|targetSdkVersion|uses-permission"
sha256sum "$apk"
