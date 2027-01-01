#!/usr/bin/env node
/**
 * upload-teacher-guides — puts the Teacher's Guides in the private bucket, one
 * JSON file a guide: teacher-guides/<noteKey>.json.
 *
 * The guides used to be in the code (src/features/notes/guides/data/*.js), and
 * this repository is public, so anyone could read them, and the site shipped
 * them as files anyone could download. They now live only in the bucket, which
 * storage.rules shuts to every browser, and an admin reads one through
 * apiTeacherBooks (`?guide=<noteKey>`, functions/teacherBooks).
 *
 * Nothing of a guide may be written back into this repository. To change a
 * guide, keep the guide files outside it, edit them there and run this with
 * --dir.
 *
 * Every guide is checked before anything is sent: its shape
 * (guideCore.validateGuide), and that it agrees with the Grade-7 bundle (title,
 * subject, grade, quiz letters, how many checks). These are the checks that
 * test:teacher-guides ran while the guides were in the code. One problem and
 * nothing is sent.
 *
 * SAFETY: a dry run by default. Nothing is written unless --live.
 *
 * Usage:
 *   # Read and check the guides, no credentials needed:
 *   node scripts/upload-teacher-guides.mjs
 *
 *   # Put them in the bucket:
 *   export GOOGLE_APPLICATION_CREDENTIALS=/path/to/service-account.json
 *   node scripts/upload-teacher-guides.mjs --live
 *
 * Flags:
 *   --from <git ref>   read the guide files from this commit (default: the last
 *                      commit on main that held them in the code)
 *   --dir <folder>     read the guide files (*.js, each `export default {…}`)
 *                      from a folder instead
 *   --bucket <name>    Storage bucket (default: STORAGE_BUCKET, else
 *                      examsprepzambia.firebasestorage.app)
 *   --live             upload (default: dry run)
 */
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { loadAdminSdk } from './lib/adminSdk.mjs'
import { validateGuide } from '../src/features/notes/guides/guideCore.js'
import { GUIDE_KEYS, HELD_KEYS } from '../src/features/notes/guides/guideIndex.js'
import { isReaderNote } from '../src/features/notes/reader/readerCore.js'

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..')
// The last commit on main with the guides in src/features/notes/guides/data/.
const LAST_IN_CODE = 'bb2b9462ae8a6db3790ca74639709ee410b8250e'
const DATA_DIR = 'src/features/notes/guides/data'
const ROOT = 'teacher-guides'

const args = process.argv.slice(2)
const flag = (name) => args.includes(name)
const value = (name, fallback) => {
  const i = args.indexOf(name)
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback
}
const live = flag('--live')
const dir = value('--dir', '')
const from = value('--from', LAST_IN_CODE)
const bucketName = value('--bucket', process.env.STORAGE_BUCKET || 'examsprepzambia.firebasestorage.app')

/** Copies the guide files into a folder of our own, as .mjs, and names them. */
function gatherFiles(into) {
  if (dir) {
    return readdirSync(dir).filter((f) => f.endsWith('.js')).map((f) => {
      writeFileSync(join(into, f.replace(/\.js$/, '.mjs')), readFileSync(join(dir, f)))
      return f
    })
  }
  const git = (...a) => execFileSync('git', ['-C', REPO, ...a], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
  const names = git('ls-tree', '--name-only', `${from}:${DATA_DIR}`).split('\n').filter((f) => f.endsWith('.js'))
  for (const f of names) writeFileSync(join(into, f.replace(/\.js$/, '.mjs')), git('show', `${from}:${DATA_DIR}/${f}`))
  return names
}

const work = mkdtempSync(join(tmpdir(), 'teacher-guides-'))
const guides = {}
try {
  const names = gatherFiles(work)
  if (!names.length) throw new Error(`no guide files found in ${dir || `${from}:${DATA_DIR}`}`)
  for (const f of names) {
    const mod = await import(pathToFileURL(join(work, f.replace(/\.js$/, '.mjs'))).href)
    for (const [key, guide] of Object.entries(mod.default || {})) {
      if (guides[key]) throw new Error(`${key} is in two files`)
      guides[key] = guide
    }
  }
} finally {
  rmSync(work, { recursive: true, force: true })
}

// ── Check every guide against the Grade-7 bundle ──────────────────────────────
const seed = JSON.parse(readFileSync(join(REPO, 'src/features/notes/seed/grade7Seed.json'), 'utf8'))
const noteByKey = new Map(seed.notes.map((n) => [n.seedKey, n]))
const problems = []
const bad = (msg) => problems.push(msg)

for (const [key, guide] of Object.entries(guides)) {
  for (const p of validateGuide(guide, key)) bad(p)
  const note = noteByKey.get(key)
  if (!note) { bad(`${key}: no such note in the bundle`); continue }
  if (guide.title !== note.title) bad(`${key}: title "${guide.title}" != "${note.title}"`)
  if (guide.subject !== note.subject) bad(`${key}: subject mismatch`)
  if (String(guide.grade) !== String(note.grade)) bad(`${key}: grade mismatch`)
  const held = HELD_KEYS.has(key)
  const reader = isReaderNote(note.blocks)
  if (!held && !reader) bad(`${key}: live guide for a note that is not in the reader format`)
  if (held && reader) bad(`${key}: held guide, but its note is now a reader note; take it out of HELD_KEYS`)
  const quizBlock = note.blocks.find((b) => b.type === 'quiz')
  const bank = quizBlock ? seed.quizzes?.[quizBlock.quizKey] : null
  const want = (bank || []).map((q) => 'ABCD'[q.answer]).join('')
  const got = (guide.answers?.quiz || []).map((q) => q.letter).join('')
  if (got !== want) bad(`${key}: quiz letters ${got} != ${want}`)
  const count = (type) => note.blocks.filter((b) => b.type === type).length
  if ((guide.answers?.sectionChecks || []).length !== count('sectioncheck')) bad(`${key}: sectionChecks count`)
  if ((guide.answers?.quickChecks || []).length !== count('quickcheck')) bad(`${key}: quickChecks count`)
}
// The page lists a topic's guide from guideIndex.js GUIDE_KEYS, so the two must agree.
const found = Object.keys(guides).sort().join()
if (found !== [...GUIDE_KEYS].sort().join()) bad(`guideIndex.js GUIDE_KEYS and the guide files list different notes`)

if (problems.length) {
  console.error(problems.join('\n'))
  console.error(`\n${problems.length} problem(s); nothing was sent.`)
  process.exit(1)
}
console.log(`ok: ${Object.keys(guides).length} guides are whole and agree with the Grade-7 bundle`)

if (!live) {
  console.log(`dry run: would write ${Object.keys(guides).length} files to gs://${bucketName}/${ROOT}/ (add --live to send them)`)
  process.exit(0)
}

const admin = await loadAdminSdk()
if (!admin.getApps().length) admin.initializeApp({ storageBucket: bucketName })
const bucket = admin.getStorage().bucket()
for (const [key, guide] of Object.entries(guides)) {
  await bucket.file(`${ROOT}/${key}.json`).save(JSON.stringify(guide), {
    resumable: false,
    contentType: 'application/json; charset=utf-8',
    metadata: { cacheControl: 'private, no-store' },
  })
  console.log(`wrote ${ROOT}/${key}.json`)
}
console.log(`done: ${Object.keys(guides).length} guides in gs://${bucketName}/${ROOT}/`)
