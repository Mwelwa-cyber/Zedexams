#!/bin/bash
name=$1; pkg=com.zedexams.android
adb shell wm size $2; adb shell wm density $3
sleep 25
adb install -r android/app/build/outputs/apk/debug/app-debug.apk
adb shell settings put system accelerometer_rotation 0
adb shell pm grant $pkg android.permission.POST_NOTIFICATIONS 2>/dev/null
adb shell getprop ro.product.cpu.abi; adb shell wm size; adb shell dumpsys package com.google.android.webview | grep versionName | head -1
comp=$(adb shell cmd package resolve-activity --brief $pkg | tail -1); echo "component $comp"
for n in 1 2 3 4; do
  adb shell am force-stop $pkg; sleep 5; adb logcat -c
  adb shell screenrecord --bit-rate 12000000 --time-limit 14 /sdcard/v$n.mp4 & rec=$!
  sleep 1.5
  echo "== start $n"; adb shell 'date +%s%3N'; adb shell am start -W -n $comp -a android.intent.action.MAIN -c android.intent.category.LAUNCHER | grep -E 'Total|Wait'
  wait $rec; sleep 1; adb pull /sdcard/v$n.mp4 v$n.mp4 > /dev/null
  adb logcat -d -v epoch | grep -E 'ZXT|START u0.*zedexams|Displayed com.zedexams' | sed 's/.*\(ZXT.*\)/\1/' | cut -c1-220
  if true; then
    ffmpeg -v error -y -i v$n.mp4 -vf "trim=start=1,setpts=PTS-STARTPTS,fps=8,scale='if(gt(iw,ih),200,110)':-2,tile=16x7" -frames:v 1 -q:v 6 s$n.jpg
    echo "BEGIN sheet-$name-$n.jpg"; base64 -w 2000 s$n.jpg; echo "END sheet-$name-$n.jpg"
  fi
  if [ $n = 4 ]; then
    ffmpeg -v error -y -i v$n.mp4 -vf "fps=30,scale='if(gt(iw,ih),720,400)':-2" -an -c:v libx264 -pix_fmt yuv420p -crf 30 -preset slow m$n.mp4
    echo "BEGIN video-$name-$n.mp4"; base64 -w 2000 m$n.mp4; echo "END video-$name-$n.mp4"
  fi
done
adb logcat -d | grep -E 'AndroidRuntime|FATAL' | head
