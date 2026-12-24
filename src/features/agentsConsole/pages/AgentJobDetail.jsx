import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { doc, onSnapshot, serverTimestamp, updateDoc } from 'firebase/firestore'
import { getFunctions, httpsCallable } from 'firebase/functions'
import app, { db } from '../../../firebase/config'
import { useAuth } from '../../../contexts/AuthContext'
import { AGENTS_BY_ID } from '../../../config/agents'
import SeoHelmet from '../../../shared/components/SeoHelmet'
import Skeleton from '../../../shared/components/Skeleton'
import Button from '../../../shared/components/Button'
import ContentLoadError from '../../../shared/components/ContentLoadError'
import { useToast } from '../../../shared/components/Toast'
import { settleBlind } from '../../../shared/utils/liveList'
import {
  checkNote, extraAgentName, failureWords, isReportJob, isStuck, jobClass, jobTitle,
} from '../../../shared/utils/agentJobWords'
import { JobStatusPill } from '../components/AgentJobsQueue'
import { isAuditSummary } from '../components/CbcAlignmentCard'
import AgentOutput, { ReadablePanel } from '../components/AgentOutputCards'

const MIN_OVERRIDE_REASON = 10

function fmt(ts) {
  if (!ts) return '—'
  const d = ts.toDate ? ts.toDate() : new Date(ts)
  return d.toLocaleString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
}

function JsonBlock({ label, value, defaultOpen = true }) {
  const [open, setOpen] = useState(defaultOpen)
  if (value === undefined || value === null) {
    return (
      <section>
        <h3 className="text-xs font-black uppercase tracking-wide text-gray-500 mb-1">{label}</h3>
        <p className="text-sm theme-text-muted italic">Nothing here</p>
      </section>
    )
  }
  let formatted = ''
  try { formatted = JSON.stringify(value, null, 2) } catch { formatted = String(value) }
  return (
    <section>
      <div className="flex items-center justify-between mb-1">
        <h3 className="text-xs font-black uppercase tracking-wide text-gray-500">{label}</h3>
        <button
          type="button"
          onClick={() => setOpen(o => !o)}
          className="text-xs theme-text-muted hover:underline"
        >
          {open ? 'Hide' : 'Show'}
        </button>
      </div>
      {open && (
        <pre className="theme-card theme-border overflow-x-auto rounded-xl border p-3 text-xs leading-relaxed">
          {formatted}
        </pre>
      )}
    </section>
  )
}

function ApprovalPanel({ job }) {
  const { currentUser } = useAuth()
  const [busy, setBusy]         = useState(false)
  const [mode, setMode]         = useState('idle')  // 'idle' | 'rejecting' | 'overriding'
  const [reason, setReason]     = useState('')
  const [errMsg, setErrMsg]     = useState(null)
  const toast = useToast()

  const alignment   = job.output?.cala
  const calaUnclean = alignment && (
    alignment.aligned === false
    || (Array.isArray(alignment.gaps) && alignment.gaps.length > 0)
    || (Array.isArray(alignment.drift) && alignment.drift.length > 0)
  )

  // What the checks found, said again beside the button that ignores it.
  const problems = [
    ...(alignment?.gaps || []),
    ...(alignment?.drift || []),
  ].map((x) => [x.text || x.outcome, checkNote(x.note)].filter(Boolean).join(': ')).filter(Boolean)
  const review = job.output?.reva
  const publishWord = calaUnclean ? 'Publish anyway' : 'Approve and publish'

  async function update(fields, done) {
    setBusy(true)
    setErrMsg(null)
    try {
      await updateDoc(doc(db, `agentJobs/${job.id}`), {
        ...fields,
        reviewedBy: currentUser?.uid || null,
        reviewedAt: serverTimestamp(),
      })
      toast.success(done)
    } catch (e) {
      console.error('agent job decision failed', e)
      setErrMsg('Not saved. Check your connection and try again.')
    } finally {
      setBusy(false)
    }
  }

  function startApprove() {
    if (calaUnclean) {
      setMode('overriding')
    } else {
      update({ status: 'approved', overrideReason: null }, 'Approved. It is being published.')
    }
  }

  return (
    <div className="rounded-2xl border border-yellow-200 bg-yellow-50 p-4 space-y-3">
      <div>
        <p className="text-base font-black text-yellow-800">Publish this?</p>
        <p className="text-sm text-yellow-700 mt-0.5">
          {calaUnclean
            ? 'The syllabus check found something. Read it before you decide.'
            : 'If you approve, everyone can see it in the library. Read the draft first.'}
        </p>
        {problems.length > 0 && (
          <ul className="mt-2 list-inside list-disc text-sm font-bold text-yellow-900">
            {problems.slice(0, 5).map((line, i) => <li key={i} className="break-words">{line}</li>)}
            {problems.length > 5 && <li>and {problems.length - 5} more, listed above</li>}
          </ul>
        )}
        {review?.verdict && review.verdict !== 'approve' && (
          <p className="mt-2 text-sm font-bold text-yellow-900">
            The reviewer {review.verdict === 'reject' ? 'would not publish this' : 'asks for changes'}{review.summary ? `: ${review.summary}` : '.'}
          </p>
        )}
      </div>

      {mode === 'rejecting' && (
        <div className="space-y-2">
          <label className="block text-xs font-black text-yellow-900">Why is it rejected?</label>
          <textarea
            value={reason}
            onChange={e => setReason(e.target.value)}
            aria-label="Why is it rejected?"
            placeholder="What needs to be fixed?"
            rows={2}
            className="w-full border border-yellow-300 rounded-lg px-3 py-2 text-base focus:outline-none focus:border-yellow-500 resize-none bg-white"
          />
          <div className="flex gap-2">
            <Button
              variant="danger"
              size="md"
              disabled={busy}
              className="flex-1"
              onClick={() => update({ status: 'rejected', reviewNotes: reason || null }, 'Rejected. Nothing was published.')}
            >
              Reject it
            </Button>
            <Button
              variant="secondary"
              size="md"
              className="flex-1"
              disabled={busy}
              onClick={() => { setMode('idle'); setReason('') }}
            >
              Cancel
            </Button>
          </div>
        </div>
      )}

      {mode === 'overriding' && (
        <div className="space-y-2">
          <label className="block text-xs font-black text-yellow-900">
            Why is it fine to publish anyway? This is kept with the document.
          </label>
          <textarea
            value={reason}
            onChange={e => setReason(e.target.value)}
            aria-label="Why is it fine to publish anyway?"
            placeholder="For example: the topic is in the new syllabus."
            rows={3}
            className="w-full border border-yellow-300 rounded-lg px-3 py-2 text-base focus:outline-none focus:border-yellow-500 resize-none bg-white"
          />
          <div className="flex gap-2">
            <Button
              variant="primary"
              size="md"
              disabled={busy || reason.trim().length < MIN_OVERRIDE_REASON}
              className="flex-1"
              onClick={() => update({ status: 'approved', overrideReason: reason.trim() }, 'Approved. It is being published.')}
            >
              Publish anyway
            </Button>
            <Button
              variant="secondary"
              size="md"
              className="flex-1"
              disabled={busy}
              onClick={() => { setMode('idle'); setReason('') }}
            >
              Cancel
            </Button>
          </div>
          {reason.trim().length > 0 && reason.trim().length < MIN_OVERRIDE_REASON && (
            <p className="text-xs text-yellow-800">
              Write a little more, at least {MIN_OVERRIDE_REASON} letters.
            </p>
          )}
        </div>
      )}

      {mode === 'idle' && (
        <div className="flex gap-2">
          <Button
            variant={calaUnclean ? 'secondary' : 'primary'}
            size="md"
            disabled={busy}
            className="flex-1"
            onClick={startApprove}
          >
            {publishWord}
          </Button>
          <Button
            variant="secondary"
            size="md"
            disabled={busy}
            className="flex-1"
            onClick={() => setMode('rejecting')}
          >
            Reject
          </Button>
        </div>
      )}

      {errMsg && (
        <p className="text-xs text-red-700">{errMsg}</p>
      )}
    </div>
  )
}

// Read-only rollups (Vigil, Marshal, Till, Echo, the weekly CBC audit, …)
// also land in awaiting_approval, but there's nothing to publish —
// agentJobsOnApproved/Pubo only act on content-line drafts and skip any job
// carrying input.runType, so acknowledging a rollup is a status-only no-op.
// Show a plain "Acknowledge" instead of the misleading "Approve & publish"
// flow. Firestore rules only permit admins to move an agentJob to 'approved'
// or 'rejected', so acknowledging writes 'approved' (harmless for a rollup)
// while still recording who reviewed it and when.
function AcknowledgePanel({ job }) {
  const { currentUser } = useAuth()
  const [busy, setBusy]   = useState(false)
  const [errMsg, setErrMsg] = useState(null)
  const toast = useToast()

  async function acknowledge() {
    setBusy(true)
    setErrMsg(null)
    try {
      await updateDoc(doc(db, `agentJobs/${job.id}`), {
        status: 'approved',
        reviewedBy: currentUser?.uid || null,
        reviewedAt: serverTimestamp(),
      })
      toast.success('Marked as read.')
    } catch (e) {
      console.error('agent report not marked read', e)
      setErrMsg('Not saved. Check your connection and try again.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="rounded-2xl border border-sky-200 bg-sky-50 p-4 space-y-3">
      <div>
        <p className="text-base font-black text-sky-800">Have you read this report?</p>
        <p className="text-sm text-sky-700 mt-0.5">This is only a report. Nothing is published.</p>
      </div>
      <Button variant="primary" size="md" disabled={busy} onClick={acknowledge}>
        {busy ? 'Saving…' : 'Mark as read'}
      </Button>
      {errMsg && <p className="text-xs text-red-700">{errMsg}</p>}
    </div>
  )
}

// Why it failed and what to do next. "Try again" runs only the checks again
// (the retryAgentJob callable keeps the draft), so it is offered only when the
// draft was written and a check failed.
function FailedPanel({ job }) {
  const [busy, setBusy] = useState(false)
  const [err, setErr]   = useState(null)
  const canRetry = job.status === 'failed'
    && Boolean(job.output?.aria?.draft)
    && /^(cala|reva):/i.test(String(job.error || ''))

  async function onRetry() {
    setBusy(true)
    setErr(null)
    try {
      await httpsCallable(getFunctions(app, 'us-central1'), 'retryAgentJob')({ jobId: job.id })
    } catch (e) {
      console.error('agent job retry failed', e)
      setErr('Could not start it again. Check your connection and try once more.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="rounded-2xl border border-red-200 bg-red-50 p-4 space-y-2">
      <p className="text-base font-black text-red-700">{job.status === 'failed' ? 'This job failed' : 'Something went wrong'}</p>
      <p className="text-sm text-red-700">{failureWords(job.error).text}</p>
      <p className="text-sm text-red-700">
        {canRetry
          ? 'The draft was written, so only the checks run again.'
          : isReportJob(job) ? 'It runs again by itself at its next time.' : 'Start the document again from where you asked for it.'}
      </p>
      {canRetry && (
        <Button variant="primary" size="md" disabled={busy} onClick={onRetry}>
          {busy ? 'Starting…' : 'Try again'}
        </Button>
      )}
      {err && <p className="text-sm font-bold text-red-700">{err}</p>}
    </div>
  )
}

// A job that never moved. The server cannot be asked to stop it, but nothing is
// running: closing it takes it off the list of stuck jobs.
function StuckPanel({ job }) {
  const { currentUser } = useAuth()
  const toast = useToast()
  const [busy, setBusy] = useState(false)
  async function close() {
    setBusy(true)
    try {
      await updateDoc(doc(db, `agentJobs/${job.id}`), {
        status: 'rejected',
        reviewNotes: 'Stuck, closed by an admin',
        reviewedBy: currentUser?.uid || null,
        reviewedAt: serverTimestamp(),
      })
      toast.success('Job closed. Nothing was published.')
    } catch (e) {
      console.error('stuck job not closed', e)
      toast.error('Not closed. Check your connection and try again.')
      setBusy(false)
    }
  }
  return (
    <div className="rounded-2xl border border-red-200 bg-red-50 p-4 space-y-2">
      <p className="text-base font-black text-red-700">This job is stuck</p>
      <p className="text-sm text-red-700">
        It has not moved for more than 30 minutes and will not finish. Close it, then ask for the document again.
      </p>
      <Button variant="secondary" size="md" disabled={busy} onClick={close}>{busy ? 'Closing…' : 'Close this job'}</Button>
    </div>
  )
}

export default function AgentJobDetail() {
  const { jobId } = useParams()
  const [job, setJob]         = useState(null)
  const [loading, setLoading] = useState(true)
  const [failed, setFailed]   = useState(false)
  const [reload, setReload]   = useState(0)

  useEffect(() => {
    if (!jobId) return
    setLoading(true)
    setFailed(false)
    const one = settleBlind(
      (snap) => {
        setJob(snap.exists() ? { id: snap.id, ...snap.data() } : null)
        setLoading(false)
        setFailed(false)
      },
      () => { setFailed(true); setLoading(false) },
    )
    const unsub = onSnapshot(doc(db, `agentJobs/${jobId}`), { includeMetadataChanges: true }, one.next, (err) => {
      console.error('agent job load failed', err)
      one.stop()
      setFailed(true)
      setLoading(false)
    })
    return () => { one.stop(); unsub() }
  }, [jobId, reload])

  if (loading) return <Skeleton height={400} className="!rounded-2xl" />

  if (failed) {
    return <ContentLoadError title="Could not load this job" onRetry={() => setReload((n) => n + 1)} />
  }

  if (!job) {
    return (
      <div className="theme-card theme-border rounded-2xl border py-12 text-center">
        <p className="theme-text font-black">Job not found</p>
        <p className="theme-text-muted mt-1 text-sm">
          It may have been deleted.
        </p>
        <Link to="/admin/agents" className="theme-accent-text mt-4 inline-block text-sm font-bold underline">
          Back to AI agents
        </Link>
      </div>
    )
  }

  const agentName = AGENTS_BY_ID[job.agentId]?.name || extraAgentName(job.agentId)
  // Older weekly checks carry no runType; their output shape says what they are.
  const report = isReportJob(job) || isAuditSummary(job.output?.cala)
  const draftId = job.output?.aria?.generationId

  return (
    <div className="space-y-5">
      <SeoHelmet title="AI agent job" noIndex />

      <nav className="text-sm theme-text-muted">
        <Link to="/admin/agents" className="hover:underline">AI agents</Link>
        <span className="mx-1">/</span>
        <Link to="/admin/agents/jobs" className="hover:underline">Jobs</Link>
      </nav>

      <header className="theme-card theme-border rounded-2xl border p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 className="theme-text break-words text-xl font-black">{jobTitle(job)}</h1>
            <p className="theme-text-muted text-sm">
              {[jobClass(job), agentName, `started ${fmt(job.createdAt)}`].filter(Boolean).join(' · ')}
            </p>
            {job.reviewedAt && <p className="theme-text-muted text-sm">Decided {fmt(job.reviewedAt)}</p>}
          </div>
          <JobStatusPill job={job} />
        </div>
      </header>

      {isStuck(job) && <StuckPanel job={job} />}
      {(job.error || job.status === 'failed') && <FailedPanel job={job} />}

      {job.overrideReason && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4">
          <p className="text-xs font-black text-amber-800 mb-1">Published anyway, because</p>
          <p className="text-sm theme-text whitespace-pre-wrap break-words">{job.overrideReason}</p>
        </div>
      )}

      {/* The checks and the draft come first, the decision after them. */}
      <AgentOutput output={job.output} openDraft={draftId ? `/admin/generations/${draftId}` : ''} />

      {job.status === 'awaiting_approval' && (
        report ? <AcknowledgePanel job={job} /> : <ApprovalPanel job={job} />
      )}

      <details className="theme-card theme-border rounded-2xl border p-4">
        <summary className="cursor-pointer text-sm font-black theme-text">Technical details</summary>
        <div className="mt-3 space-y-3">
          {job.input && <ReadablePanel label="What was asked for" value={job.input} />}
          {job.error && <p className="whitespace-pre-wrap break-words text-xs theme-text">{job.error}</p>}
          <p className="break-all text-xs theme-text-muted">Job {job.id}</p>
          <JsonBlock label="All of it" value={{ input: job.input, output: job.output, publishedRefs: job.publishedRefs }} defaultOpen={false} />
        </div>
      </details>
    </div>
  )
}
