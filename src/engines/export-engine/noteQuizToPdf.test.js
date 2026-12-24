/**
 * The teacher's printable note quiz (noteQuizToPdf.js).
 *
 * Guards the one property the feature exists for: the class copy carries NO
 * answers, and the answer key is a separate document that carries them all.
 * Also pins the answer resolution (index, letter or option text) and the
 * option-letter strip, so a key never prints "A. A. maize" or a blank.
 *
 * Run: node src/engines/export-engine/noteQuizToPdf.test.js
 */
import { buildNoteQuizPrintableHtml, printableQuestion, noteQuizFileName, optionColumns } from './noteQuizToPdf.js'

let failures = 0
function assert(cond, msg) {
  if (cond) console.log(`  ✓ ${msg}`)
  else { failures += 1; console.error(`  ✗ ${msg}`) }
}

const quiz = { title: 'Fractions — Practice Quiz', grade: '7', subject: 'Mathematics' }
const questions = [
  { type: 'mcq', text: '<p>What is 1/2 + 1/4?</p>', options: ['A. three quarters', 'two sixths', 'one eighth', 'two quarters'], correctAnswer: 0, explanation: 'Change both to quarters first.', marks: 1 },
  { type: 'mcq', text: 'Which fraction is bigger?', options: ['one third', 'one half'], correctAnswer: 'B', marks: 1 },
  { type: 'truefalse', text: 'Zambia is in Africa.', options: [], correctAnswer: 'true', marks: 1 },
  { type: 'short_answer', text: 'Name a fruit grown in Zambia.', correctAnswer: 'Mango', marks: 2, imageUrl: '/notes/mango.jpg' },
]
const data = { quiz, questions }

console.log('printableQuestion')
const items = questions.map(printableQuestion)
assert(items[0].options[0] === 'three quarters', 'a letter baked into an option is stripped')
assert(items[0].answerLetter === 'A' && items[0].answer === 'three quarters', 'an index key resolves to its letter and text')
assert(items[1].answerLetter === 'B' && items[1].answer === 'one half', 'a letter key resolves')
assert(items[2].isChoice && items[2].answer === 'True', 'true/false with no stored options gets True/False and resolves')
assert(!items[3].isChoice && items[3].answer === 'Mango', 'a written answer keeps its text')
assert(items[3].images[0] === '/notes/mango.jpg', 'a question picture is carried')

console.log('question paper (class copy)')
const paper = buildNoteQuizPrintableHtml(data)
assert(paper.includes('What is 1/2 + 1/4?'), 'question text is printed as plain text')
assert(paper.includes('Name: '), 'has a name line')
assert(!paper.includes('Change both to quarters'), 'no explanation on the class copy')
assert(!paper.includes('class="answer-text"') && !paper.includes('Mango'), 'no answer on the class copy')
assert(!paper.includes('Answer key'), 'not labelled as an answer key')
assert(paper.includes('/notes/mango.jpg'), 'pictures are printed')
assert(paper.includes('Score: ______ / 5'), 'total marks summed from the questions')

assert(!/CBC/.test(paper), 'no curriculum words: the quiz may be for either curriculum')
assert(paper.includes('opts-2'), 'short choices print side by side')
const schoolPaper = buildNoteQuizPrintableHtml(data, { schoolName: 'Kabulonga <Girls>' })
assert(schoolPaper.includes('Kabulonga &lt;Girls&gt;'), 'the school name is on the paper, escaped')
assert(optionColumns(['12', '14', '16', '18']) === 4, 'very short choices print four across')
assert(optionColumns(['three quarters of it', 'two sixths']) === 2, 'short choices print two across')
assert(optionColumns(['a very long choice that needs the whole width of the page', 'b']) === 1, 'long choices keep a line each')

console.log('answer key (separate document)')
const key = buildNoteQuizPrintableHtml(data, { includeAnswers: true })
assert(key.includes('A. three quarters'), 'choice answers print letter and text')
assert(key.includes('B. one half'), 'second answer printed')
assert(key.includes('Mango'), 'written answer printed')
assert(key.includes('Change both to quarters first.'), 'explanation printed')
assert(!key.includes('Name: '), 'no learner name line on the key')

console.log('escaping and names')
const nasty = buildNoteQuizPrintableHtml({ quiz: { title: '<script>x</script>' }, questions: [{ type: 'mcq', text: 'a < b', options: ['<b>', 'c'], correctAnswer: 0 }] })
assert(!nasty.includes('<script>x'), 'title is escaped')
assert(nasty.includes('a &lt; b'), 'question text is escaped')
assert(noteQuizFileName('Fractions — Practice Quiz') === 'fractions-practice-quiz.pdf', 'file name from title')
assert(noteQuizFileName('Fractions — Practice Quiz', true) === 'fractions-practice-quiz-answer-key.pdf', 'answer key file name')

if (failures) {
  console.error(`\n${failures} failure(s)`)
  process.exit(1)
}
console.log('\nAll note-quiz PDF checks passed.')
