/**
 * Android home screen widgets: the snapshot Home hands over, and the native
 * wiring.
 *
 * 1. buildWidgetSnapshot / safeWidgetRoute / widgetExam — behaviour checks on
 *    the pure module (src/features/learnerHome/lib/studyWidgetSnapshot.js).
 * 2. The Java plugin, its registration, the receivers and the JS caller must
 *    agree. No required CI job compiles the Android project, so a mismatch
 *    would be silent on the web and on the device alike: text checks, in the
 *    same spirit as test-android-downloads.mjs.
 *
 * Plain `node` assertion script (see CLAUDE.md "Two test suites").
 */

import assert from 'node:assert/strict'
import { readFileSync, existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import {
  buildWidgetSnapshot, widgetExam, lusakaWeekStart,
} from '../src/features/learnerHome/lib/studyWidgetSnapshot.js'
import { widgetSlots, withLearning } from '../src/utils/studyWidgetPatch.js'
import { safeWidgetLink, safeWidgetRoute } from '../src/utils/studyWidgetRoute.js'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const read = (rel) => readFileSync(join(root, rel), 'utf8')
const JAVA = 'android/app/src/main/java/com/zedexams/android/'

let passed = 0
function test(name, fn) {
  fn()
  passed += 1
  console.log(`✓ ${name}`)
}

console.log('android study widget')

// Sunday 20 Dec 2026, 21:00 Lusaka (19:00 UTC).
const SUNDAY_EVENING = new Date('2026-12-20T19:00:00Z')

test('only plain in-app paths survive as tap targets', () => {
  assert.equal(safeWidgetRoute('/notes/abc_123'), '/notes/abc_123')
  assert.equal(safeWidgetRoute('/papers'), '/papers')
  assert.equal(safeWidgetRoute('https://evil.example'), '/dashboard')
  assert.equal(safeWidgetRoute('//evil.example/x'), '/dashboard')
  assert.equal(safeWidgetRoute('/notes?x=1'), '/dashboard')
  assert.equal(safeWidgetRoute('javascript:alert(1)'), '/dashboard')
  assert.equal(safeWidgetRoute(''), '/dashboard')
  assert.equal(safeWidgetRoute(null), '/dashboard')
})

test('a topic goes in its own field, checked by the pattern Java uses', () => {
  const topic = '/take-quiz?subject=mathematics&topic=ratio-and-proportion'
  assert.deepEqual(safeWidgetLink(topic), { link: topic })
  for (const bad of ['/take-quiz', '/x?next=https://evil.example', '//evil.example/x?a=1', 'https://evil.example/?a=1', '/x?a=<b>', null]) {
    assert.deepEqual(safeWidgetLink(bad), {}, String(bad))
  }
  const [row] = buildWidgetSnapshot({ plan: [{ key: 'quiz', title: 'Mathematics', to: topic }], now: SUNDAY_EVENING }).plan
  assert.equal(row.to, '/take-quiz', 'an app that opens only plain pages reads this one')
  assert.equal(row.link, topic)
  // The same pattern on the phone, read out of the Java.
  const java = read(`${JAVA}StudyWidgets.java`).match(/ROUTE = Pattern\.compile\("(.+)"\)/)[1].replaceAll('\\\\', '\\')
  const onPhone = new RegExp(java)
  assert.ok(onPhone.test(topic) && onPhone.test('/dashboard'))
  assert.ok(!onPhone.test('https://evil.example/') && !onPhone.test('/x?next=https://evil.example'))
})

test('something finished away from Home changes the last snapshot', () => {
  const last = buildWidgetSnapshot({
    streak: 4, weekDays: 2, now: new Date('2026-12-16T08:00:00Z'),
    plan: [{ key: 'note', title: 'N', to: '/notes', done: true }, { key: 'quiz', title: 'Q', to: '/take-quiz' }, { key: 'paper', title: 'P', to: '/papers' }],
  })
  const ticks = (s) => s.plan.map((r) => r.done)
  const quiz = withLearning(last, { kind: 'quiz', dayKey: '2026-12-16', streak: 4 })
  assert.deepEqual(ticks(quiz), [true, true, false])
  assert.equal(quiz.weekDays, 2)
  // The next day: yesterday's ticks go, the day counts.
  const next = withLearning(last, { kind: 'game', dayKey: '2026-12-17', streak: 5, firstOfDay: true })
  assert.deepEqual([next.dayKey, next.streak, next.weekDays, ...ticks(next)], ['2026-12-17', 5, 3, false, false, false])
  // A new week starts its count again (Sunday belongs to the week ending).
  assert.equal(withLearning(last, { kind: 'note', dayKey: '2026-12-20', streak: 6, firstOfDay: true }).weekStart, '2026-12-14')
  const monday = withLearning(last, { kind: 'note', dayKey: '2026-12-21', streak: 6, firstOfDay: true })
  assert.deepEqual([monday.weekStart, monday.weekDays], ['2026-12-21', 1])
  // Counted late, from a day before the snapshot: the streak only.
  assert.deepEqual(withLearning(last, { kind: 'quiz', dayKey: '2026-12-15', streak: 5, firstOfDay: true }), { ...last, streak: 5 })
})

test('the week starts on the Lusaka Monday, Sunday belonging to the week ending', () => {
  assert.equal(lusakaWeekStart(SUNDAY_EVENING), '2026-12-14')
  // 00:30 Monday Lusaka is still Sunday in UTC: it is the NEW week.
  assert.equal(lusakaWeekStart(new Date('2026-12-20T22:30:00Z')), '2026-12-21')
})

test('the snapshot carries Home numbers and plan rows, nothing that identifies the learner', () => {
  const snap = buildWidgetSnapshot({
    streak: 5,
    weekDays: 4,
    plan: [
      { key: 'note', mins: 20, title: 'Integrated Science', detail: 'Read: Diseases', done: true, to: '/notes/n1' },
      { key: 'quiz', mins: 20, title: 'Take a quiz', detail: 'Any subject', done: false, to: '/quizzes' },
      { key: 'paper', mins: 25, title: 'Past papers', detail: 'One section', done: false, to: 'https://x.example' },
    ],
    now: SUNDAY_EVENING,
  })
  assert.equal(snap.v, 1)
  assert.equal(snap.signedIn, true)
  assert.equal(snap.dayKey, '2026-12-20')
  assert.equal(snap.weekStart, '2026-12-14')
  assert.equal(snap.streak, 5)
  assert.equal(snap.weekDays, 4)
  assert.equal(snap.plan.length, 3)
  assert.equal(snap.plan[0].done, true)
  assert.equal(snap.plan[2].to, '/dashboard', 'an outside link never reaches the widget')
  const json = JSON.stringify(snap)
  for (const key of ['uid', 'email', 'name', 'displayName']) {
    assert.ok(!json.includes(`"${key}"`), `snapshot must not carry ${key}`)
  }
})

test('bad numbers come out as zero, never NaN', () => {
  const snap = buildWidgetSnapshot({ streak: 'x', weekDays: -3, plan: null, now: SUNDAY_EVENING })
  assert.equal(snap.streak, 0)
  assert.equal(snap.weekDays, 0)
  assert.deepEqual(snap.plan, [])
  assert.deepEqual(snap.slots, [])
})

test('exam: a published upcoming session wins over the estimate', () => {
  const timetables = {
    active: {
      days: [{ sessions: [{ start: '2027-10-25T08:00:00+02:00', end: '2027-10-25T10:00:00+02:00', papers: [{ name: 'English' }] }] }],
    },
  }
  const exam = widgetExam({ timetables, grade: 7, now: SUNDAY_EVENING.getTime() })
  assert.deepEqual(exam, { atMs: Date.parse('2027-10-25T08:00:00+02:00'), estimate: false })
})

test('exam: with no timetable, Grade 7 gets the yearly estimate Home shows', () => {
  const exam = widgetExam({ timetables: null, grade: 7, now: SUNDAY_EVENING.getTime() })
  assert.ok(exam, 'Grade 7 has a known date, so an estimate exists')
  assert.equal(exam.estimate, true)
  assert.ok(exam.atMs > SUNDAY_EVENING.getTime())
})

test('exam: a grade with no date gets no countdown', () => {
  assert.equal(widgetExam({ timetables: null, grade: 5, now: SUNDAY_EVENING.getTime() }), null)
  assert.equal(widgetExam({ timetables: null, grade: null, now: SUNDAY_EVENING.getTime() }), null)
})

test('slots keep printable subject names and drop broken rows', () => {
  const slots = widgetSlots({
    slots: [
      { id: 'a', subject: 'mathematics', topic: 'Fractions', start: 960, len: 30, days: [0, 2] },
      { id: 'b', subject: 'english', start: 600, len: 0, days: [1] },
      { id: 'c', subject: 'science', start: 600, len: 45, days: [9] },
    ],
  }, (id) => ({ mathematics: 'Mathematics' }[id] || id))
  assert.deepEqual(slots, [{ subject: 'Mathematics', topic: 'Fractions', start: 960, len: 30, days: [0, 2] }])
})

// ── Native wiring (text checks) ─────────────────────────────────────────

const plugin = read(`${JAVA}StudyWidgetPlugin.java`)
const widgets = read(`${JAVA}StudyWidgets.java`)
const activity = read(`${JAVA}MainActivity.java`)
const manifest = read('android/app/src/main/AndroidManifest.xml')
const bridge = read('src/utils/studyWidgetBridge.js')

test('plugin name matches between Java and JS', () => {
  assert.match(plugin, /@CapacitorPlugin\(name = "ZedStudyWidget"\)/)
  assert.match(bridge, /STUDY_WIDGET_PLUGIN = 'ZedStudyWidget'/)
  for (const method of ['save', 'clear', 'takeLaunchRoute']) {
    assert.match(plugin, new RegExp(`public void ${method}\\(PluginCall call\\)`), `Java has ${method}`)
    assert.match(bridge, new RegExp(`p\\.${method}\\b`), `JS calls ${method}`)
  }
  assert.match(plugin, /notifyListeners\("widgetOpen"/)
  assert.match(bridge, /addListener\('widgetOpen'/)
})

test('MainActivity registers the plugin', () => {
  assert.match(activity, /registerPlugin\(StudyWidgetPlugin\.class\)/)
})

test('each widget provider is declared, not exported, with its info file', () => {
  for (const kind of ['Large', 'Small', 'Reminder']) {
    assert.ok(existsSync(join(root, `${JAVA}StudyWidget${kind}Provider.java`)), `${kind} provider exists`)
    const re = new RegExp(`<receiver[^>]*android:name="\\.StudyWidget${kind}Provider"[^>]*android:exported="false"`, 's')
    assert.match(manifest, re, `${kind} receiver declared with exported="false"`)
    const info = `zed_widget_${kind.toLowerCase()}_info`
    assert.ok(manifest.includes(`@xml/${info}`), `${kind} names its info file`)
    assert.ok(existsSync(join(root, `android/app/src/main/res/xml/${info}.xml`)), `${info}.xml exists`)
    assert.ok(existsSync(join(root, `android/app/src/main/res/layout/zed_widget_${kind.toLowerCase()}.xml`)))
  }
})

test('widget taps are immutable and carry only checked in-app paths', () => {
  assert.match(widgets, /optString\("link", row\.optString\("to", HOME\)\)/)
  assert.match(widgets, /PendingIntent\.FLAG_IMMUTABLE/)
  assert.match(widgets, /putExtra\(EXTRA_ROUTE, safeRoute\(route\)\)/)
  assert.match(plugin, /StudyWidgets\.safeRoute\(route\)/)
})

test('without a snapshot it asks for the app to be opened, not for a sign-in', () => {
  assert.match(widgets, /"Open ZedExams to see your plan"/)
  assert.ok(!/setTextViewText\([^)]*"Sign in/.test(widgets))
})

test('the widget never shows an old day as today', () => {
  assert.match(widgets, /sameDay && row\.optBoolean\("done"/)
  assert.match(widgets, /TimeZone\.getTimeZone\("Africa\/Lusaka"\)/)
})

console.log(`\n${passed} passed`)
