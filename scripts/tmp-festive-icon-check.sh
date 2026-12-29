P=com.zedexams.android
A=android/app/build/outputs/apk/debug/app-debug.apk
state() { echo "[$1] $(adb shell date '+%F %T') launcher=$(adb shell cmd package query-activities --brief -a android.intent.action.MAIN -c android.intent.category.LAUNCHER $P | grep "$P/" | tr -d ' \r' | tr '\n' ' ') pid=$(adb shell pidof $P) alarm=$(adb shell dumpsys alarm | grep -c FESTIVE_ICON)"; }
tasks() { adb shell dumpsys activity activities | grep -E "Hist .*$P" | head -3; }
open() { adb shell monkey -p $P -c android.intent.category.LAUNCHER 1 > /dev/null 2>&1; sleep 9; }
swipe() { adb shell input keyevent APP_SWITCH; sleep 3; adb shell input swipe 540 1100 540 100 180; sleep 4; adb shell input keyevent HOME; sleep 1; }
fresh() { adb uninstall $P >/dev/null 2>&1; adb shell settings put global auto_time 1; adb shell "date $(date -u +%m%d%H%M%Y.%S)" >/dev/null; adb install -g $A | tail -1; adb logcat -c; }
log() { adb logcat -d -v time | grep -iE "ZedFestiveIcon|App (started|stopped|destroyed)|Killing .*zedexams|remove task|AndroidRuntime|Force (finishing|removing).*zedexams|PACKAGE_CHANGED.*zedexams" | cut -c1-190 | tail -${1:-14}; }
echo "API $1 zone=$(adb shell getprop persist.sys.timezone)"
echo "== A: open, swipe closed"; fresh; state installed; open; state open; tasks; swipe; state swiped; tasks; sleep 15; state "15s later"; log
echo "== B: open, Home, then the date is changed"; fresh; open; adb shell input keyevent HOME; sleep 5; state home
adb shell settings put global auto_time 0; adb shell date 102412002027.00 >/dev/null; adb shell am broadcast -a android.intent.action.TIME_SET >/dev/null 2>&1; sleep 15; state "24 Oct 2027"; log
echo "== C: open, swipe, then the date is changed"; fresh; open; swipe; sleep 5; state swiped
adb shell settings put global auto_time 0; adb shell date 102412002027.00 >/dev/null; adb shell am broadcast -a android.intent.action.TIME_SET >/dev/null 2>&1; sleep 15; state "24 Oct"; adb shell date 102612002027.00 >/dev/null; adb shell am broadcast -a android.intent.action.TIME_SET >/dev/null 2>&1; sleep 15; state "26 Oct"; open; state "opened again"; tasks; log
echo "== D: open, killed as some makes do on a swipe (force-stop)"; fresh; open; adb shell input keyevent HOME; sleep 2; adb shell am force-stop $P; sleep 5; state stopped
