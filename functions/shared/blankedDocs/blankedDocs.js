/**
 * Which quizzes and classes were blanked by one-field saves.
 *
 * Until patchSchema (src/shared/schemas/patchSchema.js), saving one field of a
 * quiz, class or learner also wrote the schema's default into every field that
 * was left out: publishing a quiz set `passages: []` and `questionCount: 0`,
 * archiving a class set `school: null` and `learnerCount: 0`.
 *
 * An empty field alone proves nothing, because many were never filled in. So
 * each rule here needs a contradiction: a quiz that says it has no questions
 * while its questions exist, or a question that belongs to a passage the quiz
 * no longer has. What cannot be proven is reported as "possible", never as
 * blanked.
 *
 * Two callers read through scanKind with the admin SDK they pass in: the admin
 * page (functions/blankedDataCheck.js) and scripts/report-blanked-documents.mjs.
 * Nothing here writes, and a learner's name is never read.
 */

/**
 * Statuses of a learner who has left the class; any other value reads as
 * active. src/utils/learnerStatus.js owns the list, which the server cannot
 * import. test-blanked-docs.mjs keeps the two the same.
 */
const LEFT_CLASS = ['transferred', 'withdrawn', 'graduated', 'deceased', 'inactive']
export const isActiveRow = (row) => !LEFT_CLASS.includes(String(row?.status ?? '').trim().toLowerCase())

/** What the old update schemas wrote. test-blanked-docs.mjs checks these against the schemas. */
export const QUIZ_BLANKS = Object.freeze({
  term: '', description: '', passages: [], parts: [], passageCount: 0,
  totalMarks: 0, questionCount: 0, isPublished: false, status: 'draft',
})
export const CLASS_BLANKS = Object.freeze({
  term: '', school: null, stream: null, classTeacherName: null,
  classTeacherUid: null, curriculum: null, status: 'active', learnerCount: 0,
})
const CLASS_DETAILS = ['school', 'stream', 'classTeacherName', 'classTeacherUid', 'curriculum']
/** Fields of a learner's row worth asking the teacher for again. */
const LEARNER_WORDS = {
  admissionNumber: 'admission number', gender: 'gender', dateOfBirth: 'date of birth',
  parentPhone: "parent's phone", admissionDate: 'admission date', previousSchool: 'previous school',
}
const LEARNER_DETAILS = Object.keys(LEARNER_WORDS)

const isEmptyList = (v) => Array.isArray(v) && v.length === 0
const distinct = (rows, key) => new Set(rows.map((r) => r?.[key]).filter(Boolean)).size
const marksOf = (q) => (Number.isFinite(q?.marks) && q.marks > 0 ? q.marks : 1)

/**
 * A passage with nothing in it. The Quiz Editor writes one in place of a lost
 * passage when a wiped quiz is saved again, which also puts the totals right.
 */
function isBlankPassage(p) {
  const html = String(p?.passageText || '')
  // Each piece after a "<" is a tag up to its ">", then whatever words follow it.
  const hasWords = html.split('&nbsp;').join(' ').split('<')
    .some((piece, i) => (i ? piece.slice(piece.indexOf('>') + 1) : piece).trim())
  if (hasWords || /<(img|table|svg|math)/i.test(html)) return false
  return ![p?.title, p?.instructions, p?.imageUrl, p?.imageAssetId].some((v) => String(v || '').trim()) && !p?.imageDiagram
}
const blankPassages = (quiz) => (Array.isArray(quiz?.passages) ? quiz.passages.filter(isBlankPassage).length : 0)

/** Does this quiz need its questions read? Everything else is certainly not blanked. */
export function quizNeedsQuestions(quiz) {
  return quiz?.questionCount === 0 || isEmptyList(quiz?.passages) || isEmptyList(quiz?.parts) ||
    blankPassages(quiz) > 0
}

/**
 * @returns null when nothing is wrong, else
 *   { level: 'content' | 'resaved' | 'counts' | 'hidden', lostPassages, lostParts, questionCount,
 *     totalMarks, empty, draft }
 *   'content': passages or Parts are gone; only a backup has them.
 *   'resaved': a passage is there but blank, as an edit after the wipe leaves it.
 *   'counts':  the totals are wrong; the questions still give the right ones.
 *   'hidden':  the same, on a quiz learners cannot see.
 */
export function judgeQuiz(quiz, questions) {
  const lostPassages = isEmptyList(quiz.passages) ? distinct(questions, 'passageId') : 0
  const lostParts = isEmptyList(quiz.parts) ? distinct(questions, 'partId') : 0
  const countReset = quiz.questionCount === 0 && questions.length > 0
  const blank = blankPassages(quiz)
  if (!lostPassages && !lostParts && !countReset && !blank) return null
  return {
    level: lostPassages || lostParts ? 'content' : blank ? 'resaved' : quiz.isPublished === true ? 'counts' : 'hidden',
    blankPassages: blank,
    lostPassages,
    lostParts,
    countReset,
    questionCount: questions.length,
    totalMarks: questions.reduce((sum, q) => sum + marksOf(q), 0),
    empty: ['term', 'description'].filter((f) => quiz[f] === ''),
    draft: quiz.isPublished === false && quiz.status === 'draft',
  }
}

/**
 * A learner's row that was reset. Rows are always created with an order of 1
 * or more and a learnerId, and only the bug writes 0 and null over both.
 */
export function isResetLearner(row) {
  return row?.order === 0 && row?.learnerId === null
}

/**
 * @returns null when nothing is wrong, else
 *   { level: 'blanked' | 'learners' | 'possible' | 'counts', ... }
 *   'blanked':  the class details are gone.
 *   'learners': the class is fine but some learners' rows were reset.
 *   'possible': every detail is empty, with nothing to prove it was ever filled.
 *   'counts':   only the learner count is wrong; the class list gives the right one.
 */
export function judgeClass(reg, roster) {
  const active = roster.filter(isActiveRow).length
  const reset = roster.filter(isResetLearner)
  const countReset = reg.learnerCount === 0 && active > 0
  const detailsGone = CLASS_DETAILS.every((f) => reg[f] === null)
  if (!countReset && !reset.length && !detailsGone) return null

  const missing = {}
  for (const f of LEARNER_DETAILS) {
    const n = reset.filter((r) => r[f] === null).length
    if (n) missing[f] = n
  }
  let level = 'counts'
  if (detailsGone && countReset) level = 'blanked'
  else if (reset.length) level = 'learners'
  else if (detailsGone) level = 'possible'
  return {
    level,
    countReset,
    detailsGone,
    learners: roster.length,
    learnerCount: active,
    resetLearners: reset.length,
    missing,
  }
}

/**
 * The totals to write, or null when this document must be left alone.
 *
 * Only 'counts' is fixed. Where something else was lost, a total of 0 is part
 * of the proof. A 'hidden' quiz keeps its 0 because the notes import reads it:
 * 0 marks a quiz the bug turned off, which it makes again, and any other
 * number marks one an admin turned off, which it leaves off
 * (src/features/notes/lib/seedImport.js).
 */
export function totalsPatch(kindName, data, children) {
  const v = KINDS[kindName].judge(data, children)
  if (v?.level !== 'counts') return null
  return kindName === 'quizzes'
    ? { questionCount: v.questionCount, totalMarks: v.totalMarks }
    : { learnerCount: v.learnerCount }
}

const cell = (v) => {
  let s = v == null ? '' : String(v)
  // A title starting with = + - @ would run as a formula in Excel.
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`
  return /[",\n\r]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s
}

export function toCsv(rows) {
  const head = ['type', 'result', 'id', 'name', 'grade', 'owner', 'created', 'lastWritten', 'whatWasLost']
  return `${[head, ...rows.map((r) => head.map((k) => r[k]))].map((r) => r.map(cell).join(',')).join('\n')}\n`
}

const PAGE_SIZE = 300
const LANES = 10

/** Page on `__name__` with no filter, so no index is needed. */
async function* pagesOf(db, collection) {
  let cursor = null
  for (;;) {
    let q = db.collection(collection).orderBy('__name__').limit(PAGE_SIZE)
    if (cursor) q = q.startAfter(cursor)
    const snap = await q.get()
    if (snap.empty) return
    yield snap.docs
    if (snap.docs.length < PAGE_SIZE) return
    cursor = snap.docs.at(-1)
  }
}

const day = (t) => (t ? t.toDate().toISOString().slice(0, 10) : '')
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

function describeQuiz(v) {
  const out = []
  if (v.lostPassages) out.push(`${plural(v.lostPassages, 'passage')} missing`)
  if (v.lostParts) out.push(`${plural(v.lostParts, 'Part')} missing`)
  if (v.blankPassages) out.push(`${plural(v.blankPassages, 'passage')} with nothing in it`)
  if (v.countReset) out.push(`count says 0, has ${plural(v.questionCount, 'question')} worth ${plural(v.totalMarks, 'mark')}`)
  if (v.empty.length) out.push(`${v.empty.join(' and ')} empty (may never have been set)`)
  if (v.draft) out.push('is a draft now')
  return out.join('; ')
}

function describeClass(v) {
  const out = []
  if (v.detailsGone) out.push('school, stream, class teacher and curriculum empty')
  if (v.countReset) out.push(`count says 0, has ${plural(v.learnerCount, 'active learner')}`)
  if (v.resetLearners) {
    const missing = Object.entries(v.missing).map(([f, n]) => `${LEARNER_WORDS[f]} ${n}`).join(', ')
    out.push(`${v.resetLearners} of ${plural(v.learners, 'learner')} reset${missing ? ` (now empty: ${missing})` : ''}`)
  }
  return out.join('; ')
}

export const KINDS = {
  quizzes: {
    child: 'questions',
    fields: ['passageId', 'partId', 'marks'],
    needsChildren: quizNeedsQuestions,
    judge: judgeQuiz,
    describe: describeQuiz,
    row: (d) => ({ type: 'quiz', name: d.title, owner: d.createdBy }),
    levels: {
      content: 'Passages or Parts lost (needs a backup)',
      resaved: 'Possible: a passage is blank, perhaps wiped and then saved again (needs a backup)',
      counts: 'Only the totals are wrong (can be worked out again)',
      hidden: 'Totals wrong on a quiz learners cannot see (nothing to do)',
    },
  },
  classes: {
    child: 'roster',
    fields: ['status', 'order', 'learnerId', 'admissionNumber', 'gender', 'dateOfBirth', 'parentPhone', 'admissionDate', 'previousSchool'],
    collection: 'classRegisters',
    needsChildren: () => true,
    judge: judgeClass,
    describe: describeClass,
    row: (d) => ({ type: 'class', name: d.className, owner: d.teacherUid }),
    levels: {
      blanked: 'Class details lost (needs a backup or the teacher)',
      learners: "Learners' details reset (needs a backup or the teacher)",
      possible: 'Possible: every detail is empty, but nothing proves it was filled in',
      counts: 'Only the learner count is wrong (can be worked out again)',
    },
  },
}

/** Reads one kind and judges every document. Never writes. */
export async function scanKind(db, kindName) {
  const kind = KINDS[kindName]
  const rows = []
  const unread = []
  let checked = 0
  let reads = 0
  for await (const docs of pagesOf(db, kind.collection || kindName)) {
    reads += docs.length
    checked += docs.length
    const queue = docs.filter((d) => kind.needsChildren(d.data()))
    await Promise.all(Array.from({ length: LANES }, async () => {
      while (queue.length) {
        const doc = queue.shift()
        const data = doc.data()
        let children
        try {
          children = await doc.ref.collection(kind.child).select(...kind.fields).get()
        } catch (err) {
          unread.push({ id: doc.id, reason: err?.message || String(err) })
          continue
        }
        reads += Math.max(1, children.size)
        const verdict = kind.judge(data, children.docs.map((c) => c.data()))
        if (!verdict) continue
        rows.push({
          ...kind.row(data),
          result: verdict.level,
          id: doc.id,
          grade: data.grade,
          created: day(doc.createTime),
          lastWritten: day(doc.updateTime),
          whatWasLost: kind.describe(verdict),
        })
      }
    }))
  }
  const order = Object.keys(kind.levels)
  rows.sort((a, b) => order.indexOf(a.result) - order.indexOf(b.result)
    || b.lastWritten.localeCompare(a.lastWritten) || a.id.localeCompare(b.id))
  return { kindName, checked, reads, rows, unread }
}
