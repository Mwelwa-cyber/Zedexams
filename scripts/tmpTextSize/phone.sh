#!/bin/bash
# Temporary: an Android 14 phone on the runner, the app built from this branch, with app zoom on and then off.
set -x
export PATH=$ANDROID_HOME/emulator:$ANDROID_HOME/platform-tools:$ANDROID_HOME/cmdline-tools/latest/bin:$PATH
IMG="system-images;android-34;google_apis;x86_64"
sdkmanager --install emulator platform-tools "$IMG" < /dev/null | tail -3 || exit 1
echo no | avdmanager create avd -n phone -k "$IMG" -d pixel_5 | tail -2
emulator -avd phone -no-window -no-audio -no-boot-anim -gpu swiftshader_indirect -no-snapshot -memory 3072 > /tmp/emu.txt 2>&1 &
timeout 240 adb wait-for-device; timeout 240 adb shell 'while [ "$(getprop sys.boot_completed)" != 1 ]; do sleep 2; done'
adb root; sleep 4; adb wait-for-device; adb push scripts/tmpTextSize/pinch.sh /data/local/tmp/pinch.sh
for z in on off; do
  adb install -r -g /tmp/app-$z.apk | tail -1
  timeout 280 node scripts/tmpTextSize/phone.mjs $z
done
adb emu kill
