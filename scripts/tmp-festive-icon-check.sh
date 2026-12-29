P=com.zedexams.android
A=android/app/build/outputs/apk/debug/app-debug.apk
state() { echo "[$1] $(adb shell "date '+%F_%T'" | tr -d '\r') icon=$(adb shell cmd package query-activities --brief -a android.intent.action.MAIN -c android.intent.category.LAUNCHER $P | grep "$P/" | sed "s#.*/##" | tr -d ' \r' | tr '\n' ' ') pid=$(adb shell pidof $P) recents=$(adb shell dumpsys activity recents | grep -c "Recent #.*$P")"; }
open() { adb shell monkey -p $P -c android.intent.category.LAUNCHER 1 > /dev/null 2>&1; sleep 9; }
home() { adb shell input keyevent HOME; sleep 6; }
swipe() { adb shell input keyevent APP_SWITCH; sleep 3; adb shell input swipe 540 1100 540 100 180; sleep 4; adb shell input keyevent HOME; sleep 1; }
at() { adb shell date $1 >/dev/null; sleep ${2:-8}; }
fresh() { adb uninstall $P >/dev/null 2>&1; adb shell settings put global auto_time 0; at 122912002026.00 1; adb install -g $A | tail -1; }
echo "API $1"; 
echo "== real wait"; fresh; open; home; state home; sleep 240; state "4 min"; sleep 330; state "9.5 min"
open; state "opened under New Year"; at 010612002027.00; state "6 Jan, on screen"; home; state left; open; state "opened again"; home; at 122812002027.00 5; state "28 Dec 2027"
