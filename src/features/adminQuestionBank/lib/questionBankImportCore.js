/**
 * Firebase-free core for the admin "import existing questions" backfill:
 * the deterministic topic → grade index + lookup, built from the client
 * curriculum catalogue. No firebase imports, so it unit-tests under plain
 * `node` (the Firestore I/O lives in questionBankImport.js).
 */

import { TOPICS, SUBTOPICS, TEACHER_SUBJECT_TO_CURRICULUM } from '../../../config/curriculum.js'
import { gradesForFeature, gradeNumberOf } from '../../../config/canonicalEducation.js'

// A filter on the canonical ladder — see FEATURE_GRADE_RESTRICTIONS.
export const VALID_GRADES = new Set(
  gradesForFeature('learner-catalogue').map((g) => gradeNumberOf(g.code)),
)

/** Map any subject spelling to the curriculum-catalogue id (integrated_science → science). */
export function toCurriculumSubject(subject) {
  const u = String(subject || '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '')
  return TEACHER_SUBJECT_TO_CURRICULUM[u] || u
}

/** Canonical (subject, topic) lookup key — collapses case + punctuation on both sides. */
export function topicKey(subject, topic) {
  const sub = toCurriculumSubject(subject).replace(/[^a-z0-9]+/g, '_')
  const top = String(topic || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').replace(/\s+/g, ' ').trim()
  return `${sub}|${top}`
}

/** Normalise a grade to the bank's digit form: 'G4'/'Grade 4'/4 → '4'. */
export function normalizeGrade(value) {
  const m = String(value == null ? '' : value).match(/(\d{1,2})/)
  return m ? m[1] : ''
}

/**
 * Build a topic → grade index from the curriculum catalogue (TOPICS + SUBTOPICS,
 * grades 4–7). Returns Map(topicKey → Set(gradeDigit)).
 */
export function buildGradeIndexFromCurriculum() {
  const index = new Map()
  const add = (subjectId, grade, topic) => {
    if (!topic) return
    const key = topicKey(subjectId, topic)
    if (key.split('|')[1] === '') return
    if (!index.has(key)) index.set(key, new Set())
    index.get(key).add(String(grade))
  }
  for (const [subjectId, byGrade] of Object.entries(TOPICS || {})) {
    for (const [grade, topics] of Object.entries(byGrade || {})) {
      if (!VALID_GRADES.has(String(grade))) continue
      for (const topic of topics || []) add(subjectId, grade, topic)
    }
  }
  for (const [subjectId, byGrade] of Object.entries(SUBTOPICS || {})) {
    for (const [grade, byTopic] of Object.entries(byGrade || {})) {
      if (!VALID_GRADES.has(String(grade))) continue
      for (const subs of Object.values(byTopic || {})) {
        for (const sub of subs || []) add(subjectId, grade, sub)
      }
    }
  }
  return index
}

/**
 * Decide what the import should do with one candidate, given the matching row
 * already in the bank (looked up by fingerprint) and the importing admin's uid:
 *
 *   - 'create'  — nothing banked yet; write it straight into the Master Bank.
 *   - 'skip'    — already master-eligible (or owned by someone else, so not
 *                 ours to promote — never touch a teacher's private question
 *                 that merely shares a fingerprint).
 *   - 'promote' — an earlier import captured it as pending; the admin still
 *                 owns it, so flip it into the Master Bank. A row the checker
 *                 sent to a person, or a person already turned down, is not
 *                 pending: it is skipped, or an import would undo the decision.
 *
 * Pure (no Firestore) so it unit-tests under plain `node`.
 */
export function planBankAction(existing, adminUid) {
  if (!existing) return 'create'
  if (existing.masterEligible === true) return 'skip'
  if (adminUid && existing.ownerId === adminUid) {
    return !existing.reviewStatus || existing.reviewStatus === 'pending_review' ? 'promote' : 'skip'
  }
  return 'skip'
}

/** `items` in groups of `size`, in order. */
export function inGroups(items, size) {
  const groups = []
  for (let i = 0; i < items.length; i += size) groups.push(items.slice(i, i + size))
  return groups
}

/** Of several bank rows holding the same question, the one to compare with. */
export function pickBankRow(rows, adminUid) {
  return rows.find((r) => r.masterEligible === true)
    || rows.find((r) => adminUid && r.ownerId === adminUid)
    || rows[0]
    || null
}

/** Look up a grade by topic: unique syllabus grade, ambiguous, or none. */
export function lookupGradeClient(index, subject, topic) {
  if (!index || !topic) return { grade: null, ambiguous: false }
  const grades = index.get(topicKey(subject, topic))
  if (!grades || grades.size === 0) return { grade: null, ambiguous: false }
  if (grades.size === 1) return { grade: [...grades][0], ambiguous: false }
  return { grade: null, ambiguous: true }
}

/** The placeholder the Past Paper Studio puts in a quiz's `topic`. Not a topic. */
const PLACEHOLDER_TOPICS = new Set(['past paper', 'past-paper', 'past_paper'])

/**
 * The topic to grade a question by: its own, then its quiz's (or bank row's).
 * The question's own comes first because a past-paper quiz covers the whole
 * subject and carries only the placeholder.
 */
export function candidateTopic(question, parent) {
  for (const value of [question?.topic, parent?.topic]) {
    const topic = String(value ?? '').trim()
    if (topic && !PLACEHOLDER_TOPICS.has(topic.toLowerCase())) return topic
  }
  return ''
}

/** The grade callable allows 6 calls a minute, so batches start this far apart. */
export const GRADE_CALL_GAP_MS = 10_500
/** How long to wait, and how many times to try again, when it is still too soon. */
export const GRADE_RETRY_WAIT_MS = 30_000
export const GRADE_MAX_TRIES = 3

/**
 * One paced sender for the AI grader. `grade(items)` resolves to the grades, or
 * to null when the batch could not be graded: the caller counts those instead
 * of reading a refusal as "the grade is fine".
 *
 * `call`, `sleep` and `now` are passed in so this runs under plain node.
 */
export function createGradeSender({ call, sleep, now = Date.now }) {
  let lastStart = null
  return async function grade(items) {
    for (let attempt = 1; attempt <= GRADE_MAX_TRIES; attempt += 1) {
      if (lastStart !== null) {
        const wait = lastStart + GRADE_CALL_GAP_MS - now()
        if (wait > 0) await sleep(wait)
      }
      lastStart = now()
      try {
        const grades = await call(items)
        return Array.isArray(grades) ? grades : null
      } catch (err) {
        const tooSoon = String(err?.code || '').includes('resource-exhausted')
        if (!tooSoon || attempt === GRADE_MAX_TRIES) {
          console.error('classifyQuestionGrades failed', err)
          return null
        }
        await sleep(GRADE_RETRY_WAIT_MS)
      }
    }
    return null
  }
}
