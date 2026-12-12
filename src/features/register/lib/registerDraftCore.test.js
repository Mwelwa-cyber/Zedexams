/** Run: node src/features/register/lib/registerDraftCore.test.js */
import { REGISTER_DRAFT_TTL, registerDraftKey, registerFormHasWork, buildRegisterDraftPayload, parseRegisterDraft } from './registerDraftCore.js'

let failures = 0
const assert = (c, m) => { if (c) console.log(`  ✓ ${m}`); else { failures += 1; console.error(`  ✗ ${m}`) } }
const NOW = 1_800_000_000_000
const seeded = { className: '', curriculum: 'cbc', grade: '', stream: '', year: 2026, classTeacherName: 'Ms Banda', school: 'Chilanga Primary', status: 'active' }

console.log('has work')
assert(!registerFormHasWork(seeded), 'the editor’s own seeding (school, teacher, year) is not work')
assert(registerFormHasWork({ ...seeded, className: 'Grade 4A' }), 'a class name is')
assert(registerFormHasWork({ ...seeded, grade: '5' }), 'a grade is')
assert(registerFormHasWork({ ...seeded, stream: 'B' }), 'a stream is')
assert(!registerFormHasWork({ ...seeded, className: '   ', stream: '  ' }), 'whitespace is not')
assert(!registerFormHasWork(null), 'null is not')

console.log('payload')
const p = buildRegisterDraftPayload({ uid: 'u1', editing: false, form: { ...seeded, grade: '4' }, nameIsAuto: true, now: NOW })
assert(p.key === 'zedexams-register-draft:u1' && p.draft.form.grade === '4' && p.draft.nameIsAuto === true && p.draft.savedAt === NOW, 'carries key, form, nameIsAuto, time')
assert(buildRegisterDraftPayload({ uid: 'u1', editing: false, form: seeded, nameIsAuto: true }) === null, 'untouched → nothing')
assert(buildRegisterDraftPayload({ uid: 'u1', editing: true, form: { ...seeded, grade: '4' }, nameIsAuto: false }) === null, 'editing an existing class → nothing (the saved class is the source of truth)')
assert(buildRegisterDraftPayload({ uid: null, editing: false, form: { ...seeded, grade: '4' }, nameIsAuto: true }) === null, 'no user → nothing')
assert(registerDraftKey('') === null, 'no user → no key')

console.log('parse')
const raw = JSON.stringify(p.draft)
assert(parseRegisterDraft(raw, NOW + 1)?.form.grade === '4', 'round-trips')
assert(parseRegisterDraft(raw, NOW + REGISTER_DRAFT_TTL + 1) === null, 'expired')
assert(parseRegisterDraft('{bad', NOW) === null, 'corrupt')
assert(parseRegisterDraft(JSON.stringify({ ...p.draft, form: null }), NOW) === null, 'no form')
assert(parseRegisterDraft(JSON.stringify({ ...p.draft, form: { ...seeded } }), NOW) === null, 'a draft with no work in it is not restored')
assert(parseRegisterDraft(null, NOW) === null, 'null')

if (failures) { console.error(`\n${failures} assertion(s) failed.`); process.exit(1) }
console.log('\nAll registerDraftCore tests passed.')
