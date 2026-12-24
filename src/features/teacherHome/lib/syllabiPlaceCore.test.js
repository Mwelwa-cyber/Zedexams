// test:syllabi-place — the address of Syllabi Studio and "Your subjects",
// checked against the two shipped syllabus files.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { placesForClasses, resolvePlace, searchSyllabi, syllabusName, toSlug } from './syllabiPlaceCore.js'
import { STUDIO_SUBJECT_TO_KB_2013 } from '../../../utils/syllabus2013Topics.js'

const read = (name) => JSON.parse(readFileSync(new URL(`../../../../public/syllabi/${name}`, import.meta.url), 'utf8'))
const wrap = (raw) => Object.fromEntries(Object.entries(raw).map(([k, sheets]) => [k, { icon: '', cat: '', short: k, sheets }]))
const current = wrap(read('curriculum-data.json'))
const raw2013 = read('curriculum-data-2013.json')
const legacy = wrap(raw2013)

// ── The address ─────────────────────────────────────────────────────────────
for (const data of [current, legacy]) {
  const slugs = Object.keys(data).map(toSlug)
  assert.equal(new Set(slugs).size, slugs.length, 'two syllabi share an address name')
  for (const [subject, { sheets }] of Object.entries(data)) {
    for (const level of Object.keys(sheets)) {
      assert.deepEqual(resolvePlace(data, { subject: toSlug(subject), level: toSlug(level) }), { subject, level })
    }
  }
}
assert.deepEqual(resolvePlace(current, { subject: 'no-such-syllabus' }), { subject: null, level: null })
assert.deepEqual(resolvePlace(null, { subject: 'x' }), { subject: null, level: null })
assert.equal(resolvePlace(current, { subject: 'physics-syllabus-forms-1-4', level: 'grade-99' }).level, null)

// A 2013 primary subject drawn as two cards still opens from its plain name.
const split = {
  'Maths (Grades 1-7, 2013)__primary': { sheets: { 'Grade 4': { rows: [] } } },
  'Maths (Grades 1-7, 2013)__upper': { sheets: { 'Grade 7': { rows: [] } } },
}
assert.deepEqual(resolvePlace(split, { subject: 'maths-grades-1-7-2013', level: 'grade-7' }),
  { subject: 'Maths (Grades 1-7, 2013)__upper', level: 'Grade 7' })

// ── Your subjects ───────────────────────────────────────────────────────────
const opens = (place) => {
  const got = resolvePlace(place.era === 'legacy' ? legacy : current, place)
  assert.ok(got.subject && got.level, `opens nothing: ${place.id}`)
  return got
}
const one = (a) => placesForClasses([a], current)[0]

assert.deepEqual(opens(one({ grade: 'G5', subject: 'integrated_science', curriculumType: 'cbc' })),
  { subject: 'Science Syllabus (Grades 4-6)', level: 'Grade 5' })
assert.deepEqual(opens(one({ grade: 'F2', subject: 'commerce', curriculumType: 'cbc' })),
  { subject: 'Commerce & Principles of Accounts Syllabus (Forms 1-4)', level: 'Form 2' })
assert.equal(opens(one({ grade: 'ECE_R', subject: 'numeracy', curriculumType: 'cbc' })).level, '4-5 Years - Pre-Maths & Science')
assert.equal(opens(one({ grade: 'G5', subject: 'mathematics', curriculumType: 'previous' })).subject, 'Mathematics Syllabus (Grades 1-7, 2013)')
// Grade 7 is only in the 2013 set, whatever the class says.
assert.equal(one({ grade: 'G7', subject: 'social_studies', curriculumType: 'cbc' }).era, 'legacy')

// Every 2013 place on offer is a level that file has, and none it has is missed.
for (const [key, subject] of Object.entries(STUDIO_SUBJECT_TO_KB_2013)) {
  for (let n = 1; n <= 12; n++) {
    const place = placesForClasses([{ grade: `G${n}`, subject, curriculumType: 'previous' }], null)[0]
    const here = place?.era === 'legacy' && place.subject === toSlug(key)
    assert.equal(here, Boolean(raw2013[key]?.[`Grade ${n}`]), `${key} Grade ${n}`)
  }
}

assert.deepEqual(placesForClasses([], current), [])
assert.deepEqual(placesForClasses([{ grade: 'G5', subject: 'chemistry', curriculumType: 'cbc' }], current), [])
assert.deepEqual(placesForClasses([{ grade: 'G5', subject: 'mathematics', isActive: false }], current), [])
const twice = [{ grade: 'G5', subject: 'mathematics', className: '5A' }, { grade: 'G5', subject: 'mathematics', className: '5B' }]
assert.equal(placesForClasses(twice, current).length, 1)
// Before the 2023 set loads nothing is guessed about it.
assert.deepEqual(placesForClasses(twice, null), [])

// ── Search ──────────────────────────────────────────────────────────────────
assert.ok(searchSyllabi(current, 'photosynthesis').length > 0)
assert.deepEqual(searchSyllabi(current, 'zzzz-no-such-topic'), [])
assert.deepEqual(searchSyllabi(current, '  '), [])
assert.equal(searchSyllabi(current, 'the', 5).length, 5)
assert.equal(syllabusName('legacy'), '2013 syllabus')

console.log('syllabi place: ok')
