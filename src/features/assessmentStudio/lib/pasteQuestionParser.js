/**
 * Parses plain-text question lists pasted into the Assessment Studio.
 *
 * Accepted formats (mixed in one paste is fine):
 *
 *   MCQ
 *   ───
 *   1. What is the capital of Zambia? [2]
 *   A) Lusaka
 *   B) Ndola
 *   C) Kitwe
 *   D) Livingstone
 *   Answer: A
 *
 *   Short-answer / essay (no A–D options)
 *   ──────────────────────────────────────
 *   2. Explain the water cycle in your own words. (5 marks)
 *   Answer: Water evaporates from ...  ← optional model answer
 *
 *   True / False
 *   ─────────────
 *   3. The sun sets in the west. (1)
 *   Answer: True
 *
 * Rules:
 *  - Questions start with   <number>.  or  <number>)  (1. / 1) / Q1. / Q1)
 *  - MCQ options start with  A)  A.  (A)  a)  a.  (a)   — A to H; past D a letter
 *    counts only when it is the next one, so "E. coli …" stays in the question
 *  - Marks: [N]  (N)  (N marks)  (N mark)  at end of question line — optional.
 *    N is 1 to 100, so a year like (1964) is left in the question
 *  - Answer line: "Answer:" / "Ans:" / "Correct answer:" (case-insensitive) — optional.
 *    A letter (B, (b), B. Copper) or the option's own words. An answer that
 *    names no option marks the question for review instead of guessing silently
 *  - Blank lines between questions are ignored
 *  - Lines that don't fit any pattern are appended to the current question text
 */

const QUESTION_START = /^(?:Q\s*)?(\d+)[.)]\s+(.+)/i
const OPTION_LINE = /^[\s]*(?:\(([A-Ha-h])\)|([A-Ha-h])[.)]\s)(.+)/
const ANSWER_LINE = /^(?:correct\s+)?ans(?:wer)?[:\s]+(.+)/i
const MARKS_SUFFIX = /[[(](\d+)\s*(?:marks?)?\s*[\])][\s.]*$/i
const TRUE_FALSE_ANSWER = /^(true|false)$/i
const MAX_MARKS = 100
const LETTERS = 'ABCDEFGH'
// "B", "(b)", "B.", "Option B", "B) Copper", "B - Copper"
const LETTER_ANSWER = /^(?:option\s+)?\(?([a-h])\)?([.):]?)(?:\s+(.*))?$/i

/**
 * @param {string} raw  Plain text pasted by the teacher
 * @returns {Array<{type,text,options,correctAnswer,marks,explanation,requiresReview?,reviewNotes?}>}
 */
export function parsePastedQuestions(raw) {
  const lines = String(raw || '').split(/\r?\n/)
  const questions = []
  let current = null

  function flush() {
    if (!current) return
    current.text = current.text.trim()
    if (!current.text) { current = null; return }
    questions.push(finalise(current))
    current = null
  }

  for (const raw of lines) {
    const line = raw.trim()
    if (!line) continue

    const qMatch = line.match(QUESTION_START)
    if (qMatch) {
      flush()
      const rawText = qMatch[2].trim()
      const { text, marks } = extractMarks(rawText)
      current = { text, marks, options: [], correctAnswer: null, answerText: '' }
      continue
    }

    if (!current) continue

    const optMatch = line.match(OPTION_LINE)
    const letter = optMatch ? (optMatch[1] || optMatch[2]).toUpperCase() : ''
    if (optMatch && (letter <= 'D' || letter === LETTERS[current.options.length])) {
      const optText = optMatch[3].trim()
      current.options.push({ letter, text: optText })
      continue
    }

    const ansMatch = line.match(ANSWER_LINE)
    if (ansMatch) {
      current.answerText = ansMatch[1].trim()
      continue
    }

    // Continuation of the question text (multi-line question)
    current.text += ' ' + line
  }
  flush()

  return questions
}

function extractMarks(text) {
  const m = text.match(MARKS_SUFFIX)
  const marks = m ? parseInt(m[1], 10) : 0
  if (marks < 1 || marks > MAX_MARKS) return { text, marks: 1 }
  return { text: text.slice(0, m.index).trim(), marks }
}

const comparable = text => String(text)
  .toLowerCase().replace(/\s+/g, ' ').trim()
  .replace(/^\((.*)\)$/, '$1').replace(/[.,;]+$/, '').trim()

/**
 * Which option an "Answer:" line names, or -1. `sure` is false when the line
 * could not be read as exactly one option.
 */
function resolveAnswer(options, answerText) {
  const answer = answerText.trim()
  const byLetter = letter => options.findIndex(o => o.letter === letter.toUpperCase())
  const byText = text => {
    const want = comparable(text)
    return want ? options.findIndex(o => comparable(o.text) === want) : -1
  }

  const m = answer.match(LETTER_ANSWER)
  if (m && !m[3]) {
    const index = byLetter(m[1])
    return { index, sure: index !== -1 }
  }
  const textIndex = byText(answer)
  if (textIndex !== -1) return { index: textIndex, sure: true }
  if (m) {
    const index = byLetter(m[1])
    const rest = byText(m[3].replace(/^[-–—:]\s*/, ''))
    return { index, sure: index !== -1 && (Boolean(m[2]) || rest === index) }
  }
  return { index: -1, sure: false }
}

function finalise(q) {
  // True / False
  if (q.options.length === 0 && TRUE_FALSE_ANSWER.test(q.answerText)) {
    return {
      type: 'true_false',
      text: q.text,
      marks: q.marks,
      options: ['True', 'False'],
      correctAnswer: q.answerText.toLowerCase() === 'true' ? 0 : 1,
      explanation: '',
    }
  }

  // MCQ (2 or more options detected)
  if (q.options.length >= 2) {
    const texts = q.options.map(o => o.text)
    // Pad to 4 options if fewer were given
    while (texts.length < 4) texts.push('')

    const { index, sure } = q.answerText
      ? resolveAnswer(q.options, q.answerText)
      : { index: 0, sure: true }

    return {
      type: 'mcq',
      text: q.text,
      marks: q.marks,
      options: texts,
      correctAnswer: Math.max(0, index),
      explanation: '',
      ...(sure ? null : {
        requiresReview: true,
        reviewNotes: [`Check the correct answer. The pasted answer was “${q.answerText.slice(0, 80)}”.`],
      }),
    }
  }

  // Short answer / essay (no options)
  const isLong = q.marks >= 5 || q.text.length > 120
  return {
    type: isLong ? 'essay' : 'short_answer',
    text: q.text,
    marks: q.marks,
    options: [],
    correctAnswer: q.answerText || '',
    explanation: '',
  }
}
