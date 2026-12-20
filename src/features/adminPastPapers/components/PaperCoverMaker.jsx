/**
 * "Make cover pictures" on /admin/papers (2026-12-20).
 *
 * Cuts the top of page 1 of each published paper into a small picture for the
 * Papers list's computer cards. Runs only when pressed, one paper at a time,
 * and says what it did. Papers that already have a picture are skipped unless
 * "Make them again" is ticked. Nothing is deleted: a remade picture is a new
 * file and the paper points at the new one.
 */
import { useState } from 'react'
import { useAuth } from '../../../contexts/AuthContext'
import { coverRunSummary, papersNeedingCover } from '../lib/paperCoverCore'
import { makePaperCover } from '../services/paperCoverService'

export default function PaperCoverMaker({ papers, disabled = false, onMade }) {
  const { currentUser } = useAuth()
  const [redo, setRedo] = useState(false)
  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState('')
  const [summary, setSummary] = useState('')
  const [failures, setFailures] = useState([])

  const todo = papersNeedingCover(papers, { redo })

  async function run() {
    if (busy || !todo.length) return
    setBusy(true)
    setSummary('')
    setFailures([])
    let made = 0
    const failed = []
    for (let i = 0; i < todo.length; i += 1) {
      const p = todo[i]
      setProgress(`Making ${i + 1} of ${todo.length}: ${p.title || p.id}`)
      try {
        const coverTop = await makePaperCover({ uid: currentUser?.uid, paper: p })
        made += 1
        onMade?.(p.id, coverTop)
      } catch (err) {
        failed.push({ id: p.id, title: p.title || p.id, error: err?.message || 'failed' })
      }
    }
    setProgress('')
    setSummary(coverRunSummary({ made, failed: failed.length }))
    setFailures(failed)
    setBusy(false)
  }

  return (
    <section className="rounded-2xl border-2 theme-border theme-card p-4 space-y-2" aria-label="Cover pictures">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="theme-text font-black text-base">Cover pictures</h2>
          <p className="theme-text-muted text-sm">
            The top of each paper&apos;s front page, shown on the Papers list on a computer.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-2 text-sm font-bold theme-text">
            <input type="checkbox" checked={redo} onChange={(e) => setRedo(e.target.checked)} disabled={busy} />
            Make them again
          </label>
          <button
            type="button"
            onClick={run}
            disabled={disabled || busy || todo.length === 0}
            className="theme-accent-fill theme-on-accent rounded-full px-4 py-2 text-sm font-black hover:opacity-90 disabled:opacity-50"
          >
            {busy ? 'Making…' : `Make cover pictures (${todo.length})`}
          </button>
        </div>
      </div>
      {progress && <p role="status" className="text-sm theme-text">{progress}</p>}
      {summary && <p role="status" className="text-sm font-bold theme-text">{summary}</p>}
      {failures.length > 0 && (
        <ul className="text-sm text-[var(--danger-fg)] list-disc pl-5">
          {failures.slice(0, 8).map((f) => <li key={f.id}>{f.title}: {f.error}</li>)}
          {failures.length > 8 && <li>and {failures.length - 8} more</li>}
        </ul>
      )}
    </section>
  )
}
