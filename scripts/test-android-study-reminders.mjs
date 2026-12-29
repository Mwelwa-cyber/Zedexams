/**
 * Guard: My timetable's ringing study reminders in the Android app.
 *
 * TEXT-LEVEL checks, like test-android-opening-sound.mjs: no required CI job
 * compiles the Android project (see CLAUDE.md), so what can be pinned here is
 * the wiring and the promises the feature makes to learners and to Play:
 *   • the phone sets the reminders itself and sets them again after a restart;
 *   • it rings until tapped (FLAG_INSISTENT) on its own channel and sound, on
 *     the notification stream, so silent mode and Do Not Disturb still win;
 *   • on-the-minute alarms use SCHEDULE_EXACT_ALARM (the learner allows it),
 *     never USE_EXACT_ALARM or a full-screen intent, which Play keeps for
 *     alarm-clock and calling apps.
 *
 * Plain `node` assertion script (see CLAUDE.md "Two test suites").
 */

import { readFileSync, existsSync, statSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const read = (rel) => (existsSync(join(root, rel)) ? readFileSync(join(root, rel), 'utf8') : '')

let failures = 0
function check(cond, msg) {
  if (cond) {
    console.log(`✓ ${msg}`)
  } else {
    console.error(`✗ ${msg}`)
    failures += 1
  }
}

const JAVA = 'android/app/src/main/java/com/zedexams/android'
if (!existsSync(join(root, 'android/app/src/main/AndroidManifest.xml'))) {
  console.log('skipped — android/ project not present in this checkout.')
  process.exit(0)
}

const manifest = read('android/app/src/main/AndroidManifest.xml')
const main = read(`${JAVA}/MainActivity.java`)
const scheduler = read(`${JAVA}/StudyReminderScheduler.java`)
const receiver = read(`${JAVA}/StudyReminderReceiver.java`)
const restore = read(`${JAVA}/StudyReminderRestoreReceiver.java`)
const plugin = read(`${JAVA}/StudyRemindersPlugin.java`)
const focus = read(`${JAVA}/StudyReminderFocus.java`)
const bell = read(`${JAVA}/NotificationBell.java`)
const bridge = read('src/features/studyTimetable/lib/phoneRing.js')
const phone = read('src/services/notifications/phoneNotifications.js')

// Wiring
check(/registerPlugin\(StudyRemindersPlugin\.class\)/.test(main), 'MainActivity registers StudyRemindersPlugin')
check(/name = "ZedStudyReminders"/.test(plugin), 'the plugin is named ZedStudyReminders')
check(bridge.includes("'ZedStudyReminders'"), 'the web bridge looks the plugin up by that name')
check(/<receiver\s+android:name="\.StudyReminderReceiver"\s+android:exported="false"/.test(manifest),
  'the alarm receiver is declared and private to the app')
check(/android:name="\.StudyReminderRestoreReceiver"/.test(manifest), 'the restore receiver is declared')
for (const action of [
  'android.intent.action.BOOT_COMPLETED',
  'android.intent.action.MY_PACKAGE_REPLACED',
  'android.intent.action.TIME_SET',
  'android.app.action.SCHEDULE_EXACT_ALARM_PERMISSION_STATE_CHANGED',
]) {
  check(manifest.includes(`<action android:name="${action}" />`), `reminders are set again on ${action.split('.').pop()}`)
}
check(/StudyReminderScheduler\.restoreAll/.test(restore), 'the restore receiver sets the kept reminders again')
check(/scheduleNext\(app, index, entry\)/.test(receiver), 'a reminder that went off is set again for next week')
check(/entryAt\(app, index, key\)/.test(receiver), 'a stale alarm (the list changed) is checked against its key')

// Permissions
const requested = [...manifest.matchAll(/<uses-permission[\s\S]*?\/>/g)]
  .map((m) => (m[0].match(/android:name="([^"]+)"/) || [])[1])
check(requested.includes('android.permission.RECEIVE_BOOT_COMPLETED'), 'RECEIVE_BOOT_COMPLETED is declared')
check(requested.includes('android.permission.SCHEDULE_EXACT_ALARM'), 'SCHEDULE_EXACT_ALARM is declared (the learner allows it)')
check(!requested.includes('android.permission.USE_EXACT_ALARM'), 'USE_EXACT_ALARM is NOT declared (alarm-clock apps only)')
check(!requested.includes('android.permission.USE_FULL_SCREEN_INTENT'), 'USE_FULL_SCREEN_INTENT is NOT declared')
check(!/setFullScreenIntent/.test(scheduler), 'no full-screen alarm is shown')
// A launcher icon as the status-bar icon is a white blob everywhere and, being
// adaptive, makes the notification fail to post on Android 8.0.
check(/setSmallIcon\(R\.drawable\.ic_stat_study_reminder\)/.test(scheduler), 'the reminder uses its own status-bar icon, not the launcher icon')
check(/<vector/.test(read('android/app/src/main/res/drawable/ic_stat_study_reminder.xml')), 'the status-bar icon is a vector drawable')

// How it rings
check(/FLAG_INSISTENT/.test(scheduler), 'the reminder keeps ringing until tapped (FLAG_INSISTENT)')
check(/setTimeoutAfter\(RING_TIMEOUT_MS\)/.test(scheduler), 'a reminder left alone stops after RING_TIMEOUT_MS')
check(/!onScreen && \(Build\.VERSION\.SDK_INT >= Build\.VERSION_CODES\.O \|\| scheduleStop\(app, index\)\)\) \{\s+notification\.flags \|= Notification\.FLAG_INSISTENT/.test(scheduler)
  && /ACTION_STOP\.equals\(intent\.getAction\(\)\)/.test(receiver), 'on Android 7 an alarm stops it, or it does not keep ringing')
check(/boolean onScreen = StudyRemindersPlugin\.isOnScreen\(\)/.test(scheduler)
  && /handleOnResume\(\) \{[^}]*onScreen = true/.test(plugin) && /handleOnPause\(\) \{[^}]*onScreen = false/.test(plugin),
'it rings only once while ZedExams is on screen')
check(/addAction\(new Notification\.Action\.Builder\([\s\S]{0,160}"Stop", stopIntent\(app, index\)\)/.test(scheduler),
  'it has a Stop button that ends the ring without opening the app')
check(/IMPORTANCE_HIGH/.test(scheduler), 'its channel is high importance')
check(/USAGE_NOTIFICATION_EVENT/.test(bell) && !/USAGE_ALARM/.test(scheduler + bell),
  'it rings on the notification stream, not the alarm stream, so silent mode and Do Not Disturb still apply')
check(/NotificationBell\.replace\(app, nm, OLD_CHANNEL_ID, channel\)/.test(scheduler) && /R\.raw\.zx_bell/.test(bell), 'it rings with res/raw/zx_bell')
check(/canScheduleExactAlarms\(\)/.test(scheduler) && /setExactAndAllowWhileIdle/.test(scheduler)
  && /setAndAllowWhileIdle/.test(scheduler), 'exact when allowed, otherwise inexact')
check(/TimeZone\.getTimeZone\("Africa\/Lusaka"\)/.test(scheduler), 'times are Zambian time, like the website')
check(/PendingIntent\.FLAG_IMMUTABLE/.test(scheduler), 'PendingIntents are immutable')
check(/if \(!StudyReminderScheduler\.isSafeLink\(path\)\) return;/.test(plugin)
  && /if \(isSafeLink\(path\)\) open\.putExtra\(EXTRA_PATH, path\)/.test(scheduler), 'a tap only opens a checked in-app page')
const safeLink = new RegExp((scheduler.match(/SAFE_LINK =\s+Pattern\.compile\("(.+)"\)/) || [])[1]?.replaceAll('\\\\', '\\') || 'none')
for (const good of ['/subjects/mathematics', '/focus', '/study-topic?subject=mathematics&topic=ratio-and-proportion']) {
  check(safeLink.test(good), `a reminder may open ${good}`)
}
for (const bad of ['https://evil.example', '/x?next=https://evil.example', '/subjects/a b', 'javascript:alert(1)', '']) {
  check(!safeLink.test(bad), `a reminder may not open "${bad}"`)
}
check(/putExtra\(EXTRA_OWNER, owner\)/.test(scheduler) && /data\.put\("owner", owner\)/.test(plugin)
  && /setReminders\(\{ reminders: list, owner \}\)/.test(bridge), 'a reminder says whose it is (a shared phone)')

// The Focus room's alarm: one alarm, rung once, by the same receiver.
for (const method of ['setFocusAlarm', 'clearFocusAlarm', 'getStatus', 'requestNotifications', 'openNotificationSettings', 'openOnTimeSettings']) {
  check(plugin.includes(`public void ${method}(PluginCall call)`) && phone.includes(`.${method}(`), `${method} exists on both sides`)
}
check(/ACTION_FOCUS\.equals\(intent\.getAction\(\)\)/.test(receiver) && /if \(StudyRemindersPlugin\.isOnScreen\(\)\) return;/.test(focus),
  'the Focus room alarm goes through the receiver, and is silent while the page can sound its own cue')
check(focus !== '' && !/notification\.flags|\.flags \|=/.test(focus) && /setSmallIcon\(R\.drawable\.ic_stat_study_reminder\)/.test(focus),
  'it rings once, with the white status-bar icon')
check(!/call\.getDouble\(/.test(plugin), 'its time is read as a long (getDouble answers the default for a time in ms)')

// The channel server pushes arrive on.
check(/PUSH_CHANNEL_ID = "zx_push_v2"/.test(scheduler) && /ensurePushChannel\(getContext\(\)\)/.test(plugin)
  && /ensurePushChannel\(/.test(restore), 'the push channel exists from the first start, and after an update')

// One bell on all three channels. A phone keeps a channel's sound for good, so
// each has a new id, and the learner's own choices move over from the old one.
check([[scheduler, 'zx_study_ring'], [scheduler, 'zx_push'], [focus, 'zx_focus']]
  .every(([src, id]) => src.includes(`"${id}_v2"`) && src.includes(`"${id}_v1"`)), 'each channel has a new id and knows its old one')
check(/setImportance\(old\.getImportance\(\)\)/.test(bell) && /if \(!isOurs\(app, sound\)\) fresh\.setSound\(sound/.test(bell)
  && /if \(!old\.shouldVibrate\(\)\)/.test(bell) && /createNotificationChannel\(fresh\);\s+if \(old != null\) nm\.deleteNotificationChannel\(oldId\)/.test(bell),
'off, silent, own sound and no vibration are carried over before the old channel goes')
check(/getNotificationChannel\(OLD_CHANNEL_ID\) != null\) ensureChannel\(app\)/.test(scheduler)
  && /getNotificationChannel\(StudyReminderFocus\.OLD_CHANNEL_ID\) != null/.test(scheduler), 'an update moves all three, not only the next one to ring')
check(/"\/raw\/" \+ app\.getResources\(\)\.getResourceEntryName/.test(bell), 'the sound is named, because raw file numbers change between builds')

const sound = 'android/app/src/main/res/raw/zx_bell.ogg'
check(existsSync(join(root, sound)), 'the ring sound file exists in res/raw')
if (existsSync(join(root, sound))) {
  const size = statSync(join(root, sound)).size
  check(size > 1000 && size < 200 * 1024, `the ring sound stays small (${size} bytes)`)
  check(readFileSync(join(root, sound)).subarray(0, 4).toString('latin1') === 'OggS', 'the ring sound is an Ogg file')
}

if (failures > 0) {
  console.error(`\nandroid study reminders: ${failures} check(s) failed`)
  process.exit(1)
}
console.log('\nandroid study reminders: all checks passed')
