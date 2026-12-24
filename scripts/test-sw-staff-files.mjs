/**
 * What the service worker saves for everybody, what it leaves for the people
 * who use it, and that an update does not take a used page away offline.
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'
import { STAFF_SCREENS, appFilesList, learnerFiles, pageName } from './lib/swStaffFiles.mjs'

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')

// ── The split ─────────────────────────────────────────────────────────────
const chunk = (file, module, rest = {}) => ({ file: `assets/${file}`, module: module && `/x/src/${module}`, ...rest })
const a = (...names) => names.map((n) => `assets/${n}`)
const chunks = [
  chunk('index-AAAAAAAA.js', null, { entry: true, imports: a('shared-AAAAAAAA.js'), lazy: a('QuizRunnerV2-AAAAAAAA.js', 'TeacherDashboard-AAAAAAAA.js', 'AdminUsersList-AAAAAAAA.js') }),
  chunk('shared-AAAAAAAA.js'),
  chunk('QuizRunnerV2-AAAAAAAA.js', 'features/quiz/pages/QuizRunnerV2.jsx', { imports: a('maths-AAAAAAAA.js') }),
  chunk('maths-AAAAAAAA.js'),
  chunk('TeacherDashboard-AAAAAAAA.js', 'features/teacherHome/pages/TeacherDashboard.jsx', { imports: a('maths-AAAAAAAA.js', 'charts-AAAAAAAA.js'), css: a('TeacherDashboard-BBBBBBBB.css') }),
  chunk('charts-AAAAAAAA.js'),
  chunk('AdminUsersList-AAAAAAAA.js', 'features/adminUsers/pages/AdminUsersList.jsx'),
]
const saved = learnerFiles(chunks)
assert.deepEqual([...saved].sort(), a('QuizRunnerV2-AAAAAAAA.js', 'index-AAAAAAAA.js', 'maths-AAAAAAAA.js', 'shared-AAAAAAAA.js'),
  'a part a learner page shares with a teacher page stays; one only the teacher page uses goes')

const all = [...chunks.map((c) => c.file), ...a('TeacherDashboard-BBBBBBBB.css')]
const list = appFilesList(chunks, saved, all)
const written = (l) => Object.fromEntries(Object.entries(l.pages).map(([name, places]) => [name, places.map((i) => l.files[i])]))
assert.deepEqual(written(list), {
  'TeacherDashboard.js': a('TeacherDashboard-AAAAAAAA.js', 'TeacherDashboard-BBBBBBBB.css', 'charts-AAAAAAAA.js'),
  'charts.js': a('charts-AAAAAAAA.js'),
}, 'a page names what it needs beyond the install; admin pages are not kept ready')
assert.equal(list.files.length, 4)
assert.equal(pageName('/assets/AssessmentStudio-CutEGS9t.js'), 'AssessmentStudio.js')

// ── Real pages are on the right side ──────────────────────────────────────
const lazyPages = [...(read('src/app/App.jsx') + read('src/app/routes/teacherRoutes.jsx').replaceAll('../../features', '../features'))
  .matchAll(/import\('\.\.\/(features\/[^']+)'\)/g)].map((m) => `/x/src/${m[1]}.jsx`)
assert.ok(lazyPages.length > 100)
const STAFF_BY_NAME = /\/(?:admin[A-Z]|teacher[A-Z]|agentsConsole|assessmentStudio|lessonPlanStudio|quizEditor|register)/
for (const page of lazyPages) if (STAFF_BY_NAME.test(page)) assert.ok(STAFF_SCREENS.test(page), `${page} is saved on every phone`)
for (const page of ['quiz/pages/QuizRunnerV2', 'notes/pages/LearnerNoteRead', 'notes/pages/LearnerNotesList', 'papers/pages/PastPaperViewer',
  'papers/quiz/pages/PaperQuizPage', 'games/pages/PlayGame', 'learnerHome/pages/LearnerHomePage', 'learnerProgress/pages/MyProgressPage',
  'focusRoom/pages/FocusRoomPage', 'studyTimetable/pages/StudyTimetablePage', 'lessons/pages/LessonPlayer', 'auth/pages/Login']) {
  assert.ok(!STAFF_SCREENS.test(`/x/src/features/${page}.jsx`), `${page} must work offline without having been opened`)
}

// A staff part drawn over every page is missing offline on a learner's phone,
// and a missing lazy part takes the whole page down unless App.jsx expects it.
const app = read('src/app/App.jsx')
const shell = app.slice(app.indexOf('export default function App()')).replace(/<Routes>[\s\S]*<\/Routes>/, '')
const everywhere = [...app.matchAll(/^const (\w+) = lazy\(\(\) => import\('\.\.?\/([^']+)'\)(.*)$/gm)].filter(([, name]) => shell.includes(`<${name} `))
assert.ok(everywhere.length > 8)
for (const [, name, path, rest] of everywhere) {
  if (STAFF_SCREENS.test(`/x/src/${path}.jsx`)) assert.equal(rest, '.catch(leftOut))', `${name} would take every page down offline`)
}

const config = read('vite.config.js')
assert.match(config, /manifestTransforms: \[staffFiles\.trim\]/)
assert.match(config, /cacheName: 'app-assets',[\s\S]{0,200}maxEntries: 400/)
assert.match(config, /ignoreURLParametersMatching: \[[^\]]*\/\^v\$\//)

// ── The update ────────────────────────────────────────────────────────────
const ORIGIN = 'https://zedexams.com'
function worker({ stored = {}, site = {}, windows = [] }) {
  const boxes = new Map(Object.entries(stored).map(([name, files]) => [name, new Map(Object.entries(files))]))
  const answer = (body, type = 'text/javascript') => ({
    ok: true, headers: { get: () => type }, json: async () => JSON.parse(body), clone: () => answer(body, type), body,
  })
  const open = async (name) => {
    if (!boxes.has(name)) boxes.set(name, new Map())
    const box = boxes.get(name)
    return {
      match: async (path) => (box.has(path) ? answer(box.get(path)) : undefined),
      put: async (path, res) => { box.set(path, res.body) },
      delete: async (path) => box.delete(path),
      keys: async () => [...box.keys()].map((path) => ({ url: ORIGIN + path })),
    }
  }
  const handlers = {}
  const asked = []
  const context = {
    self: { location: { origin: ORIGIN }, registration: { active: {} }, addEventListener: (name, fn) => { (handlers[name] ||= []).push(fn) }, clients: { claim() {}, matchAll: async () => windows.map((path) => ({ url: ORIGIN + path, postMessage() {} })) } },
    caches: { open, delete: async () => true, match: async (path) => { for (const box of boxes.values()) if (box.has(path)) return answer(box.get(path)); return undefined } },
    fetch: async (path) => {
      asked.push(path)
      if (site[path] === undefined) return answer('<html>', 'text/html; charset=utf-8')
      if (site[path] instanceof Error) throw site[path]
      return answer(site[path])
    },
    URL, Set, Promise, setTimeout, clearTimeout, console,
  }
  vm.runInNewContext(read('public/sw-reload-clients.js'), context)
  const fire = async (name, event = {}) => {
    const waits = []
    for (const fn of handlers[name] || []) fn({ ...event, waitUntil: (p) => waits.push(p) })
    await Promise.all(waits)
  }
  return { fire, asked, used: () => [...(boxes.get('app-assets')?.keys() || [])].sort() }
}

const NEW = '/assets/TeacherDashboard-NEWNEW12.js'
const OLD = '/assets/TeacherDashboard-OLDOLD12.js'
const newList = JSON.stringify({
  files: ['assets/TeacherDashboard-NEWNEW12.js', 'assets/charts-NEWNEW12.js', 'assets/MarkSheet-NEWNEW12.js', 'assets/TeacherLayout-NEWNEW12.js'],
  pages: { 'TeacherDashboard.js': [0, 1], 'MarkSheet.js': [2], 'TeacherLayout.js': [3] },
  teacher: ['TeacherLayout.js', 'TeacherDashboard.js'],
})
const site = { '/app-files.json': newList, [NEW]: 'n', '/assets/charts-NEWNEW12.js': 'c', '/assets/MarkSheet-NEWNEW12.js': 'm', '/assets/TeacherLayout-NEWNEW12.js': 'l' }

let w = worker({
  stored: { precache: { '/assets/charts-NEWNEW12.js': 'same file, still held by the old version' }, 'app-assets': { [OLD]: 'o', '/assets/Older-OLDER123.js': 'x', '/app-files.json': JSON.stringify({ files: ['assets/TeacherDashboard-OLDOLD12.js'], pages: {} }) } },
  site,
})
await w.fire('install')
assert.deepEqual(w.used(), ['/app-files.json', OLD, NEW, '/assets/charts-NEWNEW12.js'].sort(),
  'the new copy of a used page is saved, one never opened is not, the version in use stays, an older one goes')
assert.ok(!w.asked.includes('/assets/charts-NEWNEW12.js'), 'a file that did not change is not downloaded again')

// A learner, who has used none of them, fetches the list and nothing else.
w = worker({ site })
await w.fire('install')
assert.deepEqual(w.asked, ['/app-files.json'])

// The first update from the old worker, which kept no note of who used what:
// a teacher's open page is enough.
const START = ['/app-files.json', NEW, '/assets/charts-NEWNEW12.js', '/assets/TeacherLayout-NEWNEW12.js'].sort()
w = worker({ site, windows: ['/teacher/library'] })
await w.fire('install')
assert.deepEqual(w.used(), START)

// No list, or no connection: the update goes on.
await worker({ stored: { 'app-assets': { [OLD]: 'o' } }, site: { '/app-files.json': new Error('offline') } }).fire('install')
// A file that has gone is answered with the app page: never kept as a script.
w = worker({ stored: { 'app-assets': { [OLD]: 'o' } }, site: { '/app-files.json': newList } })
await w.fire('install')
assert.ok(!w.used().includes(NEW))

// The first visit's own files are kept, except what the install already has.
w = worker({ stored: { 'app-assets': { '/app-files.json': newList } }, site })
await w.fire('message', { data: { type: 'KEEP_FILES', paths: ['/assets/index-AAAAAAAA.js', NEW, 'https://evil.test/x.js', '/index.html'] } })
assert.deepEqual(w.used(), ['/app-files.json', NEW, '/assets/charts-NEWNEW12.js'])

// Nothing is saved for a page of another site.
w = worker({ stored: { 'app-assets': { '/app-files.json': newList } }, site })
await w.fire('message', { origin: 'https://evil.test', data: { type: 'KEEP_FILES', paths: [NEW], teacher: true } })
assert.deepEqual(w.used(), ['/app-files.json'])

// And a teacher's first visit gets the pages they start from.
w = worker({ stored: { 'app-assets': { '/app-files.json': newList } }, site })
await w.fire('message', { data: { type: 'KEEP_FILES', paths: ['/assets/TeacherLayout-NEWNEW12.js'] } })
assert.deepEqual(w.used(), START)

// Opened from the home screen at "/", a teacher's window still reads "/" at an
// update, so nothing is kept then. The teacher menu's own message puts it right.
w = worker({ site, windows: ['/'] })
await w.fire('install')
assert.deepEqual(w.used(), ['/app-files.json'])
await w.fire('message', { origin: ORIGIN, data: { type: 'KEEP_FILES', paths: [], teacher: true } })
assert.deepEqual(w.used(), START)
assert.match(read('src/features/teacherShell/pages/TeacherLayout.jsx'), /useEffect\(\(\) => \{ keepTeacherPages\(\) \}, \[\]\)/)

console.log('sw-staff-files: ok')
