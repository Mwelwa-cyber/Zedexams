/**
 * BulkPublishQuizzesButton — "Draft N quizzes": makes and saves a quiz for
 * each topic on the open level. Unlike BulkGenerateButton (which queues agent
 * briefs producing teacher artifacts), this one writes to the quizzes
 * collection itself, always UNPUBLISHED. It never published anything, whatever
 * its file is called, so no word on screen may say that it does.
 *
 * Why this exists: the project owner asked for "agents that produce
 * quizzes I review and approve". The agent pipeline doesn't drive the
 * quiz path (quizzes go through the synchronous generateQuizQuestions
 * callable + Vex verifier), so a separate bulk action is needed to
 * close that gap.
 *
 * Workflow:
 *   1. For each topic (capped at MAX_BATCH to limit cost):
 *      a. generateAIQuizQuestions → returns MCQs grounded on the KB
 *      b. createQuiz → writes a quiz doc with isPublished:false (draft)
 *      c. saveQuestions → batched write of normalized questions
 *   2. Reports per-topic progress and partial failures, and offers a link
 *      to /admin/content, where the admin reviews and publishes.
 *
 * Quizzes are saved as drafts by default. The admin reviews, then
 * publishes via the standard Manage Content flow. No content reaches
 * learners until the human flips isPublished.
 */

import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../../../contexts/AuthContext'
import { useFirestore } from '../../../hooks/useFirestore'
import { generateAIQuizQuestions } from '../../../utils/aiAssistant'
import { normalizeSubject, SUBJECT_LABELS } from '../../../config/curriculum.js'
import { gradesForFeature, gradeNumberOf } from '../../../config/canonicalEducation'
import ModalFrame from './ModalFrame'

const MAX_BATCH = 10
const QUESTIONS_PER_QUIZ = 5

// Learner-facing quizzes collection only accepts grades 4-7 per the
// Firestore rules' _validGrade helper (PSLE focus). Filtering here
// keeps the bulk action consistent with the rule — a topic for G8+
// would fail at addDoc with 'permission-denied' otherwise.
const LEARNER_GRADES = new Set(
  gradesForFeature('learner-catalogue').map((g) => gradeNumberOf(g.code)),
)

function gradeForLearnerCollection(grade) {
  // The CBC KB uses 'G6' / 'G7' / 'ECE'. The learner-facing /quizzes
  // page filters by plain '4'/'5'/'6'/'7'. Strip the leading 'G' so
  // saved quizzes appear in the right grade chip.
  const v = String(grade || '').toUpperCase()
  if (v.startsWith('G')) return v.slice(1)
  return v
}

function subjectForLearnerCollection(subject) {
  // The KB stores subject as a lowercase key ('mathematics', 'expressive_arts',
  // 'integrated_science'); the learner-facing list filters on the canonical
  // display label ('Mathematics', 'Expressive Art', 'Integrated Science').
  // Route the KB key through normalizeSubject — its SUBJECT_SLUG_TO_LABEL map
  // covers the underscore variants and the integrated_science alias, so e.g.
  // 'expressive_arts' resolves to 'Expressive Art' (singular) rather than the
  // naive title-cased 'Expressive Arts' that would never match the filter.
  const key = String(subject || '')
  const normalized = normalizeSubject(key)
  if (SUBJECT_LABELS.includes(normalized)) return normalized
  // Unrecognised key: fall back to the old title-case heuristic so we never
  // write an empty subject.
  return key
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase())
}

export default function BulkPublishQuizzesButton({ topics }) {
  const { currentUser } = useAuth()
  const { createQuiz, saveQuestions } = useFirestore()
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState({ done: 0, total: 0, label: '' })
  const [results, setResults] = useState({ saved: 0, failed: [], warnings: [] })

  const eligible = Array.isArray(topics) ?
    topics.filter((t) => {
      if (!t || !t.grade || !t.subject || !t.topic) return false
      // Match the Firestore rule — refuse to even attempt a write that
      // would land in permission-denied.
      return LEARNER_GRADES.has(gradeForLearnerCollection(t.grade))
    }) : []
  const skippedNonPsle = Array.isArray(topics) ?
    topics.filter((t) => t && t.grade && t.subject && t.topic
      && !LEARNER_GRADES.has(gradeForLearnerCollection(t.grade))).length : 0
  const count = Math.min(eligible.length, MAX_BATCH)

  if (eligible.length === 0) return null

  // Every opening starts clean: the run button shows only while nothing has
  // been saved, so a finished run left on screen would block the next batch.
  function openDialog() {
    setResults({ saved: 0, failed: [], warnings: [] })
    setProgress({ done: 0, total: 0, label: '' })
    setOpen(true)
  }

  async function handleRun() {
    if (!currentUser?.uid || count === 0) return
    setBusy(true)
    setResults({ saved: 0, failed: [], warnings: [] })
    setProgress({ done: 0, total: count, label: 'Starting…' })
    const slice = eligible.slice(0, count)
    const failed = []
    const warnings = []
    let saved = 0

    for (let i = 0; i < slice.length; i++) {
      const t = slice[i]
      setProgress({ done: i, total: count, label: `Writing “${t.topic}”…` })
      try {
        const { questions, warning: kbWarning } = await generateAIQuizQuestions({
          subject: subjectForLearnerCollection(t.subject),
          grade: gradeForLearnerCollection(t.grade),
          topic: t.topic,
          count: QUESTIONS_PER_QUIZ,
          type: 'mcq',
        })
        // KB-grounding warnings are non-fatal — the AI fell back to general
        // CBC knowledge instead of the verified topic. Surface them so the
        // admin knows which drafts likely deserve more careful review.
        if (kbWarning) {
          warnings.push(t.topic)
        }
        const usable = Array.isArray(questions) ? questions.filter((q) => {
          if (!q || typeof q !== 'object') return false
          if (!String(q.text || '').trim()) return false
          const opts = Array.isArray(q.options) ?
            q.options.filter((o) => String(o ?? '').trim()) : []
          return opts.length >= 2
        }) : []
        if (usable.length === 0) {
          failed.push(t.topic)
          continue
        }

        setProgress({ done: i, total: count, label: `Saving “${t.topic}”…` })
        const quizId = await createQuiz({
          title: `Grade ${gradeForLearnerCollection(t.grade)} ${subjectForLearnerCollection(t.subject)} — ${t.topic}`,
          subject: subjectForLearnerCollection(t.subject),
          grade: gradeForLearnerCollection(t.grade),
          term: t.term ? String(t.term) : '',
          description: `Auto-drafted quiz on ${t.topic} (review before publishing).`,
          passages: [],
          parts: [],
          passageCount: 0,
          totalMarks: usable.length,
          questionCount: usable.length,
          isPublished: false,
          status: 'draft',
          createdBy: currentUser.uid,
          durationMinutes: 15,
          quizType: 'practice',
        })
        await saveQuestions(quizId, usable)
        saved += 1
      } catch (err) {
        console.error('quiz draft failed', t.topic, err)
        failed.push(t.topic)
      }
    }

    setResults({ saved, failed, warnings })
    setProgress({ done: count, total: count, label: 'Done.' })
    setBusy(false)
  }

  const { saved, failed, warnings } = results
  const finished = !busy && progress.total > 0
  return (
    <>
      <button type="button" onClick={openDialog} className="ss-tab-btn">
        Draft {count} quiz{count === 1 ? '' : 'zes'}
      </button>

      {open && (
        <ModalFrame
          label="Draft quizzes"
          small
          busy={busy}
          onClose={() => setOpen(false)}
          leaveTitle="Leave while the quizzes are being made?"
          leaveMessage="The ones already saved stay as drafts. The rest are not made."
        >
          {(close) => (
            <>
              <div className="ss-modal-head"><h2>Draft {count} quiz{count === 1 ? '' : 'zes'}</h2></div>
              <div className="ss-modal-body">
                {!finished && (
                  <>
                    <p>
                      {count} quiz{count === 1 ? '' : 'zes'} will be saved as drafts, {QUESTIONS_PER_QUIZ} questions
                      each, one for each of {count === eligible.length ? 'the' : 'the first'} {count} topic{count === 1 ? '' : 's'} on
                      this page. Learners see nothing until you publish them.
                    </p>
                    {skippedNonPsle > 0 && <p>Quizzes are for Grades 4 to 7 only, so {skippedNonPsle} topic{skippedNonPsle === 1 ? ' is' : 's are'} left out.</p>}
                  </>
                )}
                {busy && (
                  <div role="status">
                    <p><strong>{progress.done} of {progress.total}.</strong> {progress.label} Keep this page open.</p>
                    <progress className="ss-progress" max={progress.total} value={progress.done} />
                  </div>
                )}
                {finished && (
                  <div role="status">
                    <p>
                      <strong>{saved === 0 ? 'No quiz was made.' : `${saved} quiz${saved === 1 ? ' is' : 'zes are'} saved as drafts.`}</strong>{' '}
                      {saved > 0 && <Link to="/admin/content">Check and publish them</Link>}
                    </p>
                    {warnings.length > 0 && <p>Read these extra carefully, because the syllabus topic was not found: {warnings.join(', ')}.</p>}
                    {failed.length > 0 && <p className="ss-modal-bad">Not made: {failed.join(', ')}. Try again later.</p>}
                  </div>
                )}
              </div>
              <div className="ss-modal-foot">
                <button type="button" onClick={close} disabled={busy} className="ss-btn-ghost">{finished ? 'Close' : 'Cancel'}</button>
                {saved === 0 && (
                  <button type="button" onClick={handleRun} disabled={busy} className="ss-btn-primary">
                    {busy ? 'Making them…' : finished ? 'Try again' : `Draft ${count}`}
                  </button>
                )}
              </div>
            </>
          )}
        </ModalFrame>
      )}
    </>
  )
}
