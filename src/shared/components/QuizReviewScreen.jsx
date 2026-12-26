import { useEffect, useMemo, useRef, useState } from 'react'
import {
  buildReviewEntries,
  filterReviewEntries,
  reviewCounts,
} from '../../utils/quizReviewStatus'
import '../styles/learnerTheme.css'
import './quizReview.css'

/**
 * QuizReviewScreen — the final review before submitting a quiz/exam.
 *
 * Lists every question with its status (answered / unanswered / bookmarked,
 * plus correct / incorrect where the quiz mode has ALREADY revealed feedback —
 * see quizReviewStatus.js), filter chips, tap-to-jump back to any question,
 * and the Finish button. Replaces the bare "Submit? N unanswered" confirm
 * modal in QuizRunnerV2 and DailyExamRunner.
 *
 * Correctness never leaks: entries only carry correct/incorrect when the
 * runner revealed that question (practice mode). In exam mode every chip is
 * neutral until submission.
 */

function BookmarkGlyph({ className = '' }) {
  return (
    <svg viewBox="0 0 24 24" width="12" height="12" fill="currentColor" aria-hidden="true" className={className}>
      <path d="M6 3h12a1 1 0 0 1 1 1v17l-7-4-7 4V4a1 1 0 0 1 1-1z" />
    </svg>
  )
}

function chipStyle(entry) {
  if (entry.correctness === 'correct') return 'is-right'
  if (entry.correctness === 'incorrect') return 'is-wrong'
  return entry.answered ? '' : 'is-empty'
}

function chipStatus(entry) {
  if (entry.correctness === 'correct') return { icon: '✓', label: 'Correct' }
  if (entry.correctness === 'incorrect') return { icon: '✗', label: 'Incorrect' }
  if (entry.answered) return { icon: '●', label: 'Answered' }
  return { icon: '–', label: 'Unanswered' }
}

export default function QuizReviewScreen({
  open,
  onClose,
  onJumpToSection,
  onFinish,
  submitting = false,
  sections,
  answers,
  flagged,
  revealed,
  aiResults,
}) {
  const [filter, setFilter] = useState('all')
  const closeRef = useRef(null)

  const entries = useMemo(
    () => buildReviewEntries({ sections, answers, flagged, revealed, aiResults }),
    [sections, answers, flagged, revealed, aiResults],
  )
  const counts = useMemo(() => reviewCounts(entries), [entries])
  const visible = useMemo(() => filterReviewEntries(entries, filter), [entries, filter])

  // Held in a ref: the parent passes a new onClose on every render, and the
  // effect below must run on opening only.
  const onCloseRef = useRef(onClose)
  useEffect(() => { onCloseRef.current = onClose }, [onClose])

  useEffect(() => {
    if (!open) return
    setFilter('all')
    const onKey = (e) => {
      if (e.key === 'Escape') onCloseRef.current?.()
    }
    document.addEventListener('keydown', onKey)
    const t = setTimeout(() => closeRef.current?.focus(), 0)
    return () => {
      document.removeEventListener('keydown', onKey)
      clearTimeout(t)
    }
  }, [open])

  if (!open) return null

  const filters = [
    { id: 'all', label: `All (${counts.total})` },
    { id: 'unanswered', label: `Unanswered (${counts.unanswered})` },
    { id: 'bookmarked', label: `Bookmarked (${counts.bookmarked})` },
    // Only offered when the quiz mode has revealed feedback (practice) —
    // in exam mode no correctness exists, so the filter would be misleading.
    ...(counts.hasCorrectness ? [{ id: 'incorrect', label: `Incorrect (${counts.incorrect})` }] : []),
  ]

  return (
    <div className="fixed inset-0 z-[70] flex items-end justify-center sm:items-center">
      <div
        className="absolute inset-0 bg-black/50 backdrop-blur-sm motion-safe:animate-fade-in"
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="quiz-review-title"
        className="relative flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-t-3xl quiz-review-panel shadow-2xl motion-safe:animate-slide-up sm:max-h-[85vh] sm:rounded-3xl"
      >
        {/* Header */}
        <div className="qr-head flex items-start justify-between gap-3 px-5 py-4">
          <div>
            <h2 id="quiz-review-title" className="text-lg font-black">Review your answers</h2>
            <p className="qr-soft text-sm">
              {counts.answered} of {counts.total} answered
              {counts.bookmarked ? ` · ${counts.bookmarked} bookmarked` : ''}
              {counts.hasCorrectness ? ` · ${counts.correct} correct · ${counts.incorrect} incorrect` : ''}
            </p>
          </div>
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            aria-label="Close review"
            className="qr-close"
          >
            <span aria-hidden="true" className="text-lg leading-none">×</span>
          </button>
        </div>

        {/* Filters */}
        <div className="qr-filters flex flex-wrap gap-2 px-5 py-3" role="group" aria-label="Filter questions">
          {filters.map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFilter(f.id)}
              aria-pressed={filter === f.id}
              className="qr-chip"
            >
              {f.label}
            </button>
          ))}
        </div>

        {/* Question grid */}
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
          {visible.length ? (
            <div className="grid grid-cols-5 gap-2 sm:grid-cols-8">
              {visible.map((entry) => {
                const status = chipStatus(entry)
                return (
                  <button
                    key={entry.questionId}
                    type="button"
                    onClick={() => {
                      onJumpToSection?.(entry.sectionIndex)
                      onClose()
                    }}
                    aria-label={`Question ${entry.number}: ${status.label}${entry.bookmarked ? ', bookmarked' : ''}. Go to this question.`}
                    className={`qr-q ${chipStyle(entry)}`.trim()}
                  >
                    <span>{entry.number}</span>
                    <i aria-hidden="true">{status.icon}</i>
                    {entry.bookmarked && (
                      <span className="qr-mark" aria-hidden="true">
                        <BookmarkGlyph />
                      </span>
                    )}
                  </button>
                )
              })}
            </div>
          ) : (
            <p className="py-8 qr-soft text-center text-sm font-semibold">
              Nothing matches this filter — you’re all caught up here.
            </p>
          )}
        </div>

        {/* Footer */}
        <div className="qr-foot sheet-safe px-5 pt-3">
          {counts.unanswered > 0 && (
            <p className="mb-2 text-center qr-warn text-sm font-bold">
              {counts.unanswered} unanswered question{counts.unanswered === 1 ? '' : 's'} will be marked incorrect.
            </p>
          )}
          <div className="qr-go">
            <button type="button" onClick={onClose} className="lhx-btn lhx-btn-second">
              Keep going
            </button>
            <button
              type="button"
              onClick={onFinish}
              disabled={submitting}
              className="lhx-btn lhx-btn-primary"
            >
              {submitting ? 'Submitting…' : 'Finish quiz ✓'}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
