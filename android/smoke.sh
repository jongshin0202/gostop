#!/usr/bin/env bash
set -euo pipefail
export PATH="$ANDROID_HOME/cmdline-tools/latest/bin:$ANDROID_HOME/platform-tools:$ANDROID_HOME/emulator:$PATH"
image="system-images;android-36;google_apis;x86_64"
sudo setfacl -m u:"$(id -un)":rw /dev/kvm
export ANDROID_AVD_HOME="$HOME/.android/avd"
mkdir -p "$ANDROID_AVD_HOME"
sudo apt-get update -qq
sudo apt-get install -y -qq libpulse0 libxkbcommon-x11-0 libxcb-cursor0 libgl1 libnss3 libxcomposite1 libxi6 libxcursor1 libxtst6 libxrandr2 libasound2t64
df -h /; ls -l /dev/kvm
sdkmanager "emulator" "platform-tools" "$image" >/dev/null
"$ANDROID_HOME/emulator/emulator" -version
"$ANDROID_HOME/emulator/emulator" -accel-check
echo no | avdmanager create avd -d pixel_6 -n test -k "$image" --force
"$ANDROID_HOME/emulator/emulator" -avd test -memory 2048 -cores 2 -no-metrics -camera-back none -camera-front none -no-window -no-audio -no-boot-anim -no-snapshot -gpu swiftshader_indirect &
runner=$!
trap 'adb emu kill || true' EXIT
sleep 6
kill -0 "$runner"
timeout 120 adb wait-for-device
for i in {1..100}; do
  if [[ "$(adb shell getprop sys.boot_completed | tr -d '\r')" == 1 ]]; then break; fi
  sleep 2
done
adb shell input keyevent 82
adb shell settings put secure immersive_mode_confirmations confirmed
adb shell settings put global window_animation_scale 0
adb shell settings put global transition_animation_scale 0
adb shell settings put global animator_duration_scale 0
adb install android/out/GoStopLive-1.1.apk
adb shell svc wifi disable
adb shell svc data disable
adb shell am start -W -n com.shinbros.gostoplive/.GameActivity
sleep 7
adb shell dumpsys window |grep -E "mCurrentFocus|mFocusedApp" || true
python3 android/smoke.py || { adb exec-out screencap -p > /tmp/phone.png; adb logcat -d -s AndroidRuntime:E chromium:E | tail -20; exit 1; }
adb exec-out screencap -p > /tmp/phone.png
adb shell input keyevent KEYCODE_HOME
adb shell am start -W -n com.shinbros.gostoplive/.GameActivity
adb shell settings put system accelerometer_rotation 0
adb shell settings put system user_rotation 1
sleep 3
adb shell pidof com.shinbros.gostoplive
test -z "$(adb logcat -b crash -d |grep 'Process: com.shinbros.gostoplive' || true)"
