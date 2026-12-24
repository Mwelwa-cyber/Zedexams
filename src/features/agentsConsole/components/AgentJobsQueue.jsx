import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  collection, onSnapshot, query, where, orderBy, limit,
} from 'firebase/firestore'
import { db } from '../../../firebase/config'
import { AGENTS_BY_ID } from '../../../config/agents'
import ContentLoadError from '../../../shared/components/ContentLoadError'
import ShowMore, { useShowMore } from '../../../shared/components/ShowMore'
import Skeleton from '../../../shared/components/Skeleton'
import { settleBlind } from '../../../shared/utils/liveList'
import {
  extraAgentName, isReportJob, isStuck, jobClass, jobResult, jobStatusWords, jobTitle,
} from '../../../shared/utils/agentJobWords'

const STATUS_CLS = {
  queued:             'bg-gray-100 text-gray-600',
  running:            'bg-blue-100 text-blue-700',
  awaiting_approval:  'bg-yellow-100 text-yellow-700',
  approved:           'bg-emerald-100 text-emerald-700',
  rejected:           'bg-red-100 text-red-600',
  done:               'bg-green-100 text-green-700',
  failed:             'bg-red-100 text-red-700',
}

function fmt(ts) {
  if (!ts) return '—'
  const d = ts.toDate ? ts.toDate() : new Date(ts)
  return d.toLocaleString('en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })
}

export function JobStatusPill({ job }) {
  const cls = isStuck(job) ? STATUS_CLS.failed : STATUS_CLS[job.status] || 'bg-gray-100 text-gray-500'
  return (
    <span className={`inline-flex items-center text-xs font-black px-2 py-0.5 rounded-full whitespace-nowrap ${cls}`}>
      {jobStatusWords(job)}
    </span>
  )
}

export default function AgentJobsQueue({ departmentId = null, statusFilter = null, agentId = null, max = 50 }) {
  const [jobs, setJobs]       = useState([])
  const [loading, setLoading] = useState(true)
  const [failed, setFailed]   = useState(false)
  const [reload, setReload]   = useState(0)

  useEffect(() => {
    setLoading(true)
    setFailed(false)
    setJobs([])
    const constraints = []
    if (departmentId) constraints.push(where('department', '==', departmentId))
    if (statusFilter) constraints.push(where('status', '==', statusFilter))
    if (agentId)      constraints.push(where('agentId', '==', agentId))
    constraints.push(orderBy('createdAt', 'desc'))
    constraints.push(limit(max))

    const q = query(collection(db, 'agentJobs'), ...constraints)
    const list = settleBlind(
      (snap) => {
        const rows = snap.docs.map(d => ({ id: d.id, ...d.data() }))
        // Drafts need a decision, reports only need reading: drafts first.
        setJobs(statusFilter === 'awaiting_approval'
          ? [...rows.filter((j) => !isReportJob(j)), ...rows.filter(isReportJob)]
          : rows)
        setLoading(false)
        setFailed(false)
      },
      () => { setFailed(true); setLoading(false) },
    )
    const unsub = onSnapshot(q, { includeMetadataChanges: true }, list.next, (err) => {
      console.error('agent jobs load failed', err)
      list.stop()
      setFailed(true)
      setLoading(false)
    })
    return () => { list.stop(); unsub() }
  }, [departmentId, statusFilter, agentId, max, reload])

  const { shown, more } = useShowMore(jobs, 30, `${departmentId}|${statusFilter}|${agentId}`)

  if (loading) {
    return (
      <div className="space-y-2">
        {Array.from({ length: 4 }).map((_, i) => (
          <Skeleton key={i} height={64} className="!rounded-xl" />
        ))}
      </div>
    )
  }

  if (failed) {
    return <ContentLoadError title="Could not load the jobs" onRetry={() => setReload((n) => n + 1)} />
  }

  if (jobs.length === 0) {
    return (
      <div className="theme-card theme-border rounded-2xl border py-10 px-6 text-center">
        <p className="theme-text font-black text-base">No jobs here</p>
        <p className="theme-text-muted mt-1 text-sm max-w-md mx-auto">
          {statusFilter ? 'No job in this list right now.' : 'Jobs show here when an agent runs or when you ask for a document.'}
        </p>
      </div>
    )
  }

  return (
    <div className="space-y-2">
      {shown.map(job => {
        const agent = AGENTS_BY_ID[job.agentId]
        return (
          <Link
            key={job.id}
            to={`/admin/agents/jobs/${job.id}`}
            className="theme-card theme-border block rounded-xl border p-3 no-underline transition-colors hover:bg-gray-50"
          >
            <div className="flex items-center gap-3">
              <div className="theme-accent-fill theme-on-accent flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-lg text-xs font-black shadow-elev-inner-hl">
                {(agent?.name || extraAgentName(job.agentId))[0]}
              </div>
              <div className="min-w-0 flex-1">
                <p className="theme-text break-words text-sm font-black">{jobTitle(job)}</p>
                <p className="theme-text-muted break-words text-xs">
                  {[jobResult(job), jobClass(job), agent?.name || extraAgentName(job.agentId)].filter(Boolean).join(' · ')}
                </p>
              </div>
              <div className="flex flex-shrink-0 flex-col items-end gap-1">
                <JobStatusPill job={job} />
                <span className="text-xs theme-text-muted">{fmt(job.createdAt)}</span>
              </div>
            </div>
          </Link>
        )
      })}
      <ShowMore {...more} />
    </div>
  )
}
