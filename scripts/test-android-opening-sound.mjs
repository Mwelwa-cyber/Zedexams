/**
 * Guard: the Android app's opening sound plays only the first time the app is
 * opened after installing, when the opening animation plays to its end, and stays
 * quiet when the phone shouldn't make noise. Every other start leaves as soon as
 * the page is ready (owner, 24 Dec 2026), and the sound (1.6 s) does not fit that.
 *
 * TEXT-LEVEL checks, like test-android-downloads.mjs: no required CI job
 * compiles the Android project (see CLAUDE.md), so what can be pinned here is
 * the wiring and the quiet-phone rules. Learners open the app in class; a sound
 * that ignores silent mode, or replays on every return to the app, is the
 * failure this exists to catch.
 *
 * Plain `node` assertion script (see CLAUDE.md "Two test suites").
 */

import { readFileSync, existsSync, statSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const read = (rel) => readFileSync(join(root, rel), 'utf8')

let failures = 0
function check(cond, msg) {
  if (cond) {
    console.log(`✓ ${msg}`)
  } else {
    console.error(`✗ ${msg}`)
    failures += 1
  }
}

const soundPath = 'android/app/src/main/res/raw/zx_opening_sound.ogg'
check(existsSync(join(root, soundPath)), 'the opening sound file exists in res/raw')
if (existsSync(join(root, soundPath))) {
  const size = statSync(join(root, soundPath)).size
  check(size > 1000 && size < 40 * 1024, `the opening sound stays small (${size} bytes, under 40 KB)`)
  const head = readFileSync(join(root, soundPath)).subarray(0, 4).toString('latin1')
  check(head === 'OggS', 'the opening sound is an Ogg file (stored uncompressed by aapt)')
}

const helperPath = 'android/app/src/main/java/com/zedexams/android/OpeningSound.java'
check(existsSync(join(root, helperPath)), 'OpeningSound.java exists')
const helper = existsSync(join(root, helperPath)) ? read(helperPath) : ''

check(helper.includes('R.raw.zx_opening_sound'), 'OpeningSound plays R.raw.zx_opening_sound')
check(
  /getRingerMode\(\)\s*!=\s*AudioManager\.RINGER_MODE_NORMAL/.test(helper),
  'silent and vibrate mode keep it quiet',
)
check(
  /getStreamVolume\(AudioManager\.STREAM_MUSIC\)\s*==\s*0/.test(helper),
  'zero media volume keeps it quiet',
)
check(helper.includes('isMusicActive()'), 'it stays quiet when another app is already playing audio')
check(
  helper.includes('INTERRUPTION_FILTER_PRIORITY') && helper.includes('INTERRUPTION_FILTER_NONE'),
  'Do Not Disturb keeps it quiet',
)
check(!/requestAudioFocus/.test(helper), 'it never requests audio focus (cannot pause other apps)')
check(/USAGE_MEDIA/.test(helper), 'it plays on the media stream, so the media volume controls it')
check(/new Thread\(/.test(helper), 'MediaPlayer is prepared off the main thread, so launch is not delayed')
check(/catch \(Throwable/.test(helper), 'every failure is swallowed — a sound must never stop the app opening')

const activity = read('android/app/src/main/java/com/zedexams/android/MainActivity.java')
check(
  /boolean fullOpening = [^;]*savedInstanceState == null[^;]*;/.test(activity) &&
    /if \(fullOpening\) \{\s*OpeningSound\.play\(this\);\s*\}/.test(activity),
  'MainActivity plays it only on the first open after installing, on a fresh start (savedInstanceState == null)',
)
check(
  (activity.match(/OpeningSound\.play/g) || []).length === 1,
  'OpeningSound.play is called from exactly one place',
)
check(
  !/onResume|onStart|onRestart/.test(activity.slice(activity.indexOf('OpeningSound.play') - 400, activity.indexOf('OpeningSound.play'))),
  'the call is not inside a resume/start callback',
)
check(
  activity.indexOf('OpeningSound.play') > activity.indexOf('SplashScreen.installSplashScreen(this)') &&
    activity.indexOf('OpeningSound.play') < activity.indexOf('super.onCreate(savedInstanceState)'),
  'it starts with the launch logo, before the WebView bridge spins up',
)

if (failures > 0) {
  console.error(`\n${failures} check(s) failed`)
  process.exit(1)
}
console.log('\nandroid opening sound: all checks passed')
