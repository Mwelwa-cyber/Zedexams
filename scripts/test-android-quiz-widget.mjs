/**
 * Android "Question of the day" widget: when Home hands it a key, and the
 * native wiring.
 *
 * 1. quizWidgetNeedsKey / quizWidgetOwnerTag — behaviour checks on the pure
 *    module (src/features/learnerHome/lib/quizWidgetKeyCore.js).
 * 2. The Java widget, its plugin, receivers, layouts and the JS callers must
 *    agree with each other and with the callable it posts to. No required CI
 *    job compiles the Android project, so a mismatch would be silent on the
 *    web and on the device alike: text checks, as in
 *    test-android-study-widget.mjs.
 *
 * Plain `node` assertion script (see CLAUDE.md "Two test suites").
 */

import assert from 'node:assert/strict'
import { readFileSync, existsSync } from 'node:fs'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import {
  quizWidgetNeedsKey, quizWidgetOwnerTag, QUIZ_WIDGET_REISSUE_DAYS,
} from '../src/features/learnerHome/lib/quizWidgetKeyCore.js'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const read = (rel) => readFileSync(join(root, rel), 'utf8')
const JAVA = 'android/app/src/main/java/com/zedexams/android/'
const RES = 'android/app/src/main/res/'
const require = createRequire(import.meta.url)

let passed = 0
async function test(name, fn) {
  await fn()
  passed += 1
  console.log(`✓ ${name}`)
}

console.log('android question of the day widget')

const OWNER = 'a1b2c3d4e5f60718'

await test('a key is asked for only once the widget is placed, and only when needed', () => {
  assert.equal(quizWidgetNeedsKey(null, OWNER), false, 'no widget plugin (web, older APK)')
  assert.equal(quizWidgetNeedsKey({ placed: false, hasKey: false }, OWNER), false, 'no widget on the home screen')
  assert.equal(quizWidgetNeedsKey({ placed: true, hasKey: false }, OWNER), true)
  assert.equal(quizWidgetNeedsKey({ placed: true, hasKey: true, owner: OWNER, keyAgeDays: 3 }, OWNER), false)
  assert.equal(quizWidgetNeedsKey({ placed: true, hasKey: true, owner: 'someone-else', keyAgeDays: 3 }, OWNER), true,
    'a shared phone: the last learner\u2019s key is replaced')
  assert.equal(quizWidgetNeedsKey({ placed: true, hasKey: true, owner: OWNER, keyAgeDays: QUIZ_WIDGET_REISSUE_DAYS }, OWNER), true,
    'a month-old key is replaced before it expires')
  assert.equal(quizWidgetNeedsKey({ placed: true, hasKey: true, owner: OWNER, keyAgeDays: -1 }, OWNER), true)
  assert.equal(quizWidgetNeedsKey({ placed: true, hasKey: false }, ''), false, 'no learner, no key')
})

await test('the owner tag is a short hash, never the uid', async () => {
  const tag = await quizWidgetOwnerTag('uid-123')
  assert.match(tag, /^[0-9a-f]{16}$/)
  assert.notEqual(tag, 'uid-123')
  assert.equal(tag, await quizWidgetOwnerTag('uid-123'))
  assert.notEqual(tag, await quizWidgetOwnerTag('uid-124'))
  assert.equal(await quizWidgetOwnerTag(''), '')
})

await test('the plugin name and its methods match between Java and JS', () => {
  const java = read(`${JAVA}QuizWidgetPlugin.java`)
  const bridge = read('src/utils/quizWidgetBridge.js')
  assert.match(java, /@CapacitorPlugin\(name = "ZedQuizWidget"\)/)
  assert.match(bridge, /QUIZ_WIDGET_PLUGIN = 'ZedQuizWidget'/)
  for (const method of ['status', 'setKey', 'clear', 'refresh']) {
    assert.match(java, new RegExp(`@PluginMethod\\s+public void ${method}\\(`), `Java ${method}`)
    assert.match(bridge, new RegExp(`p\\.${method}\\(`), `JS ${method}`)
  }
  assert.match(read(`${JAVA}MainActivity.java`), /registerPlugin\(QuizWidgetPlugin\.class\);/)
})

await test('both widgets are declared, private, and point at real layouts', () => {
  const manifest = read('android/app/src/main/AndroidManifest.xml')
  for (const kind of ['Large', 'Small']) {
    const block = manifest.slice(manifest.indexOf(`android:name=".QuizWidget${kind}Provider"`))
    assert.ok(block.length < manifest.length, `${kind} receiver declared`)
    const own = block.slice(0, block.indexOf('</receiver>'))
    assert.match(own, /android:exported="false"/, `${kind} is not exported`)
    assert.match(own, new RegExp(`@xml/zed_quiz_${kind.toLowerCase()}_info`))
    assert.ok(existsSync(join(root, `${JAVA}QuizWidget${kind}Provider.java`)))
    const info = read(`${RES}xml/zed_quiz_${kind.toLowerCase()}_info.xml`)
    assert.match(info, new RegExp(`@layout/zed_quiz_${kind.toLowerCase()}`))
  }
})

await test('every view, drawable, colour and string the Java names exists', () => {
  const java = read(`${JAVA}QuizWidgets.java`) + read(`${JAVA}QuizWidgetProvider.java`)
  const layouts = read(`${RES}layout/zed_quiz_large.xml`) + read(`${RES}layout/zed_quiz_small.xml`)
  const ids = [...new Set([...java.matchAll(/R\.id\.(\w+)/g)].map((m) => m[1]))]
  assert.ok(ids.length >= 20, `found ${ids.length} view ids`)
  for (const id of ids) assert.ok(layouts.includes(`@+id/${id}"`), `layout has ${id}`)
  for (const [, name] of java.matchAll(/R\.drawable\.(\w+)/g)) {
    assert.ok(existsSync(join(root, `${RES}drawable/${name}.xml`)), `drawable ${name}`)
  }
  const colors = read(`${RES}values/colors.xml`)
  const night = read(`${RES}values-night/colors.xml`)
  for (const [, name] of java.matchAll(/R\.color\.(\w+)/g)) {
    assert.ok(colors.includes(`name="${name}"`), `colour ${name}`)
    assert.ok(night.includes(`name="${name}"`), `dark colour ${name}`)
  }
  const strings = read(`${RES}values/strings.xml`)
  for (const name of ['zed_quiz_large_label', 'zed_quiz_large_desc', 'zed_quiz_small_label', 'zed_quiz_small_desc']) {
    assert.ok(strings.includes(`name="${name}"`), `string ${name}`)
  }
})

await test('every tap the widget sends itself is one the receiver handles', () => {
  const widgets = read(`${JAVA}QuizWidgets.java`)
  const provider = read(`${JAVA}QuizWidgetProvider.java`)
  for (const action of ['ACTION_ANSWER', 'ACTION_SHOW', 'ACTION_NEXT', 'ACTION_RETRY']) {
    assert.match(widgets, new RegExp(`static final String ${action} = "com\\.zedexams\\.android\\.`), action)
    assert.match(provider, new RegExp(`QuizWidgets\\.${action}\\.equals\\(action\\)`), `${action} handled`)
  }
  // Taps that leave the widget reuse the study widgets' plain-path opener.
  assert.match(read(`${JAVA}StudyWidgets.java`), /\n {4}static PendingIntent open\(Context context, String route, int requestCode\)/)
  for (const [, route] of widgets.matchAll(/route = "([^"]+)"/g)) {
    assert.match(route, /^\/[A-Za-z0-9/_-]+$/, `${route} is a plain in-app path`)
  }
})

await test('the widget posts to the real callable, and its key shape matches the server', () => {
  const widgets = read(`${JAVA}QuizWidgets.java`)
  const project = JSON.parse(read('.firebaserc')).projects.default
  const endpoint = widgets.match(/ENDPOINT = "([^"]+)"/)[1]
  assert.equal(endpoint, `https://us-central1-${project}.cloudfunctions.net/quizWidget`)
  assert.match(read('functions/index.js'), /exports\.quizWidget = onCall\(\s*\{region: "us-central1"/)
  const core = require(join(root, 'functions/dailyQuiz/quizWidgetCore.js'))
  const pattern = new RegExp(widgets.match(/KEY = Pattern\.compile\("([^"]+)"\)/)[1])
  for (let i = 0; i < 20; i += 1) assert.ok(pattern.test(core.newKey()), 'a server key passes the widget check')
  assert.ok(!pattern.test('not-a-key'))
})

await test('signing out wipes the key, and an answer in the app updates the widget', () => {
  const link = read('src/app/StudyWidgetLink.jsx')
  const signedOut = link.slice(link.indexOf('if (signedOut && isNativePlatform())'))
  assert.match(signedOut.slice(0, 200), /clearQuizWidget\(\)/)
  assert.match(read('src/features/dailyQuiz/pages/DailyQuizPage.jsx'), /setFeedback\(res\)[\s\S]{0,200}refreshQuizWidget\(\)/)
  assert.match(read('src/features/learnerHome/pages/LearnerHomePage.jsx'), /useQuizWidgetKey\(currentUser\?\.uid \|\| null\)/)
})

await test('an answer is never taken from cut-off words: the fit check measures what the layouts draw', () => {
  const java = read(`${JAVA}QuizWidgets.java`)
  assert.match(java, /v\.mode == M_QUESTION && v\.pending < 0 && !fits\(/)
  const sizes = (file, id) => {
    const xml = read(`${RES}layout/${file}.xml`)
    const view = xml.slice(xml.indexOf(`@+id/${id}"`)).split('/>')[0]
    return [Number(view.match(/textSize="(\d+)sp"/)[1]), Number(view.match(/maxLines="(\d+)"/)[1])]
  }
  const [lq, ll] = sizes('zed_quiz_large', 'zq_question')
  const [sq, sl] = sizes('zed_quiz_small', 'zqs_question')
  assert.ok(java.includes(`v.question, isLarge ? ${lq} : ${sq}, inner, isLarge ? ${ll} : ${sl})`), 'question size and lines')
  for (let i = 0; i < 4; i += 1) {
    const [lo, loLines] = sizes('zed_quiz_large', `zq_opt${i}`)
    const [so, soLines] = sizes('zed_quiz_small', `zqs_opt${i}`)
    assert.equal(loLines, soLines)
    assert.ok(java.includes(`isLarge ? ${lo} : ${so}, optionWidth, ${loLines})`), `answer ${i} size and lines`)
  }
  assert.match(read(`${JAVA}QuizWidgetProvider.java`), /onAppWidgetOptionsChanged\(/, 'measured again when resized')
})

await test('a lost reply never leaves the widget stuck or showing a made-up zero', () => {
  const java = read(`${JAVA}QuizWidgets.java`)
  assert.match(java, /if \(needsScore\) fetch\(context\);/)
  assert.match(java, /if \(missingScore\(quiz\)\) \{/)
  assert.match(java, /\|\| isPending\(p, nowMs\)\)/, 'a tap is refused only while a check is really running')
  assert.match(java, /data\.put\("elapsedMs", spent\);/, 'every answer sends the whole quiz\u2019s time')
})

await test('an old tap is not followed again when the app is reopened from Recents', () => {
  const main = read(`${JAVA}MainActivity.java`)
  const drop = main.indexOf('FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY')
  assert.ok(drop > 0 && drop < main.indexOf('super.onCreate(savedInstanceState);'), 'before the plugins load')
  assert.match(main, /savedInstanceState != null\s+\|\|/)
  assert.match(main, /removeExtra\(StudyWidgets\.EXTRA_ROUTE\)/)
  assert.match(main, /removeExtra\(StudyReminderScheduler\.EXTRA_PATH\)/)
})

await test('the small widget colours the verdict\u2019s words, never the view', () => {
  // A view keeps its colour, so the next question's title stayed green or red.
  const java = read(`${JAVA}QuizWidgets.java`)
  assert.match(java, /verdict\.setSpan\(new ForegroundColorSpan/)
  assert.doesNotMatch(java, /setTextColor\(R\.id\.zqs_title/)
})

console.log(`\nandroid question of the day widget: ${passed} passed`)
