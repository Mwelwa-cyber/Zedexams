/**
 * Tests for src/shared/utils/navHistoryCore.js — the rules behind "back" on
 * the learner side: tabs that do not pile up in history, "‹" arrows that
 * never loop with the hardware back button, and scroll that is restored on
 * back but reset on a new page. Plain node; throws on failure.
 */
import assert from 'node:assert/strict'
import {
  readHistoryIdx, hasInAppHistory, recordHistoryEntry, previousPathFor, resetNavHistory,
  upAction, backAction, tabNavAction, TAB_FROM_HOME,
  rememberScroll, recallScroll, resetScrollMemory, scrollTargetFor,
  declarePageParent, declaredPageParent, resetPageParents, noHistoryBackAction, EXIT_CONFIRM_WINDOW_MS,
  installPopGuard, setPopGuard, allowNextPop, stepBack, resetPopGuards, backPageName, backTo,
} from '../src/shared/utils/navHistoryCore.js'

let passed = 0
function test(name, fn) {
  resetNavHistory(); resetScrollMemory(); resetPageParents(); resetPopGuards()
  fn()
  passed += 1
  console.log(`  ✓ ${name}`)
}

const TABS = ['/dashboard', '/papers', '/notes', '/games']
const tab = (args) => tabNavAction({ tabPaths: TABS, homePath: '/dashboard', ...args })

test('history index: only a real router index counts', () => {
  assert.equal(readHistoryIdx({ idx: 3 }), 3)
  assert.equal(readHistoryIdx({ idx: 0 }), 0)
  assert.equal(readHistoryIdx({ paperReader: true }), null) // a raw pushState entry
  assert.equal(readHistoryIdx(null), null)
  assert.equal(hasInAppHistory({ idx: 0 }), false) // first entry, even after a redirect replaced it
  assert.equal(hasInAppHistory({ idx: 1 }), true)
})

test('the path log answers "what is behind me", and is silent when it never saw it', () => {
  recordHistoryEntry(0, '/dashboard')
  recordHistoryEntry(1, '/notes')
  assert.equal(previousPathFor(1), '/dashboard')
  assert.equal(previousPathFor(0), null)
  assert.equal(previousPathFor(5), null) // e.g. after a reload
})

test('arrow: Notes → note → "‹ Back to Notes" POPS, so the two back buttons agree', () => {
  // The reported loop: the arrow used to PUSH /notes, and hardware back then
  // returned into the note.
  assert.deepEqual(upAction({ idx: 2, previousPath: '/notes', parent: '/notes' }), { type: 'pop' })
  assert.deepEqual(upAction({ idx: 2, previousPath: '/notes?subject=science', parent: '/notes' }), { type: 'pop' })
})

test('arrow: reached from elsewhere, it REPLACES with the parent — never a new entry', () => {
  // Home card → note → "‹ Back to Notes": Notes takes the note's place, so
  // hardware back goes Home, not back into the note.
  assert.deepEqual(upAction({ idx: 1, previousPath: '/dashboard', parent: '/notes' }), { type: 'replace', to: '/notes' })
  // Unknown previous page (reload) and no history (deep link) are the safe side too.
  assert.deepEqual(upAction({ idx: 4, previousPath: null, parent: '/notes' }), { type: 'replace', to: '/notes' })
  assert.deepEqual(upAction({ idx: 0, previousPath: null, parent: '/notes' }), { type: 'replace', to: '/notes' })
  assert.deepEqual(upAction({ idx: null, previousPath: null, parent: '/notes' }), { type: 'replace', to: '/notes' })
})

test('plain "Go back" never leaves the app', () => {
  assert.deepEqual(backAction({ idx: 2, fallback: '/dashboard' }), { type: 'pop' })
  assert.deepEqual(backAction({ idx: 0, fallback: '/dashboard' }), { type: 'replace', to: '/dashboard' })
  assert.deepEqual(backAction({ idx: null, fallback: '/dashboard' }), { type: 'replace', to: '/dashboard' })
})

test('tabs: Home → tab adds one entry and marks that Home is behind it', () => {
  assert.deepEqual(tab({ from: '/dashboard', to: '/papers' }), { type: 'push', state: { [TAB_FROM_HOME]: true } })
})

test('tabs: tab → tab replaces, carrying the mark', () => {
  assert.deepEqual(tab({ from: '/papers', to: '/notes', fromHome: true }), { type: 'replace', state: { [TAB_FROM_HOME]: true } })
  assert.deepEqual(tab({ from: '/papers', to: '/notes', fromHome: false }), { type: 'replace' })
})

test('tabs: tab → Home pops back to the Home that was left', () => {
  assert.deepEqual(tab({ from: '/games', to: '/dashboard', fromHome: true, idx: 1, previousPath: '/dashboard' }), { type: 'pop' })
  // After a reload the log is silent; the mark plus an entry to pop to is enough.
  assert.deepEqual(tab({ from: '/games', to: '/dashboard', fromHome: true, idx: 1, previousPath: null }), { type: 'pop' })
})

test('tabs: tab → Home replaces when Home is NOT known to be behind', () => {
  assert.deepEqual(tab({ from: '/games', to: '/dashboard', fromHome: false, idx: 3 }), { type: 'replace' })
  assert.deepEqual(tab({ from: '/games', to: '/dashboard', fromHome: true, idx: 0 }), { type: 'replace' })
  assert.deepEqual(tab({ from: '/games', to: '/dashboard', fromHome: true, idx: 2, previousPath: '/profile' }), { type: 'replace' })
})

test('tabs: a whole tour leaves exactly Home behind — simulated against a history stack', () => {
  // Home → Papers → Notes → Games → Home, the walk that used to take four backs.
  const stack = [{ path: '/dashboard', state: {} }]
  let i = 0
  const go = (to) => {
    recordHistoryEntry(i, stack[i].path)
    const a = tab({ from: stack[i].path, to, fromHome: Boolean(stack[i].state[TAB_FROM_HOME]), idx: i, previousPath: previousPathFor(i) })
    if (a.type === 'push') { stack.length = i + 1; stack.push({ path: to, state: a.state || {} }); i += 1 }
    else if (a.type === 'replace') stack[i] = { path: to, state: a.state || {} }
    else if (a.type === 'pop') i -= 1
  }
  go('/papers'); go('/notes'); go('/games')
  assert.deepEqual(stack.map((e) => e.path), ['/dashboard', '/games'])
  assert.equal(i, 1) // one back from any tab reaches Home
  go('/dashboard')
  assert.equal(i, 0)
  assert.equal(stack[i].path, '/dashboard') // and the next back leaves the app
})

test('tabs: from a page inside a tab, a tab tap is ordinary navigation', () => {
  assert.deepEqual(tab({ from: '/notes/abc', to: '/papers' }), { type: 'push' })
  assert.deepEqual(tab({ from: '/papers', to: '/papers' }), { type: 'none' })
})

test('tabs: a teacher on the public /papers shell gets the same rules for their Home', () => {
  const t = (args) => tabNavAction({ tabPaths: ['/teacher', '/papers', '/games'], homePath: '/teacher', ...args })
  assert.deepEqual(t({ from: '/papers', to: '/games' }), { type: 'replace' })
  assert.deepEqual(t({ from: '/teacher', to: '/papers' }), { type: 'push', state: { [TAB_FROM_HOME]: true } })
})

test('scroll: a new page opens at the top, going back returns to where you were', () => {
  rememberScroll('k-list', 1840)
  assert.equal(scrollTargetFor({ navigationType: 'PUSH', key: 'k-list' }), 0)
  assert.equal(scrollTargetFor({ navigationType: 'REPLACE', key: 'k-list' }), 0)
  assert.equal(scrollTargetFor({ navigationType: 'POP', key: 'k-list' }), 1840)
  assert.equal(scrollTargetFor({ navigationType: 'POP', key: 'never-seen' }), 0)
})

test('scroll memory is bounded and ignores junk', () => {
  rememberScroll(null, 50); rememberScroll('k', NaN); rememberScroll('k', -20)
  assert.equal(recallScroll('k'), 0)
  for (let n = 0; n < 80; n += 1) rememberScroll(`k${n}`, n + 1)
  assert.equal(recallScroll('k0'), 0)   // oldest evicted
  assert.equal(recallScroll('k79'), 80) // newest kept
})

// ── Android back with nothing behind the page ───────────────────────────────

test('a declared parent: latest mounted wins, and unmounting takes it back', () => {
  assert.equal(declaredPageParent(), null)
  const offA = declarePageParent('/dashboard')
  const offB = declarePageParent('/notes')
  assert.equal(declaredPageParent(), '/notes')
  offA() // the older one leaving does not disturb the newer
  assert.equal(declaredPageParent(), '/notes')
  offB(); offB() // disposing twice is harmless
  assert.equal(declaredPageParent(), null)
  declarePageParent('')() // nothing to declare
  declarePageParent(undefined)()
  assert.equal(declaredPageParent(), null)
})

const noHistory = (args) => noHistoryBackAction({ idx: 0, pathname: '/notes/n1', now: 10_000, ...args })

test('with history behind the page, the fallback stays out of the way', () => {
  assert.deepEqual(noHistory({ idx: 2, parent: '/notes' }), { type: 'pass' })
  // No router index to go on: do not override what the shell already does.
  assert.deepEqual(noHistory({ idx: null, parent: '/notes' }), { type: 'pass' })
})

test('no history + a declared parent: go to the parent', () => {
  assert.deepEqual(noHistory({ parent: '/notes' }), { type: 'replace', to: '/notes' })
  // …even mid exit-confirmation: a parent always outranks leaving.
  assert.deepEqual(noHistory({ parent: '/notes', lastExitPressAt: 9_500 }), { type: 'replace', to: '/notes' })
})

test('no history + nowhere up: first press warns, a second inside the window exits', () => {
  assert.deepEqual(noHistory({ pathname: '/dashboard' }), { type: 'confirm-exit' })
  assert.deepEqual(noHistory({ pathname: '/dashboard', lastExitPressAt: 9_000 }), { type: 'exit' })
  assert.deepEqual(
    noHistory({ pathname: '/dashboard', lastExitPressAt: 10_000 - EXIT_CONFIRM_WINDOW_MS }),
    { type: 'exit' },
  )
})

test('a slow second press, or a clock that went backwards, only warns again', () => {
  assert.deepEqual(
    noHistory({ pathname: '/dashboard', lastExitPressAt: 10_000 - EXIT_CONFIRM_WINDOW_MS - 1 }),
    { type: 'confirm-exit' },
  )
  assert.deepEqual(noHistory({ pathname: '/dashboard', lastExitPressAt: 11_000 }), { type: 'confirm-exit' })
})

test('a parent that IS this page is no parent — never a replace onto itself', () => {
  assert.deepEqual(noHistory({ pathname: '/dashboard', parent: '/dashboard' }), { type: 'confirm-exit' })
  assert.deepEqual(noHistory({ pathname: '/dashboard/', parent: '/dashboard' }), { type: 'confirm-exit' })
})

// ── Asking before the browser's back button leaves a page ───────────────────

// A browser history that, like a real one, moves first and tells afterwards.
function fakeWindow(at) {
  const listeners = []
  const win = {
    at,
    routerSaw: [],
    addEventListener: (_type, fn) => listeners.push(fn),
    removeEventListener: (_type, fn) => listeners.splice(listeners.indexOf(fn), 1),
    history: { get state() { return { idx: win.at } }, go: (n) => win.move(n) },
    move(n) {
      win.at += n
      let stopped = false
      const event = { state: { idx: win.at }, stopImmediatePropagation: () => { stopped = true } }
      for (const fn of [...listeners]) { if (!stopped) fn(event) }
    },
  }
  const remove = installPopGuard(win)
  // The router's listener, registered after ours as in main.jsx.
  win.addEventListener('popstate', () => win.routerSaw.push(win.at))
  return { win, remove }
}

test('back with a guard set: the router never hears it, the URL returns, one question is asked', () => {
  const { win, remove } = fakeWindow(2)
  const asked = []
  const clear = setPopGuard((retry) => asked.push(retry), 2)
  win.move(-1)
  assert.equal(asked.length, 1)
  assert.equal(win.at, 2)
  assert.deepEqual(win.routerSaw, [])
  // Staying and pressing back again asks again.
  win.move(-1)
  assert.equal(asked.length, 2)
  // "Leave without saving" goes where the press was going, and is not asked.
  asked[1]()
  assert.equal(win.at, 1)
  assert.deepEqual(win.routerSaw, [1])
  assert.equal(asked.length, 2)
  clear(); remove()
})

test('forward, and a jump of several pages, retry to the same place', () => {
  const { win, remove } = fakeWindow(3)
  let retry = null
  setPopGuard((r) => { retry = r }, 3)
  win.move(-3)
  assert.equal(win.at, 3)
  retry()
  assert.equal(win.at, 0)
  remove()
})

test('no guard, or one that was cleared: back works as it always did', () => {
  const { win, remove } = fakeWindow(2)
  win.move(-1)
  const clear = setPopGuard(() => assert.fail('must not ask'), 1)
  clear()
  win.move(-1)
  assert.deepEqual(win.routerSaw, [1, 0])
  remove()
})

test('a page whose history index is unknown is never guarded, so nobody is trapped', () => {
  const { win, remove } = fakeWindow(1)
  setPopGuard(() => assert.fail('must not ask'), null)
  win.move(-1)
  assert.deepEqual(win.routerSaw, [0])
  remove()
})

test('a press never reaches a guard until the URL is home, however fast Back is pressed', () => {
  const { win, remove } = fakeWindow(5)
  const queue = []
  win.history.go = (n) => queue.push(n)
  let asked = 0
  setPopGuard(() => { asked += 1 }, 5)
  win.move(-1)
  win.move(-1) // before the first was undone
  assert.equal(asked, 0)
  while (queue.length) win.move(queue.shift())
  // Whatever order the browser answers in, it ends on this page, asked once.
  assert.equal(win.at, 5)
  assert.equal(asked, 1)
  assert.deepEqual(win.routerSaw, [])
  remove()
})

test('a pop-up over a guarded page is asked first; the page is asked for the next press', () => {
  const { win, remove } = fakeWindow(2)
  const seen = []
  setPopGuard(() => seen.push('page'), 2)
  const closePopup = setPopGuard(() => { seen.push('popup'); closePopup() }, 2)
  win.move(-1); win.move(-1)
  assert.deepEqual(seen, ['popup', 'page'])
  assert.equal(win.at, 2)
  remove()
})

test("the app's own step back is not asked about, and the next press is", () => {
  const { win, remove } = fakeWindow(2)
  let asked = 0
  setPopGuard(() => { asked += 1 }, 2)
  allowNextPop()
  win.move(-1)
  assert.deepEqual([win.at, asked], [1, 0])
  win.move(-1)
  assert.deepEqual([win.at, asked], [2, 1]) // back to the guarded entry
  remove()
})

test('two taps on one back button go back one page', () => {
  const steps = []
  const go = (n) => steps.push(n)
  stepBack(go, 1000); stepBack(go, 1200)
  assert.deepEqual(steps, [-1])
  stepBack(go, 3000) // it did not move, and the learner tries again
  assert.deepEqual(steps, [-1, -1])
})

test('a new page opened in the same place answers its first tap', () => {
  const steps = []
  const go = (n) => steps.push(n)
  globalThis.window = { history: { state: { idx: 2, key: 'a' } } }
  try {
    stepBack(go, 1000)
    window.history.state = { idx: 2, key: 'b' }
    stepBack(go, 1200); stepBack(go, 1300)
    assert.deepEqual(steps, [-1, -1])
  } finally { delete globalThis.window }
})

// ── A back button that says where it goes ───────────────────────────────────

const SUBJECTS = { mathematics: 'Mathematics' }
const back = (args) => backTo({ idx: 3, fallback: '/notes', subjectName: (id) => SUBJECTS[id], ...args })

test('back goes to the page the learner came from, and the words say so', () => {
  const pop = (label) => ({ type: 'pop', label })
  const from = (previousPath, currentPath = '/notes/n1') => back({ previousPath, currentPath })
  assert.deepEqual(from('/dashboard'), pop('Back to Home'))
  assert.deepEqual(from('/progress'), pop('Back to My progress'))
  assert.deepEqual(from('/subjects/mathematics?term=2'), pop('Back to Mathematics'))
  assert.deepEqual(from('/subjects/unheard-of'), pop('Back to the subject'))
  assert.deepEqual(from('/study-topic?subject=a&topic=b'), pop('Back to the topic'))
  assert.deepEqual(from('/notes'), pop('Back to Notes'))
})

test('back never returns into a quiz, a result, sign-in, or another page like this one', () => {
  const home = { type: 'replace', to: '/notes', label: 'Back to Notes' }
  for (const previousPath of [
    '/quiz/q1', '/results/r1', '/daily', '/login', '/register', '/papers/p1/quiz', '/papers/p1/practice',
    '/topics/7/science/plants', '/games/play/g1', '/games/bee/c1/play', '/exam-results/a1', '/setup',
    '/notes/n2', '/notes/reader-preview', '/admin/users', null,
  ]) {
    assert.deepEqual(back({ previousPath, currentPath: '/notes/n1' }), home, String(previousPath))
  }
  // Nothing behind at all: a notification, a shared link, a cold start.
  assert.deepEqual(back({ idx: 0, previousPath: null, currentPath: '/notes/n1' }), home)
  assert.deepEqual(back({ idx: null, previousPath: '/dashboard', currentPath: '/notes/n1' }), home)
})

test("the page's own list is always a page to go back to, and an unnamed one just says Back", () => {
  assert.deepEqual(back({ previousPath: '/games/duel', currentPath: '/x', fallback: '/games/duel' }), { type: 'pop', label: 'Back' })
  // Same page name behind, but it IS the fallback: a topic's back to the topic list.
  assert.deepEqual(
    back({ previousPath: '/study-topic', currentPath: '/study-topic?topic=b', fallback: '/study-topic' }),
    { type: 'pop', label: 'Back to topics' },
  )
  assert.equal(backPageName('/papers/p1/grade-7-science'), 'the paper')
  assert.equal(backPageName('/papers/leaderboard'), 'the leaderboard')
})

test('the page behind survives a reload, and is not passed on by a copied entry', () => {
  const entry = { state: { idx: 1, key: 'k1' } }
  globalThis.window = { history: { get state() { return entry.state }, replaceState: (state) => { entry.state = state } } }
  try {
    recordHistoryEntry(0, '/progress')
    recordHistoryEntry(1, '/study-topic?topic=b')
    assert.equal(entry.state.key, 'k1') // the router's own fields are untouched
    resetNavHistory() // a reload: the entry stays, the memory does not
    recordHistoryEntry(1, '/study-topic?topic=b')
    assert.equal(previousPathFor(1), '/progress')
    resetNavHistory()
    entry.state = { ...entry.state, idx: 2 } // PaperReaderOverlay's marker entry
    assert.equal(previousPathFor(2), null)
  } finally { delete globalThis.window }
})

test('with nothing behind, a topic goes up to the topic list', () => {
  assert.deepEqual(
    noHistory({ pathname: '/study-topic?topic=b', parent: '/study-topic' }),
    { type: 'replace', to: '/study-topic' },
  )
  assert.deepEqual(noHistory({ pathname: '/study-topic', parent: '/study-topic' }), { type: 'confirm-exit' })
})

console.log(`\nnav-history-core: ${passed} tests passed`)
