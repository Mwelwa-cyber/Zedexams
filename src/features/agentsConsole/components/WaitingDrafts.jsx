import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { collection, limit, onSnapshot, query, where } from 'firebase/firestore'
import { db } from '../../../firebase/config'
import ContentLoadError from '../../../shared/components/ContentLoadError'
import { settleBlind } from '../../../shared/utils/liveList'
import { isReportJob, jobClass, jobTitle, tsMs } from '../../../shared/utils/agentJobWords'

/**
 * The jobs that need a person: drafts that are published when approved.
 * Automatic reports are not here; they only need reading.
 */
export default function WaitingDrafts() {
  const [jobs, setJobs] = useState(null)
  const [failed, setFailed] = useState(false)
  const [reload, setReload] = useState(0)

  useEffect(() => {
    setFailed(false)
    const list = settleBlind(
      (snap) => {
        setFailed(false)
        setJobs(snap.docs.map((d) => ({ id: d.id, ...d.data() }))
          .filter((j) => !isReportJob(j))
          .sort((a, b) => tsMs(b.createdAt) - tsMs(a.createdAt)))
      },
      () => setFailed(true),
    )
    const unsub = onSnapshot(
      query(collection(db, 'agentJobs'), where('status', '==', 'awaiting_approval'), where('department', '==', 'content'), limit(100)),
      { includeMetadataChanges: true },
      list.next,
      (err) => { console.error('waiting drafts load failed', err); list.stop(); setFailed(true) },
    )
    return () => { list.stop(); unsub() }
  }, [reload])

  return (
    <section className="theme-card theme-border rounded-2xl border p-4" aria-label="Drafts to approve">
      <h2 className="text-base font-black theme-text">Drafts to approve{jobs?.length ? ` (${jobs.length})` : ''}</h2>
      {failed && !jobs ? (
        <div className="mt-3">
          <ContentLoadError title="Could not load the drafts" onRetry={() => setReload((n) => n + 1)} />
        </div>
      ) : !jobs ? (
        <p className="mt-1 text-sm theme-text-muted">Loading…</p>
      ) : jobs.length === 0 ? (
        <p className="mt-1 text-sm theme-text-muted">No draft is waiting for you.</p>
      ) : (
        <>
          <p className="mt-1 text-sm theme-text-muted">Nothing is published until you approve it.</p>
          <ul className="mt-3 space-y-2">
            {jobs.map((job) => (
              <li key={job.id}>
                <Link
                  to={`/admin/agents/jobs/${job.id}`}
                  className="theme-border flex min-h-[52px] items-center justify-between gap-3 rounded-xl border px-3 py-2 no-underline"
                >
                  <span className="min-w-0">
                    <span className="block break-words text-sm font-black theme-text">{jobTitle(job)}</span>
                    <span className="block text-xs theme-text-muted">{jobClass(job)}</span>
                  </span>
                  <span className="shrink-0 text-sm font-black theme-accent-text">Open</span>
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  )
}
