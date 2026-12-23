/**
 * The decisions inside the run-by-hand scripts that delete or overwrite live
 * documents. Nothing in CI runs those scripts, so what they choose is tested
 * here and the wiring is read as text.
 */
import assert from 'node:assert'
import { readFileSync, readdirSync } from 'node:fs'
import { isOddNote, unpublishPatch, publishStateOf } from './lib/oddNotes.mjs'
import { deletionHappened, judgeProfile } from './lib/resurrectedProfiles.mjs'
import { demoReuseRefusal } from './lib/demoTrialReuse.mjs'

let passed = 0
const ok = (name, cond) => { assert.ok(cond, name); passed++; console.log(`  ✓ ${name}`) }
const read = (name) => readFileSync(new URL(`./${name}`, import.meta.url), 'utf8')

// cleanup-odd-notes
ok('a published rich text note is odd', isOddNote({ isPublished: true, noteFormat: 'rich_text' }))
ok('a legacy note with no format is odd', isOddNote({ isPublished: true, content: '<p>x</p>' }))
ok('an unpublished one is not touched', !isOddNote({ isPublished: false, noteFormat: 'rich_text' }) && !isOddNote({ published: true, noteFormat: 'rich_text' }))
ok('a slide lesson is not a note', !isOddNote({ isPublished: true, slides: [{ id: 1 }] }))
ok('a PowerPoint lesson is not a note', !isOddNote({ isPublished: true, slides: [], mode: 'pptx_viewer' }) && !isOddNote({ isPublished: true, creationMode: 'pptx_viewer' }))
ok('unpublishing writes the field learners are filtered on', unpublishPatch('now').isPublished === false && unpublishPatch('now').status === 'draft')
ok('the backup keeps what the patch replaces', publishStateOf({ isPublished: true, status: 'published', publishedAt: 5 }).publishedAt === 5)
{
  const src = read('cleanup-odd-notes.mjs')
  ok('the script queries that field and asks first', /where\(PUBLISHED_FIELD, '==', true\)/.test(src) && !/where\('published'/.test(src) && /confirmByTyping\(/.test(src))
  ok('unpublishPatch matches unpublishNote', /isPublished:\s*false/.test(readFileSync(new URL('../src/features/notes/lib/firestore.js', import.meta.url), 'utf8')))
}

// cleanup-resurrected-profiles
ok('a cancelled deletion did not happen', !deletionHappened({ status: 'cancelled' }) && !deletionHappened({ status: 'cancelled', phase: 'irreversible' }))
ok('a crashed one did not happen', !deletionHappened({ status: 'pending' }))
ok('an irreversible one did', deletionHappened({ status: 'pending', phase: 'irreversible' }) && deletionHappened({ status: 'done' }))
ok('a live user is never deleted, named or not', !judgeProfile({ tombstone: { status: 'done', phase: 'irreversible' }, auth: 'exists' }).ok && !judgeProfile({ named: true, auth: 'exists' }).ok)
ok('a failed lookup is not "missing"', !judgeProfile({ named: true, auth: 'unknown' }).ok)
ok('a real leftover is still found', judgeProfile({ tombstone: { status: 'done', phase: 'irreversible' }, auth: 'missing' }).ok && judgeProfile({ named: true, auth: 'missing' }).ok)
ok('the script judges every candidate', /judgeProfile\(/.test(read('cleanup-resurrected-profiles.mjs')) && /auth\/user-not-found/.test(read('cleanup-resurrected-profiles.mjs')))

// create-demo-trials
ok('a staff account is refused', demoReuseRefusal({ role: 'teacher' }) !== null && demoReuseRefusal({ role: 'admin', demo: true }) !== null)
ok('a real learner and a bare sign-in are refused', demoReuseRefusal({ role: 'learner' }) !== null && demoReuseRefusal(null) !== null)
ok('a demo account that paid is refused', demoReuseRefusal({ role: 'learner', demo: true, subscriptionProvider: 'lenco' }) !== null)
ok('our own demo account is reused', demoReuseRefusal({ role: 'learner', demo: true, subscriptionProvider: 'manual_grant' }) === null)
ok('a reused account gets the password the CSV lists', /updateUser\([^)]*password/s.test(read('create-demo-trials.mjs')))

// cleanup-storage-orphans
{
  const src = read('cleanup-storage-orphans.mjs')
  ok('it reads the audit\'s live set, spares new files and asks first', /LIVE_REF_SOURCES/.test(src) && /bankRowPaths\(/.test(src) && /minAgeDays/.test(src) && /confirmByTyping\(/.test(src))
}

// Every script: the direct-run check that does nothing in a folder with a space
const files = readdirSync(new URL('.', import.meta.url)).filter((f) => f.endsWith('.mjs'))
const broken = files.filter((f) => {
  const code = read(f).split('\n').filter((l) => !/^\s*(\/\/|\*)/.test(l)).join('\n')
  return /import\.meta\.url\s*===\s*`file:\/\/\$\{process\.argv\[1\]/.test(code) && !/import\.meta\.url\.endsWith\(/.test(code)
})
ok(`no script compares import.meta.url with a raw path (use lib/isDirectRun.mjs): ${broken.join(', ')}`, broken.length === 0)

// admin 14 has no default bucket: bucket() with none configured throws
const noBucket = files.filter((f) => {
  const code = read(f).split('\n').filter((l) => !/^\s*(\/\/|\*)/.test(l)).join('\n')
  return /getStorage\(\)\.bucket\(\)/.test(code) && !/storageBucket/.test(code)
})
ok(`no script asks for a default bucket it never named: ${noBucket.join(', ')}`, noBucket.length === 0)

console.log(`operator scripts: ${passed} checks passed`)
