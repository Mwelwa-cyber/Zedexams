/**
 * Results analysis for one Class Register marking record — the summary a
 * teacher hands the head teacher after a test: how many sat, the average,
 * the pass rate, boys against girls, the best learners, the learners who
 * need help, and (when the record has one mark column per question) which
 * question numbers most learners got wrong, so the teacher knows what to
 * re-teach.
 *
 * Pure + dependency-free apart from the grading bands, so
 * scripts/test-results-analysis.mjs runs it under plain node.
 *
 * Conventions (stated here because the page and the Word export both lean
 * on them):
 *   • A learner with NO mark entered in any column did not sit the test.
 *     They are listed as absent and left out of every average and rate,
 *     unlike classRecordMath's stats, which count a blank as zero.
 *   • A blank cell for a learner who sat counts as zero for that question.
 *   • A learner "failed" a question when they scored less than half its
 *     marks (so a 1-mark question is failed only on a zero).
 *   • Pass / fail for the whole test uses PASS_THRESHOLD (50%).
 */

import { CBC_GRADE_BANDS, PASS_THRESHOLD, gradeLabelForPercent } from '../../../config/grading.js'

/** How many learners the "best" and "need help" lists show by default. */
export const TOP_LIST_SIZE = 5

/** The schema's cap on columns (src/shared/schemas/classRecord.js). */
export const MAX_QUESTION_COLUMNS = 100

/** A question is flagged for re-teaching when at least this % of learners failed it. */
export const RETEACH_THRESHOLD = 50

function num(v) {
  const n = Number(v)
  return Number.isFinite(n) ? n : 0
}

function hasMark(v) {
  return v !== undefined && v !== null && v !== '' && Number.isFinite(Number(v))
}

function pct(part, whole) {
  return whole > 0 ? Math.round((part / whole) * 100) : 0
}

function round1(n) {
  return Math.round(n * 10) / 10
}

/** True when a learner's marks map has at least one real mark for these columns. */
export function learnerSat(values, columns) {
  return (columns || []).some((c) => hasMark(values?.[c.key]))
}

/** Failed one question = scored less than half of its marks. */
export function failedQuestion(mark, max) {
  const m = num(max)
  if (m <= 0) return false
  return num(mark) * 2 < m
}

/**
 * "Q3" for a per-question column, else the column's own label. Teachers
 * talk about question NUMBERS, so a bare number label ("3") reads as Q3.
 */
export function questionName(column) {
  const label = String(column?.label || '').trim()
  if (/^\d+[a-z]?$/i.test(label)) return `Q${label}`
  return label
}

/**
 * True when the record's columns look like one column per question (two or
 * more columns). A single "Score" column has nothing to break down.
 */
export function isPerQuestion(columns) {
  return Array.isArray(columns) && columns.length > 1
}

function groupSummary(rows) {
  const sat = rows.length
  const passed = rows.filter((r) => r.passed).length
  const sum = rows.reduce((acc, r) => acc + r.percentage, 0)
  return {
    sat,
    passed,
    failed: sat - passed,
    passRate: pct(passed, sat),
    average: sat ? Math.round(sum / sat) : 0,
  }
}

/**
 * Build the whole analysis.
 *
 *   analyseRecord({ snapshot, columns, marks }) → {
 *     maxTotal, perQuestion,
 *     overall:   { enrolled, sat, absent, passed, failed, passRate, average,
 *                  averageMark, highest, lowest, highestPercent, lowestPercent },
 *     byGender:  { boys, girls, unknown }   (each a groupSummary; unknown may be sat 0)
 *     bands:     [{ label, min, count, percent }]   high → low
 *     learners:  [{ rosterId, learnerNumber, fullName, gender, total, percentage,
 *                   gradeLabel, passed, position, failedQuestions: [names] }]  best first
 *     absentLearners: [{ rosterId, fullName, gender }]
 *     best:      top TOP_LIST_SIZE learners
 *     needHelp:  learners below the pass mark, weakest first (at least the
 *                bottom TOP_LIST_SIZE when everyone passed is NOT forced —
 *                an empty list means nobody failed)
 *     questions: [{ key, name, label, topic, max, averageMark, averagePercent,
 *                   failedCount, zeroCount, failRate, failedLearners: [names] }]
 *                in paper order (empty when the record has one column)
 *     reteach:   questions with failRate ≥ RETEACH_THRESHOLD, worst first
 *     topics:    [{ topic, questions: [names], max, averagePercent, failRate }]
 *                weakest first; only when at least one column has a topic
 *   }
 */
export function analyseRecord({ snapshot, columns, marks }) {
  const cols = Array.isArray(columns) ? columns : []
  const learnersIn = Array.isArray(snapshot) ? snapshot : []
  const allMarks = marks && typeof marks === 'object' ? marks : {}
  const maxTotal = cols.reduce((sum, c) => sum + num(c.max), 0)
  const perQuestion = isPerQuestion(cols)

  const satRows = []
  const absentLearners = []
  for (const s of learnersIn) {
    const values = allMarks[s.rosterId] || {}
    if (!learnerSat(values, cols)) {
      absentLearners.push({ rosterId: s.rosterId, fullName: s.fullName || '', gender: s.gender ?? null })
      continue
    }
    const total = cols.reduce((sum, c) => sum + num(values[c.key]), 0)
    const percentage = pct(total, maxTotal)
    satRows.push({
      rosterId: s.rosterId,
      learnerNumber: s.learnerNumber || '',
      fullName: s.fullName || '',
      gender: s.gender ?? null,
      values,
      total,
      percentage,
      gradeLabel: gradeLabelForPercent(percentage),
      passed: percentage >= PASS_THRESHOLD,
      failedQuestions: perQuestion
        ? cols.filter((c) => failedQuestion(values[c.key], c.max)).map(questionName)
        : [],
    })
  }

  // Best first; ties share a position (dense rank, as on school schedules),
  // and tied learners stay in class-list order.
  const ranked = satRows
    .map((r, i) => ({ r, i }))
    .sort((a, b) => (b.r.total - a.r.total) || (a.i - b.i))
    .map(({ r }) => r)
  let position = 0
  let prevTotal = null
  const learners = ranked.map((r) => {
    if (r.total !== prevTotal) { position += 1; prevTotal = r.total }
    return {
      rosterId: r.rosterId,
      learnerNumber: r.learnerNumber,
      fullName: r.fullName,
      gender: r.gender,
      total: r.total,
      percentage: r.percentage,
      gradeLabel: r.gradeLabel,
      passed: r.passed,
      failedQuestions: r.failedQuestions,
      position,
    }
  })

  const totals = learners.map((r) => r.total)
  const percents = learners.map((r) => r.percentage)
  const sat = learners.length
  const passed = learners.filter((r) => r.passed).length
  const overall = {
    enrolled: learnersIn.length,
    sat,
    absent: absentLearners.length,
    passed,
    failed: sat - passed,
    passRate: pct(passed, sat),
    average: sat ? Math.round(percents.reduce((a, b) => a + b, 0) / sat) : 0,
    averageMark: sat ? round1(totals.reduce((a, b) => a + b, 0) / sat) : 0,
    highest: sat ? Math.max(...totals) : 0,
    lowest: sat ? Math.min(...totals) : 0,
    highestPercent: sat ? Math.max(...percents) : 0,
    lowestPercent: sat ? Math.min(...percents) : 0,
  }

  const byGender = {
    boys: groupSummary(learners.filter((r) => r.gender === 'M')),
    girls: groupSummary(learners.filter((r) => r.gender === 'F')),
    unknown: groupSummary(learners.filter((r) => r.gender !== 'M' && r.gender !== 'F')),
  }

  const bands = CBC_GRADE_BANDS.map((b) => {
    const count = learners.filter((r) => r.gradeLabel === b.label).length
    return { label: b.label, min: b.min, count, percent: pct(count, sat) }
  })

  const best = learners.slice(0, TOP_LIST_SIZE)
  const needHelp = learners
    .filter((r) => !r.passed)
    .slice()
    .sort((a, b) => a.percentage - b.percentage)

  const nameOf = new Map(satRows.map((r) => [r.rosterId, r.fullName]))
  const questions = perQuestion
    ? cols.map((c) => {
      const max = num(c.max)
      let sum = 0
      let failedCount = 0
      let zeroCount = 0
      const failedLearners = []
      for (const r of satRows) {
        const mark = num(r.values[c.key])
        sum += mark
        if (mark === 0) zeroCount += 1
        if (failedQuestion(mark, max)) {
          failedCount += 1
          failedLearners.push(nameOf.get(r.rosterId) || '')
        }
      }
      const averageMark = sat ? round1(sum / sat) : 0
      return {
        key: c.key,
        name: questionName(c),
        label: String(c.label || ''),
        topic: String(c.topic || '').trim(),
        max,
        averageMark,
        averagePercent: sat && max ? Math.round((sum / (sat * max)) * 100) : 0,
        failedCount,
        zeroCount,
        failRate: pct(failedCount, sat),
        failedLearners,
      }
    })
    : []

  const reteach = questions
    .filter((q) => sat > 0 && q.failRate >= RETEACH_THRESHOLD)
    .slice()
    .sort((a, b) => (b.failRate - a.failRate) || (a.averagePercent - b.averagePercent))

  const topicMap = new Map()
  for (const q of questions) {
    if (!q.topic) continue
    const t = topicMap.get(q.topic) || { topic: q.topic, questions: [], max: 0, scored: 0, failed: 0, cells: 0 }
    t.questions.push(q.name)
    t.max += q.max
    t.scored += q.averageMark * sat
    t.failed += q.failedCount
    t.cells += sat
    topicMap.set(q.topic, t)
  }
  const topics = [...topicMap.values()]
    .map((t) => ({
      topic: t.topic,
      questions: t.questions,
      max: t.max,
      averagePercent: sat && t.max ? Math.round((t.scored / (sat * t.max)) * 100) : 0,
      failRate: pct(t.failed, t.cells),
    }))
    .sort((a, b) => a.averagePercent - b.averagePercent)

  return {
    maxTotal,
    perQuestion,
    overall,
    byGender,
    bands,
    learners,
    absentLearners,
    best,
    needHelp,
    questions,
    reteach,
    topics,
  }
}

/**
 * One-column-per-question columns for a paper: Q1 … Qn with each question's
 * marks and topic. `questions` is the Assessment Studio question list
 * ({ marks, topic, order }); a missing/zero mark counts as 1.
 */
export function columnsFromQuestions(questions) {
  const list = (Array.isArray(questions) ? questions : [])
    .map((q, i) => ({ q, i }))
    .sort((a, b) => (num(a.q.order) || a.i + 1) - (num(b.q.order) || b.i + 1))
  return list.map(({ q }, i) => {
    const max = num(q.marks) > 0 ? num(q.marks) : 1
    const topic = String(q.topic || '').trim().slice(0, 80)
    return { label: String(i + 1), max, ...(topic ? { topic } : {}) }
  })
}

/** n columns labelled 1 … n, each out of `marksEach` (for typed-in papers). */
export function numberedColumns(count, marksEach = 1) {
  const n = Math.max(0, Math.min(MAX_QUESTION_COLUMNS, Math.floor(num(count))))
  const max = num(marksEach) > 0 ? num(marksEach) : 1
  return Array.from({ length: n }, (_, i) => ({ label: String(i + 1), max }))
}
