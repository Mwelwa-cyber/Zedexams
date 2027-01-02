// Node test for the AI-paper → studio-blocks mapper.
// Run: node src/utils/aiPaperToSections.test.js

import assert from 'node:assert'
import {
  aiAssessmentToStudioBlocks,
  aiPaperToStudioDoc,
  examPaperToAssessmentShape,
  mapAiQuestion,
  matchAnswerIndex,
} from './aiPaperToSections.js'

let passed = 0
function ok(name, cond) {
  assert.ok(cond, name)
  passed += 1
  console.log(`  ok  ${name}`)
}

console.log('aiPaperToSections')

// ── matchAnswerIndex ──────────────────────────────────────────────────────
{
  const opts = ['kwacha', 'ngwee', 'dollar', 'rand']
  assert.strictEqual(matchAnswerIndex('ngwee', opts), 1)
  assert.strictEqual(matchAnswerIndex('  NGWEE  ', opts), 1)
  assert.strictEqual(matchAnswerIndex('B', opts), 1)
  assert.strictEqual(matchAnswerIndex('B.', opts), 1)
  assert.strictEqual(matchAnswerIndex('(c)', opts), 2)
  assert.strictEqual(matchAnswerIndex('D. rand', opts), 3)
  assert.strictEqual(matchAnswerIndex('euro', opts), -1)
  assert.strictEqual(matchAnswerIndex('', opts), -1)
  ok('matchAnswerIndex handles full text, letters, and prefixed answers', true)
}

// ── mapAiQuestion ─────────────────────────────────────────────────────────
{
  const mcq = mapAiQuestion({
    type: 'multiple_choice',
    prompt: 'The capital of Zambia is …',
    options: ['Kitwe', 'Livingstone', 'Lusaka', 'Ndola'],
    marks: 1,
    answer: 'Lusaka',
    markingGuide: '1 mark for Lusaka.',
  })
  assert.strictEqual(mcq.overrides.type, 'mcq')
  assert.strictEqual(mcq.overrides.correctAnswer, 2)
  assert.strictEqual(mcq.overrides.explanation, '1 mark for Lusaka.')
  assert.ok(!mcq.overrides.requiresReview)
  ok('clean MCQ maps with the right correct index', true)

  const tf = mapAiQuestion({
    type: 'true_false',
    prompt: 'Zambia has ten provinces.',
    marks: 1,
    answer: 'True',
  })
  assert.deepStrictEqual(tf.overrides.options, ['True', 'False'])
  assert.strictEqual(tf.overrides.correctAnswer, 0)
  assert.strictEqual(tf.overrides.type, 'tf')
  ok('true/false becomes a True / False question with its two choices', true)

  const notGiven = mapAiQuestion({
    type: 'true_false', prompt: 'The hare won.', marks: 1,
    options: ['True', 'False', 'Not given'], answer: 'Not given',
  })
  assert.strictEqual(notGiven.overrides.type, 'mcq')
  assert.deepStrictEqual(notGiven.overrides.options, ['True', 'False', 'Not given'])
  assert.strictEqual(notGiven.overrides.correctAnswer, 2)
  ok('other choices are kept, as a multiple choice', true)

  const analyse = mapAiQuestion({ type: 'short_answer', prompt: 'Compare.', marks: 2, answer: 'x', bloomLevel: 'analyse' })
  assert.strictEqual(analyse.overrides.bloom, 'analyze')
  ok('"analyse" is stored under its one saved spelling', true)

  const calc = mapAiQuestion({
    type: 'calculation',
    prompt: 'Work out 456 + 287.',
    marks: 2,
    answer: '743',
    markingGuide: '1 method + 1 answer.',
  })
  assert.strictEqual(calc.overrides.type, 'short_answer')
  assert.strictEqual(calc.overrides.correctAnswer, '743')
  ok('calculation maps to short_answer with the model answer', true)

  const bad = mapAiQuestion({
    type: 'multiple_choice',
    prompt: 'Pick one.',
    options: ['a', 'b', 'c', 'd'],
    marks: 1,
    answer: 'something else entirely',
  })
  assert.strictEqual(bad.overrides.requiresReview, true)
  assert.ok(bad.overrides.reviewNotes.length > 0)
  ok('unmatchable MCQ answer flags the question for review', true)

  const withDiagram = mapAiQuestion({
    type: 'short_answer',
    prompt: 'Name the part labelled X.',
    marks: 2,
    answer: 'stem',
    diagram: 'A bean plant with the stem labelled X.',
  })
  assert.strictEqual(withDiagram.overrides.requiresReview, true)
  assert.ok(withDiagram.overrides.reviewNotes.some((n) => n.includes('Diagram needed')))
  assert.strictEqual(withDiagram.overrides.diagramBrief, 'A bean plant with the stem labelled X.')
  ok('diagram briefs surface as review notes AND a diagramBrief field', true)
}

// ── Maths markup → stacked fractions / columns (v6) ───────────────────────
{
  // An MCQ whose stem AND options are \frac fractions, like the real Grade-7
  // papers. The converter turns them into the editor's stacked math-frac spans
  // while the answer still resolves against the plain option text.
  const frac = mapAiQuestion({
    type: 'multiple_choice',
    prompt: 'Work out \\frac{1}{3} + \\frac{2}{5}.',
    options: ['\\frac{3}{15}', '\\frac{8}{15}', '\\frac{11}{15}', '\\frac{3}{8}'],
    marks: 1,
    answer: '\\frac{11}{15}',
    markingGuide: 'Common denominator 15 gives \\frac{11}{15}.',
  })
  assert.ok(frac.overrides.text.includes('math-frac'), 'stem fractions become stacked spans')
  assert.ok(frac.overrides.text.includes('data-num="1"') && frac.overrides.text.includes('data-den="3"'))
  assert.ok(frac.overrides.options.every((o) => o.includes('math-frac')), 'each fraction option is stacked')
  assert.strictEqual(frac.overrides.correctAnswer, 2, '\\frac{11}{15} answer still resolves to its option')
  assert.ok(frac.overrides.explanation.includes('math-frac'), 'marking guide fractions stack too')
  assert.ok(!frac.overrides.requiresReview)
  ok('fraction MCQ stems + options convert to stacked math-frac markup', true)

  // A mixed number and a plain (no-maths) option are untouched / handled.
  const mixed = mapAiQuestion({
    type: 'short_answer',
    prompt: 'A jug holds 2\\frac{1}{4} litres. Write this as an improper fraction.',
    marks: 1,
    answer: '\\frac{9}{4}',
  })
  assert.ok(mixed.overrides.text.includes('data-whole="2"'), 'mixed number keeps its whole part')
  ok('mixed numbers convert to a whole + stacked fraction', true)

  // Plain prose with no maths passes straight through unchanged (no <p> wrap).
  const plain = mapAiQuestion({
    type: 'short_answer',
    prompt: 'Name the capital city of Zambia.',
    marks: 1,
    answer: 'Lusaka',
  })
  assert.strictEqual(plain.overrides.text, 'Name the capital city of Zambia.')
  ok('non-maths prose is left exactly as-is', true)

  // Matching columns are deliberately left PLAIN (the paper layout + answer key
  // run them through richTextToPlainText, so HTML there would only risk a
  // literal span; this matches the document importer).
  const match = mapAiQuestion({
    type: 'matching',
    prompt: 'Match each fraction to its simplest form.',
    matching: { left: ['\\frac{2}{4}', '\\frac{3}{9}'], right: ['\\frac{1}{2}', '\\frac{1}{3}'], pairs: [0, 1] },
    marks: 2,
    answer: 'see guide',
  })
  assert.ok(match.overrides.matchingLeft.every((s) => !s.includes('math-frac')), 'matching columns stay plain')
  assert.strictEqual(match.overrides.matchingLeft[0], '\\frac{2}{4}')
  ok('matching columns are left plain (no HTML conversion)', true)
}

// ── Visual questions (v5): stem / labelled / option_images ────────────────
{
  // stem_figure
  const stem = mapAiQuestion({
    type: 'multiple_choice',
    prompt: 'The instrument shown below is mostly used for … music.',
    options: ['reggae', 'traditional', 'pop', 'jazz'],
    marks: 1,
    answer: 'traditional',
    visual: { kind: 'stem_figure', prompt: 'a traditional African djembe goblet drum, side view' },
  })
  assert.strictEqual(stem.overrides.diagramBrief, 'a traditional African djembe goblet drum, side view')
  assert.strictEqual(stem.overrides.correctAnswer, 1)
  ok('stem_figure sets a diagramBrief without disturbing MCQ options', true)

  // labelled_figure / identify
  const labelled = mapAiQuestion({
    type: 'short_answer',
    prompt: 'Study the diagram below. Name the parts.',
    marks: 5,
    answer: 'See marking guide.',
    visual: {
      kind: 'labelled_figure',
      mode: 'identify',
      prompt: 'a plastic-bottle water filter with layers of stones, sand and cloth',
      labels: ['Dirty water', 'Small stones', 'Fine sand', 'Cloth', 'Clean water'],
    },
  })
  assert.strictEqual(labelled.overrides.diagramMode, 'identify')
  assert.strictEqual(labelled.overrides.diagramLabels.length, 5)
  assert.strictEqual(labelled.overrides.diagramLabels[0].text, 'Dirty water')
  assert.ok(labelled.overrides.diagramLabels.every((l) => l.x >= 0 && l.x <= 1 && l.y >= 0 && l.y <= 1))
  // Every default label carries a leader-line target (tx/ty) so it points AT a
  // part instead of sitting on top of it, and the targets are in range.
  assert.ok(labelled.overrides.diagramLabels.every((l) =>
    Number.isFinite(l.tx) && Number.isFinite(l.ty) && l.tx >= 0 && l.tx <= 1 && l.ty >= 0 && l.ty <= 1))
  // Labels alternate into the left/right margins (not stacked on one edge) so
  // the leader lines fan out the way a real exam diagram is labelled.
  assert.ok(labelled.overrides.diagramLabels.some((l) => l.x < 0.5) &&
    labelled.overrides.diagramLabels.some((l) => l.x > 0.5))
  ok('labelled_figure builds diagramLabels + identify mode with leader-line targets', true)

  // option_images — picture-based MCQ
  const picOpts = mapAiQuestion({
    type: 'multiple_choice',
    prompt: 'Which equipment measures the correct weight of food?',
    options: [],
    marks: 1,
    answer: 'B',
    visual: {
      kind: 'option_images',
      options: [
        { prompt: 'a plastic wash basin' },
        { prompt: 'a dial kitchen weighing scale' },
        { prompt: 'a serving spoon' },
        { prompt: 'a cooking saucepan' },
      ],
    },
  })
  assert.strictEqual(picOpts.overrides.options.length, 4)
  assert.ok(picOpts.overrides.options.every((o) => o === ''))
  assert.strictEqual(picOpts.overrides.optionMedia.length, 4)
  assert.strictEqual(picOpts.overrides.optionMedia[1].diagramBrief, 'a dial kitchen weighing scale')
  assert.ok(picOpts.overrides.optionMedia[0].alt.length > 0, 'alt seeded from brief')
  assert.strictEqual(picOpts.overrides.correctAnswer, 1, 'letter answer B → index 1')
  ok('option_images becomes empty text options + per-option media briefs', true)

  // option_images where the answer is the winning brief text, not a letter
  const picByText = mapAiQuestion({
    type: 'multiple_choice',
    prompt: 'Which item is NOT made by carving?',
    options: [],
    marks: 1,
    answer: 'a metal cooking saucepan',
    visual: {
      kind: 'option_images',
      options: [
        { prompt: 'a wooden goblet cup' },
        { prompt: 'a carved wooden walking stick' },
        { prompt: 'a wooden serving spoon' },
        { prompt: 'a metal cooking saucepan' },
      ],
    },
  })
  assert.strictEqual(picByText.overrides.correctAnswer, 3, 'brief-text answer resolves to its option')
  ok('option_images tolerates a brief-text answer as a fallback', true)
}

// ── Exact library shapes: kind "shape" / "shape_options" ──────────────────
{
  // stem shape → question.imageDiagram, no diagramBrief (no generation)
  const shape = mapAiQuestion({
    type: 'calculation',
    prompt: 'Calculate the area of the parallelogram below.',
    marks: 2,
    answer: '48 cm²',
    visual: { kind: 'shape', libraryKey: 'parallelogramh', params: { base: '12 cm', height: '4 cm' } },
  })
  assert.strictEqual(shape.overrides.imageDiagram.libraryKey, 'parallelogramh')
  assert.strictEqual(shape.overrides.imageDiagram.params.base, '12 cm')
  assert.ok(!shape.overrides.diagramBrief, 'a library shape needs no generation brief')
  ok('shape maps to an exact stem imageDiagram', true)

  // shape_options → empty text options + per-option diagrams, letter answer
  const shapeOpts = mapAiQuestion({
    type: 'multiple_choice',
    prompt: 'Which of the following shapes is a regular hexagon?',
    options: [],
    marks: 1,
    answer: 'C',
    visual: {
      kind: 'shape_options',
      options: [
        { libraryKey: 'square' },
        { libraryKey: 'rhombus' },
        { libraryKey: 'hexagon' },
        { libraryKey: 'pentagon' },
      ],
    },
  })
  assert.strictEqual(shapeOpts.overrides.options.length, 4)
  assert.ok(shapeOpts.overrides.options.every((o) => o === ''))
  assert.strictEqual(shapeOpts.overrides.optionMedia[2].diagram.libraryKey, 'hexagon')
  assert.ok(shapeOpts.overrides.optionMedia[0].alt.length > 0, 'option alt seeded for the alt-text check')
  assert.strictEqual(shapeOpts.overrides.correctAnswer, 2, 'letter answer C → index 2')
  ok('shape_options maps to per-option exact diagrams', true)
}

// ── aiAssessmentToStudioBlocks ────────────────────────────────────────────
{
  const blocks = aiAssessmentToStudioBlocks({
    header: { title: 'G4 Science — End of Term', totalMarks: 5 },
    sections: [
      {
        title: 'SECTION A: Circle the correct answer.',
        instructions: 'Circle the correct answer.',
        questions: [
          { type: 'multiple_choice', prompt: 'Q1?', options: ['x', 'y'], marks: 1, answer: 'y' },
          { type: 'multiple_choice', prompt: 'Q2?', options: ['p', 'q'], marks: 1, answer: 'p' },
          null,
          { type: 'multiple_choice', prompt: '', options: ['a'], marks: 1, answer: 'a' },
        ],
      },
      {
        title: 'SECTION B',
        instructions: 'Answer in the spaces provided.',
        questions: [
          { type: 'structured', prompt: 'Explain photosynthesis.', marks: 3, answer: 'Plants make food…' },
        ],
      },
      { title: 'EMPTY SECTION', questions: [] },
    ],
  })
  assert.strictEqual(blocks.parts.length, 2, 'empty AI section produces no part')
  assert.strictEqual(blocks.questionCount, 3)
  assert.strictEqual(blocks.totalMarks, 5)
  assert.strictEqual(blocks.sections.length, 3)
  ok('sections become parts; junk questions are skipped with warnings', true)

  const first = blocks.sections[0]
  assert.strictEqual(first.kind, 'standalone')
  assert.strictEqual(first.question.partId, blocks.parts[0].id)
  assert.strictEqual(blocks.sections[2].question.partId, blocks.parts[1].id)
  ok('questions carry their AI section’s partId', true)
  assert.ok(blocks.warnings.length >= 1)
  ok('skips are reported as warnings', true)
}

// ── Matching questions ────────────────────────────────────────────────────
{
  const good = mapAiQuestion({
    type: 'matching',
    prompt: 'Match the animals in Column A with their young ones in Column B.',
    matching: { left: ['cow', 'dog', 'hen'], right: ['calf', 'puppy', 'chick', 'kid'], pairs: [0, 1, 2] },
    marks: 3,
    answer: 'cow-calf, dog-puppy, hen-chick',
    markingGuide: '1 mark per correct pair.',
  })
  assert.strictEqual(good.overrides.type, 'matching')
  assert.deepStrictEqual(good.overrides.matchingLeft, ['cow', 'dog', 'hen'])
  assert.deepStrictEqual(good.overrides.matchingRight, ['calf', 'puppy', 'chick', 'kid'])
  assert.deepStrictEqual(good.overrides.matchingAnswer, [0, 1, 2])
  assert.ok(!good.overrides.requiresReview)
  ok('valid matching maps to the studio matching shape', true)

  const broken = mapAiQuestion({
    type: 'matching',
    prompt: 'Match these.',
    matching: null,
    marks: 2,
    answer: 'a-b',
  })
  assert.strictEqual(broken.overrides.type, 'short_answer')
  assert.strictEqual(broken.overrides.requiresReview, true)
  ok('matching without columns degrades to a flagged short answer', true)
}

// ── Comprehension passages become passage blocks ─────────────────────────
{
  const blocks = aiAssessmentToStudioBlocks({
    sections: [
      {
        title: 'SECTION B: COMPREHENSION',
        instructions: 'Read the story and answer the questions.',
        passage: {
          title: 'Warthog and Lion',
          text: 'A warthog went into a cave to keep warm. Soon a hungry lion came in…',
        },
        questions: [
          { type: 'short_answer', prompt: 'Why did Warthog hold his tusks against the roof?', marks: 2, answer: 'To pretend the cave was falling.' },
          { type: 'multiple_choice', prompt: 'Where did Warthog go?', options: ['a cave', 'a river', 'a tree'], marks: 1, answer: 'a cave' },
        ],
      },
    ],
  })
  assert.strictEqual(blocks.sections.length, 1)
  const sec = blocks.sections[0]
  assert.strictEqual(sec.kind, 'passage')
  assert.strictEqual(sec.passage.passageKind, 'comprehension')
  assert.strictEqual(sec.passage.title, 'Warthog and Lion')
  assert.strictEqual(sec.passage.questions.length, 2)
  assert.strictEqual(sec.passage.questions[1].correctAnswer, 0)
  // The comprehension section is a lettered Part now — so it prints UNDER its
  // own "Section A" heading instead of floating above the first section as an
  // unlabelled story. The Part carries the section heading + instruction; the
  // passage block carries the story title + text.
  assert.strictEqual(blocks.parts.length, 1, 'comprehension section becomes a Part')
  assert.strictEqual(blocks.parts[0].title, 'SECTION B: COMPREHENSION', 'Part keeps the AI section heading')
  assert.strictEqual(sec.partId, blocks.parts[0].id, 'passage section is attached to its Part')
  assert.strictEqual(sec.passage.questions[0].partId, blocks.parts[0].id, 'passage sub-questions inherit the Part')
  assert.strictEqual(blocks.questionCount, 2)
  assert.strictEqual(blocks.totalMarks, 3)
  ok('AI comprehension sections become a lettered Part with the passage attached', true)
}

// ── A comprehension-first paper does not float the story above Section A ───
{
  // Mirrors the reported bug: the generator put the comprehension FIRST and a
  // multiple-choice section SECOND. The passage must land in Part A (so it
  // prints under "Section A"), and the MCQ section in Part B — not the other
  // way round with the story floating, unlabelled, at the very top.
  const blocks = aiAssessmentToStudioBlocks({
    sections: [
      {
        title: 'SECTION A: COMPREHENSION',
        instructions: 'Read the story carefully and answer the questions which follow.',
        passage: { title: 'Chanda’s Garden', text: 'Chanda lives in a village near Kabwe. She grows vegetables…' },
        questions: [
          { type: 'short_answer', prompt: 'Where does Chanda live?', marks: 1, answer: 'In a village near Kabwe.' },
          { type: 'short_answer', prompt: 'Name TWO plants Chanda grows.', marks: 2, answer: 'Any two vegetables.' },
        ],
      },
      {
        title: 'SECTION B: MULTIPLE CHOICE',
        instructions: 'Circle the correct answer for each question.',
        questions: [
          { type: 'multiple_choice', prompt: 'Which group has only fruits?', options: ['Mango, orange', 'Mango, onion'], marks: 1, answer: 'Mango, orange' },
        ],
      },
    ],
  })
  assert.strictEqual(blocks.parts.length, 2, 'two sections → two lettered Parts')
  // Part A is the comprehension; its passage section points at Part A.
  const passageSec = blocks.sections.find((s) => s.kind === 'passage')
  assert.ok(passageSec, 'a passage section exists')
  assert.strictEqual(passageSec.partId, blocks.parts[0].id, 'comprehension is Part A, not floating')
  // Part B holds the multiple-choice question.
  const mcqSec = blocks.sections.find((s) => s.kind === 'standalone')
  assert.strictEqual(mcqSec.question.partId, blocks.parts[1].id, 'MCQ section is Part B')
  ok('a comprehension-first paper keeps the story inside Section A', true)
}

// ── Short-answer sub-parts: explicit `parts` map to subParts ──────────────
{
  const { overrides } = mapAiQuestion({
    type: 'short_answer',
    prompt: 'Fill in the blanks to complete the sentences below.',
    marks: 1, // wrong on purpose — must be recomputed from the parts
    parts: [
      { text: 'Foods such as meat belong to the group called ____', answer: 'protein', marks: 1 },
      { text: 'Fats and oils give our bodies ____', answer: 'energy', marks: 1 },
      { text: 'Too little food leads to ____', answer: 'malnutrition', marks: 1 },
    ],
  })
  assert.strictEqual(overrides.type, 'short_answer')
  assert.ok(Array.isArray(overrides.subParts) && overrides.subParts.length === 3, 'three sub-parts mapped')
  assert.strictEqual(overrides.subParts[0].answer, 'protein', 'part answer carried')
  assert.strictEqual(overrides.marks, 3, 'question marks auto-sum from the parts')
  assert.strictEqual(overrides.correctAnswer, '', 'stem carries no single answer when parts exist')
  ok('explicit AI parts map to studio subParts with summed marks', true)
}

// ── Short-answer sub-parts: a crammed "(a)(b)(c)" prompt auto-splits ───────
{
  const { overrides } = mapAiQuestion({
    type: 'short_answer',
    prompt: 'Complete the sentences below. (a) Water boils at ____ degrees. (1) (b) Ice melts at ____ degrees. (1)',
    marks: 2,
  })
  assert.ok(Array.isArray(overrides.subParts) && overrides.subParts.length === 2, 'crammed prompt auto-splits into 2 parts')
  assert.strictEqual(overrides.subParts[0].answerFormat, 'inline', 'auto-split parts default to inline blanks')
  assert.strictEqual(overrides.marks, 2, 'auto-split marks sum from the (1)(1) hints')
  ok('a crammed (a)(b)(c) short-answer prompt auto-splits into subParts', true)
}

// ── A plain single short-answer is NOT turned into sub-parts ───────────────
{
  const { overrides } = mapAiQuestion({
    type: 'short_answer',
    prompt: 'Name the capital city of Zambia.',
    answer: 'Lusaka',
    marks: 1,
  })
  assert.ok(!overrides.subParts, 'plain short-answer has no subParts')
  assert.strictEqual(overrides.correctAnswer, 'Lusaka', 'plain short-answer keeps its single answer')
  ok('a plain single short-answer question is left untouched', true)
}

// ── Garbage input never throws ────────────────────────────────────────────
{
  for (const junk of [null, undefined, {}, { sections: 'nope' }, []]) {
    const blocks = aiAssessmentToStudioBlocks(junk)
    assert.strictEqual(blocks.questionCount, 0)
  }
  ok('malformed input degrades to zero blocks', true)
}

// ── aiPaperToStudioDoc: an AI ASSESSMENT generation becomes a printable paper ─
// Regression for the "library not auto saving" bug: a generateAssessment doc
// (tool 'assessment') landed in the library but the detail view had no renderer,
// so it opened BLANK. aiPaperToStudioDoc must turn the saved `output` into a
// non-empty { doc, questions } the paper layout can render.
{
  const out = {
    header: {
      title: 'Grade 4 Mathematics — End of Term 2 Test',
      grade: 'G4', subject: 'Mathematics', term: 2,
      durationMinutes: 60, totalMarks: 4,
      instructions: 'Answer ALL questions.',
    },
    sections: [
      {
        title: 'SECTION A: Multiple choice',
        instructions: 'Circle the correct answer.',
        questions: [
          { type: 'multiple_choice', prompt: 'What is 2 + 2?', options: ['3', '4', '5'], marks: 1, answer: '4' },
          { type: 'multiple_choice', prompt: 'What is 5 - 1?', options: ['3', '4', '5'], marks: 1, answer: '4' },
        ],
      },
      {
        title: 'SECTION B: Short answer',
        questions: [
          { type: 'structured', prompt: 'Explain how to add two fractions.', marks: 2, answer: 'Find a common denominator…' },
        ],
      },
    ],
  }
  const { doc, questions, questionCount } = aiPaperToStudioDoc(out, 'assessment')
  assert.strictEqual(questionCount, 3, 'all questions survive the conversion')
  assert.strictEqual(questions.length, 3)
  assert.strictEqual(doc.subject, 'Mathematics', 'header subject carried onto the paper doc')
  assert.strictEqual(doc.grade, 'G4')
  assert.strictEqual(doc.coverInstructions, 'Answer ALL questions.')
  assert.strictEqual(doc.parts.length, 2, 'two AI sections become two paper parts')
  ok('aiPaperToStudioDoc turns an AI assessment into a non-empty paper doc', true)
}

// ── examPaperToAssessmentShape: flat exam_paper normalises to sections ────────
{
  const flat = {
    header: { title: 'G7 Science Mock', grade: 'G7', subject: 'Science', instructions: 'Choose ONE best answer.' },
    questions: [
      { number: 1, question: 'Which organ pumps blood?', options: ['Heart', 'Lung', 'Liver', 'Kidney'], correctAnswer: 'Heart', explanation: 'The heart is a pump.' },
      { number: 2, question: 'Water freezes at?', options: ['0°C', '50°C', '100°C', '-10°C'], correctAnswer: '0°C', explanation: '' },
    ],
  }
  const shaped = examPaperToAssessmentShape(flat)
  assert.strictEqual(shaped.sections.length, 1, 'flat exam paper → one section')
  assert.strictEqual(shaped.sections[0].questions.length, 2)
  assert.strictEqual(shaped.sections[0].questions[0].prompt, 'Which organ pumps blood?', 'question text mapped to prompt')
  assert.strictEqual(shaped.sections[0].questions[0].answer, 'Heart', 'correctAnswer mapped to answer')

  const { questionCount, questions } = aiPaperToStudioDoc(flat, 'exam_paper')
  assert.strictEqual(questionCount, 2, 'exam paper converts to a non-empty paper')
  assert.strictEqual(questions[0].type, 'mcq', 'multiple_choice maps to the studio mcq type')
  ok('a flat exam_paper generation also renders as a non-empty paper', true)

  // An already-sectioned payload passed through examPaperToAssessmentShape is
  // returned unchanged (defensive — both generators share this path).
  const sectioned = { header: {}, sections: [{ questions: [] }] }
  assert.strictEqual(examPaperToAssessmentShape(sectioned), sectioned, 'sectioned payload passes through')
  ok('examPaperToAssessmentShape leaves an assessment-shaped payload alone', true)
}

// ── A failed/empty generation degrades to an empty (not crashing) paper ──────
{
  for (const junk of [null, undefined, {}, { header: {} }, { sections: [] }]) {
    const { questionCount, questions, doc } = aiPaperToStudioDoc(junk, 'assessment')
    assert.strictEqual(questionCount, 0, 'no questions from empty output')
    assert.ok(Array.isArray(questions) && Array.isArray(doc.parts), 'shape stays consistent')
  }
  ok('aiPaperToStudioDoc never throws on an empty/failed generation', true)
}

// ── fill_blanks mapping (v1.6) ─────────────────────────────────────────────
{
  // Valid fill_blanks from the assessmentSchema output (already-normalized
  // {text, answers:[]} shape from assessmentSchema v1.6).
  const { overrides, warnings } = mapAiQuestion({
    type: 'fill_blanks',
    prompt: 'Fill in the blanks using the word bank.',
    statements: [
      { text: 'The heart pumps ____.', answers: ['blood'] },
      { text: 'We breathe with our ____.', answers: ['lungs'] },
      { text: 'We think with our ____.', answers: ['brain'] },
    ],
    wordBank: ['blood', 'lungs', 'brain', 'bones'],
    marks: 3,
    answer: 'blood; lungs; brain',
    markingGuide: '1 mark each blank.',
  })
  assert.strictEqual(overrides.type, 'fill_blanks', 'fill_blanks type is preserved')
  assert.ok(Array.isArray(overrides.statements) && overrides.statements.length === 3,
    'three statements carried through')
  assert.deepStrictEqual(overrides.statements[0].answers, ['blood'], 'answers array preserved')
  assert.ok(Array.isArray(overrides.wordBank) && overrides.wordBank.includes('bones'),
    'wordBank is carried through')
  assert.strictEqual(overrides.correctAnswer, 'blood; lungs; brain', 'prose answer key preserved')
  assert.ok(!overrides.requiresReview, 'valid fill_blanks needs no review')
  assert.strictEqual(warnings.length, 0, 'no warnings for a clean fill_blanks')
  ok('valid fill_blanks maps to fill_blanks editor type with statements + wordBank', true)

  // Singular `answer` form on statements (raw AI output before schema normalization).
  const { overrides: raw } = mapAiQuestion({
    type: 'fill_blanks',
    prompt: 'Fill in.',
    statements: [
      { text: 'Zambia gained independence in ____.', answer: '1964' },
    ],
    wordBank: [],
    marks: 1,
    answer: '1964',
  })
  assert.strictEqual(raw.type, 'fill_blanks')
  assert.deepStrictEqual(raw.statements[0].answers, ['1964'],
    'singular answer is mapped to answers[]')
  ok('fill_blanks handles singular `answer` on statement (pre-schema-normalization)', true)

  // Malformed fill_blanks (no blanks) degrades to short_answer, sets review flag.
  const { overrides: bad } = mapAiQuestion({
    type: 'fill_blanks',
    prompt: 'Complete.',
    statements: [
      { text: 'Plants make food through photosynthesis.', answers: [] },
    ],
    marks: 2,
    answer: 'photosynthesis',
  })
  assert.strictEqual(bad.type, 'short_answer', 'fill_blanks without blanks degrades to short_answer')
  assert.strictEqual(bad.correctAnswer, 'photosynthesis', 'prose answer preserved after degrade')
  assert.strictEqual(bad.requiresReview, true, 'degraded question is flagged for review')
  ok('fill_blanks with no valid blanks degrades to a flagged short_answer', true)

  // Empty statements array → short_answer degrade.
  const { overrides: empty } = mapAiQuestion({
    type: 'fill_blanks',
    prompt: 'Fill in.',
    statements: [],
    marks: 1,
    answer: 'water',
  })
  assert.strictEqual(empty.type, 'short_answer', 'fill_blanks with empty statements degrades')
  ok('fill_blanks with empty statements degrades to short_answer', true)

  // fill_blanks question inside a full assessment converts end-to-end.
  const blocks = aiAssessmentToStudioBlocks({
    header: { title: 'G4 English — Topic Test', totalMarks: 5 },
    sections: [{
      title: 'Fill in the Blanks',
      instructions: 'Use the word bank to fill in the blanks.',
      questions: [{
        type: 'fill_blanks',
        prompt: 'Fill in the blanks.',
        statements: [
          { text: 'The sun rises in the ____.', answers: ['east'] },
          { text: 'We sleep at ____.', answers: ['night'] },
        ],
        wordBank: ['east', 'night', 'west'],
        marks: 2,
        answer: 'east; night',
      }],
    }],
  })
  assert.strictEqual(blocks.questionCount, 1)
  const sec = blocks.sections[0]
  assert.strictEqual(sec.kind, 'standalone')
  assert.strictEqual(sec.question.type, 'fill_blanks')
  assert.ok(Array.isArray(sec.question.statements))
  ok('fill_blanks in a full assessment converts to a standalone fill_blanks block', true)
}

// ── Early years: activity figures and oral items (2026-12) ──────────────
{
  const { overrides } = mapAiQuestion({
    type: 'structured', prompt: 'Trace the letters.', marks: 2, answer: '',
    visual: { kind: 'shape', libraryKey: 'early_trace_text', params: { text: 'a b c' } },
  })
  ok('an early-years figure becomes the question\'s own figure', overrides.imageDiagram?.libraryKey === 'early_trace_text' && overrides.imageDiagram.params.text === 'a b c')
  ok('…on the studio\'s figure question type', overrides.type === 'diagram')
  ok('…printed full width with no ruled lines (the figure is the work area)', overrides.answerFormat === 'none' && overrides.imageWidth === 'full')

  const mcq = mapAiQuestion({
    type: 'multiple_choice', prompt: 'Which is the small ball?', marks: 1, answer: 'B', options: ['big', 'small'],
    visual: { kind: 'shape', libraryKey: 'early_picture_row', params: { pictures: 'ball:big, ball:small' } },
  }).overrides
  ok('a circling MCQ keeps its type', mcq.type === 'mcq')

  const maths = mapAiQuestion({
    type: 'short_answer', prompt: 'Find the area.', marks: 2, answer: '48 cm²',
    visual: { kind: 'shape', libraryKey: 'rectangle', params: { l: '8 cm', w: '6 cm' } },
  }).overrides
  ok('an ordinary maths figure is untouched', maths.type === 'short_answer' && maths.answerFormat === undefined && maths.imageWidth === undefined)

  const oral = mapAiQuestion({
    type: 'short_answer', prompt: 'Count aloud to 20.', marks: 2, answer: 'Counts 1–20 in order',
    oral: true, teacherScript: 'Point to each number and count aloud from 1 to 20.',
  }).overrides
  ok('an oral item stays oral and keeps the teacher\'s words', oral.oral === true && oral.teacherScript === 'Point to each number and count aloud from 1 to 20.')
  ok('an item from any other level carries neither', !('oral' in maths) && !('teacherScript' in maths))
}

// ── A split "study the diagram" question keeps its answers and its picture ──
{
  const paper = (q) => aiAssessmentToStudioBlocks({ sections: [{ title: 'A', questions: [{
    type: 'short_answer', marks: 2,
    prompt: 'Study the diagram below and answer the questions that follow. (a) Name the organ marked X. (1) (b) State its function. (1)',
    ...q,
  }] }] })
  const brief = { visual: { kind: 'stem_figure', prompt: 'Human lungs with one lung marked X' } }

  const crammed = paper({ answer: '(a) Lungs (b) Gas exchange', markingGuide: 'One mark each.', topic: 'Breathing', ...brief })
  const { passage } = crammed.sections[0]
  assert.deepStrictEqual(passage.questions.map((q) => q.correctAnswer), ['Lungs', 'Gas exchange'])
  ok('each part gets its own model answer', true)
  ok('the marking guide and the topic are kept', /One mark each/.test(passage.questions[0].explanation) && passage.questions.every((q) => q.topic === 'Breathing'))
  ok('the picture to draw is kept and asked for', passage.imageAlt === 'Human lungs with one lung marked X' &&
    /Diagram needed: Human lungs/.test(passage.questions[0].reviewNotes.join()) && crammed.warnings.some((w) => /Diagram needed/.test(w)))

  const listed = paper({ parts: [{ text: 'x', answer: 'Lungs' }, { text: 'y', answer: 'Gas exchange' }] })
  assert.deepStrictEqual(listed.sections[0].passage.questions.map((q) => q.correctAnswer), ['Lungs', 'Gas exchange'])
  ok('answers given as parts are used too', true)

  const whole = paper({ answer: 'Lungs, for gas exchange' })
  ok('an answer that cannot be split is kept for the teacher, with a warning',
    /Lungs, for gas exchange/.test(whole.sections[0].passage.questions[0].explanation) && whole.warnings.some((w) => /one answer for all the parts/.test(w)))
  ok('no answer at all is said out loud', paper({}).warnings.some((w) => /did not give model answers/.test(w)))
}

// ── Numbers and letters only where the question uses them ─────────────────
// All from one real Grade 7 paper: numbers 1 to 4 pointed at nothing on a
// flower, and a digestive system had A to G from the artist and 1 to 7 on top.
{
  const pick = (prompt, options, visual) => mapAiQuestion({
    type: 'multiple_choice', marks: 1, prompt, options, answer: options[0],
    visual: { kind: 'labelled_figure', mode: 'identify', ...visual },
  }).overrides
  const flower = pick('Study the diagram of a flower below. Which part produces pollen grains?',
    ['Anther', 'Stigma', 'Ovary', 'Petal'], { prompt: 'a flower cut in half', labels: ['Petal', 'Stigma', 'Anther', 'Ovary'] })
  assert.deepStrictEqual([flower.diagramLabels, flower.diagramMode, flower.diagramBrief], [undefined, undefined, 'a flower cut in half'])
  const gut = pick('Study the diagram of the digestive system below. Which organ produces bile that helps to digest fats?',
    ['Liver', 'Stomach', 'Pancreas', 'Small intestine'], {
      prompt: 'the human digestive system with its parts labelled A to G: mouth (A), oesophagus (B), liver (D)',
      labels: ['Mouth', 'Oesophagus', 'Stomach', 'Liver', 'Pancreas', 'Small intestine', 'Large intestine'] })
  assert.strictEqual(gut.diagramLabels, undefined)
  assert.strictEqual(gut.diagramBrief, 'No letters, numbers or label lines. the human digestive system: mouth, oesophagus, liver')
  ok('a picture whose question names no number or letter has none', true)

  const which = pick('Which number shows the liver?', ['4', '3', '5', '6'], { prompt: 'the digestive system', labels: ['Mouth', 'Stomach', 'Liver'] })
  const part = pick('Study the diagram. What is the work of part 3?', ['To digest', 'To breathe', 'To see', 'To hear'], { prompt: 'the digestive system', labels: ['Mouth', 'Stomach', 'Liver'] })
  assert.deepStrictEqual([which, part].map((q) => [q.diagramMode, q.diagramLabels.length]), [['identify', 3], ['identify', 3]])
  const sides = mapAiQuestion({ type: 'short_answer', marks: 2, prompt: 'Find the area.', answer: '48 cm²',
    visual: { kind: 'labelled_figure', mode: 'labeled', prompt: 'a parallelogram', labels: ['12 cm', '4 cm'] } }).overrides
  assert.deepStrictEqual(sides.diagramLabels.map((l) => l.text), ['12 cm', '4 cm'])
  ok('numbers a question asks about, and measurements, stay', true)

  const xy = mapAiQuestion({ type: 'short_answer', marks: 2, prompt: 'What are X and Y?', answer: 'See the key.',
    visual: { kind: 'labelled_figure', mode: 'identify', prompt: 'the digestive system', labels: ['X', 'Y'] } }).overrides
  assert.deepStrictEqual([xy.diagramMode, xy.diagramLabels.map((l) => l.text)], ['labeled', ['X', 'Y']])
  assert.match(xy.reviewNotes.join(), /Move X, Y to the right parts/)
  ok('a question about X and Y has X and Y on its picture, not 1 and 2', true)

  const triangle = mapAiQuestion({ type: 'short_answer', marks: 2, prompt: 'Find the size of angle ABC.', answer: '40°',
    visual: { kind: 'stem_figure', prompt: 'a triangle with its corners labelled A, B and C' } }).overrides
  assert.strictEqual(triangle.diagramBrief, 'a triangle with its corners labelled A, B and C')
  ok('letters the question speaks of are still drawn', true)

  const twice = pick('Study the diagram of a flower below. The part labelled X produces pollen grains. What is the function of this part?\n\nStudy the diagram below.',
    ['To make male cells', 'To attract', 'To hold', 'To feed'], { prompt: 'a flower, a line labelled X to the anther', labels: ['X'] })
  assert.strictEqual(twice.text, 'Study the diagram of a flower below. The part labelled X produces pollen grains. What is the function of this part?')
  assert.strictEqual(pick('Study the diagram below. What is it?', ['A lung', 'A leg', 'An ear', 'An eye'], { prompt: 'lungs' }).text, 'Study the diagram below. What is it?')
  ok('"Study the diagram" is said once', true)
}

// ── Letters on a picture, one lone part, notes that only name the key ──────
{
  const ask = (prompt, visual, answer = 'P — Cell wall; Q — Nucleus; R — Chloroplast.') =>
    mapAiQuestion({ type: 'short_answer', marks: 3, prompt, answer, visual: { kind: 'labelled_figure', mode: 'identify', labels: ['P', 'Q', 'R'], ...visual } }).overrides
  const told = ask('The diagram below shows a plant cell. (a) Name the structures labelled P, Q and R. [3]', { prompt: 'a plant cell, a line labelled P to the cell wall, Q to the nucleus, R to a chloroplast' })
  assert.strictEqual(told.text, 'The diagram below shows a plant cell. Name the structures labelled P, Q and R.')
  assert.deepStrictEqual([told.diagramLabels, told.answerFormat, told.blankLabels], [undefined, 'labelled_blanks', ['P', 'Q', 'R']])
  const plain = ask('Name the structures labelled P, Q and R.', { prompt: 'a plant cell.' })
  assert.match(plain.diagramBrief, /P = cell wall; Q = nucleus; R = chloroplast/)
  assert.strictEqual(plain.diagramLabels, undefined)
  const numbered = ask('Name the parts numbered 1 to 3.', { prompt: 'a water filter', labels: ['cloth', 'sand', 'stones'] })
  assert.strictEqual(numbered.diagramLabels.length, 3)
  ok('letters drawn in a picture get no second set of numbers', true)
  // The live Form 2 cell: three questions asked about P, Q, R and S, and the
  // picture above them was drawn with no letters at all.
  const shared = (visual, answer) => aiAssessmentToStudioBlocks({ sections: [{ title: 'C', questions: [{
    type: 'structured', marks: 6, answer, visual: { kind: 'stem_figure', ...visual },
    prompt: 'Study the diagram of an animal cell below. The parts of the cell are labelled P, Q, R and S. (a) Identify the parts labelled P, Q, R and S. [4] (b) State ONE function of the part labelled R. [2]',
  }] }] }).sections[0].passage
  const long = 'A large oval animal cell in clean line art. '.repeat(20).trim()
  const cell = shared({ prompt: long }, '(a) P — cell membrane; Q — nucleus; R — mitochondria; S — cytoplasm. (b) They release energy.')
  assert.match(cell.imageAlt, /^Letters at the end of thin lines: P = cell membrane; Q = nucleus; R = mitochondria; S = cytoplasm\. A large oval/)
  assert.deepStrictEqual(cell.questions[0].blankLabels, ['P', 'Q', 'R', 'S'])
  const unknown = shared({ prompt: 'An animal cell.' }, '(a) See the key. (b) They release energy.')
  assert.strictEqual(unknown.imageAlt, 'An animal cell.')
  assert.match(unknown.questions[0].reviewNotes.join(), /name P, Q, R, S, and the picture may not show them/)
  ok('a picture several questions share is drawn with the letters they name', true)
  const lone = mapAiQuestion({ type: 'short_answer', marks: 2, prompt: 'Look at the jar.', parts: [{ text: 'What is in it?', marks: 2, answer: 'Water' }] }).overrides
  assert.deepStrictEqual([lone.text, lone.correctAnswer, lone.marks], ['Look at the jar. What is in it?', 'Water', 2])
  const { overrides } = mapAiQuestion({ type: 'multiple_choice', marks: 1, prompt: 'Which?', options: ['a1', 'b1', 'c1', 'd1'], answer: 'c1', markingGuide: 'Award 1 mark for C only. 2 ÷ 400 = 0.005.' })
  assert.strictEqual(overrides.explanation, '2 ÷ 400 = 0.005.')
  ok('a lone part is the question itself, and a note never names a letter', true)
}

// ── "(b) Identify: (i) … (ii) …" is one question, with its own parts ────────
{
  const { sections, totalMarks } = aiAssessmentToStudioBlocks({ sections: [{ title: 'A', questions: [{
    type: 'short_answer', marks: 5,
    prompt: 'Chanda tests a plant under coloured lamps. Read this and answer the questions that follow.\n(a) Write a hypothesis. [1]\n(b) Identify:\n(i) the independent variable; [1]\n(ii) TWO controlled variables. [2]\n(c) Suggest ONE improvement. [1]',
    answer: 'Red light works best. (b)(i) Colour of light. (b)(ii) Distance; temperature. (c) Repeat it.',
  }] }] })
  const { passage } = sections[0]
  assert.strictEqual(totalMarks, 5)
  assert.deepStrictEqual(passage.questions.map((q) => q.text), ['Write a hypothesis.', 'Identify:', 'Suggest ONE improvement.'])
  assert.deepStrictEqual(passage.questions[1].subParts.map((p) => [p.text, p.answer, p.marks]),
    [['the independent variable;', 'Colour of light.', 1], ['TWO controlled variables.', 'Distance; temperature.', 2]])
  assert.deepStrictEqual([passage.questions[0].correctAnswer, passage.questions[2].correctAnswer], ['Red light works best.', 'Repeat it.'])
  ok('nested parts stay in their question, with their answers and the right total', true)
  ok('the story above the questions is text, not a heading in capitals', passage.title === '' && JSON.stringify(passage.passageText).includes('Chanda tests'))
}
{
  const { overrides } = mapAiQuestion({ type: 'short_answer', marks: 3, prompt: 'A student makes a slide. (a) Why use a stain? [1] (b) Give two steps. [2]', answer: '(a) To see it. (b) Lower the coverslip; blot it.' })
  assert.deepStrictEqual(overrides.subParts.map((p) => p.answer), ['To see it.', 'Lower the coverslip; blot it.'])
  ok('an ordinary (a)(b) question keeps each answer', true)
  const whole = mapAiQuestion({ type: 'short_answer', prompt: 'X. (a) Why? (b) How?', answer: 'Because of light.' }).overrides
  ok('an answer that cannot be shared out is kept, not dropped', /Because of light/.test(whole.explanation) && whole.requiresReview)
}

console.log(`aiPaperToSections: ${passed} checks passed`)
