import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useAuth } from '../../../contexts/AuthContext'
import ContentLoadError from '../../../shared/components/ContentLoadError'
import ShowMore, { useShowMore } from '../../../shared/components/ShowMore'
import Skeleton from '../../../shared/components/Skeleton'
import { useToast } from '../../../shared/components/Toast'
import SeoHelmet from '../../../shared/components/SeoHelmet'
import {
  REPORT_STATUSES,
  REPORT_STATUS_LABELS,
  REPORT_SURFACE_LABELS,
  countByStatus,
  editHrefFor,
  groupReports,
  parseQuestionPath,
  reportStatus,
} from '../../../shared/utils/questionReportCore'
import {
  listQuestionReports,
  loadReportedQuestion,
  setReportsStatus,
} from '../../../services/questionReports'
import { isCorrectChoice, optionText, questionText } from '../../../../functions/shared/paperQuiz/answerKey.js'

// "Report a mistake" — what learners flagged on quiz questions
// (`questionReports`, written by the learner button in
// src/features/questionReports). One card per question, the most-reported
// first. Admins read and update it (firestore.rules); nothing here changes a
// question — "Edit question" opens the quiz editor, and the admin marks the
// reports fixed once it is right.

const STATUS_STYLES = {
  open: 'bg-yellow-100 text-yellow-700',
  fixed: 'bg-green-100 text-green-700',
  dismissed: 'bg-gray-100 text-gray-600',
}

const LETTERS = 'ABCDEFGHIJ'

function fmt(ms) {
  if (!ms) return '—'
  return new Date(ms).toLocaleString('en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })
}

function tsMs(ts) {
  if (!ts) return 0
  if (typeof ts.toMillis === 'function') return ts.toMillis()
  if (typeof ts.seconds === 'number') return ts.seconds * 1000
  return 0
}

function LiveQuestion({ questionPath }) {
  const [state, setState] = useState({ loading: true, question: null })
  useEffect(() => {
    let cancelled = false
    // loadReportedQuestion never rejects: a missing or unreadable question is null.
    loadReportedQuestion(questionPath)
      .then((question) => { if (!cancelled) setState({ loading: false, question }) })
      .catch(() => { if (!cancelled) setState({ loading: false, question: null }) })
    return () => { cancelled = true }
  }, [questionPath])

  if (state.loading) return <Skeleton className="h-16 w-full" />
  const q = state.question
  if (!q) return <p className="text-xs text-gray-500">This question could not be found. It may have been deleted.</p>
  const options = Array.isArray(q.options) ? q.options : []
  return (
    <div className="space-y-2">
      <p className="text-sm font-bold text-gray-800 whitespace-pre-wrap break-words">{questionText(q) || '(no text)'}</p>
      {options.length > 0 && (
        <ol className="space-y-1 text-sm">
          {options.map((opt, i) => {
            const right = isCorrectChoice(q, i)
            return (
              <li key={i} className={`flex gap-2 rounded-lg px-2 py-1 ${right ? 'bg-green-100 text-green-700 font-bold' : 'text-gray-700'}`}>
                <span className="font-black">{LETTERS[i] || i + 1}</span>
                <span className="break-words">{optionText(opt) || '(picture)'}</span>
                {right && <span className="ml-auto text-xs font-black">Answer key</span>}
              </li>
            )
          })}
        </ol>
      )}
    </div>
  )
}

function QuestionGroupCard({ group, busy, onSetStatus }) {
  const [showLive, setShowLive] = useState(false)
  const status = reportStatus(group.reports[0])
  const editHref = editHrefFor(group.questionPath)
  const pathKind = parseQuestionPath(group.questionPath)?.kind
  const inGame = pathKind === 'game'
  const options = group.optionsText ? group.optionsText.split('\n') : []
  const ids = group.reports.map((r) => r.id)

  return (
    <div data-testid="question-report-card" className="bg-white rounded-2xl border theme-border p-4 space-y-3">
      <div className="flex gap-1.5 flex-wrap items-center">
        <span className="bg-orange-100 text-orange-700 text-xs font-black px-2 py-0.5 rounded-full">
          {group.count === 1 ? '1 report' : `${group.count} reports`}
        </span>
        <span className="text-xs text-gray-600 font-bold">
          {REPORT_SURFACE_LABELS[group.surface] || 'Quiz'}
          {group.context ? ` · ${group.context}` : ''}
          {group.questionNumber ? ` · Q${group.questionNumber}` : ''}
        </span>
        <span className={`text-xs font-black px-2 py-0.5 rounded-full ${STATUS_STYLES[status]}`}>{REPORT_STATUS_LABELS[status]}</span>
        <span className="text-xs theme-text-muted">{fmt(group.latestMs)}</span>
      </div>

      <div className="flex gap-1.5 flex-wrap">
        {group.reasonList.map((r) => (
          <span key={r.reason} className="bg-gray-100 text-gray-700 text-xs font-bold px-2 py-0.5 rounded-full">
            {r.label}{r.n > 1 ? ` × ${r.n}` : ''}
          </span>
        ))}
      </div>

      <div className="grid gap-3 md:grid-cols-2">
        <div className="rounded-xl bg-gray-50 border theme-border p-3 space-y-2">
          <p className="text-xs font-black text-gray-500 uppercase tracking-wide">The question as learners saw it</p>
          <p className="text-sm font-bold text-gray-800 whitespace-pre-wrap break-words">{group.questionText || '(no text)'}</p>
          {options.length > 0 && (
            <ol className="space-y-0.5 text-sm text-gray-700">
              {options.map((o, i) => (
                <li key={i} className="flex gap-2"><span className="font-black">{LETTERS[i] || i + 1}</span><span className="break-words">{o}</span></li>
              ))}
            </ol>
          )}
        </div>

        <div className="rounded-xl border theme-border p-3 space-y-2">
          <p className="text-xs font-black text-gray-500 uppercase tracking-wide">What learners said</p>
          <ul className="space-y-2">
            {group.reports.map((r) => (
              <li key={r.id} className="text-sm text-gray-700">
                <span className="font-bold">{group.reasonList.find((x) => x.reason === r.reason)?.label || 'Something else'}</span>
                {Number.isInteger(r.chosenIndex) && <span className="text-gray-500"> · picked {LETTERS[r.chosenIndex]}</span>}
                <span className="text-xs theme-text-muted"> · {fmt(tsMs(r.createdAt))}</span>
                {r.note && <p className="mt-0.5 whitespace-pre-wrap break-words">&ldquo;{r.note}&rdquo;</p>}
              </li>
            ))}
          </ul>
        </div>
      </div>

      {inGame ? (
        /* A game's questions live in the game's own content, not each in a
           document this page could read back, so there is no live copy to
           show: the copy above is what the learner saw. */
        <p className="text-xs text-gray-500">
          This question is inside a game. Fix it in the game&apos;s content, then mark the report fixed.
        </p>
      ) : (
        <div>
          <button type="button" className="min-h-[44px] text-sm font-bold theme-accent-text underline" onClick={() => setShowLive((v) => !v)}>
            {showLive ? 'Hide the question as it is now' : 'Show the question as it is now, with the answer key'}
          </button>
          {showLive && (
            <div className="mt-2 rounded-xl border theme-border p-3">
              <LiveQuestion questionPath={group.questionPath} />
            </div>
          )}
        </div>
      )}

      <div className="flex flex-wrap gap-2 pt-1">
        {editHref && (
          <Link to={editHref} className="inline-flex min-h-[44px] items-center rounded-xl border theme-border px-4 text-sm font-bold theme-text">
            Edit question
          </Link>
        )}
        {pathKind === 'bank' && (
          <span className="text-xs text-gray-500 self-center">Question bank item: fix it in the question bank.</span>
        )}
        {status === 'open' ? (
          <>
            <button
              type="button"
              disabled={busy}
              onClick={() => onSetStatus(ids, 'fixed')}
              className="min-h-[44px] rounded-xl px-4 text-sm font-bold bg-green-700 text-white disabled:opacity-50"
            >
              Mark fixed
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => onSetStatus(ids, 'dismissed')}
              className="min-h-[44px] rounded-xl border theme-border px-4 text-sm font-bold theme-text disabled:opacity-50"
            >
              Dismiss
            </button>
          </>
        ) : (
          <button
            type="button"
            disabled={busy}
            onClick={() => onSetStatus(ids, 'open')}
            className="min-h-[44px] rounded-xl border theme-border px-4 text-sm font-bold theme-text disabled:opacity-50"
          >
            Open again
          </button>
        )}
      </div>
    </div>
  )
}

export default function QuestionReports() {
  const { currentUser } = useAuth()
  const [reports, setReports] = useState([])
  const [loading, setLoading] = useState(true)
  const [loadFailed, setLoadFailed] = useState(false)
  const [busy, setBusy] = useState(false)
  const toast = useToast()
  // The list being looked at is in the address, so coming back from the quiz
  // editor lands on it again.
  const [params, setParams] = useSearchParams()
  const asked = params.get('show')
  const tab = REPORT_STATUSES.includes(asked) ? asked : 'open'
  const setTab = (next) => setParams(next === 'open' ? {} : { show: next }, { replace: true })

  const load = useCallback(async () => {
    setLoading(true)
    setLoadFailed(false)
    try {
      setReports(await listQuestionReports())
    } catch {
      setLoadFailed(true)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { load() }, [load])

  const counts = useMemo(() => countByStatus(reports), [reports])
  const groups = useMemo(() => groupReports(reports, { status: tab }), [reports, tab])
  const { shown, more } = useShowMore(groups, 20, tab)

  async function onSetStatus(ids, status) {
    if (!currentUser?.uid || ids.length === 0) return
    setBusy(true)
    try {
      await setReportsStatus(ids, status, currentUser.uid)
      setReports((prev) => prev.map((r) => (ids.includes(r.id) ? { ...r, status } : r)))
      toast.success(status === 'open' ? 'Opened again' : `Marked ${REPORT_STATUS_LABELS[status].toLowerCase()}`)
    } catch {
      toast.error('That did not save. Try again.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-5">
      <SeoHelmet title="Question reports" noIndex />
      <div className="flex items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-black theme-text">Question reports</h1>
          <p className="theme-text-muted text-sm mt-0.5">Mistakes learners reported on quiz questions, grouped by question</p>
        </div>
        {!loading && !loadFailed && (
          <span className={`shrink-0 whitespace-nowrap text-sm font-black px-3 py-1.5 rounded-full ${counts.open > 0 ? 'bg-yellow-100 text-yellow-700' : 'bg-gray-100 text-gray-500'}`}>
            {counts.open} open
          </span>
        )}
      </div>

      <div className="flex items-center gap-2 flex-wrap text-sm">
        {REPORT_STATUSES.map((s) => (
          <button
            key={s}
            type="button"
            aria-pressed={tab === s}
            onClick={() => setTab(s)}
            className={`min-h-[44px] rounded-full border px-4 font-bold ${
              tab === s ? 'border-emerald-700 bg-emerald-700 text-white' : 'theme-border theme-text'
            }`}
          >
            {REPORT_STATUS_LABELS[s]}{!loading && !loadFailed && ` (${counts[s]})`}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="space-y-3">
          <Skeleton className="h-40 w-full" />
          <Skeleton className="h-40 w-full" />
        </div>
      ) : loadFailed ? (
        <ContentLoadError title="Could not load the question reports" message="Check your connection and try again." onRetry={load} />
      ) : groups.length === 0 ? (
        <div className="rounded-2xl border theme-border bg-white p-6 text-center text-sm text-gray-500">
          {tab === 'open' ? 'No open reports. Every reported question has been looked at.' : 'Nothing here yet.'}
        </div>
      ) : (
        <div className="space-y-3">
          {shown.map((g) => (
            <QuestionGroupCard key={g.questionPath} group={g} busy={busy} onSetStatus={onSetStatus} />
          ))}
          <ShowMore {...more} />
        </div>
      )}
    </div>
  )
}
