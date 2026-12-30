/** Guided lessons: the content, the recordings' lists and what is kept. Run: npm run test:guided-lessons */
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { LEARNER_GRADES, getGradeSubjects } from '../../config/curriculum.js'
import { onceAt, onceIsDue } from '../studyTimetable/lib/onceReminder.js'
import { GUIDED_LESSONS, blopsChoice, lessonById, lessonsForGrade } from './lib/catalogue.js'
import { keyOf, recordingsOf, sentencesOf } from './lib/linesCore.js'
import { LESSON_VOICE_CACHE, LESSON_VOICE_FOLDER, createVoices } from './lib/voiceStore.js'
import friends from './lib/voices/friends.js'

const ROOT = fileURLToPath(new URL('../../..', import.meta.url))
const read = (path) => readFileSync(`${ROOT}/${path}`, 'utf8')
let passed = 0
async function test(name, fn) { await fn(); passed += 1; console.log(`  ok  ${name}`) }

/** Every line a step can say, with who says it (player/steps.js, player/lessonPlayer.js). */
function linesOf(step) {
  const out = []
  const puff = (s) => out.push(['puff', s])
  const zing = (s) => out.push(['zing', s])
  if (step.hint) {
    zing(step.q); zing(step.hint); zing(step.yes); puff(step.why)
    if (step.line) zing(`${step.line[0]}, hmm, ${step.line[1]}`)
  } else if (step.q) puff(step.q)
  if (step.say) puff(step.say)
  if (step.kind === 'guess') step.options.forEach((o) => puff(o.reply))
  if (step.kind === 'act') { puff('Try this one!'); step.words.forEach((w) => puff(`${w}!`)) }
  if (step.kind === 'show') { puff(step.words.join(' ')); puff(step.ask); puff(step.answer) }
  if (step.kind === 'tour') step.stops.forEach((s) => puff(s.say))
  if (step.kind === 'label') zing('Now label the ones you missed.')
  return out.concat(step.again ? linesOf(step.again) : [])
}

for (const lesson of GUIDED_LESSONS) {
  const [{ default: steps }, { default: voices }] = await lesson.load()

  await test(`${lesson.id}: belongs to a grade and a subject learners have`, () => {
    assert.ok(LEARNER_GRADES.includes(lesson.grade))
    assert.ok(getGradeSubjects(lesson.grade).some((s) => s.id === lesson.subject), lesson.subject)
    assert.equal(lessonById(lesson.id), lesson)
    assert.ok(lesson.learned.length === 3 && lesson.next.length > 0)
  })

  await test(`${lesson.id}: every question can be answered, tried twice and asked again`, () => {
    for (const step of steps.flatMap((s) => (s.again ? [s, s.again] : [s])).filter((s) => s.hint)) {
      for (const part of ['q', 'yes', 'hint', 'why']) assert.ok(step[part], `${step.q}: ${part}`)
      if (step.options) assert.equal(step.options.filter((o) => o.right).length, step.kind === 'all' ? Number(/There are (\d)/.exec(step.q)[1]) : 1, step.q)
      if (step.tiles) assert.deepEqual([...step.tiles].sort(), [...step.right].sort(), step.q)
    }
    // A picture to label is asked again with the parts that were wrong, so it needs no second question.
    for (const step of steps.filter((s) => s.hint && s.kind !== 'label')) assert.ok(step.again?.hint, step.q)
  })

  await test(`${lesson.id}: every line is recorded`, () => {
    const { find } = createVoices([friends, voices])
    const missing = steps.flatMap(linesOf).filter(([who, words]) => !recordingsOf(find, who, sentencesOf(words)))
    assert.deepEqual(missing, [], 'read by the device\'s own voice until they are recorded (scripts/guidedLessons/packVoices.mjs)')
  })

  await test(`${lesson.id}: the recordings' list adds up`, () => {
    const at = voices.packs.map(() => 0)
    for (const line of Object.values(voices.lines).flatMap((l) => Object.values(l)).sort((a, b) => a[0] - b[0] || a[1] - b[1])) {
      const [pack, from, to, mouth] = line
      assert.equal(from, at[pack], 'lines stand one after another in a pack')
      assert.ok(to > from && /^[a-z]+$/.test(mouth) && mouth.length % 2 === 0)
      at[pack] = to
    }
    for (const size of at) assert.ok(size > 0 && size < 420_000, `a pack of ${size} bytes is a long wait on a slow network`)
  })
}

await test('a line is found however it is written, and in the fewest recordings', () => {
  assert.equal(keyOf('That’s okay. **Sing** is the verb!'), 'thats okay sing is the verb')
  assert.deepEqual(sentencesOf('Yes! It is **round**. Look'), ['Yes!', 'It is round.', 'Look'])
  const known = new Set(['your turn', 'yes it is round'])
  const find = (who, key) => (known.has(key) ? { key } : null)
  assert.deepEqual(recordingsOf(find, 'zing', ['Your turn!', 'Yes!', 'It is round.']).map((r) => r.line.key), ['your turn', 'yes it is round'])
  assert.equal(recordingsOf(find, 'zing', ['Your turn!', 'Nobody said this.']), null)
})

const pretend = [{ packs: ['a1', 'a2'], lines: { puff: { one: [0, 0, 4, 'aa'], three: [1, 0, 4, 'aa'] } } }, { packs: ['b1'], lines: { puff: { two: [0, 0, 4, 'aa'] } } }]
await test('the voices come one pack at a time, what is said first first', async () => {
  const asked = []
  const voices = createVoices(pretend, async (name) => { asked.push(name); if (name === 'b1') throw new Error('no internet'); return new Blob(['12345678']) })
  assert.equal(voices.find('puff', 'one').url(), null)
  assert.equal(voices.find('puff', 'one').coming, true)
  const done = voices.bring()
  await voices.ready(10_000)
  assert.deepEqual(asked.slice(0, 2), ['a1', 'b1'])
  await done
  assert.deepEqual(asked, ['a1', 'b1', 'a2'])
  assert.match(voices.find('puff', 'one').url(), /^blob:/)
  assert.equal(voices.find('puff', 'one').url(), voices.find('puff', 'one').url())
  assert.equal(voices.find('puff', 'two').url(), null)
  assert.equal(voices.find('puff', 'two').coming, false, 'a pack that failed is not waited for')
  assert.equal(voices.find('puff', 'four'), null)
  voices.destroy()
})

await test('a note written in front of a pack does not move its lines, and a short file is not cut up', async () => {
  const cut = async (text) => {
    const made = []
    const { createObjectURL } = URL
    URL.createObjectURL = (blob) => { made.push(blob); return `blob:${made.length}` }
    try {
      const voices = createVoices([{ packs: ['a'], lines: { puff: { one: [0, 0, 4, 'aa'], two: [0, 4, 8, 'aa'] } } }], async () => new Blob([text]))
      await voices.bring()
      const urls = ['one', 'two'].map((key) => voices.find('puff', key).url())
      return urls[0] ? Promise.all(made.map((b) => b.text())) : urls
    } finally { URL.createObjectURL = createObjectURL }
  }
  assert.deepEqual(await cut('ONE.TWO.'), ['ONE.', 'TWO.'])
  assert.deepEqual(await cut('made by us ONE.TWO.'), ['ONE.', 'TWO.'])
  assert.deepEqual(await cut('ONE.'), [null, null])
})

await test('nobody without a plan can fetch the voices, and none are in this repository', () => {
  const rules = read('storage.rules')
  const at = rules.indexOf(`match /${LESSON_VOICE_FOLDER}/{fileName}`)
  assert.ok(at > 0)
  assert.match(rules.slice(at, at + 260), /hasValidEntitlement\(\) \|\| hasLearnerTrial\(\) \|\| isTeacherOrAdmin\(\)/)
  let tracked = ''
  try { tracked = execFileSync('git', ['ls-files'], { cwd: ROOT, encoding: 'utf8', maxBuffer: 1e8 }) } catch { /* not a checkout */ }
  assert.doesNotMatch(tracked, /lesson-(friends|verbs|digestive)[^/]*\.mp3/, 'the repository is public: the voices are for people who pay')
  for (const file of ['src/utils/swRecovery.js', 'public/boot.js']) assert.ok(read(file).includes(`'${LESSON_VOICE_CACHE}'`), `${file} must keep the voices`)
})

await test('the Lessons tab stays light: the player, the friends and the voices come with a lesson', () => {
  for (const file of ['index.js', 'lib/catalogue.js', 'components/LessonsTab.jsx']) {
    assert.doesNotMatch(read(`src/features/guidedLessons/${file}`), /from '[^']*(player\/|characters\/|voiceStore|content\/|voices\/)/, file)
  }
  assert.match(read('src/app/App.jsx'), /lazy\(\(\) => import\('\.\.\/features\/guidedLessons\/pages\/GuidedLessonPage'\)\)/)
  assert.ok(existsSync(`${ROOT}/public/images/guided-lessons/digestive-system.webp`))
})

await test('Blop chooses what is not done yet', () => {
  const seven = lessonsForGrade('7')
  assert.equal(blopsChoice(seven, []).id, seven[0].id)
  assert.equal(blopsChoice(seven, [seven[0].id]).id, seven[1].id)
  assert.equal(blopsChoice(seven, seven.map((l) => l.id)).id, seven[0].id)
  assert.deepEqual(lessonsForGrade(null), [])
})

await test('a reminder is for later today or tomorrow, in Zambian time, and for its owner', () => {
  const now = new Date('2026-12-31T21:30:00Z') // 23:30 on the 31st in Lusaka
  assert.deepEqual(onceAt({ day: 'today', time: '23:45' }, now), { day: '2026-12-31', minute: 1425 })
  assert.equal(onceAt({ day: 'today', time: '16:00' }, now), null)
  assert.deepEqual(onceAt({ day: 'tomorrow', time: '16:00' }, now), { day: '2027-01-01', minute: 960 })
  assert.equal(onceAt({ day: 'tomorrow', time: '' }, now), null)
  const once = { uid: 'u1', day: '2027-01-01', minute: 960 }
  assert.equal(onceIsDue(once, 'u1', new Date('2027-01-01T13:59:00Z')), false)
  assert.equal(onceIsDue(once, 'u1', new Date('2027-01-01T18:00:00Z')), true)
  assert.equal(onceIsDue(once, 'u2', new Date('2027-01-01T18:00:00Z')), false)
  assert.equal(onceIsDue(once, 'u1', new Date('2027-01-02T18:00:00Z')), false)
  assert.equal(onceIsDue(null, 'u1', now), false)
})

console.log(`\n${passed} passed`)
