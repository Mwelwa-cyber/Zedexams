/** Puff's guide for teachers: its words, its places and its recordings. Run: npm run test:puff-guide */
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { LESSON_VOICE_FOLDER } from '../../services/friendVoices.js'
import { keyOf } from '../../shared/characters/voice/linesCore.js'
import { plain } from './lib/findPlace.js'
import { LINES, firstNameOf, withName } from './lib/lines.js'
import { PARTS } from './lib/parts.js'
import { GROUPS, isAway, partAt, partOf, placesOf, search } from './lib/partAt.js'
import { createPuffVoices } from './lib/voices.js'
import PART_VOICES from './lib/voices/parts.js'
import { GUIDE, WELCOME } from './lib/voices/welcome.js'

const SRC = fileURLToPath(new URL('../..', import.meta.url))
let passed = 0
async function test(name, fn) { await fn(); passed += 1; console.log(`  ok  ${name}`) }

const linesOf = (p) => [p.what, p.fills, ...p.steps.map((s) => s[1]), ...p.asks.map((a) => a[2]), ...p.more.map((m) => m[1])].filter(Boolean)

/** The words of every page a teacher can open, without the comments. */
function pagesText() {
  const out = []
  const walk = (dir) => readdirSync(dir, { withFileTypes: true }).forEach((e) => {
    const at = `${dir}/${e.name}`
    if (e.isDirectory()) { if (e.name !== 'puffGuide') walk(at) } else if (/\.jsx?$/.test(e.name) && !/\.(spec|test)\./.test(e.name)) out.push(readFileSync(at, 'utf8'))
  })
  for (const dir of ['app', 'features', 'shared', 'offline', 'components', 'config']) walk(`${SRC}/${dir}`)
  const text = out.join('\n').replace(/&amp;/g, '&').replace(/&(apos|rsquo|#39);/g, '’')
  // As it is written, and once more with the numbers a page fills in: "Add {count} & continue".
  return `${text}\n${text.replace(/\$?\{[^{}\n]*\}/g, '#')}`
}

await test('every part says what it is for, and every line has its place', () => {
  assert.ok(PARTS.length >= 50)
  assert.equal(new Set(PARTS.map((p) => p.id)).size, PARTS.length)
  for (const p of PARTS) {
    assert.ok(p.what && p.route.startsWith('/') && GROUPS.includes(p.group), p.id)
    for (const at of [...p.steps.map((s) => s[0]), ...p.asks.map((a) => a[0]), ...p.more.map((m) => m[0])]) assert.ok(p.places[at], `${p.id} has no place ${at}`)
    for (const line of linesOf(p)) {
      assert.match(line, /^[A-Z].*[.?]$/, line)
      assert.ok(line.length <= 125, `too long to listen to: ${line}`)
    }
  }
})

await test('the words Puff looks for are still on the pages', () => {
  const text = ` ${plain(pagesText())} `
  const gone = []
  for (const p of PARTS) {
    for (const [at, [kind, labels, more]] of Object.entries(p.places)) {
      if (kind === 'at') { assert.ok(typeof more === 'string' && more, `${p.id} ${at} has no selector`); continue }
      const words = labels.split('|').filter(Boolean)
      if (words.length && !words.some((w) => text.includes(` ${plain(w)} `))) gone.push(`${p.id} ${at}: ${labels}`)
    }
  }
  assert.deepEqual(gone, [], 'a page no longer has these words: change them in lib/parts.js')
})

await test('no two places of a part have the same name, and none shows a made-up one', () => {
  for (const p of PARTS) {
    const names = placesOf(p).map(([, name]) => name)
    assert.ok(names.length, p.id)
    assert.equal(new Set(names).size, names.length, p.id)
    assert.ok(!names.some((n) => /Grace|Moses|Mutale|\|/.test(n)), `${p.id}: ${names}`)
  }
})

await test('an address leads to its part', () => {
  const at = (path, query) => partAt(path, query)?.id
  assert.equal(at('/teacher'), 'home')
  assert.equal(at('/teacher/assessment-papers'), 'assessment-list')
  assert.equal(at('/teacher/assessment-papers/new'), 'assessment-papers')
  assert.equal(at('/teacher/assessment-papers/abc/edit'), 'assessment-papers')
  assert.equal(at('/teacher/assessment-papers/new', '?view=bank'), 'question-bank')
  assert.equal(at('/teacher/register/abc'), 'class-list')
  assert.equal(at('/teacher/register/abc/attendance'), 'class-register')
  assert.equal(at('/teacher/register/abc/results'), 'class-results')
  assert.equal(at('/teacher/library/abc'), 'library')
  assert.equal(at('/teacher/generate/sba-planner'), 'sba-planner')
  assert.equal(at('/teacher/generate/sba'), 'sba-primary')
  assert.equal(at('/teacher/subscription'), 'subscription')
  assert.equal(at('/settings'), 'settings')
  assert.equal(at('/settings/school'), 'set-school')
  assert.equal(at('/somewhere'), undefined)
  for (const p of PARTS) if (!isAway(p) && p.id !== 'notifications' && p.id !== 'class-results') assert.equal(at(...p.route.split(/(?=\?)/)), p.id)
})

await test('every teacher page belongs to a part, or is left out on purpose', () => {
  // Opened by address only, or closed to teachers (config/studioAvailability.js).
  const LEFT_OUT = [/^\/teacher\/(classic|dashboard-preview|register-preview|visual-studio)/, /^\/teacher\/generate\/(homework|worksheet|flashcards|notes)$/]
  const routes = readFileSync(`${SRC}/app/routes/teacherRoutes.jsx`, 'utf8')
  const pages = [...routes.matchAll(/^\s*(?:page|studio|redirect)?\w*\('(\/teacher[^']*)'(.*)/gm)].filter(([, , rest]) => !/Navigate|redirect/i.test(rest)).map(([, path]) => path)
  assert.ok(pages.length > 30, `found only ${pages.length} pages`)
  const without = pages.filter((path) => !LEFT_OUT.some((l) => l.test(path)) && !partAt(path.replace(/:\w+/g, 'x')))
  assert.deepEqual(without, [])
})

await test('search keeps the parts that hold every word', () => {
  assert.ok(search('marks').some((p) => p.id === 'mark-schedule'))
  assert.equal(search('').length, PARTS.length)
  assert.equal(search('zzz').length, 0)
})

await test('a teacher’s name is only written, never part of a line', () => {
  assert.equal(firstNameOf('Mrs Grace Phiri'), 'Grace')
  assert.equal(firstNameOf(undefined), '')
  assert.match(withName(LINES.hello, 'Grace'), /ZedExams, Grace\./)
  assert.equal(withName(LINES.help, 'Grace'), LINES.help)
})

await test('every line is recorded, and each part has all of its own', () => {
  for (const line of Object.values(LINES)) assert.ok({ ...GUIDE.lines.puff, ...WELCOME.lines.puff }[keyOf(line)], `no recording: ${line}`)
  for (const p of PARTS) {
    const has = { ...PART_VOICES[p.id].lines.puff, ...PART_VOICES.shared.lines.puff }
    for (const line of linesOf(p)) assert.ok(has[keyOf(line)], `${p.id} has no recording of: ${line}`)
  }
})

await test('the recordings fit their packs, and no sound is in this public repository', () => {
  const packs = new Set()
  for (const [id, v] of Object.entries({ GUIDE, WELCOME, ...PART_VOICES })) {
    v.packs.forEach((name) => { assert.match(name, /^puff-[a-z0-9-]+-\d-[0-9a-f]{8}\.mp3$/); assert.ok(!packs.has(name)); packs.add(name) })
    const ends = v.packs.map(() => 0)
    for (const [key, [n, from, to, mouth]] of Object.entries(v.lines.puff)) {
      assert.equal(from, ends[n], `${id}: ${key}`)
      ends[n] = to
      // 48 kbit a second, and two letters for each of 25 pictures a second.
      assert.ok(Math.abs((to - from) / 6000 - mouth.length / 50) < 0.35, `${id}: ${key}`)
      assert.match(mouth, /^[a-z]+$/)
    }
    assert.ok(ends.every((end) => end > 0 && end < 420000), id)
  }
  assert.equal(LESSON_VOICE_FOLDER, 'note-audio')
  const sounds = readdirSync(`${SRC}/features/puffGuide`, { recursive: true }).filter((f) => /\.(mp3|ogg|wav|m4a)$/.test(f))
  assert.deepEqual(sounds, [])
})

await test('a part’s recordings come when it is asked about, and Puff’s own words when it is pressed', async () => {
  const fetched = []
  const make = (sets) => ({ bring: async () => { fetched.push(...sets.flatMap((s) => s.packs)) }, find: () => sets[0].packs[0] })
  const one = (name, ...keys) => ({ packs: [name], lines: { puff: Object.fromEntries(keys.map((k) => [k, [0, 0, 1, 'a']])) } })
  const load = async () => ({ shared: one('s', 'choose the grade'), a: one('a', 'both', 'hello'), b: one('b', 'both') })
  const voices = createPuffVoices(load, make)
  assert.equal(voices.find('puff', 'hello'), null)
  await voices.bringGuide('a')
  assert.deepEqual(fetched, [...GUIDE.packs, 'a', 's'])
  await voices.bringPart('b')
  assert.deepEqual(fetched.slice(-2), ['b', 's'])
  assert.equal(voices.find('puff', 'choose the grade'), 's')
  assert.equal(voices.find('puff', 'both'), 'b')
  assert.equal(voices.find('puff', 'hello'), 'a')
  assert.equal(voices.find('puff', 'nothing'), null)
  const slow = createPuffVoices(load, make)
  await slow.bringFirst()
  assert.deepEqual(fetched.slice(-GUIDE.packs.length), GUIDE.packs, 'only its first words before it is pressed')
  assert.equal(slow.coming(), false)
  assert.equal(slow.find('puff', 'both'), null)
  assert.equal(slow.coming(), true, 'the list is on its way: the line may be in it')
  await slow.bringPart('b')
  assert.equal(slow.coming(), false)
  assert.equal(slow.find('puff', 'both'), 'b')
  const offline = createPuffVoices(async () => { throw new Error('offline') }, make)
  await offline.bringPart('a')
  assert.equal(offline.find('puff', 'hello'), null)
})

assert.equal(partOf('nothing'), null)
console.log(`\n${passed} Puff guide tests passed.`)
