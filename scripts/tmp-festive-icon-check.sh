P=com.zedexams.android
A=android/app/build/outputs/apk/debug/app-debug.apk
state() { echo "[$1] $(adb shell "date '+%F_%T'" | tr -d '\r') icon=$(adb shell cmd package query-activities --brief -a android.intent.action.MAIN -c android.intent.category.LAUNCHER $P | grep "$P/" | sed "s#.*/##" | tr -d ' \r' | tr '\n' ' ') pid=$(adb shell pidof $P) recents=$(adb shell dumpsys activity recents | grep -c "Recent #.*$P")"; }
open() { adb shell monkey -p $P -c android.intent.category.LAUNCHER 1 > /dev/null 2>&1; sleep 9; }
home() { adb shell input keyevent HOME; sleep 6; }
swipe() { adb shell input keyevent APP_SWITCH; sleep 3; adb shell input swipe 540 1100 540 100 180; sleep 4; adb shell input keyevent HOME; sleep 1; }
at() { adb shell date $1 >/dev/null; sleep ${2:-8}; }
fresh() { adb uninstall $P >/dev/null 2>&1; adb shell settings put global auto_time 0; at 122912002026.00 1; adb install -g $A | tail -1; }
echo "API $1"; 
echo "== A: open, Home; a quick return must find the app as it was; then six minutes"; fresh; open; state open; home; state home; open; state "back"; home; at 122912092026.00 20; state "+9 min"
echo "   opened under the new icon, then the everyday one is due"; open; state open; at 010612002027.00; state "6 Jan, on screen"; home; state "left"; open; state "opened again (same pid?)"
echo "== B: swiped closed"; fresh; open; swipe; state swiped; at 122912092026.00 20; state "+9 min"
echo "== C: a phone that stops all: open, stopped, later open and left"; fresh; open; home; adb shell am force-stop $P; at 122915002026.00; state "stopped, +3 h"; open; state open; home; state left; adb shell am force-stop $P; at 011012002027.00; state "10 Jan"; open; home; state "left"
echo "== D: in use at midnight"; fresh; at 121012002026.00 2; open; home; state "10 Dec"; open; at 121512002026.00; state "15 Dec, on screen"; sleep 3; state "still"
adb logcat -d | grep -E "ZedFestiveIcon|FATAL" | tail -5
