import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { doc, onSnapshot, serverTimestamp, updateDoc } from 'firebase/firestore'
import { db } from '../../../firebase/config'
import { useAuth } from '../../../contexts/AuthContext'
import { AGENTS_BY_ID } from '../../../config/agents'
import SeoHelmet from '../../../shared/components/SeoHelmet'
import Skeleton from '../../../shared/components/Skeleton'
import Button from '../../../shared/components/Button'
import ContentLoadError from '../../../shared/components/ContentLoadError'
import { useToast } from '../../../shared/components/Toast'
import { settleBlind } from '../../../shared/utils/liveList'
import {
  extraAgentName, failureWords, isReportJob, isStuck, jobClass, jobTitle,
} from '../../../shared/utils/agentJobWords'
import { JobStatusPill } from '../components/AgentJobsQueue'
import AgentOutput, { ReadablePanel } from '../components/AgentOutputCards'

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

// A draft the old lesson-plan agents left waiting. Those agents were removed in
// 2026-12, so nothing can publish it from here: it can be opened and closed.
function LeftoverDraftPanel({ job }) {
  return (
    <ClosePanel
      job={job}
      tone="border-yellow-200 bg-yellow-50"
      title="This draft can no longer be published from here"
      text="The agents that published these drafts were removed. Closing it takes it off this list. The draft itself is kept."
      note="Closed after the draft agents were removed"
    />
  )
}

// Reports (Vigil, Marshal, Till, Echo) wait here only to be read. The Firestore
// rules let an admin move a job to 'approved' or 'rejected', so marking one read
// writes 'approved' and records who read it and when.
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

// Why it failed and what to do next.
function FailedPanel({ job }) {
  return (
    <div className="rounded-2xl border border-red-200 bg-red-50 p-4 space-y-2">
      <p className="text-base font-black text-red-700">{job.status === 'failed' ? 'This job failed' : 'Something went wrong'}</p>
      <p className="text-sm text-red-700">{failureWords(job.error).text}</p>
      {isReportJob(job) && <p className="text-sm text-red-700">It runs again by itself at its next time.</p>}
    </div>
  )
}

// A job that never moved. The server cannot be asked to stop it, but nothing is
// running: closing it takes it off the list of stuck jobs.
function StuckPanel({ job }) {
  return (
    <ClosePanel
      job={job}
      tone="border-red-200 bg-red-50"
      title="This job is stuck"
      text="It has not moved for more than 30 minutes and will not finish. Close it to take it off the list."
      note="Stuck, closed by an admin"
    />
  )
}

function ClosePanel({ job, tone, title, text, note }) {
  const { currentUser } = useAuth()
  const toast = useToast()
  const [busy, setBusy] = useState(false)
  async function close() {
    setBusy(true)
    try {
      await updateDoc(doc(db, `agentJobs/${job.id}`), {
        status: 'rejected',
        reviewNotes: note,
        reviewedBy: currentUser?.uid || null,
        reviewedAt: serverTimestamp(),
      })
      toast.success('Job closed.')
    } catch (e) {
      console.error('job not closed', e)
      toast.error('Not closed. Check your connection and try again.')
      setBusy(false)
    }
  }
  return (
    <div className={`rounded-2xl border p-4 space-y-2 ${tone}`}>
      <p className="text-base font-black theme-text">{title}</p>
      <p className="text-sm theme-text">{text}</p>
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

      {draftId && (
        <Link
          to={`/admin/generations/${draftId}`}
          className="inline-flex min-h-[44px] items-center rounded-full bg-gray-800 px-5 text-sm font-black text-white no-underline"
        >
          Open the draft
        </Link>
      )}
      <AgentOutput output={job.output} />

      {job.status === 'awaiting_approval' && (
        isReportJob(job) ? <AcknowledgePanel job={job} /> : <LeftoverDraftPanel job={job} />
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
