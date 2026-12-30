#!/usr/bin/env bash
# Assemble an unsigned bundle for private signing. Test credentials never leave the runner.
set -euo pipefail
cd "$(dirname "$0")"
sdk="${ANDROID_HOME:-$ANDROID_SDK_ROOT}"
bt=$(find "$sdk/build-tools" -mindepth 1 -maxdepth 1 -type d | sort -V | tail -1)
platform="$sdk/platforms/android-36/android.jar"
if ! test -s "$platform"; then "$sdk/cmdline-tools/latest/bin/sdkmanager" 'platforms;android-36' >/dev/null; fi
test -s "$platform"
mkdir -p out/classes out/assets/game out/base/dex out/base/manifest
python3 fetch.py
python3 prepare_menu.py
! grep -q 'learnCenterBtn' out/assets/game/learn-center-launcher.js
grep -q 'learn-center.html' out/assets/game/learn-center-launcher.js
cp AndroidManifest.xml out/AndroidManifest.xml
cp "$bt/lib/apksigner.jar" out/apksigner.jar
grep -q 'targetSdkVersion="36"' out/AndroidManifest.xml
grep -q 'versionCode="5"' out/AndroidManifest.xml
"$bt/aapt2" compile --dir res -o out/resources.zip
"$bt/aapt2" link --proto-format -o out/proto.apk --manifest out/AndroidManifest.xml -I "$platform" -A out/assets out/resources.zip
javac --release 11 -classpath "$platform" -d out/classes GameActivity.java
"$bt/d8" --lib "$platform" --min-api 26 --output out/base/dex out/classes/com/shinbros/gostoplive/*.class
(cd out/base; unzip -q ../proto.apk; mv AndroidManifest.xml manifest/; zip -q -r ../module.zip manifest dex assets res resources.pb)
curl -fsSL --retry 3 https://github.com/google/bundletool/releases/download/1.18.3/bundletool-all-1.18.3.jar -o out/bundletool.jar
echo "a099cfa1543f55593bc2ed16a70a7c67fe54b1747bb7301f37fdfd6d91028e29  out/bundletool.jar" | sha256sum -c -
bundle() { java -jar out/bundletool.jar "$@"; }
aab=out/GoStopLive-1.2.aab
bundle build-bundle --modules=out/module.zip --output="$aab"
bundle validate --bundle="$aab"
bundle dump manifest --bundle="$aab" | grep -E 'manifest |uses-sdk |uses-permission '
bundle dump manifest --bundle="$aab" | grep -F 'package="com.shinbros.gostoplive"'
sha256sum "$aab"
bundle build-apks --bundle="$aab" --output=out/qa.apks --mode=universal
unzip -p out/qa.apks universal.apk >out/universal-unsigned.apk
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
export QA_PASS=$(openssl rand -hex 30)
keytool -genkeypair -keystore "$tmp/qa.p12" -alias smoke -storepass:env QA_PASS -keyalg RSA -keysize 3072 -validity 60 -dname "CN=GoStop Emulator Only"
"$bt/apksigner" sign --ks "$tmp/qa.p12" --ks-pass env:QA_PASS --out out/GoStopLive-1.2.apk out/universal-unsigned.apk
"$bt/apksigner" verify --verbose out/GoStopLive-1.2.apk
"$bt/aapt2" dump badging out/GoStopLive-1.2.apk | grep -E 'package:|targetSdkVersion|launchable-activity:'

sha256sum out/{apksigner.jar,universal-unsigned.apk}
