/**
 * subjectProgressCore — the learner's subject progress percentage.
 *
 * Every case below is one of the ways the previous model produced a number
 * nobody could have earned. The Home Economics case is the reported bug: a
 * subject with nothing published in it, never opened, reading 100%.
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  TOPIC_PASS_MARK,
  buildSubjectTermRows,
  buildSubjectTopics,
  summariseSubjectProgress,
  computeSubjectProgress,
  subjectRowMeta,
  subjectRowParts,
  isQuietSubject,
  orderSubjectsForHome,
  arrangeTopicRows,
  bestOpenTerm,
  strandGroups,
  notesWithoutRow,
} from '../src/features/learnerHome/lib/subjectProgressCore.js'
import { TOPICS, SUBTOPICS, SUBTOPIC_NOTES } from '../src/config/curriculum.js'

const tests = []
const test = (name, fn) => tests.push([name, fn])

// ── The denominator is the term's own rows ──────────────────────────

test('the term rows are what the screen lists, for an authored plan', () => {
  // Grade 7 Integrated Science Term 1 is five rows in the owner's plan:
  // the textbook's topics 1 to 3.
  const { rows, planSource, unplacedCount } = buildSubjectTermRows({ subjectId: 'science', grade: 7, term: 1 })
  assert.equal(planSource, 'authored')
  assert.equal(unplacedCount, 0)
  assert.deepEqual(rows.map((r) => r.name), [
    'The Digestive System', 'Diseases — Viruses & Bacteria', 'Fruits & Seeds as Food',
    'Separating Substances', 'Water Supply System',
  ])
  assert.ok(rows.every((r) => r.planned))
})

test('a fully placed plan repeats nothing across terms', () => {
  // Grade 7 Science places every catalogue sub-topic, so no row is on more
  // than one tab (the Solar System used to show on all three).
  const names = [1, 2, 3].flatMap((term) =>
    buildSubjectTermRows({ subjectId: 'science', grade: 7, term }).rows.map((r) => r.name))
  assert.equal(new Set(names).size, names.length)
  assert.equal(names.length, 16)
})

test('a subject with no authored plan gets the divided catalogue', () => {
  const { planSource, rows } = buildSubjectTermRows({ subjectId: 'home-economics', grade: 7, term: 1 })
  assert.equal(planSource, 'derived')
  assert.ok(rows.length > 0)
})

// ── The reported bug ────────────────────────────────────────────────

test('THE HOME ECONOMICS BUG: nothing published, never opened → no percentage', () => {
  // The old model: six distinct free-text topicScores keys, clamped by
  // Math.min(keys, catalogueTopics) to 6/6, printed as 100%.
  const results = [{
    quizId: 'q-elsewhere',
    percentage: 40,
    topicScores: {
      General: { correct: 2, total: 5 },
      'Something Else': { correct: 1, total: 2 },
      'Another Thing': { correct: 0, total: 3 },
      Misc: { correct: 1, total: 1 },
      Untagged: { correct: 1, total: 1 },
      Whatever: { correct: 1, total: 1 },
    },
  }]
  const { summary } = computeSubjectProgress({
    subjectId: 'home-economics', grade: 7, term: 1,
    subjectNotes: [], termNotes: [], subjectQuizzes: [], noteProgress: [], results,
  })
  assert.equal(summary.state, 'no-material')
  assert.equal(summary.percent, null, 'a subject with nothing published is not measured')
  assert.equal(summary.done, 0)
  assert.equal(summary.withMaterial, 0)
  assert.match(subjectRowMeta({ term: 1, summary }), /Material coming soon/)
})

test('an unmatched topicScores key credits nothing, and is never clamped up', () => {
  const rows = [{ name: 'Food Preservation' }, { name: 'Consumer Rights' }]
  const topics = buildSubjectTopics({
    rows,
    subjectQuizzes: [{ id: 'q1', topic: 'Food Preservation' }],
    results: [{
      quizId: 'q-other',
      topicScores: { General: { correct: 9, total: 9 }, Nonsense: { correct: 9, total: 9 } },
    }],
  })
  assert.equal(topics[0].status, 'available')
  assert.equal(topics[1].status, 'available')
  assert.equal(summariseSubjectProgress(topics).percent, 0)
})

test("'General' is a fallback label, not a topic", () => {
  // computeQuizScore files every untagged question under the literal string
  // 'General'. It must never match a row — not even one whose own name
  // contains the word, which is what the shared title matcher would do.
  const rows = [{ name: 'General Knowledge' }]
  const topics = buildSubjectTopics({
    rows,
    subjectQuizzes: [{ id: 'q1', topic: 'General Knowledge' }],
    results: [{ quizId: 'q-other', topicScores: { General: { correct: 8, total: 8 } } }],
  })
  assert.equal(topics[0].status, 'available')
})

// ── Attempted is not completed ──────────────────────────────────────

test('a topic scored below the pass mark is in progress, not done', () => {
  const rows = [{ name: 'Nouns' }, { name: 'Punctuation' }]
  const results = [{
    quizId: 'q1', percentage: 30,
    topicScores: { Nouns: { correct: 3, total: 10 } },
  }]
  const topics = buildSubjectTopics({ rows, results })
  assert.equal(topics[0].status, 'in-progress')
  assert.equal(topics[0].bestScore, 30)
  const summary = summariseSubjectProgress(topics)
  assert.equal(summary.done, 0)
  assert.equal(summary.touched, 1)
})

test('a topic passed at the pass mark is done', () => {
  const rows = [{ name: 'Nouns' }, { name: 'Punctuation' }]
  const topics = buildSubjectTopics({
    rows,
    subjectQuizzes: [{ id: 'q1', topic: 'Nouns' }, { id: 'q2', topic: 'Punctuation' }],
    results: [{ quizId: 'q1', topicScores: { Nouns: { correct: TOPIC_PASS_MARK, total: 100 } } }],
  })
  assert.equal(topics[0].status, 'completed')
  assert.equal(summariseSubjectProgress(topics).percent, 50)
})

test('an answered topic counts as material even when its quiz is gone', () => {
  // The quiz was unpublished after the attempt, or the catalogue read came
  // back short. Either way a real score must not be erased into "coming soon".
  // Punctuation has nothing to do yet, so it is not counted against them.
  const topics = buildSubjectTopics({
    rows: [{ name: 'Nouns' }, { name: 'Punctuation' }],
    subjectQuizzes: [],
    results: [{ quizId: 'gone', topicScores: { Nouns: { correct: 9, total: 10 } } }],
  })
  const summary = summariseSubjectProgress(topics)
  assert.equal(summary.state, 'complete')
  assert.equal(summary.percent, 100)
  assert.equal(summary.coming, 1)
})

test('only topics that are ready count, and reading all of them is 100%', () => {
  // Owner, 2026-12-24: the percentage counts only topics that are ready.
  const rows = ['Fractions', 'Decimals', 'Angles', 'Ratio', 'Time', 'Money', 'Sets', 'Graphs', 'Area', 'Mass']
    .map((name) => ({ name }))
  const notes = [0, 1, 2, 3].map((i) => ({ id: `n${i}`, topic: rows[i].name, title: rows[i].name }))
  const at = (read) => summariseSubjectProgress(buildSubjectTopics({
    rows, subjectNotes: notes, termNotes: notes,
    noteProgress: read.map((i) => ({ noteId: `n${i}`, status: 'completed' })),
  }))
  assert.equal(at([]).total, 4)
  assert.equal(at([0]).percent, 25)
  assert.equal(subjectRowMeta({ term: 1, summary: at([0]) }), 'Term 1 · 1 of 4 topics done')
  const all = at([0, 1, 2, 3])
  assert.equal(all.percent, 100)
  assert.equal(all.state, 'complete')
  assert.equal(all.coming, 6)
})

test('a failed catalogue read says nothing rather than "coming soon"', () => {
  // An unreadable notes/quizzes query is not an empty catalogue. Reporting it
  // as one is an absence of evidence rendered as a finding.
  const topics = buildSubjectTopics({ rows: [{ name: 'A' }, { name: 'B' }] })
  const blind = summariseSubjectProgress(topics, { materialsKnown: false })
  assert.equal(blind.state, 'unknown')
  assert.equal(blind.percent, null)
  assert.equal(subjectRowMeta({ term: 1, summary: blind }), 'Term 1 · 2 topics')
  const known = summariseSubjectProgress(topics, { materialsKnown: true })
  assert.equal(known.state, 'no-material')
})

test('one passed topic does not finish the subject', () => {
  // The old clamp turned any evidence into full coverage. Seven rows, one
  // passed, is one seventh.
  const rows = Array.from({ length: 7 }, (_, i) => ({ name: `Topic ${i + 1}` }))
  const topics = buildSubjectTopics({
    rows,
    subjectQuizzes: rows.map((r, i) => ({ id: `q${i}`, topic: r.name })),
    results: [{ quizId: 'q0', percentage: 90, topicScores: { 'Topic 1': { correct: 9, total: 10 } } }],
  })
  const summary = summariseSubjectProgress(topics)
  assert.equal(summary.done, 1)
  assert.equal(summary.total, 7)
  assert.equal(summary.percent, 14)
  assert.equal(subjectRowMeta({ term: 1, summary }), 'Term 1 · 1 of 7 topics done')
})

// ── Attribution ─────────────────────────────────────────────────────

test('a key is attributed to its single best row, never to every overlap', () => {
  // 'Energy' overlaps both rows under the shared title matcher; crediting
  // both would report two topics done for one result.
  const rows = [{ name: 'Energy' }, { name: 'Materials and Energy' }]
  const topics = buildSubjectTopics({
    rows,
    results: [{ quizId: 'q1', topicScores: { Energy: { correct: 10, total: 10 } } }],
  })
  assert.equal(topics.filter((t) => t.status === 'completed').length, 1)
  assert.equal(topics[0].status, 'completed')
})

test('a whole-quiz result reaches its topic through the quiz, not the keys', () => {
  // Questions carry no topic, so topicScores is {General}. The quiz doc's own
  // topic is the only link, and dropping it lost every quiz authored that way.
  const rows = [{ name: 'Fractions' }]
  const topics = buildSubjectTopics({
    rows,
    subjectQuizzes: [{ id: 'q1', topic: 'Fractions' }],
    results: [{ quizId: 'q1', percentage: 80, topicScores: { General: { correct: 8, total: 10 } } }],
  })
  assert.equal(topics[0].status, 'completed')
  assert.equal(topics[0].bestScore, 80)
})

test('the title matcher connects the plan wording to the published note', () => {
  const rows = [{ name: 'Electric Circuits', note: null }]
  const notes = [{ id: 'n1', title: '5.2 Electric Current and Circuits' }]
  const topics = buildSubjectTopics({
    rows, subjectNotes: notes, termNotes: notes,
    noteProgress: [{ noteId: 'n1', status: 'completed' }],
  })
  assert.equal(topics[0].noteTarget.id, 'n1')
  assert.equal(topics[0].status, 'completed')
})

test('a sub-topic name shared by two parent topics opens only its own parent\'s note', () => {
  // Grade 7 Maths lists "Multiplication" under Fractions and again under
  // Decimals. "Multiplication of Fractions" belongs to the first row only.
  const rows = [
    { name: 'Multiplication', strand: 'Fractions' },
    { name: 'Division', strand: 'Fractions' },
    { name: 'Multiplication', strand: 'Decimals' },
    { name: 'Division', strand: 'Decimals' },
  ]
  const notes = [
    { id: 'm', title: 'Multiplication of Fractions' },
    { id: 'd', title: 'Division of Fractions' },
  ]
  const topics = buildSubjectTopics({ rows, subjectNotes: notes, termNotes: notes })
  assert.deepEqual(topics.map((t) => t.noteTarget?.id ?? null), ['m', 'd', null, null])
})

test('the Grade 7 proportion rows each open their own note', () => {
  // "Indirect Proportion" contains "direct proportion", so a title that only
  // CONTAINS the row's name is not enough: the exact title must win.
  const rows = [
    { name: 'Direct Proportion', strand: 'Unit 4: Ratio and Proportion' },
    { name: 'Inverse / Indirect Proportion', strand: 'Unit 4: Ratio and Proportion' },
    { name: 'Graphs in Direct and Indirect Proportion', strand: 'Unit 4: Ratio and Proportion' },
  ]
  const notes = [
    { id: 'graphs', title: 'Graphs in Direct and Indirect Proportion' },
    { id: 'inverse', title: 'Inverse / Indirect Proportion' },
    { id: 'direct', title: 'Direct Proportion' },
  ]
  const topics = buildSubjectTopics({ rows, subjectNotes: notes, termNotes: notes })
  assert.deepEqual(topics.map((t) => t.noteTarget?.id ?? null), ['direct', 'inverse', 'graphs'])
})

test('a numbered note titled exactly like the row wins over a longer title', () => {
  // Both titles contain "Joining Materials", and the newest note comes first.
  const rows = [{ name: 'Joining Materials' }, { name: 'Joining Materials by Nailing' }]
  const notes = [
    { id: 'nails', title: '2.4 Joining Materials by Nailing and with Screws' },
    { id: 'joining', title: '2.1 Joining Materials' },
  ]
  for (const pool of [notes, [...notes].reverse()]) {
    const topics = buildSubjectTopics({ rows, subjectNotes: pool, termNotes: pool })
    assert.deepEqual(topics.map((t) => t.noteTarget?.id ?? null), ['joining', 'nails'])
  }
})

test('a plan row that names its note gets that note exactly', () => {
  // "Fruits & Seeds as Food" (Health) and "Fruits & Seeds" (Plants) share
  // every meaningful word; only the stated title separates them.
  const notes = [{ id: 'food', title: '2.2 Fruits' }, { id: 'seeds', title: '4.3 Fruits and Seeds' }]
  const topics = buildSubjectTopics({
    rows: [{ name: 'Fruits & Seeds as Food', note: '2.2 Fruits' }],
    subjectNotes: notes, termNotes: notes,
  })
  assert.equal(topics[0].noteTarget.id, 'food')
})

// ── Started / not started / unmarked ────────────────────────────────

test('an opened but unfinished note is in progress', () => {
  const notes = [{ id: 'n1', title: 'Nouns' }]
  const topics = buildSubjectTopics({
    rows: [{ name: 'Nouns' }], subjectNotes: notes, termNotes: notes,
    noteProgress: [{ noteId: 'n1', status: 'in-progress' }],
  })
  assert.equal(topics[0].status, 'in-progress')
})

test('an attempt still awaiting marking starts a topic but never finishes it', () => {
  // A throttled AI grader must not be able to award a pass.
  const rows = [{ name: 'Composition Writing' }]
  const topics = buildSubjectTopics({
    rows,
    subjectQuizzes: [{ id: 'q1', topic: 'Composition Writing' }],
    results: [{ quizId: 'q1', percentage: 100, finalScore: null, scoreStatus: 'provisional', gradingStatus: 'pending', topicScores: {} }],
  })
  assert.equal(topics[0].bestScore, null)
  assert.equal(topics[0].status, 'in-progress')
})

test('material published but nothing done reads as not started, with no percentage claim', () => {
  const notes = [{ id: 'n1', title: 'Nouns' }]
  const { summary } = computeSubjectProgress({
    subjectId: 'english', grade: 7, term: 1,
    subjectNotes: notes, termNotes: notes,
  })
  assert.equal(summary.state, 'not-started')
  assert.equal(summary.started, false)
  assert.equal(summary.percent, 0)
  assert.match(subjectRowMeta({ term: 1, summary }), /Not started$/)
})

test('every row done reports complete', () => {
  const rows = [{ name: 'A' }, { name: 'B' }]
  const notes = [{ id: 'a', title: 'A' }, { id: 'b', title: 'B' }]
  const topics = buildSubjectTopics({
    rows, subjectNotes: notes, termNotes: notes,
    noteProgress: [{ noteId: 'a', status: 'completed' }, { noteId: 'b', status: 'completed' }],
  })
  const summary = summariseSubjectProgress(topics)
  assert.equal(summary.state, 'complete')
  assert.equal(summary.percent, 100)
})

test('no rows at all is its own state, not zero per cent', () => {
  const summary = summariseSubjectProgress([])
  assert.equal(summary.state, 'no-topics')
  assert.equal(summary.percent, null)
  assert.match(subjectRowMeta({ term: 1, summary }), /Topics coming soon/)
})

// ── The two screens cannot disagree ─────────────────────────────────

test('the home row and the subject screen measure the same topics', () => {
  const notes = [{ id: 'n1', title: '1.1 The Digestive System' }]
  const args = {
    subjectId: 'science', grade: 7, term: 1,
    subjectNotes: notes, termNotes: notes,
    subjectQuizzes: [{ id: 'q1', topic: 'Diseases — Viruses & Bacteria' }],
    results: [{ quizId: 'q1', percentage: 70, topicScores: { Diseases: { correct: 7, total: 10 } } }],
    noteProgress: [{ noteId: 'n1', status: 'completed' }],
  }
  const a = computeSubjectProgress(args)
  const b = computeSubjectProgress(args)
  assert.equal(a.summary.percent, b.summary.percent)
  assert.equal(a.summary.done, 2)
  // The denominator is the rows the screen lists above "Coming soon".
  assert.equal(a.summary.total, arrangeTopicRows(a.topics).rows.length)
  assert.equal(a.summary.coming, arrangeTopicRows(a.topics).soon.length)
  assert.equal(a.summary.percent, 100)
})

test('the percentage divides by the topic count the row prints', () => {
  const { topics, summary } = computeSubjectProgress({ subjectId: 'science', grade: 7, term: 3 })
  // The old model printed the term rows and divided by the 5 all-year
  // catalogue topics. Same list, one number.
  assert.equal(summary.total, topics.length)
  assert.notEqual(summary.total, 5)
})

// ── Runner ──────────────────────────────────────────────────────────

// ── Home's two-line row and its order ───────────────────────────────

test('the home row puts the status on its own line, and the one-line form is unchanged', () => {
  const notStarted = { state: 'not-started', total: 5, done: 0 }
  assert.deepEqual(subjectRowParts({ term: 3, summary: notStarted }), { line: 'Term 3 · 5 topics', status: 'Not started' })
  assert.equal(subjectRowMeta({ term: 3, summary: notStarted }), 'Term 3 · 5 topics · Not started')
  const empty = { state: 'no-material', total: 23, done: 0 }
  assert.deepEqual(subjectRowParts({ term: 3, summary: empty }), { line: 'Term 3 · 23 topics', status: 'Material coming soon' })
  assert.deepEqual(subjectRowParts({ term: 3, summary: { state: 'no-topics', total: 0 } }), { line: 'Term 3', status: 'Topics coming soon' })
  assert.deepEqual(subjectRowParts({ term: 3, summary: { state: 'in-progress', total: 6, done: 2 } }), { line: 'Term 3 · 2 of 6 topics done', status: null })
  assert.deepEqual(subjectRowParts({ term: 3, summary: { state: 'unknown', total: 3 } }), { line: 'Term 3 · 3 topics', status: null })
})

test('subjects with something to open come first, in the grade order, each keeping its slot', () => {
  const subjects = [
    { id: 'english', state: 'not-started' },
    { id: 'mathematics', state: 'no-material' },
    { id: 'science', state: 'in-progress' },
    { id: 'social-studies', state: 'not-started' },
    { id: 'technology', state: 'no-topics' },
    { id: 'expressive-arts', state: 'unknown' },
  ]
  const ordered = orderSubjectsForHome(subjects)
  assert.deepEqual(ordered.map((s) => s.id), ['english', 'science', 'social-studies', 'expressive-arts', 'mathematics', 'technology'])
  // The slot is the subject's place in the grade's list, so its colour follows it.
  assert.deepEqual(ordered.map((s) => s.slot), [0, 2, 3, 5, 1, 4])
  // A failed read is not an empty subject, so it is not quietened.
  assert.equal(isQuietSubject({ state: 'unknown' }), false)
  assert.equal(isQuietSubject({ state: 'no-material' }), true)
  assert.deepEqual(orderSubjectsForHome(null), [])
})

test('a subject whose notes are all in another term says where they are, not "coming soon"', () => {
  // Reported: between terms Home measures Term 3, every Grade 7 Mathematics
  // note is a Term 1 fractions note, and the row read "Material coming soon"
  // beside a Notes card listing eight Maths notes.
  const fractions = [
    { id: 'm1', title: '1.1 Introduction to Fractions', subject: 'mathematics', term: 1, noteFormat: 'study' },
    { id: 'm2', title: '1.2 Addition of Fractions', subject: 'mathematics', term: 'Term 1', noteFormat: 'study' },
  ]
  const { summary } = computeSubjectProgress({
    subjectId: 'mathematics', grade: 7, term: 3,
    subjectNotes: fractions, termNotes: [], subjectQuizzes: [], noteProgress: [], results: [],
  })
  assert.equal(summary.state, 'notes-elsewhere')
  assert.deepEqual(summary.notesElsewhereTerms, [1])
  assert.equal(summary.percent, null, 'there is still nothing in Term 3 to measure')
  const parts = subjectRowParts({ term: 3, summary })
  assert.equal(parts.status, 'Notes in Term 1')
  assert.doesNotMatch(subjectRowMeta({ term: 3, summary }), /coming soon/)
  // It has something to open, so it is not quietened or sent to the back.
  assert.equal(isQuietSubject(summary), false)
  // Several terms, and notes with no term at all.
  assert.equal(subjectRowParts({ term: 3, summary: { state: 'notes-elsewhere', total: 4, notesElsewhereTerms: [1, 2] } }).status, 'Notes in Terms 1 and 2')
  assert.equal(subjectRowParts({ term: 3, summary: { state: 'notes-elsewhere', total: 4, notesElsewhereTerms: [] } }).status, 'Notes in other terms')
  // A subject with no notes anywhere is still "coming soon".
  const none = computeSubjectProgress({ subjectId: 'home-economics', grade: 7, term: 3 })
  assert.equal(none.summary.state, 'no-material')
})

// ── Grade 7 Technology Studies: the book's headings, opening the notes ──

const techNotes = () => JSON.parse(readFileSync(
  new URL('../src/features/notes/seed/grade7Seed.json', import.meta.url), 'utf8',
)).notes
  .filter((n) => n.subject === 'Technology Studies')
  .map((n) => ({ id: n.seedKey, title: n.title, noteFormat: 'study' }))

const techTopics = (extra = {}) => [1, 2, 3].flatMap((term) => computeSubjectProgress({
  subjectId: 'technology', grade: 7, term, subjectNotes: techNotes(), termNotes: techNotes(), ...extra,
}).topics.map((t) => ({ ...t, term })))

test('every sub-topic that names a note names a real sub-topic and a real note', () => {
  const titles = new Set(techNotes().map((n) => n.title))
  for (const [topic, map] of Object.entries(SUBTOPIC_NOTES.technology[7])) {
    for (const [subtopic, title] of Object.entries(map)) {
      assert.ok(SUBTOPICS.technology[7][topic].includes(subtopic), `${topic}: no sub-topic "${subtopic}"`)
      assert.ok(titles.has(title), `"${subtopic}" names "${title}", which is not a Grade 7 note title`)
    }
  }
})

test('all eight Technology Studies units are split, and none is cut between two terms', () => {
  assert.deepEqual(Object.keys(SUBTOPICS.technology[7]), TOPICS.technology[7])
  const termsByUnit = new Map()
  for (const t of techTopics()) termsByUnit.set(t.strand, new Set([...(termsByUnit.get(t.strand) || []), t.term]))
  assert.deepEqual([...termsByUnit.keys()], TOPICS.technology[7])
  for (const [unit, terms] of termsByUnit) assert.equal(terms.size, 1, `${unit} is on ${terms.size} tabs`)
})

test('each Drawing row opens its own note, and every Drawing note has a row', () => {
  const rows = techTopics().filter((t) => t.strand === 'Drawing')
  assert.deepEqual(rows.map((t) => [t.name, t.noteTarget?.id]), [
    ['Drawing Tools', 'g7tech_n_1_1'],
    ['Review of Isometric Drawings', 'g7tech_n_1_1'],
    ['The Faces of a Solid', 'g7tech_n_1_2'],
    ['Orthographic Drawings', 'g7tech_n_1_3'],
    ['First and Third Angle Projections', 'g7tech_n_1_4'],
    ['Drawing Orthographic Projections', 'g7tech_n_1_5'],
    ['Basic Building Drawing', 'g7tech_n_1_6'],
  ])
})

test('each Calculator row opens its own note, and every Calculator note has a row', () => {
  const rows = techTopics().filter((t) => t.strand === 'Calculator')
  assert.deepEqual(rows.map((t) => [t.name, t.noteTarget?.id]), [
    ['System Calculation', 'g7tech_n_3_1'],
    ['Opening a Calculator in a Computer', 'g7tech_n_3_2'],
    ['Switching Between the Different Types of System Calculators', 'g7tech_n_3_3'],
    ['Using a Standard System Calculator', 'g7tech_n_3_4'],
    ['Using a Scientific System Calculator', 'g7tech_n_3_5'],
    ['Percentages', 'g7tech_n_3_6'],
    ['Copying to Word', 'g7tech_n_3_7'],
  ])
})

test('a note\'s quiz counts for the rows that name the note, and for no other', () => {
  // Question topics on a seeded quiz are the note's title. By words alone
  // "1.6 Orthographic Drawing of a Simple House" is "Orthographic Drawings".
  const passed = (title) => techTopics({
    results: [{ quizId: 'q', percentage: 100, topicScores: { [title]: { correct: 5, total: 5 } } }],
  }).filter((t) => t.status === 'completed').map((t) => t.name)
  assert.deepEqual(passed('1.6 Orthographic Drawing of a Simple House'), ['Basic Building Drawing'])
  assert.deepEqual(passed('1.5 From Isometric to Orthographic Projection'), ['Drawing Orthographic Projections'])
  assert.deepEqual(passed('1.1 Isometric and Orthographic Drawing'), ['Drawing Tools', 'Review of Isometric Drawings'])
})

test('Grade 7 Mathematics Term 3 really is 23 distinct sub-topics', () => {
  // Reported as looking too many beside the other subjects' 2 to 8. It is
  // the syllabus: Mathematics has no owner's term plan, so the suggested
  // split divides its sub-topics across the year, and Term 3 holds 23 of
  // them — none repeated.
  const { rows, planSource } = buildSubjectTermRows({ subjectId: 'mathematics', grade: 7, term: 3 })
  assert.equal(planSource, 'derived')
  assert.equal(rows.length, 23)
  assert.equal(new Set(rows.map((r) => r.name)).size, rows.length)
})

// ── Every published note can be reached from its subject ────────────

test('every shipped Grade 7 note is opened by a topic row, apart from the study tips', () => {
  const { notes } = JSON.parse(readFileSync(new URL('../src/features/notes/seed/grade7Seed.json', import.meta.url), 'utf8'))
  const missed = Object.entries({
    english: 'English', mathematics: 'Mathematics', science: 'Integrated Science',
    'social-studies': 'Social Studies', technology: 'Technology Studies',
  }).flatMap(([subjectId, label]) => {
    const mine = notes.filter((n) => n.subject === label).map((n) => ({ id: n.seedKey, title: n.title, noteFormat: 'study' }))
    assert.ok(mine.length > 0, `${label} has notes`)
    return notesWithoutRow({ subjectId, grade: 7, notes: mine }).map((n) => n.title)
  })
  // Not a topic of the syllabus. The subject screen lists it under "More notes".
  assert.deepEqual(missed, ['How to Study & Exam Tips'])
})

test('Social Studies says "coming soon" over no topic that has a note', () => {
  const { notes } = JSON.parse(readFileSync(new URL('../src/features/notes/seed/grade7Seed.json', import.meta.url), 'utf8'))
  const mine = notes.filter((n) => n.subject === 'Social Studies').map((n) => ({ id: n.seedKey, title: n.title, noteFormat: 'study' }))
  const rows = [1, 2, 3].flatMap((term) => computeSubjectProgress({
    subjectId: 'social-studies', grade: 7, term, subjectNotes: mine, termNotes: mine,
  }).topics)
  assert.deepEqual(rows.filter((r) => !r.noteTarget).map((r) => r.name), [])
  const titleOf = (name) => rows.find((r) => r.name === name)?.noteTarget?.title
  assert.equal(titleOf('Democratic Governance'), '1.1 What is Democracy?')
  assert.equal(titleOf('The Veld'), '5.5 The Veld')
})

// ── What the subject screen shows first, and which term it opens on ──

test('topics that open come first and carry the arrow; untouched ones with no note are folded', () => {
  const t = (name, note, status = 'available') => ({
    name, status, noteTarget: note ? { id: note } : null, hasMaterial: Boolean(note) || status !== 'available',
  })
  const topics = [
    t('No note 1'), t('Read', 'n1', 'completed'), t('No note, tried', null, 'in-progress'),
    t('Next', 'n2'), t('No note 2'), t('Later', 'n3'),
  ]
  const { rows, soon, readyCount } = arrangeTopicRows(topics)
  assert.deepEqual(rows.map((r) => r.name), ['Read', 'Next', 'Later', 'No note, tried'])
  assert.deepEqual(rows.filter((r) => r.current).map((r) => r.name), ['Next'])
  assert.deepEqual(soon.map((r) => r.name), ['No note 1', 'No note 2'])
  assert.equal(readyCount, 3)
  // The percentage counts exactly the rows shown, never the folded ones.
  assert.equal(summariseSubjectProgress(topics).total, rows.length)
  assert.equal(summariseSubjectProgress(topics).coming, soon.length)
  // Nothing opens: no arrow at all rather than one on a dead end.
  assert.equal(arrangeTopicRows([t('A'), t('B')]).rows.length, 0)
  assert.deepEqual(arrangeTopicRows(null), { rows: [], soon: [], readyCount: 0 })
})

test('bestOpenTerm keeps the studied term, else takes the nearest one that opens', () => {
  const yes = [{ noteTarget: { id: 'n' } }]
  const no = [{ noteTarget: null }]
  assert.equal(bestOpenTerm({ rowsByTerm: { 1: yes, 2: yes, 3: yes }, preferredTerm: 2 }), '2')
  assert.equal(bestOpenTerm({ rowsByTerm: { 1: yes, 2: no, 3: no }, preferredTerm: 3 }), '1')
  assert.equal(bestOpenTerm({ rowsByTerm: { 1: yes, 2: yes, 3: no }, preferredTerm: 3 }), '2')
  // As near on both sides: the earlier one, already taught.
  assert.equal(bestOpenTerm({ rowsByTerm: { 1: yes, 2: no, 3: yes }, preferredTerm: 2 }), '1')
  // Nothing anywhere, or nothing passed: stay where the learner is.
  assert.equal(bestOpenTerm({ rowsByTerm: { 1: no }, preferredTerm: '3' }), '3')
  assert.equal(bestOpenTerm({ preferredTerm: 'Term 2' }), '2')
  assert.equal(bestOpenTerm(), '1')
  // The caller's own rows and its own idea of "opens" (the Notes hub).
  assert.equal(bestOpenTerm({ rowsByTerm: { 1: [], 3: ['a note'] }, preferredTerm: '1', canOpen: () => true }), '3')
})

test('strandGroups: a heading only where every strand sits together', () => {
  const r = (key, strand) => ({ key, strand })
  const joined = strandGroups([r('a', 'Fractions'), r('b', 'Fractions'), r('c', 'Decimals')])
  assert.deepEqual(joined.map((g) => [g.heading, g.rows.map((x) => x.key)]), [['Fractions', ['a', 'b']], ['Decimals', ['c']]])
  // Split up in the plan, one strand only, no strands, or one row each: no headings, same order.
  for (const rows of [
    [r('a', 'Fractions'), r('b', 'Decimals'), r('c', 'Fractions')],
    [r('a', 'Fractions'), r('b', 'Fractions')],
    [r('a', ''), r('b', 'Fractions'), r('c', 'Fractions')],
    [r('a', 'X'), r('b', 'Y')],
  ]) {
    const groups = strandGroups(rows)
    assert.equal(groups.length, 1)
    assert.equal(groups[0].heading, null)
    assert.deepEqual(groups[0].rows, rows)
  }
  assert.deepEqual(strandGroups([]), [])
})

let failed = 0
for (const [name, fn] of tests) {
  try {
    fn()
    console.log(`  ✓ ${name}`)
  } catch (err) {
    failed += 1
    console.error(`  ✗ ${name}\n    ${err.message}`)
  }
}
if (failed > 0) {
  console.error(`\n${failed} of ${tests.length} subject-progress tests failed`)
  process.exit(1)
}
console.log(`\nsubject progress: ${tests.length} tests passed`)
