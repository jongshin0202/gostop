#!/usr/bin/env bash
set -euo pipefail
export PATH="$ANDROID_HOME/cmdline-tools/latest/bin:$ANDROID_HOME/platform-tools:$ANDROID_HOME/emulator:$PATH"
image="system-images;android-35;google_apis;x86_64"
sudo setfacl -m u:"$(id -un)":rw /dev/kvm
sdkmanager "$image" >/dev/null
echo no | avdmanager create avd -n test -k "$image" --force
emulator -avd test -no-window -no-audio -no-boot-anim -no-snapshot -gpu swiftshader_indirect > /tmp/android-log 2>&1 &
trap 'adb emu kill || true' EXIT
timeout 150 adb wait-for-device
for i in {1..100}; do
  if [[ "$(adb shell getprop sys.boot_completed | tr -d '\r')" == 1 ]]; then break; fi
  sleep 2
done
adb shell input keyevent 82
adb install android/out/GoStopLive-1.0.apk
adb shell svc wifi disable
adb shell svc data disable
adb shell am start -W -n com.gostoplive.game/.GameActivity
sleep 7
python3 android/smoke.py
adb shell input keyevent KEYCODE_HOME
adb shell am start -W -n com.gostoplive.game/.GameActivity
adb shell settings put system accelerometer_rotation 0
adb shell settings put system user_rotation 1
sleep 3
adb shell pidof com.gostoplive.game
test -z "$(adb logcat -b crash -d |grep 'Process: com.gostoplive.game' || true)"
