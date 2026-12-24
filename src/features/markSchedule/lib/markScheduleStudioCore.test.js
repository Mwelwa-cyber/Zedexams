import assert from 'node:assert/strict'
import {
  classPickerSeed, currentMarksTerm, lastSubjects, nextTermOpensFor, periodFromClass,
  rememberSubjects, scheduleFromSaved, subjectsForClass, usableMarks, withPeriod,
} from './markScheduleStudioCore.js'
import { buildSchedule } from '../../../shared/utils/markSchedule.js'

// The term running, or the one just closed.
assert.deepEqual(currentMarksTerm(new Date(2026, 10, 12)), { term: 3, year: '2026' })
assert.deepEqual(currentMarksTerm(new Date(2026, 11, 24)), { term: 3, year: '2026' })
assert.deepEqual(currentMarksTerm(new Date(2027, 0, 5)), { term: 3, year: '2026' })
assert.deepEqual(currentMarksTerm(new Date(2027, 0, 20)), { term: 1, year: '2027' })
assert.equal(nextTermOpensFor('2026', 3), '11 January 2027')
assert.equal(nextTermOpensFor('2099', 3), '')

const header = { term: 3, year: '2026', nextTermOpens: '11 January 2027' }
assert.equal(withPeriod(header, { term: 1 }).nextTermOpens, nextTermOpensFor(2026, 2) && withPeriod(header, { term: 1 }).nextTermOpens)
assert.notEqual(withPeriod(header, { term: 1 }).nextTermOpens, '11 January 2027')
assert.equal(withPeriod({ ...header, nextTermOpens: 'To be told' }, { term: 1 }).nextTermOpens, 'To be told')

// A class keeps the term it was made in, so this year's class takes the calendar's.
const now = { term: 3, year: '2026' }
assert.deepEqual(periodFromClass({ year: 2026, term: 'Term 1' }, now), now)
assert.deepEqual(periodFromClass({ year: 2025, term: 'Term 2' }, now), { term: 2, year: '2025' })
assert.deepEqual(periodFromClass({ year: 2027, term: '' }, now), { term: 1, year: '2027' })
assert.deepEqual(periodFromClass({}, now), now)

// The class's own subjects, one out-of mark, short enough for the page.
assert.ok(subjectsForClass('G5').some((s) => s.label === 'EXPR ARTS'))
// No heading holds a word the narrow printed columns would break.
for (const g of ['G5', 'G7']) assert.ok(subjectsForClass(g, g === 'G7' ? 'previous' : 'cbc').every((s) => s.label.split(' ').every((w) => w.length <= 7)), g)
assert.equal(new Set(subjectsForClass('G5').map((s) => s.max)).size, 1)
for (const g of ['', 'ECE_N', 'G1', 'G4', 'G7', 'F1', 'F4']) {
  const list = subjectsForClass(g)
  assert.ok(list.length >= 4 && list.length <= 8, `${g}: ${list.length}`)
  assert.equal(new Set(list.map((s) => s.key)).size, list.length)
}
const box = new Map()
const storage = { getItem: (k) => box.get(k) ?? null, setItem: (k, v) => box.set(k, v) }
rememberSubjects('t1', 'G5', [{ key: 'x', label: 'MATHS', max: 50 }], storage)
assert.deepEqual(lastSubjects('t1', 'G5', storage), [{ key: 's1', label: 'MATHS', max: 50 }])
assert.equal(lastSubjects('t1', 'G6', storage), null)
assert.equal(lastSubjects('t2', 'G5', storage), null)
assert.equal(lastSubjects('t1', 'G5', { getItem() { throw new Error('private') } }), null)

assert.deepEqual(classPickerSeed('G7'), { curriculumMode: 'previous', gradeLabel: 'Grade 7' })
assert.deepEqual(classPickerSeed('F1', 'cbc'), { curriculumMode: 'cbc', gradeLabel: 'Form 1' })

// A wrong mark is kept as typed and counted nowhere. Blank is not wrong, and not 0.
const subjects = [{ key: 'm', label: 'MATHS', max: 25 }, { key: 'e', label: 'ENGLISH', max: 25 }]
const typed = [{ id: 'a', name: 'Alice', marks: { m: '85', e: '20' }, comment: '' }, { id: 'b', name: 'Bob', marks: { m: '10,5' }, comment: 'See me.' }, { id: 'c', name: 'Absent Andy', marks: {}, comment: '' }]
const { usable, toFix } = usableMarks(typed, subjects)
assert.deepEqual(usable[0].marks, { e: 20 })
assert.deepEqual(usable[1].marks, { m: 10.5 })
assert.deepEqual(usable[2].marks, {})
assert.deepEqual(toFix, [{ pupilId: 'a', subjectKey: 'm', typed: '85' }])
assert.equal(typed[0].marks.m, '85')

// Saved and opened again: the same schedule, wrong mark still in its box,
// suggested comments still suggestions, the teacher's own words kept.
const byId = new Map(buildSchedule(usable, subjects).map((p) => [p.id, p]))
const saved = { header: { grade: 'G5', term: 3, year: '2026' }, subjects, marksToFix: toFix, pupils: usable.map((p, i) => ({ ...byId.get(p.id), sn: i + 1 })) }
assert.notEqual(saved.pupils[0].comment, '')
const back = scheduleFromSaved(JSON.parse(JSON.stringify(saved)))
assert.deepEqual(back.pupils, [
  { ...typed[0], marks: { m: '85', e: 20 } },
  { ...typed[1], marks: { m: 10.5 } },
  typed[2],
])
assert.deepEqual(back.subjects, subjects)
assert.equal(back.header.gradeLabel, 'Grade 5')
// An old copy without ids or a comment.
assert.equal(new Set(scheduleFromSaved({ subjects, pupils: [{ name: 'A' }, { name: 'B' }] }).pupils.map((p) => p.id)).size, 2)

// A small class: every suggested comment is still a suggestion when opened again.
for (let round = 0; round < 40; round += 1) {
  for (const size of [1, 3, 5, 8, 10, 12, 20]) {
    const pupils = Array.from({ length: size }, (_, i) => ({ id: `r${round}-${i}`, name: `Pupil${round}x${i} Banda`, marks: { m: (round * 7 + i * 13) % 61, e: (round + i * 5) % 41 }, comment: '' }))
    const list = [{ key: 'm', label: 'MATHS', max: 60 }, { key: 'e', label: 'ENGLISH', max: 40 }]
    const again = scheduleFromSaved({ header: { grade: 'G5' }, subjects: list, pupils: buildSchedule(pupils, list) })
    assert.deepEqual(again.pupils.filter((p) => p.comment), [], `class of ${size}, round ${round}`)
  }
}

console.log('markScheduleStudioCore: ok')
