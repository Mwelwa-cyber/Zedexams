#!/usr/bin/env node
/**
 * scripts/test-grade-term-plan.mjs
 *
 * The Grade 7 term plan. The claims worth pinning:
 *
 *   • It covers English and Integrated Science and NOTHING ELSE — this file is
 *     the owner's own allocation, and a term GUESSED for another subject would
 *     be a fabricated syllabus in front of a child. The other subjects get
 *     their terms by dividing the published catalogue instead
 *     (`config/termDivision`, `test:term-division`), which invents no content
 *     and is labelled on screen as a suggested split.
 *   • Every planned Science title names a real sub-topic in the catalogue.
 *   • The unplaced-topic matcher neither drops real content nor duplicates
 *     the whole list onto all three tabs.
 */

import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  GRADE_TERM_PLAN, getTermPlan, planTopicsForTerm, strandLabel,
  unplacedCatalogueTopics, STRAND_LABELS, titlesMatch, bestTitleMatch,
  SUBTOPIC_PARTS, withSubtopicParts,
} from '../src/config/gradeTermPlan.js'
import { TOPICS, getSubtopics, SUBJECTS } from '../src/config/curriculum.js'

let passed = 0
function test(name, fn) { fn(); passed += 1; console.log(`  ✓ ${name}`) }

test('a sub-topic taught in several notes names real headings and real notes, in no term', () => {
  const seed = JSON.parse(readFileSync(new URL('../src/features/notes/seed/grade7Seed.json', import.meta.url), 'utf8')).notes
  for (const [grade, bySubject] of Object.entries(SUBTOPIC_PARTS)) {
    for (const [subjectId, map] of Object.entries(bySubject)) {
      const headings = new Set(TOPICS[subjectId][grade].flatMap((t) => getSubtopics(subjectId, grade, t)))
      const label = SUBJECTS.find((s) => s.id === subjectId).label
      const titles = new Set(seed.filter((n) => n.subject === label).map((n) => n.title))
      const named = Object.values(map).flat()
      assert.equal(new Set(named).size, named.length, 'a note is named once')
      for (const [heading, notes] of Object.entries(map)) {
        assert.ok(headings.has(heading), `no Grade ${grade} sub-topic "${heading}"`)
        for (const note of notes) assert.ok(titles.has(note), `no Grade ${grade} note "${note}"`)
      }
    }
  }
})

test('one note keeps the heading\u2019s own name; several become a row each, in the heading\u2019s term', () => {
  const plan = [
    { term: 1, title: 'Democratic Governance', strand: 's' },
    { term: 1, title: 'Constitution', strand: 's' },
    { term: 3, title: 'The Family', strand: 'r' },
  ]
  assert.deepEqual(withSubtopicParts(plan, 'social-studies', '7'), [
    { term: 1, title: 'Democratic Governance', strand: 's', note: '1.1 What is Democracy?' },
    { term: 1, title: 'Constitution', strand: 's' },
    { term: 3, title: 'Family Ties', strand: 'r', note: '4.1 Family Ties' },
    { term: 3, title: 'Parents and Children', strand: 'r', note: '4.2 Parents and Children' },
  ])
  assert.equal(withSubtopicParts(plan, 'mathematics', 7), plan)
  assert.equal(withSubtopicParts(null, 'social-studies', 7), null)
})

test('only the two subjects the owner has actually planned', () => {
  assert.deepEqual(Object.keys(GRADE_TERM_PLAN), ['7'])
  assert.deepEqual(Object.keys(GRADE_TERM_PLAN[7]).sort(), ['english', 'science'])
  // The five unplanned subjects return null, not an empty plan — "no scheme
  // of work" and "a scheme of work with nothing in it" are different claims,
  // and the caller distinguishes them: null is what sends it to termDivision.
  for (const id of ['mathematics', 'social-studies', 'technology', 'expressive-arts', 'home-economics']) {
    assert.equal(getTermPlan(id, 7), null, `${id} must not carry an invented plan`)
  }
})

test('plans are keyed by subject ID, never by label', () => {
  // "Integrated Science".toLowerCase() !== "science" — comparing a label to
  // an id is the bug that silently dropped every multi-word subject.
  assert.ok(getTermPlan('science', 7))
  assert.equal(getTermPlan('Integrated Science', 7), null)
  assert.equal(getTermPlan('integrated science', 7), null)
})

test('a grade with no plan, and junk, return null rather than throwing', () => {
  for (const g of [4, 5, 6, 8, null, undefined, 'banana', '', {}]) {
    assert.equal(getTermPlan('science', g), null)
  }
  assert.equal(getTermPlan('nope', 7), null)
})

test('both plans cover all three terms with no empty term', () => {
  for (const id of ['english', 'science']) {
    const plan = getTermPlan(id, 7)
    for (const term of [1, 2, 3]) {
      assert.ok(planTopicsForTerm(plan, term).length > 0, `${id} term ${term} is empty`)
    }
    // Every row lands in exactly one real term.
    for (const row of plan) {
      assert.ok([1, 2, 3].includes(row.term), `${id}: bad term ${row.term}`)
      assert.ok(row.title && row.icon && row.strand, `${id}: incomplete row ${JSON.stringify(row)}`)
    }
  }
})

test('the plans are the owner\'s, at the owner\'s sizes', () => {
  assert.equal(getTermPlan('english', 7).length, 23)
  assert.equal(getTermPlan('science', 7).length, 16)
  assert.deepEqual([1, 2, 3].map((t) => planTopicsForTerm(getTermPlan('english', 7), t).length), [8, 7, 8])
  assert.deepEqual([1, 2, 3].map((t) => planTopicsForTerm(getTermPlan('science', 7), t).length), [5, 5, 6])
})

test('every strand resolves to a label', () => {
  for (const id of ['english', 'science']) {
    for (const row of getTermPlan(id, 7)) {
      assert.ok(STRAND_LABELS[row.strand], `unknown strand ${row.strand}`)
      assert.ok(strandLabel(row.strand).length > 0)
    }
  }
  assert.equal(strandLabel('nope'), 'nope')
  assert.equal(strandLabel(null), '')
})

test('a Science strand IS a real parent topic in the catalogue', () => {
  // The prototype's `sd` values are the five entries of TOPICS.science[7],
  // so a row is a sub-topic and its strand is the topic above it.
  const catalogue = TOPICS.science[7]
  for (const row of getTermPlan('science', 7)) {
    const label = strandLabel(row.strand).toLowerCase()
    assert.ok(
      catalogue.some((t) => t.toLowerCase().includes(label.split(' & ')[0].toLowerCase())),
      `strand "${label}" matches no Grade 7 Science topic`,
    )
  }
})

test('every planned Science title names real catalogue content', () => {
  // Guards against the plan drifting away from the syllabus it transcribes.
  const all = TOPICS.science[7].flatMap((t) => getSubtopics('science', 7, t) || [])
  const unmatched = unplacedCatalogueTopics(getTermPlan('science', 7), all)
  // Every Science sub-topic has a term, so nothing repeats on every tab.
  assert.deepEqual(unmatched, [])
})

test('every Grade 7 English catalogue heading has a term, so none shows on every tab', () => {
  // The old headings ("Comprehension & Summary", "Literature Appreciation"…)
  // matched no plan row and showed on all three tabs as "Note coming soon".
  const all = TOPICS.english[7].flatMap((t) => {
    const subs = getSubtopics('english', 7, t) || []
    return subs.length > 0 ? subs : [t]
  })
  assert.deepEqual(unplacedCatalogueTopics(getTermPlan('english', 7), all), [])
})

test('Science terms follow the textbook\'s topics, in book order', () => {
  // Term 1 = topics 1-3, Term 2 = topic 4, Term 3 = topic 5. A strand never
  // straddles two terms, and no strand comes back after a later one.
  const plan = getTermPlan('science', 7)
  const byTerm = { 1: ['human-body', 'health', 'environment'], 2: ['plants-animals'], 3: ['materials-energy'] }
  for (const row of plan) {
    assert.ok(byTerm[row.term].includes(row.strand), `${row.title} is in the wrong term`)
  }
  assert.deepEqual(
    planTopicsForTerm(plan, 1).map((r) => r.note),
    ['1.1 The Digestive System', '2.1 Diseases', '2.2 Fruits', '3.1 Separating Substances', '3.2 Water Supply Systems'],
  )
  assert.deepEqual(
    planTopicsForTerm(plan, 3).map((r) => r.title),
    ['Energy', 'Electric Circuits', 'Lightning', 'The Solar System', 'Metals and Non-metals', 'Mining'],
  )
})

test('every English Term 1 row opens its own note, in plan order', () => {
  assert.deepEqual(
    planTopicsForTerm(getTermPlan('english', 7), 1).map((r) => r.note),
    ['1.1 Conversation and Polite Requests', '1.2 Legends and Myths', '1.3 Intensive Reading', '1.4 Nouns',
      '1.5 Adjectives: Comparing Things', '1.6 Punctuation', '1.7 Dictation and Spelling',
      '1.8 Tenses and Sentence Structure'],
  )
})

test('every English Term 2 row opens its own note, in plan order', () => {
  assert.deepEqual(
    planTopicsForTerm(getTermPlan('english', 7), 2).map((r) => r.note),
    ['2.1 Debate', '2.2 Figures of Speech: Riddles, Proverbs and Idioms', '2.3 Reading Aloud',
      '2.4 Using References: Dictionary and Index', '2.5 Formal Letters', '2.6 Adverbs',
      'Conjunctions — the joining words 🔗'],
  )
})

test('every English Term 3 row opens its own note, in plan order', () => {
  assert.deepEqual(
    planTopicsForTerm(getTermPlan('english', 7), 3).map((r) => r.note),
    ['3.1 Drama and Messages', '3.2 Extensive Reading', '3.3 Interpreting Charts, Maps and Graphs',
      '3.4 Guided Essays', '3.5 Notices, Adverts and Summary', '3.6 Active and Passive Voice',
      '3.7 Direct and Indirect Speech', '3.8 Exam Skills and Revision'],
  )
})

test('unplaced matching does not collapse or explode', () => {
  const plan = [{ term: 1, title: 'Electric Circuits', icon: '🔌', strand: 'materials-energy' }]
  // The syllabus's wording differs from the owner's; it must still match.
  assert.deepEqual(unplacedCatalogueTopics(plan, ['Electric Current and Circuits']), [])
  // A genuinely different topic is reported.
  assert.deepEqual(unplacedCatalogueTopics(plan, ['Mining']), ['Mining'])
  // No plan → nothing is "unplaced" (the whole catalogue shows normally).
  assert.deepEqual(unplacedCatalogueTopics(null, ['Mining']), [])
  assert.deepEqual(unplacedCatalogueTopics([], ['Mining']), [])
  // Stop-words alone never make a match.
  assert.deepEqual(unplacedCatalogueTopics([{ term: 1, title: 'The', icon: 'x', strand: 'health' }], ['The Flower']), ['The Flower'])
})

test('every `note` a plan row names is a note that actually exists', () => {
  // The guard against the quiet failure: a row naming a note nobody
  // published renders "Note coming soon" about a topic the plan claims is
  // ready. Checked against the real seed, not a fixture.
  const seed = JSON.parse(readFileSync(
    new URL('../src/features/notes/seed/grade7Seed.json', import.meta.url), 'utf8'))
  const titles = new Set(seed.notes.map((n) => String(n.title).trim()))
  let named = 0
  for (const id of ['english', 'science']) {
    for (const row of getTermPlan(id, 7)) {
      if (!row.note) continue
      named += 1
      assert.ok(titles.has(row.note), `${id} "${row.title}" names a missing note: ${row.note}`)
    }
  }
  assert.equal(named, 39, 'expected 16 Science notes + 8 English Term 1 + 6 Term 2 + 8 Term 3 notes + Conjunctions')
})

test('no two plan rows open the same note', () => {
  // "Fruits & Seeds as Food" and "Fruits & Seeds" share every meaningful
  // word; before the mapping was stated they resolved to one note and a
  // learner opening Term 3 got the Term 1 note about fruit as food.
  for (const id of ['english', 'science']) {
    const notes = getTermPlan(id, 7).map((r) => r.note).filter(Boolean)
    assert.equal(new Set(notes).size, notes.length, `${id} has two rows pointing at one note`)
  }
})

test('bestTitleMatch prefers the closer title, and keeps lopsided matches', () => {
  const pool = [{ t: '2.2 Fruits' }, { t: '4.3 Fruits and Seeds' }]
  const pick = (want) => bestTitleMatch(pool, want, (c) => c.t)?.t
  assert.equal(pick('Fruits & Seeds'), '4.3 Fruits and Seeds')
  assert.equal(pick('Fruits'), '2.2 Fruits')
  // A real but lopsided pair must survive: scoring used to start at 0, so
  // this scored 0 and was dropped as though nothing matched.
  assert.equal(
    bestTitleMatch([{ t: '2.1 Diseases' }], 'Diseases — Viruses & Bacteria', (c) => c.t)?.t,
    '2.1 Diseases',
  )
  assert.equal(bestTitleMatch(pool, 'Lightning', (c) => c.t), null)
  assert.equal(bestTitleMatch(null, 'Lightning', (c) => c.t), null)
  assert.equal(bestTitleMatch(pool, '', (c) => c.t), null)
})

test('a leading section number is filing, not meaning', () => {
  assert.equal(titlesMatch('1.1 The Digestive System', 'The Digestive System'), true)
  assert.equal(titlesMatch('5.2 Electric Current and Circuits', 'Electric Circuits'), true)
  assert.equal(titlesMatch('5.3 Lightning', 'Energy'), false)
})

test('the planned subjects are subjects a Grade 7 actually takes', () => {
  for (const id of Object.keys(GRADE_TERM_PLAN[7])) {
    assert.ok(SUBJECTS.some((s) => s.id === id), `${id} is not a real subject`)
  }
})

console.log(`\ngrade-term-plan: ${passed} tests passed`)
