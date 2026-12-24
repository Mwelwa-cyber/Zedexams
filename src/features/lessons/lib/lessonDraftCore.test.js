/**
 * Pure rules for the classic Lesson Editor's local draft. Run: node src/features/lessons/lib/lessonDraftCore.test.js
 */
import {
  LESSON_DRAFT_TTL,
  lessonDraftKey,
  lessonSignature,
  buildLessonDraftPayload,
  parseLessonDraft,
  shouldRestoreLessonDraft,
  legacyLessonDraftKeys,
} from './lessonDraftCore.js'
import { createEmptyLesson } from './lessonConstants.js'

let failures = 0
const assert = (c, m) => { if (c) console.log(`  ✓ ${m}`); else { failures += 1; console.error(`  ✗ ${m}`) } }
const NOW = 1_800_000_000_000

console.log('key')
assert(lessonDraftKey('u1', null) === 'zedexams-lesson-draft:u1:new', 'new lesson key carries the user id')
assert(lessonDraftKey('u1', 'L9') === 'zedexams-lesson-draft:u1:L9', 'edit key carries user and lesson')
assert(lessonDraftKey('u1', 'x') !== lessonDraftKey('u2', 'x'), 'two accounts on one device never share a draft')
assert(lessonDraftKey(null, null) === null, 'no user → no key (never an "undefined" bucket)')

console.log('signature ignores random ids')
const a = createEmptyLesson('slide-builder')
const b = createEmptyLesson('slide-builder')
assert(JSON.stringify(a) !== JSON.stringify(b), 'precondition: two pristine lessons differ in slide ids')
assert(lessonSignature(a, '') === lessonSignature(b, ''), 'pristine lessons share a signature')
assert(lessonSignature({ ...a, title: 'Cells' }, '') !== lessonSignature(a, ''), 'a title changes it')
assert(lessonSignature(a, 'notes') !== lessonSignature(a, ''), 'quick notes change it')
const edited = { ...a, slides: a.slides.map((s, i) => (i === 1 ? { ...s, body: 'typed' } : s)) }
assert(lessonSignature(edited, '') !== lessonSignature(a, ''), 'editing a slide changes it')

console.log('payload')
const base = { uid: 'u1', lessonId: null, selectedMode: 'slide-builder', loading: false, quickNotes: '', baselineSignature: null, now: NOW }
assert(buildLessonDraftPayload({ ...base, form: a }) === null, 'an untouched new lesson is not worth saving')
assert(buildLessonDraftPayload({ ...base, form: { ...a, title: 'Cells' } }) !== null, 'a typed title is')
assert(buildLessonDraftPayload({ ...base, form: a, quickNotes: 'pasted notes' }) !== null, 'pasted quick notes are')
assert(buildLessonDraftPayload({ ...base, selectedMode: null, form: { ...a, title: 'x' } }) === null, 'no mode chosen yet → nothing')
assert(buildLessonDraftPayload({ ...base, loading: true, form: { ...a, title: 'x' } }) === null, 'still loading → nothing')
assert(buildLessonDraftPayload({ ...base, uid: null, form: { ...a, title: 'x' } }) === null, 'no user → nothing')
const p = buildLessonDraftPayload({ ...base, form: { ...a, title: 'Cells' } })
assert(p.key === 'zedexams-lesson-draft:u1:new' && p.draft.savedAt === NOW, 'carries its own key and a timestamp')
assert(p.draft.selectedMode === 'slide-builder' && p.draft.form.title === 'Cells', 'carries mode and form')
const loaded = { ...a, title: 'Saved title' }
const sig = lessonSignature(loaded, '')
assert(buildLessonDraftPayload({ ...base, lessonId: 'L1', form: loaded, baselineSignature: sig }) === null, 'editing: unchanged since load → nothing')
assert(buildLessonDraftPayload({ ...base, lessonId: 'L1', form: { ...loaded, topic: 't' }, baselineSignature: sig }) !== null, 'editing: changed since load → saved')
assert(buildLessonDraftPayload({ ...base, lessonId: 'L1', form: loaded, baselineSignature: null }) === null, 'editing: baseline not captured yet → nothing')

const own = { ...a, grade: '5', subject: 'Mathematics' }
assert(buildLessonDraftPayload({ ...base, form: own, startForm: own }) === null, 'a lesson that started on the teacher\'s own class is untouched')
assert(buildLessonDraftPayload({ ...base, form: { ...own, title: 'x' }, startForm: own }) !== null, 'and is work once something is typed')

console.log('parse')
const good = { savedAt: NOW - 1000, selectedMode: 'slide-builder', form: { title: 'x' }, quickNotes: '' }
assert(parseLessonDraft(JSON.stringify(good), NOW)?.form.title === 'x', 'a fresh draft parses')
assert(parseLessonDraft(JSON.stringify({ ...good, savedAt: NOW - LESSON_DRAFT_TTL - 1 }), NOW) === null, 'an expired draft is refused')
assert(parseLessonDraft('{not json', NOW) === null, 'corrupt JSON is refused, not thrown')
assert(parseLessonDraft(JSON.stringify({ ...good, form: null }), NOW) === null, 'no form → refused')
assert(parseLessonDraft(JSON.stringify({ ...good, selectedMode: '' }), NOW) === null, 'no mode → refused')
assert(parseLessonDraft(null, NOW) === null, 'null → null')
assert(parseLessonDraft(JSON.stringify({ ...good, savedAt: 'yesterday' }), NOW) === null, 'non-numeric savedAt is refused')
// the shape the OLD editor wrote: ISO string savedAt
assert(parseLessonDraft(JSON.stringify({ form: {}, quickNotes: '', savedAt: '2026-01-01T00:00:00Z' }), NOW) === null, 'the legacy ISO-string draft is never restored')

console.log('restore decision')
assert(shouldRestoreLessonDraft(good, { isEditing: false }) === true, 'new lesson: always restore a live draft')
assert(shouldRestoreLessonDraft(good, { isEditing: true, serverUpdatedAtMs: good.savedAt - 1 }) === true, 'editing: draft newer than the saved lesson → restore')
assert(shouldRestoreLessonDraft(good, { isEditing: true, serverUpdatedAtMs: good.savedAt + 1 }) === false, 'editing: saved lesson is newer → do NOT clobber it')
assert(shouldRestoreLessonDraft(good, { isEditing: true, serverUpdatedAtMs: 0 }) === true, 'editing: unknown server time → the draft (unsaved by definition) wins')

console.log('legacy key cleanup')
const store = { length: 4, k: ['zedexams-lesson-draft-slide-builder', 'zedexams-lesson-draft:u1:new', 'zedexams-lesson-draft-L1', 'other'], key(i) { return this.k[i] } }
const legacy = legacyLessonDraftKeys(store)
assert(legacy.length === 2 && legacy.every((k) => k.startsWith('zedexams-lesson-draft-')), 'finds the old un-namespaced keys only')
assert(!legacy.includes('zedexams-lesson-draft:u1:new'), 'never matches the new namespaced key')
assert(legacyLessonDraftKeys(null).length === 0, 'no storage → empty')

if (failures) { console.error(`\n${failures} assertion(s) failed.`); process.exit(1) }
console.log('\nAll lessonDraftCore tests passed.')
