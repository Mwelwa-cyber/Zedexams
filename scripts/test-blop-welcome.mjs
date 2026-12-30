/** Blop's welcome: the words, their recordings, when it speaks, and what must never be in this repository. Run: npm run test:blop-welcome */
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { keyOf, recordingsOf, sentencesOf } from '../src/features/guidedLessons/lib/linesCore.js'
import { createVoices } from '../src/features/guidedLessons/lib/voiceStore.js'
import { LINES, TOUR, firstNameFor, gradeLine, inCorner, mayOffer, readingTime, wordsOf } from '../src/features/blopWelcome/lib/welcomeCore.js'
import welcome from '../src/features/blopWelcome/lib/voices/welcome.js'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const read = (path) => readFileSync(`${ROOT}/${path}`, 'utf8')
const core = createRequire(import.meta.url)('../functions/blopName/blopNameCore.js')
let passed = 0
const test = (name, fn) => { fn(); passed += 1; console.log(`  ok  ${name}`) }
const { find } = createVoices([welcome])

test('every line is recorded, with the lips that go with it', () => {
  for (const [id, { words }] of Object.entries(LINES)) assert.ok(recordingsOf(find, 'blop', sentencesOf(words)), id)
})
test('after a name, the rest of the line is recorded too', () => {
  const named = (who, key) => (key === 'hello grace' ? { mouth: '' } : find(who, key))
  for (const id of Object.keys(LINES).filter((i) => LINES[i].hello !== undefined)) {
    const words = wordsOf(id, { spoken: core.helloFor('Grace') })
    assert.ok(words.startsWith('Hello, Grace! '), words)
    assert.ok(recordingsOf(named, 'blop', sentencesOf(words)), id)
  }
  assert.equal(wordsOf('help', { spoken: 'Hello, Grace!' }), 'Hello, Grace! What would you like?')
})
test('without a recording the name is only on the screen, and only in the first line', () => {
  assert.equal(wordsOf('hello', { name: 'Grace' }), 'Hello, Grace! I’m Blop. Welcome to ZedExams! Which grade are you in?')
  assert.equal(wordsOf('hello'), LINES.hello.words)
  assert.equal(wordsOf('help', { name: 'Grace' }), LINES.help.words)
  assert.equal(firstNameFor(' Mutale Banda '), 'Mutale')
  assert.equal(firstNameFor('x'.repeat(25)), '')
  assert.equal(firstNameFor(undefined), '')
})
test('the recordings\' list adds up', () => {
  const at = welcome.packs.map(() => 0)
  for (const [pack, from, to, mouth] of Object.values(welcome.lines.blop).sort((a, b) => a[0] - b[0] || a[1] - b[1])) {
    assert.equal(from, at[pack])
    assert.ok(to > from && /^[a-z]+$/.test(mouth) && mouth.length % 2 === 0)
    at[pack] = to
  }
  for (const size of at) assert.ok(size > 0 && size < 300_000, `a pack of ${size} bytes is a long wait on a slow network`)
})
test('only the number that was recorded is said', () => {
  assert.equal(gradeLine('7', true), 'grade')
  assert.equal(gradeLine(6, true), 'gradeOther')
  assert.equal(gradeLine(5, false), 'notOpen')
  assert.equal(keyOf(LINES.gradeOther.words), keyOf(LINES.grade.words).replace('grade seven ', ''))
})
test('the look around is offered once, to a new learner who came through the set-up here', () => {
  const yes = { on: true, seen: false, firstQuiz: 'done', isNew: true }
  assert.ok(mayOffer(yes) && mayOffer({ ...yes, firstQuiz: 'waiting' }))
  for (const no of [{ on: false }, { seen: true }, { firstQuiz: null }, { isNew: false }]) assert.ok(!mayOffer({ ...yes, ...no }), JSON.stringify(no))
})
test('Blop waits on the tabs, never where a child reads, plays or answers', () => {
  for (const p of ['/dashboard', '/dashboard/', '/papers', '/notes', '/games', '/progress']) assert.ok(inCorner(p, true), p)
  for (const p of ['/daily', '/notes/n1', '/papers/p1', '/games/maths', '/take-quiz', '/setup', '/settings']) assert.ok(!inCorner(p, true), p)
  assert.ok(!inCorner('/dashboard', false))
})
test('each place in the look around is really on the page', () => {
  assert.match(read('src/features/learnerHome/sections/ContinueLearningCard.jsx'), /"zs-continue"[\s\S]*zs-continue-empty/)
  assert.match(read('src/features/learnerHome/sections/ZStudySections.jsx'), /data-tool=\{tool\.key\}/)
  assert.match(read('src/features/learnerHome/sections/ZStudySections.jsx'), /key: 'quiz', label: 'Take a quiz'/)
  assert.match(read('src/features/learnerHome/components/LearnerBottomNav.jsx'), /data-tab=\{tab\.id\}/)
  assert.deepEqual(TOUR.map((t) => t.id), ['next', 'quiz', 'notes', 'papers'])
  assert.ok(TOUR.every((t) => LINES[t.id]))
})
test('a child has time to read with the sound off', () => assert.ok(readingTime('one two three four') > 3000))
test('no recording and no learner\'s name is in this repository, and no page can reach ElevenLabs', () => {
  let tracked = ''
  try { tracked = execFileSync('git', ['ls-files'], { cwd: ROOT, encoding: 'utf8', maxBuffer: 1e8 }) } catch { /* not a checkout */ }
  assert.doesNotMatch(tracked, /(welcome|blop)[^/\n]*\.mp3/, 'the repository is public')
  const rules = read('storage.rules')
  const names = rules.slice(rules.indexOf('match /blop-names/'))
  assert.match(names.slice(0, 120), /allow read, write: if false/)
  for (const file of ['src/utils/swRecovery.js', 'public/boot.js']) assert.ok(read(file).includes('\'zx-blop-voices-v1\''), file)
  assert.match(read('src/features/blopWelcome/lib/helloName.js'), /'getBlopHello'\)\(\{\}\)/, 'the page sends no name: the server reads it from the account')
})
test('the admin page shows the server\'s own limits', () => {
  const { namesPerDay, namesPerMonth, creditsPerMonth } = core.LIMITS
  assert.ok(read('src/features/adminVoice/lib/blopName.js').includes(`{ namesPerDay: ${namesPerDay}, namesPerMonth: ${namesPerMonth}, creditsPerMonth: ${creditsPerMonth} }`))
})
test('Home and the set-up page stay light: the voice and the moving Blop come later', () => {
  for (const file of ['index.js', 'lib/blopState.js', 'lib/welcomeCore.js']) assert.doesNotMatch(read(`src/features/blopWelcome/${file}`), /^(import|export).* from '[^']*(characters|voices\/|player|components)/m, file)
})
console.log(`${passed} passed`)
