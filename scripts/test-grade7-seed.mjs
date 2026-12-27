#!/usr/bin/env node
/**
 * Validates the committed Grade-7 seed bundle (src/features/notes/seed/
 * grade7ScienceSeed.json) that the admin importer ships:
 *   - notes' blocks pass the study-note write schema (Firestore-safe);
 *   - every quiz item converts to a valid question via the same rowToQuestion
 *     path the CSV importer + seedImport.js use (no dropped questions);
 *   - each quiz-linked note references an existing quiz bank;
 *   - every referenced diagram exists in public/notes/.
 *
 * Run: npm run test:grade7-seed  (also via npm run test:all)
 */

import { readFileSync, existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { isReaderNote } from '../src/features/notes/reader/readerCore.js'

const { studyBlocksWriteSchema } = await import('../src/features/notes/lib/studySchema.js')
const { SOLID_KEYS } = await import('../src/features/notes/reader/solidViewsCore.js')
const { calcLayout, newCalc, pressAll, sumDone } = await import('../src/features/notes/reader/calcCore.js')
const { rowToQuestion } = await import('../src/utils/csvQuizImport.js')
const { SUBTOPICS, TOPICS } = await import('../src/config/curriculum.js')

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..')
const bundle = JSON.parse(readFileSync(join(REPO, 'src/features/notes/seed/grade7Seed.json'), 'utf8'))

let pass = 0, fail = 0
const failures = []
function test(name, fn) { try { fn(); pass++; console.log(`  ok  ${name}`) } catch (e) { fail++; failures.push({ name, e }); console.log(`  XX  ${name} — ${e.message}`) } }
function assert(c, m) { if (!c) throw new Error(m || 'assertion failed') }

// Mirrors buildSeedQuestions' item→CSV-row mapping in seedImport.js (kept in sync).
function itemToRow(it, topic) {
  const opts = Array.isArray(it.options) ? it.options : []
  const letter = 'ABCD'[it.answer] || String((Number(it.answer) || 0) + 1)
  return ['mcq', String(it.q || ''), String(opts[0] || ''), String(opts[1] || ''), String(opts[2] || ''), String(opts[3] || ''),
    letter, '', topic || '', '1', '', String(it.explanation || ''), it.image ? `/notes/${it.image}` : '']
}

console.log('\ngrade-7 seed bundle')

test('153 notes (17 Science + 25 Social Studies + 23 English + 8 Mathematics + 32 Technology Studies + 48 Expressive Art), 152 quiz banks', () => {
  assert(bundle.notes.length === 153, `notes=${bundle.notes.length}`)
  const bySubject = bundle.notes.reduce((m, n) => ((m[n.subject] = (m[n.subject] || 0) + 1), m), {})
  assert(bySubject['Integrated Science'] === 17, `Integrated Science=${bySubject['Integrated Science']}`)
  assert(bySubject['Social Studies'] === 25, `Social Studies=${bySubject['Social Studies']}`)
  // Conjunctions — the reader engine's reference note, written as a test
  // fixture and once rendered by nothing but a spec and a preview page — plus
  // the eight Term 1, six Term 2 and eight Term 3 notes, one for each of those rows
  // on the English plan (Term 2's Conjunctions row opens the reference note).
  assert(bySubject.English === 23, `English=${bySubject.English}`)
  // Grade 7 Maths: one note for each Fractions row (Unit 1) and each
  // Ratio and Proportion row (Unit 4) on the plan.
  assert(bySubject.Mathematics === 8, `Mathematics=${bySubject.Mathematics}`)
  // Grade 7 Technology Studies: the six notes of 7.1 Drawing, the six
  // of Construction (7.2 Materials), the seven of 7.3 Calculator, three of
  // 7.4 Energy, five of 7.5 The Internet, three of 7.6 Searching and
  // Retrieving Information and two of 7.8 Entrepreneurship.
  assert(bySubject['Technology Studies'] === 32, `Technology Studies=${bySubject['Technology Studies']}`)
  // Grade 7 Expressive Arts, unit by unit in the order of the pupil's book.
  assert(bySubject['Expressive Art'] === 48, `Expressive Art=${bySubject['Expressive Art']}`)
  assert(Object.keys(bundle.quizzes).length === 152, `quizzes=${Object.keys(bundle.quizzes).length}`)
})

test('every note has Firestore-safe study blocks (write schema)', () => {
  for (const n of bundle.notes) {
    const r = studyBlocksWriteSchema.safeParse(n.blocks)
    assert(r.success, `${n.seedKey}: ${r.error?.issues?.[0]?.message}`)
  }
})

test('every quiz item converts cleanly — no dropped questions (1732 total)', () => {
  let total = 0
  for (const [key, items] of Object.entries(bundle.quizzes)) {
    for (const it of items) {
      const res = rowToQuestion(itemToRow(it, key))
      assert(res.status !== 'error', `${key}: ${res.errors?.[0]}`)
      assert(res.question.correctAnswer === it.answer, `${key}: answer index drifted (${res.question.correctAnswer} vs ${it.answer})`)
      total++
    }
  }
  assert(total === 1732, `expected 1732 questions, got ${total}`)
})

test('each quiz-linked note references an existing quiz bank (152)', () => {
  let linked = 0
  for (const n of bundle.notes) {
    for (const b of n.blocks) {
      if (b.type === 'quiz' && b.quizKey) {
        assert(bundle.quizzes[b.quizKey], `${n.seedKey} → missing bank "${b.quizKey}"`)
        linked++
      }
    }
  }
  assert(linked === 152, `expected 152 linked, got ${linked}`)
})

test('Social Studies notes carry their diagrams (≥30 image blocks across ≥24 notes)', () => {
  const ss = bundle.notes.filter((n) => n.subject === 'Social Studies')
  const withImg = ss.filter((n) => n.blocks.some((b) => b.type === 'image' && b.url))
  const totalImg = ss.reduce((s, n) => s + n.blocks.filter((b) => b.type === 'image' && b.url).length, 0)
  assert(totalImg >= 30, `Social Studies image blocks=${totalImg} (expected ≥30)`)
  assert(withImg.length >= 24, `Social Studies notes with a diagram=${withImg.length} (expected ≥24)`)
})

test('all referenced diagrams exist in public/notes/', () => {
  const imgs = new Set()
  for (const n of bundle.notes) for (const b of n.blocks) if (b.type === 'image' && b.url) imgs.add(b.url)
  for (const items of Object.values(bundle.quizzes)) for (const it of items) if (it.image) imgs.add(`/notes/${it.image}`)
  assert(imgs.size > 0, 'expected at least one diagram reference')
  for (const u of imgs) {
    assert(u.startsWith('/notes/'), `bad image url "${u}"`)
    assert(existsSync(join(REPO, 'public', u.replace(/^\//, ''))), `missing public${u}`)
  }
})

test('digestive label diagram: Small intestine is the LEFT slot, Large the RIGHT', () => {
  // The committed diagram (g7-sci-1-1-label.jpg) draws its left-column leader
  // line into the coiled central mass (the small intestine) and its right-column
  // line onto the framing colon (the large intestine). The seed once had the two
  // slots swapped, so a learner who labelled the diagram correctly was marked
  // wrong on both — this pins slot side to label so that cannot come back.
  const blocks = bundle.notes.flatMap((n) => n.blocks)
  const ld = blocks.find((b) => b.type === 'labeldiagram' && b.url === '/notes/g7-sci-1-1-label.jpg')
  assert(ld, 'digestive labeldiagram block missing')
  const byLabel = Object.fromEntries(ld.items.map((it) => [it.label, it]))
  const small = byLabel['Small intestine']
  const large = byLabel['Large intestine']
  assert(small && large, 'intestine slots missing')
  assert(small.x < 0.5, `Small intestine slot must sit in the left column (x=${small?.x})`)
  assert(large.x > 0.5, `Large intestine slot must sit in the right column (x=${large?.x})`)
})

test('every [[tap word]] in a reader note has a glossary entry', () => {
  // A [[word]] with no entry renders as a tappable word that opens nothing.
  for (const n of bundle.notes) {
    const gloss = new Set(n.blocks.filter((b) => b.type === 'glossary').flatMap((b) => b.entries.map((e) => e.word.toLowerCase())))
    if (gloss.size === 0) continue
    for (const m of JSON.stringify(n.blocks).matchAll(/\[\[(.+?)\]\]/g)) {
      assert(gloss.has(m[1].toLowerCase()), `${n.seedKey}: [[${m[1]}]] has no glossary entry`)
    }
  }
})

test('2.1 Diseases is a reader-format note with its exercises at the end', () => {
  const n = bundle.notes.find((x) => x.seedKey === 'g7sci_n_2_1')
  assert(n && n.title === '2.1 Diseases', 'Diseases note missing or retitled (the term plan opens it by this title)')
  const types = n.blocks.map((b) => b.type)
  assert(types.includes('tapexplore') && types.includes('glossary'), 'not in the reader format')
  const lastHeading = types.lastIndexOf('heading')
  const after = types.slice(lastHeading + 1)
  assert(after.filter((t) => t === 'sectioncheck').length >= 3, 'expected section checks after the last heading')
  assert(after.includes('quiz'), 'practice quiz link should close the note')
})

test('2.2 Fruits is a reader-format note with its pictures and exercises', () => {
  const n = bundle.notes.find((x) => x.seedKey === 'g7sci_n_2_2')
  assert(n && n.title === '2.2 Fruits', 'Fruits note missing or retitled (the term plan opens it by this title)')
  const types = n.blocks.map((b) => b.type)
  assert(types.includes('tapexplore') && types.includes('glossary'), 'not in the reader format')
  const urls = JSON.stringify(n.blocks).match(/\/notes\/g7-sci-2-2-[a-z]+\.jpg/g) || []
  for (const u of urls) assert(existsSync(new URL(`../public${u}`, import.meta.url)), `missing picture ${u}`)
  assert(urls.length >= 3, 'expected the fruit, legume and cereal pictures')
  const after = types.slice(types.lastIndexOf('heading') + 1)
  assert(after.filter((t) => t === 'sectioncheck').length >= 3, 'expected section checks after the last heading')
  assert(after.includes('quiz'), 'practice quiz link should close the note')
})

// Each Fractions row on the Grade 7 Maths term plan opens its own note,
// matched by title, so the titles must stay as the rows name them.
for (const [key, title, min] of [
  ['g7math_n_1_1', 'Operations on Fractions', 2],
  ['g7math_n_1_2', 'Addition of Fractions', 1],
  ['g7math_n_1_3', 'Subtraction of Fractions', 1],
  ['g7math_n_1_4', 'Multiplication of Fractions', 1],
  ['g7math_n_1_5', 'Division of Fractions', 1],
]) {
  test(`${title} is a reader-format Grade 7 Maths note with pictures and exercises`, () => {
    const n = bundle.notes.find((x) => x.seedKey === key)
    assert(n && n.title === title, `${title} note missing or retitled`)
    assert(n.subject === 'Mathematics' && n.grade === '7', `filed under ${n.subject} grade ${n.grade}`)
    assert(isReaderNote(n.blocks), 'not in the reader format, so the admin import would skip it')
    const types = n.blocks.map((b) => b.type)
    assert(types.filter((t) => t === 'flow').length >= 3, 'expected step-by-step recipes')
    assert(types.filter((t) => t === 'practice').length >= 2, 'expected try-it cards')
    assert(types.filter((t) => t === 'quickcheck').length >= 6, 'expected exercises with answers')
    const urls = JSON.stringify(n.blocks).match(/\/notes\/g7-math-1-\d-[a-z]+\.jpg/g) || []
    for (const u of urls) assert(existsSync(new URL(`../public${u}`, import.meta.url)), `missing picture ${u}`)
    assert(new Set(urls).size >= min, `expected at least ${min} pictures`)
    const after = types.slice(types.lastIndexOf('heading') + 1)
    assert(after.filter((t) => t === 'sectioncheck').length >= 3, 'expected section checks after the last heading')
    assert(after.includes('quiz'), 'practice quiz link should close the note')
    const quiz = n.blocks.find((b) => b.type === 'quiz')
    assert(quiz.quizKey === title, 'quiz bank should be named after the note')
    assert((bundle.quizzes[quiz.quizKey] || []).length >= quiz.questionCount, 'the quiz block asks for more questions than the bank has')
  })
}

// Each Ratio and Proportion row on the Grade 7 Maths plan opens its own
// interactive note, matched by title, with worked examples, exercises and a
// practice quiz whose answers were checked when the notes were written.
for (const [key, title] of [
  ['g7math_n_4_1', 'Direct Proportion'],
  ['g7math_n_4_2', 'Inverse / Indirect Proportion'],
  ['g7math_n_4_3', 'Graphs in Direct and Indirect Proportion'],
]) {
  test(`${title} is an interactive reader-format Grade 7 Maths note with exercises`, () => {
    const n = bundle.notes.find((x) => x.seedKey === key)
    assert(n && n.title === title, `${title} note missing or retitled`)
    assert(n.subject === 'Mathematics' && n.grade === '7', `filed under ${n.subject} grade ${n.grade}`)
    assert(isReaderNote(n.blocks), 'not in the reader format, so the admin import would skip it')
    const types = n.blocks.map((b) => b.type)
    assert(types.includes('proportionlab'), 'expected the proportion explorer')
    assert(types.filter((t) => t === 'guesssteps').length >= 2, 'expected guess-the-step examples')
    assert(types.filter((t) => t === 'tryit').length >= 3, 'expected try-it questions')
    assert(types.filter((t) => t === 'quickcheck').length >= 6, 'expected exercises with answers')
    const ids = new Set(n.blocks.map((b) => b.id))
    for (const b of n.blocks) for (const r of b.replaces || []) assert(ids.has(r), `${b.id} replaces missing block ${r}`)
    // Every interactive block hides an older-app fallback, so old apps still teach the same thing.
    for (const b of n.blocks.filter((x) => ['proportionlab', 'guesssteps', 'tryit'].includes(x.type))) {
      assert((b.replaces || []).length >= 1, `${b.id} has no fallback for older apps`)
    }
    const after = types.slice(types.lastIndexOf('heading') + 1)
    assert(after.filter((t) => t === 'sectioncheck').length >= 3, 'expected section checks after the last heading')
    assert(after.includes('quiz'), 'practice quiz link should close the note')
    const quiz = n.blocks.find((b) => b.type === 'quiz')
    assert(quiz.quizKey === title, 'quiz bank should be named after the note')
    assert((bundle.quizzes[quiz.quizKey] || []).length >= quiz.questionCount, 'the quiz block asks for more questions than the bank has')
  })
}

for (const [key, title, slug, min] of [
  ['g7sci_n_3_1', '3.1 Separating Substances', '3-1', 6],
  ['g7sci_n_3_2', '3.2 Water Supply Systems', '3-2', 10],
  ['g7sci_n_4_1', '4.1 The Flower', '4-1', 5],
  ['g7sci_n_4_2', '4.2 Pollination and Fertilisation', '4-2', 8],
  ['g7sci_n_4_3', '4.3 Fruits and Seeds', '4-3', 3],
  ['g7sci_n_4_4', '4.4 Seed Dispersal', '4-4', 6],
  ['g7sci_n_4_5', '4.5 Propagation', '4-5', 8],
]) {
  test(`${title} is a reader-format note with its pictures and exercises`, () => {
    const n = bundle.notes.find((x) => x.seedKey === key)
    assert(n && n.title === title, `${title} note missing or retitled (the term plan opens it by this title)`)
    const types = n.blocks.map((b) => b.type)
    assert((types.includes('tapexplore') || types.includes('labeldiagram')) && types.includes('glossary'), 'not in the reader format')
    const urls = JSON.stringify(n.blocks).match(new RegExp(`/notes/g7-sci-${slug}-[a-z-]+\\.(?:jpg|png)`, 'g')) || []
    for (const u of urls) assert(existsSync(new URL(`../public${u}`, import.meta.url)), `missing picture ${u}`)
    assert(new Set(urls).size >= min, `expected at least ${min} pictures from the two books`)
    const after = types.slice(types.lastIndexOf('heading') + 1)
    assert(after.filter((t) => t === 'sectioncheck').length >= 3, 'expected section checks after the last heading')
    assert(after.includes('quiz'), 'practice quiz link should close the note')
    const quiz = n.blocks.find((b) => b.type === 'quiz')
    assert((bundle.quizzes[quiz.quizKey] || []).length >= quiz.questionCount, 'the quiz block asks for more questions than the bank has')
  })
}

for (const [key, title] of [
  ['g7sci_ss_1_1', '1.1 What is Democracy?'],
  ['g7sci_ss_1_2', '1.2 How Government Works'],
  ['g7sci_ss_1_3', '1.3 What Government Does'],
  ['g7sci_ss_1_4', '1.4 Government Ministries'],
  ['g7sci_ss_1_5', '1.5 The Constitution'],
]) {
  test(`Social Studies ${title} is a reader-format Governance note with checks and a quiz`, () => {
    const n = bundle.notes.find((x) => x.seedKey === key)
    assert(n && n.title === title, `${title} note missing or retitled (its cover and quiz bank use this title)`)
    assert(isReaderNote(n.blocks), 'not in the reader format, so the admin import would skip it')
    const types = n.blocks.map((b) => b.type)
    assert(types.includes('tapexplore') && types.includes('glossary'), 'not in the reader format')
    const after = types.slice(types.lastIndexOf('heading') + 1)
    assert(after.filter((t) => t === 'sectioncheck').length >= 3, 'expected section checks after the last heading')
    assert(after.includes('quiz'), 'practice quiz link should close the note')
    const quiz = n.blocks.find((b) => b.type === 'quiz')
    assert(quiz.quizKey === title, 'the quiz block must point at this note\'s own bank')
    assert((bundle.quizzes[quiz.quizKey] || []).length >= quiz.questionCount, 'the quiz block asks for more questions than the bank has')
    // Tap cards show plain text, so bold or tap-word marks would print literally.
    for (const b of n.blocks.filter((x) => x.type === 'tapexplore')) {
      assert(!/\*\*|\[\[/.test(JSON.stringify(b.items)), 'tap cards cannot show ** or [[ ]] marks')
    }
  })
}

for (const [key, title] of [
  ['g7eng_n_1_1', '1.1 Conversation and Polite Requests'],
  ['g7eng_n_1_2', '1.2 Legends and Myths'],
  ['g7eng_n_1_3', '1.3 Intensive Reading'],
  ['g7eng_n_1_4', '1.4 Nouns'],
  ['g7eng_n_1_5', '1.5 Adjectives: Comparing Things'],
  ['g7eng_n_1_6', '1.6 Punctuation'],
  ['g7eng_n_1_7', '1.7 Dictation and Spelling'],
  ['g7eng_n_1_8', '1.8 Tenses and Sentence Structure'],
  ['g7eng_n_2_1', '2.1 Debate'],
  ['g7eng_n_2_2', '2.2 Figures of Speech: Riddles, Proverbs and Idioms'],
  ['g7eng_n_2_3', '2.3 Reading Aloud'],
  ['g7eng_n_2_4', '2.4 Using References: Dictionary and Index'],
  ['g7eng_n_2_5', '2.5 Formal Letters'],
  ['g7eng_n_2_6', '2.6 Adverbs'],
  ['g7eng_n_3_1', '3.1 Drama and Messages'],
  ['g7eng_n_3_2', '3.2 Extensive Reading'],
  ['g7eng_n_3_3', '3.3 Interpreting Charts, Maps and Graphs'],
  ['g7eng_n_3_4', '3.4 Guided Essays'],
  ['g7eng_n_3_5', '3.5 Notices, Adverts and Summary'],
  ['g7eng_n_3_6', '3.6 Active and Passive Voice'],
  ['g7eng_n_3_7', '3.7 Direct and Indirect Speech'],
  ['g7eng_n_3_8', '3.8 Exam Skills and Revision'],
  ['g7eng_n_conjunctions', 'Conjunctions — the joining words 🔗'],
]) {
  test(`English ${title} is a reader-format note with checks and a quiz`, () => {
    const n = bundle.notes.find((x) => x.seedKey === key)
    assert(n && n.title === title, `${title} note missing or retitled (the term plan opens it by this title)`)
    assert(n.subject === 'English' && n.grade === '7', `filed under ${n.subject} grade ${n.grade}`)
    assert(isReaderNote(n.blocks), 'not in the reader format, so the admin import would skip it')
    const types = n.blocks.map((b) => b.type)
    assert(types.includes('glossary') && types.includes('objectives'), 'expected a glossary and objectives')
    assert(types.filter((t) => t === 'practice').length >= 3, 'expected try-it cards')
    const after = types.slice(types.lastIndexOf('heading') + 1)
    assert(after.filter((t) => t === 'sectioncheck').length >= 3, 'expected section checks after the last heading')
    assert(after.includes('quiz'), 'practice quiz link should close the note')
    const quiz = n.blocks.find((b) => b.type === 'quiz')
    assert(quiz.quizKey === title, 'the quiz block must point at this note\'s own bank')
    assert((bundle.quizzes[quiz.quizKey] || []).length >= quiz.questionCount, 'the quiz block asks for more questions than the bank has')
    for (const b of n.blocks.filter((x) => x.type === 'tapexplore')) {
      assert(!/\*\*|\[\[/.test(JSON.stringify(b.items)), 'tap cards cannot show ** or [[ ]] marks')
    }
    // Picture spots are added only once the picture exists, so a missing
    // file can never reach a learner as a broken image.
    for (const b of n.blocks.filter((x) => x.type === 'image')) {
      assert(existsSync(new URL(`../public${b.url}`, import.meta.url)), `missing picture ${b.url}`)
    }
  })
}

// Grade 7 Technology Studies 7.3 Calculator: the notes with a calculator to press.
for (const [key, title] of [
  ['g7tech_n_3_1', '3.1 System Calculation: Types and Keys'],
  ['g7tech_n_3_2', '3.2 Opening a Calculator in a Computer'],
  ['g7tech_n_3_3', '3.3 Switching Between the Different Types of System Calculators'],
  ['g7tech_n_3_4', '3.4 Using a Standard System Calculator'],
  ['g7tech_n_3_5', '3.5 Using a Scientific System Calculator'],
  ['g7tech_n_3_6', '3.6 Working Out Percentages on a Calculator'],
  ['g7tech_n_3_7', '3.7 Copying from the Calculator to Word'],
]) {
  test(`Technology Studies ${title} is an interactive reader-format note with checks and a quiz`, () => {
    const n = bundle.notes.find((x) => x.seedKey === key)
    assert(n && n.title === title, `${title} note missing or retitled`)
    assert(n.subject === 'Technology Studies' && n.grade === '7', `filed under ${n.subject} grade ${n.grade}`)
    assert(isReaderNote(n.blocks), 'not in the reader format, so the admin import would skip it')
    const types = n.blocks.map((b) => b.type)
    assert(types.includes('glossary') && types.includes('objectives'), 'expected a glossary and objectives')
    const ids = n.blocks.map((b) => b.id)
    assert(new Set(ids).size === ids.length, 'two blocks share an id')
    const labs = n.blocks.filter((b) => b.type === 'calclab')
    for (const b of labs) {
      for (const r of b.replaces || []) assert(ids.includes(r), `${b.id} replaces missing block ${r}`)
      // Every sum must finish with its own keys, on keys that are on the calculator at that moment.
      let type = b.start
      for (const t of b.tasks || []) {
        if (t.do === 'type') type = t.type
        if (t.do !== 'sum') continue
        for (const k of t.keys) assert(calcLayout(b.look, type).keys.includes(k), `${b.id}: no ${k} key for "${t.q}"`)
        assert(sumDone(pressAll(newCalc(type), t.keys), t), `${b.id}: the keys do not give ${t.answer} for "${t.q}"`)
      }
      for (const q of b.asks || []) assert(calcLayout(b.look, b.start).keys.includes(q.key), `${b.id}: no ${q.key} key to tap`)
    }
    assert(labs.length > 0, 'expected a calculator to press')
    // An app that has not updated drops the live calculator, so plain steps or a picture must stand in for every one.
    for (const b of labs) assert(b.replaces?.length > 0, `${b.id}: nothing for older apps to show in place of the calculator`)
    const pictures = n.blocks.flatMap((b) => [b.url, ...(b.type === 'tapexplore' ? b.items.map((i) => i.url) : [])]).filter(Boolean)
    for (const u of pictures) assert(existsSync(join(REPO, 'public', u)), `missing picture ${u}`)
    const after = types.slice(types.lastIndexOf('heading') + 1)
    assert(after.filter((t) => t === 'sectioncheck').length >= 3, 'expected section checks after the last heading')
    assert(after.includes('quiz'), 'practice quiz link should close the note')
    assert(n.blocks.find((b) => b.type === 'quiz').quizKey === title, 'the quiz block must point at this note\'s own bank')
    assert(bundle.quizzes[title].length >= 10, 'expected ten or more quiz questions')
  })
}

// Grade 7 Technology Studies 7.1 Drawing: the notes where the solid turns.
for (const [key, title] of [
  ['g7tech_n_1_1', '1.1 Isometric and Orthographic Drawing'],
  ['g7tech_n_1_2', '1.2 The Faces of a Solid'],
  ['g7tech_n_1_3', '1.3 Orthographic Drawing: Front View, End View and Plan'],
  ['g7tech_n_1_4', '1.4 Orthographic Projection: First Angle and Third Angle'],
  ['g7tech_n_1_5', '1.5 From Isometric to Orthographic Projection'],
  ['g7tech_n_1_6', '1.6 Orthographic Drawing of a Simple House'],
]) {
  test(`Technology Studies ${title} is an interactive reader-format note with checks and a quiz`, () => {
    const n = bundle.notes.find((x) => x.seedKey === key)
    assert(n && n.title === title, `${title} note missing or retitled`)
    // The label the curriculum uses, so the hub files it under the one Technology Studies card.
    assert(n.subject === 'Technology Studies' && n.grade === '7', `filed under ${n.subject} grade ${n.grade}`)
    assert(isReaderNote(n.blocks), 'not in the reader format, so the admin import would skip it')
    const types = n.blocks.map((b) => b.type)
    assert(types.includes('glossary') && types.includes('objectives'), 'expected a glossary and objectives')
    const ids = n.blocks.map((b) => b.id)
    assert(new Set(ids).size === ids.length, 'two blocks share an id')
    for (const b of n.blocks.filter((x) => x.type === 'viewslab')) {
      if (b.mode === 'faces') assert(b.asks.length > 0, `${b.id} asks for no face`)
      assert(SOLID_KEYS.includes(b.solid), `${b.id} names an unknown solid "${b.solid}"`)
      for (const o of b.options || []) assert(SOLID_KEYS.includes(o.solid), `${b.id} offers an unknown solid "${o.solid}"`)
      for (const r of b.replaces || []) assert(ids.includes(r), `${b.id} replaces missing block ${r}`)
      // An app that has not updated drops the drawing explorer, so a still picture must stand in for every one.
      assert(b.replaces?.length > 0, `${b.id} has no still picture or step block for older apps`)
    }
    // Words beside the explorer show in those apps too, with nothing there to tap.
    const taps = n.blocks.filter((b) => b.type === 'paragraph' && /^Tap /.test(b.text)).map((b) => b.id)
    assert(taps.length === 0, `${taps} tells the learner to tap what an older app does not show`)
    const pictures = n.blocks.flatMap((b) => [b.url, ...(b.type === 'tapexplore' ? b.items.map((i) => i.url) : [])]).filter(Boolean)
    for (const u of pictures) assert(existsSync(join(REPO, 'public', u)), `missing picture ${u}`)
    for (const b of n.blocks.filter((x) => x.type === 'tapexplore')) {
      assert(!/\*\*|\[\[/.test(JSON.stringify(b.items)), 'tap cards cannot show ** or [[ ]] marks')
    }
    const after = types.slice(types.lastIndexOf('heading') + 1)
    assert(after.filter((t) => t === 'sectioncheck').length >= 3, 'expected section checks after the last heading')
    assert(after.includes('quiz'), 'practice quiz link should close the note')
    assert(n.blocks.find((b) => b.type === 'quiz').quizKey === title, 'the quiz block must point at this note\'s own bank')
    assert(bundle.quizzes[title].length >= 10, 'expected ten or more quiz questions')
  })
}

// Grade 7 Technology Studies 7.4 Energy, 7.5 The Internet, 7.6 Searching and
// Retrieving Information and 7.8 Entrepreneurship: every title is its topic
// row's own name, so the row opens the note with no entry in SUBTOPIC_NOTES.
for (const [key, title] of [
  ['g7tech_n_4_1', '4.1 Review of a Simple Circuit'],
  ['g7tech_n_4_2', '4.2 Making a Simple Switch'],
  ['g7tech_n_4_3', '4.3 Circuits We Use at Home'],
  ['g7tech_n_5_1', '5.1 Introduction to the Internet'],
  ['g7tech_n_5_2', '5.2 What You Need to Be Connected to the Internet'],
  ['g7tech_n_5_3', '5.3 Uses of the Internet'],
  ['g7tech_n_5_4', '5.4 Risks Associated with the Internet'],
  ['g7tech_n_5_5', '5.5 Protecting Ourselves from Internet Risks'],
  ['g7tech_n_6_1', '6.1 Searching for Files and Folders in the Computer'],
  ['g7tech_n_6_2', '6.2 Retrieving Information from External Storage Devices'],
  ['g7tech_n_6_3', '6.3 Searching and Retrieving Information from the Internet'],
  ['g7tech_n_7_1', '7.1 Entrepreneurship Career Options'],
  ['g7tech_n_7_2', '7.2 Way Forward'],
]) {
  test(`Technology Studies ${title} is an interactive reader-format note with checks and a quiz`, () => {
    const n = bundle.notes.find((x) => x.seedKey === key)
    assert(n && n.title === title, `${title} note missing or retitled (its topic row opens it by this title)`)
    assert(n.subject === 'Technology Studies' && n.grade === '7', `filed under ${n.subject} grade ${n.grade}`)
    assert(isReaderNote(n.blocks), 'not in the reader format, so the admin import would skip it')
    const types = n.blocks.map((b) => b.type)
    assert(types.includes('glossary') && types.includes('objectives'), 'expected a glossary and objectives')
    const ids = n.blocks.map((b) => b.id)
    assert(new Set(ids).size === ids.length, 'two blocks share an id')
    const cards = n.blocks.filter((b) => b.type === 'handson' || b.type === 'circuitlab')
    assert(cards.length >= 2, `expected two or more tap-and-try cards, got ${cards.length}`)
    for (const b of cards) {
      // An app that has not updated drops these cards, so a picture, list or table stands in.
      assert(b.replaces.length > 0, `${b.id} has nothing for older apps`)
      for (const r of b.replaces) assert(ids.includes(r), `${b.id} replaces missing block ${r}`)
    }
    const pictures = n.blocks.flatMap((b) => [b.url, ...(b.frames || []).map((f) => f.url), ...(b.type === 'tapexplore' ? b.items.map((i) => i.url) : [])]).filter(Boolean)
    for (const u of pictures) assert(existsSync(join(REPO, 'public', u)), `missing picture ${u}`)
    for (const q of bundle.quizzes[title]) if (q.image) assert(existsSync(join(REPO, 'public', 'notes', q.image)), `missing quiz picture ${q.image}`)
    for (const b of n.blocks.filter((x) => x.type === 'tapexplore')) {
      assert(!/\*\*|\[\[/.test(JSON.stringify(b.items)), 'tap cards cannot show ** or [[ ]] marks')
    }
    // The subtopic row must exist, or the note is reachable only from the notes list.
    const topic = { 4: 'Energy', 5: 'The Internet', 6: 'Searching and Retrieving Information', 7: 'Entrepreneurship' }[title[0]]
    assert(SUBTOPICS.technology[7][topic].some((row) => title.endsWith(row)), `no "${topic}" row is named like ${title}`)
    const after = types.slice(types.lastIndexOf('heading') + 1)
    assert(after.filter((t) => t === 'sectioncheck').length >= 3, 'expected section checks after the last heading')
    assert(after.includes('quiz'), 'practice quiz link should close the note')
    assert(n.blocks.find((b) => b.type === 'quiz').quizKey === title, 'the quiz block must point at this note\'s own bank')
    assert(bundle.quizzes[title].length >= 10, 'expected ten or more quiz questions')
  })
}

// Grade 7 Expressive Arts: every title is its topic row's own name, so the row
// opens the note with no entry in SUBTOPIC_NOTES. The first number is the unit,
// and the units stand in that order in TOPICS.
for (const [key, title] of [
  ['g7ea_n_1_1', '1.1 Complementary Colours'],
  ['g7ea_n_1_2', '1.2 Monochromatic Colours'],
  ['g7ea_n_1_3', '1.3 Imaginative Composition'],
  ['g7ea_n_1_4', '1.4 Shading and Tonal Variation'],
  ['g7ea_n_1_5', '1.5 Figure Drawing'],
  ['g7ea_n_2_1', '2.1 Types of Patterns'],
  ['g7ea_n_2_2', '2.2 Wax Resist Patterns'],
  ['g7ea_n_2_3', '2.3 Counter Change Patterns'],
  ['g7ea_n_2_4', '2.4 Printed Patterns'],
  ['g7ea_n_3_1', '3.1 The Staff and Clefs'],
  ['g7ea_n_3_2', '3.2 Writing Notes on the Staff'],
  ['g7ea_n_3_3', '3.3 Translating Melodies'],
  ['g7ea_n_3_4', '3.4 Transposing Melodies'],
  ['g7ea_n_3_5', '3.5 Making Melodies from Motifs'],
  ['g7ea_n_4_1', '4.1 Form and Style'],
  ['g7ea_n_4_2', '4.2 Playing Instruments'],
  ['g7ea_n_4_3', '4.3 Composing a Pop Song'],
  ['g7ea_n_4_4', '4.4 Music to Enhance Life'],
  ['g7ea_n_5_1', '5.1 Tumbling'],
  ['g7ea_n_5_2', '5.2 Stunts'],
  ['g7ea_n_6_1', '6.1 Obstacle Courses'],
  ['g7ea_n_6_2', '6.2 Developmental Activities'],
  ['g7ea_n_6_3', '6.3 Circuit Training'],
  ['g7ea_n_7_1', '7.1 Basketball'],
  ['g7ea_n_7_2', '7.2 Soccer'],
  ['g7ea_n_7_3', '7.3 Relay Races'],
  ['g7ea_n_7_4', '7.4 Throwing the Discus'],
  ['g7ea_n_7_5', '7.5 Orienteering and Outdoor Safety'],
  ['g7ea_n_7_6', '7.6 Traditional Games'],
  ['g7ea_n_8_1', '8.1 Dances from Different Cultures'],
  ['g7ea_n_8_2', '8.2 Structured Movement in Dance'],
  ['g7ea_n_8_3', '8.3 Choreographing a Group Dance'],
  ['g7ea_n_8_4', '8.4 Games and Dances with Health Messages'],
  ['g7ea_n_9_1', '9.1 Weaving, Plaiting and Knotting'],
  ['g7ea_n_9_2', '9.2 Modelling'],
  ['g7ea_n_9_3', '9.3 Construction'],
  ['g7ea_n_9_4', '9.4 Picture Making'],
  ['g7ea_n_9_5', '9.5 Book Craft'],
  ['g7ea_n_9_6', '9.6 Carving'],
  ['g7ea_n_9_7', '9.7 General Crafts'],
  ['g7ea_n_10_1', '10.1 Swimming Strokes'],
  ['g7ea_n_10_2', '10.2 Water Games'],
  ['g7ea_n_10_3', '10.3 Survival Skills'],
  ['g7ea_n_10_4', '10.4 Pool Hygiene and Treatment'],
  ['g7ea_n_11_1', '11.1 Block and Roman Letters'],
  ['g7ea_n_11_2', '11.2 Calligraphy'],
  ['g7ea_n_11_3', '11.3 Designing Posters'],
  ['g7ea_n_12_1', '12.1 Money and Art'],
]) {
  test(`Expressive Arts ${title} is an interactive reader-format note with checks and a quiz`, () => {
    const n = bundle.notes.find((x) => x.seedKey === key)
    assert(n && n.title === title, `${title} note missing or retitled (its topic row opens it by this title)`)
    // 'Expressive Art' is the app's own label for this subject; any other name
    // would file the note where no learner screen looks.
    assert(n.subject === 'Expressive Art' && n.grade === '7', `filed under ${n.subject} grade ${n.grade}`)
    assert(isReaderNote(n.blocks), 'not in the reader format, so the admin import would skip it')
    const types = n.blocks.map((b) => b.type)
    assert(types.includes('glossary') && types.includes('objectives'), 'expected a glossary and objectives')
    const ids = n.blocks.map((b) => b.id)
    assert(new Set(ids).size === ids.length, 'two blocks share an id')
    const cards = n.blocks.filter((b) => ['handson', 'colourlab', 'musiclab'].includes(b.type))
    assert(cards.length >= 2, `expected two or more tap-and-try cards, got ${cards.length}`)
    for (const b of cards) {
      // An app that has not updated drops these cards, so a picture, list or table stands in.
      assert(b.replaces.length > 0, `${b.id} has nothing for older apps`)
      for (const r of b.replaces) assert(ids.includes(r), `${b.id} replaces missing block ${r}`)
    }
    const pictures = n.blocks.flatMap((b) => [b.url, ...(b.frames || []).map((f) => f.url), ...(b.type === 'tapexplore' ? b.items.map((i) => i.url) : [])]).filter(Boolean)
    for (const u of pictures) assert(existsSync(join(REPO, 'public', u)), `missing picture ${u}`)
    for (const q of bundle.quizzes[title]) if (q.image) assert(existsSync(join(REPO, 'public', 'notes', q.image)), `missing quiz picture ${q.image}`)
    for (const b of n.blocks.filter((x) => x.type === 'tapexplore')) {
      assert(!/\*\*|\[\[/.test(JSON.stringify(b.items)), 'tap cards cannot show ** or [[ ]] marks')
    }
    const topic = TOPICS['expressive-arts'][7][Number(title.split('.')[0]) - 1]
    assert(SUBTOPICS['expressive-arts'][7][topic].some((row) => title.endsWith(row)), `no "${topic}" row is named like ${title}`)
    const after = types.slice(types.lastIndexOf('heading') + 1)
    assert(after.filter((t) => t === 'sectioncheck').length >= 3, 'expected section checks after the last heading')
    assert(after.includes('quiz'), 'practice quiz link should close the note')
    assert(n.blocks.find((b) => b.type === 'quiz').quizKey === title, 'the quiz block must point at this note\'s own bank')
    assert(bundle.quizzes[title].length >= 10, 'expected ten or more quiz questions')
  })
}

// Grade 7 Technology Studies, Construction (syllabus 7.2 Materials): the notes
// where the learner watches a joint being made, sorts, orders and taps.
for (const [key, title] of [
  ['g7tech_n_2_1', '2.1 Joining Materials'],
  ['g7tech_n_2_2', '2.2 Butt Joint'],
  ['g7tech_n_2_3', '2.3 Lapped Joint (Lap Joint)'],
  ['g7tech_n_2_4', '2.4 Joining Materials by Nailing and with Screws'],
  ['g7tech_n_2_5', '2.5 Building Materials'],
  ['g7tech_n_2_6', '2.6 Methods of Burning Clay Bricks'],
]) {
  test(`Technology Studies ${title} is a hands-on reader-format note with checks and a quiz`, () => {
    const n = bundle.notes.find((x) => x.seedKey === key)
    assert(n && n.title === title, `${title} note missing or retitled (its topic row opens it by this title)`)
    assert(n.subject === 'Technology Studies' && n.grade === '7', `filed under ${n.subject} grade ${n.grade}`)
    assert(isReaderNote(n.blocks), 'not in the reader format, so the admin import would skip it')
    const types = n.blocks.map((b) => b.type)
    assert(types.includes('glossary') && types.includes('objectives'), 'expected a glossary and objectives')
    const ids = n.blocks.map((b) => b.id)
    assert(new Set(ids).size === ids.length, 'two blocks share an id')
    const hands = n.blocks.filter((b) => b.type === 'handson')
    assert(hands.length >= 2, `expected two or more hands-on cards, got ${hands.length}`)
    for (const b of hands) {
      // An app that has not updated drops these cards, so a picture, list or table stands in.
      assert(b.replaces.length > 0, `${b.id} has nothing for older apps`)
      for (const r of b.replaces) assert(ids.includes(r), `${b.id} replaces missing block ${r}`)
    }
    const pictures = n.blocks.flatMap((b) => [b.url, ...(b.frames || []).map((f) => f.url), ...(b.type === 'tapexplore' ? b.items.map((i) => i.url) : [])]).filter(Boolean)
    for (const u of pictures) assert(existsSync(join(REPO, 'public', u)), `missing picture ${u}`)
    for (const b of n.blocks.filter((x) => x.type === 'tapexplore')) {
      assert(!/\*\*|\[\[/.test(JSON.stringify(b.items)), 'tap cards cannot show ** or [[ ]] marks')
    }
    const after = types.slice(types.lastIndexOf('heading') + 1)
    assert(after.filter((t) => t === 'sectioncheck').length >= 3, 'expected section checks after the last heading')
    assert(after.includes('quiz'), 'practice quiz link should close the note')
    assert(n.blocks.find((b) => b.type === 'quiz').quizKey === title, 'the quiz block must point at this note\'s own bank')
    assert(bundle.quizzes[title].length >= 10, 'expected ten or more quiz questions')
  })
}

test('hints never send a learner to a numbered picture (the reader draws no numbers)', () => {
  const bad = bundle.notes.filter((n) => /\bpicture \d+/i.test(JSON.stringify(n.blocks))).map((n) => n.title)
  assert(bad.length === 0, `numbered pictures in: ${bad.join(', ')}`)
})

test('a quiz never uses the eclipse picture with its answer printed on it', () => {
  const qs = Object.values(bundle.quizzes).flat()
  assert(!qs.some((q) => q.image === 'q_solar_eclipse.png'), 'the captioned picture names the answer')
  assert(existsSync(join(REPO, 'public/notes/q_solar_eclipse_plain.png')), 'missing the picture without its caption')
})

console.log(`\n─── ${pass + fail} tests · ${pass} passed · ${fail} failed ───`)
if (fail > 0) { for (const f of failures) console.error(`\n✖ ${f.name}\n  ${f.e.stack || f.e.message}`); process.exit(1) }
