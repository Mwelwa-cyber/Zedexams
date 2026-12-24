import { useState, useEffect, useCallback } from 'react'
import { Link } from 'react-router-dom'
import { useFirestore } from '../../../hooks/useFirestore'
import { useAuth } from '../../../contexts/AuthContext'
import StatusBadge from '../../../shared/components/StatusBadge'
import Button from '../../../shared/components/Button'
import Skeleton from '../../../shared/components/Skeleton'
import SeoHelmet from '../../../shared/components/SeoHelmet'
import ContentLoadError from '../../../shared/components/ContentLoadError'
import ShowMore, { useShowMore } from '../../../shared/components/ShowMore'
import { useToast } from '../../../shared/components/Toast'
import { checkQuizzes } from '../lib/quizPublishCheck.js'

const TYPE_ICONS = { quiz: '✏️', lesson: '📖' }
const TYPE_WORDS = { quiz: 'Quiz', lesson: 'Note' }

function fmt(ts) {
  if (!ts) return 'no date'
  const d = ts.toDate ? ts.toDate() : new Date(ts)
  return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
}

function ApprovalCard({ item, onApprove, onReject, busy, problem }) {
  const [rejecting, setRejecting] = useState(false)
  const [reason, setReason]       = useState('')
  const isQuiz = item.contentType === 'quiz'
  const empty = isQuiz && !(Number(item.questionCount) > 0)
  // The editor shows a quiz with its right answers, which is what an approver
  // has to check. A note opens as the learner will read it.
  const readTo = isQuiz ? `/admin/quizzes/${item.id}/edit` : `/notes/${item.id}`

  return (
    <div className="bg-white rounded-2xl border theme-border p-4 space-y-3">
      <div className="flex items-start gap-3">
        <div className="w-11 h-11 bg-yellow-50 border border-yellow-200 rounded-xl flex items-center justify-center text-xl flex-shrink-0">
          {TYPE_ICONS[item.contentType] ?? '📄'}
        </div>
        <div className="flex-1 min-w-0">
          <p className="font-black text-gray-800 text-sm leading-snug break-words">{item.title || 'Untitled'}</p>
          <div className="flex gap-1.5 mt-1.5 flex-wrap items-center">
            <span className="text-xs text-gray-500 font-bold">{TYPE_WORDS[item.contentType] ?? item.contentType}</span>
            {isQuiz && (
              <span className={`text-xs font-bold px-2 py-0.5 rounded-full ${empty ? 'bg-red-100 text-red-700' : 'bg-gray-100 text-gray-600'}`}>
                {empty ? 'No questions' : `${item.questionCount} question${Number(item.questionCount) === 1 ? '' : 's'}`}
              </span>
            )}
            {item.grade   && <span className="bg-green-100 text-green-700 text-xs font-bold px-2 py-0.5 rounded-full">Grade {item.grade}</span>}
            {item.subject && <span className="bg-blue-100 text-blue-700 text-xs font-bold px-2 py-0.5 rounded-full">{item.subject}</span>}
            {item.term    && <span className="bg-gray-100 text-gray-600 text-xs font-bold px-2 py-0.5 rounded-full">Term {item.term}</span>}
          </div>
          <div className="flex items-center gap-2 mt-1.5 flex-wrap">
            <StatusBadge status="pending" />
            <span className="text-xs text-gray-500">
              Sent {fmt(item.submittedAt)}{item.authorName ? ` by ${item.authorName}` : ''}
            </span>
          </div>
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        <Button as={Link} to={readTo} variant="secondary" size="md" className="flex-1">Open and read</Button>
        {isQuiz && !empty && (
          <Button as={Link} to={`/quiz/${item.id}`} variant="ghost" size="md" className="flex-1">Try it as a learner</Button>
        )}
      </div>

      {problem && (
        <p role="alert" className="rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-sm font-bold text-amber-900">
          Not published. {problem} {isQuiz ? 'Open it to fix this, or reject it with a reason.' : ''}
        </p>
      )}

      {/* Reject input */}
      {rejecting && (
        <div className="bg-red-50 border border-red-100 rounded-xl p-3 space-y-2">
          <label className="block text-xs font-black text-red-700" htmlFor={`reason-${item.id}`}>What needs to be fixed? (optional)</label>
          <textarea
            id={`reason-${item.id}`}
            value={reason}
            onChange={e => setReason(e.target.value)}
            placeholder="Explain what needs to be fixed…"
            rows={2}
            className="w-full border border-red-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-red-400 resize-none"
          />
          <div className="flex gap-2">
            <Button variant="danger" size="sm" disabled={busy} className="flex-1" onClick={() => onReject(item, reason)}>
              {busy ? 'Working…' : 'Reject it'}
            </Button>
            <Button variant="secondary" size="sm" className="flex-1"
              onClick={() => { setRejecting(false); setReason('') }}>
              Cancel
            </Button>
          </div>
        </div>
      )}

      {/* Action buttons */}
      {!rejecting && (
        <div className="flex gap-2">
          <Button variant="primary" size="md" disabled={busy || empty} className="flex-1" onClick={() => onApprove(item)}>
            {busy ? 'Working…' : 'Approve and publish'}
          </Button>
          <Button variant="secondary" size="md" disabled={busy} className="flex-1 !text-danger hover:!border-[color:var(--danger-fg)]"
            onClick={() => setRejecting(true)}>
            Reject
          </Button>
        </div>
      )}
      {empty && !rejecting && <p className="text-xs font-bold text-red-700">It cannot be published until it has questions.</p>}
    </div>
  )
}

export default function ContentApprovals() {
  const { currentUser } = useAuth()
  const { getPendingApprovals, approveContent, rejectContent, getQuestions } = useFirestore()
  const toast = useToast()

  const [items, setItems]     = useState([])
  const [loading, setLoading] = useState(true)
  const [failed, setFailed]   = useState(false)
  const [busyId, setBusyId]   = useState(null)
  const [problems, setProblems] = useState({})   // id → why it was not published
  const { shown, more } = useShowMore(items, 20)

  const load = useCallback(async () => {
    setLoading(true)
    setFailed(false)
    try {
      setItems(await getPendingApprovals(undefined, { throwOnError: true }))
    } catch {
      setFailed(true)
    }
    setLoading(false)
  }, [getPendingApprovals])

  useEffect(() => { load() }, [load])

  const drop = id => setItems(list => list.filter(item => item.id !== id))

  async function handleApprove(item) {
    setBusyId(item.id)
    setProblems(p => ({ ...p, [item.id]: '' }))
    try {
      if (item.contentType === 'quiz') {
        const { blocked } = await checkQuizzes([item], id => getQuestions(id, { strict: true }))
        if (blocked.length) {
          setProblems(p => ({ ...p, [item.id]: blocked[0].reason }))
          return
        }
      }
      await approveContent(item.contentType, item.id, currentUser.uid, item)
      toast.success(`“${item.title}” is published.`)
      drop(item.id)
    } catch {
      toast.error(`“${item.title}” was not published. Check your connection and try again.`)
    } finally {
      setBusyId(null)
    }
  }

  async function handleReject(item, reason) {
    setBusyId(item.id)
    try {
      await rejectContent(item.contentType, item.id, currentUser.uid, reason)
      toast.success(`“${item.title}” is sent back.`)
      drop(item.id)
    } catch {
      toast.error(`“${item.title}” was not rejected. Check your connection and try again.`)
    } finally {
      setBusyId(null)
    }
  }

  return (
    <div className="space-y-5">
      <SeoHelmet title="Content approvals" noIndex />

      {/* Header */}
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-black text-gray-800">Content approvals</h1>
          <p className="text-gray-500 text-sm mt-0.5">Quizzes and notes waiting for your yes before learners see them</p>
        </div>
        {!loading && !failed && (
          <span className={`whitespace-nowrap text-sm font-black px-3 py-1.5 rounded-full ${
            items.length > 0 ? 'bg-yellow-100 text-yellow-700' : 'bg-gray-100 text-gray-500'
          }`}>
            {items.length} waiting
          </span>
        )}
      </div>

      {/* List */}
      {loading ? (
        <div className="space-y-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <Skeleton key={i} height={112} className="!rounded-2xl" />
          ))}
        </div>
      ) : failed ? (
        <ContentLoadError
          title="The waiting list could not be loaded"
          message="Something may still be waiting. Check your connection and try again."
          onRetry={load}
        />
      ) : items.length === 0 ? (
        <div className="theme-card border theme-border rounded-2xl py-16 text-center shadow-elev-sm">
          <div className="text-5xl mb-3" aria-hidden="true">🎉</div>
          <p className="font-black theme-text">All caught up!</p>
          <p className="theme-text-muted text-sm mt-1">Nothing is waiting for you.</p>
        </div>
      ) : (
        <div className="space-y-3">
          {shown.map(item => (
            <ApprovalCard
              key={`${item.contentType}-${item.id}`}
              item={item}
              onApprove={handleApprove}
              onReject={handleReject}
              busy={busyId === item.id}
              problem={problems[item.id]}
            />
          ))}
          <ShowMore {...more} />
        </div>
      )}
    </div>
  )
}
