/**
 * §6.2 — the review queue. One question per row: stem, key, draft prose,
 * Approve / Edit / Reject, and bulk-approve for a whole part.
 *
 * ── Why this is a page and not a panel in the Quiz step ──────────────────
 *
 * A reviewer reads sixty rows in one sitting and approves at the speed of the
 * worst one. That work wants the whole screen, a filter, and somewhere to keep
 * its place — none of which fits in a wizard step the admin is trying to get
 * PAST. The Quiz step links here instead.
 *
 * ── The screen's one job, and what the machine already did ───────────────
 *
 * Every rule a machine can check has been checked before a draft reaches this
 * screen: `why` is under 40 words, there is a distractor for every wrong
 * option and none for the right one, and none of them says "this is
 * incorrect". A draft failing any of those was never stored. So the reviewer's
 * attention goes to the one thing only a person can judge — whether the
 * explanation is TRUE — and that is why `coverage` counts APPROVED only.
 * Drafted-but-unread is not progress toward anything.
 */

import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'

import ConfirmDialog from '../../../shared/components/ConfirmDialog'
import ContentLoadError from '../../../shared/components/ContentLoadError'
import LeaveGuard from '../../../shared/components/LeaveGuard'
import { useToast } from '../../../shared/components/Toast'

import {
  bulkApprove, draftExplanations, loadExplanationQueue, reviewExplanation,
} from '../services/explanationService'

const STATUS_LABEL = {
  approved: 'Approved',
  ai_draft: 'Draft, not checked',
  missing: 'Not written',
}

const FILTERS = [
  { id: 'ai_draft', label: 'To check' },
  { id: 'missing', label: 'Not written' },
  { id: 'approved', label: 'Approved' },
  { id: 'all', label: 'All' },
]

const EMPTY_TEXT = {
  ai_draft: 'No drafts to check.',
  missing: 'Every question has an explanation.',
  approved: 'Nothing is approved yet.',
  all: 'This quiz has no questions yet.',
}

function StatusPill({ status }) {
  const tone = status === 'approved'
    ? 'bg-emerald-100 text-emerald-800'
    : status === 'ai_draft'
      ? 'bg-amber-100 text-amber-900'
      : 'theme-bg-subtle theme-text-muted'
  return (
    <span className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-black ${tone}`}>
      {STATUS_LABEL[status] || status}
    </span>
  )
}

function Row({ row, quizId, onChanged, onDirty, busy, setBusy }) {
  const [editing, setEditing] = useState(false)
  const [why, setWhy] = useState(row.why || '')
  const [example, setExample] = useState(row.example || '')
  const [distractors, setDistractors] = useState(row.distractors || {})

  const [actError, setActError] = useState('')
  const [askReject, setAskReject] = useState(false)

  // Take the stored text in, but never over an edit in progress: the list is
  // refreshed whenever another row is approved. Closing the editor runs this
  // again, so Cancel goes back to what is stored.
  useEffect(() => {
    if (editing) return
    setWhy(row.why || '')
    setExample(row.example || '')
    setDistractors(row.distractors || {})
  }, [editing, row.why, row.example, row.distractors])

  // Typed words the page must not lose: it asks before leaving, and keeps this
  // row on screen whatever filter is picked.
  const dirty = editing && (why !== (row.why || '') || example !== (row.example || '')
    || JSON.stringify(distractors) !== JSON.stringify(row.distractors || {}))
  useEffect(() => {
    onDirty(row.id, dirty)
    return () => onDirty(row.id, false)
  }, [dirty, onDirty, row.id])

  const letters = useMemo(
    () => row.options.map((_, i) => String.fromCharCode(65 + i)).filter((_, i) => i !== row.correctIndex),
    [row.options, row.correctIndex],
  )
  const correctLetter = Number.isInteger(row.correctIndex)
    ? String.fromCharCode(65 + row.correctIndex)
    : '—'

  const act = useCallback(async (action, edited) => {
    setBusy(true)
    setActError('')
    const res = await reviewExplanation({ quizId, questionId: row.id, action, edited })
    setBusy(false)
    setAskReject(false)
    if (res.ok) { setEditing(false); onChanged() } else setActError(res.message)
  }, [quizId, row.id, onChanged, setBusy])

  return (
    <div className="theme-card border theme-border rounded-radius-md p-4 mb-3">
      <div className="flex flex-wrap items-start gap-3">
        <span className="flex-shrink-0 w-9 h-9 rounded-lg theme-bg-subtle grid place-items-center text-sm font-black">
          {row.n ?? row.order + 1}
        </span>
        <div className="flex-1 min-w-0">
          <p className="font-bold theme-text text-sm">{row.stem}</p>
          <p className="theme-text-muted text-xs mt-1">
            {[row.section, row.topic].filter(Boolean).join(' · ')}
            {row.section || row.topic ? ' · ' : ''}
            {Number.isInteger(row.correctIndex) ? `Answer: ${correctLetter}` : 'No answer chosen yet'}
          </p>
          {/* "Why C is wrong" cannot be judged without seeing what C says. */}
          <ol className="mt-2 space-y-1 text-sm">
            {row.options.map((option, i) => (
              <li key={i} className={i === row.correctIndex ? 'theme-text font-black' : 'theme-text'}>
                {`${String.fromCharCode(65 + i)}. ${option || '(a picture)'}`}
                {i === row.correctIndex && <span className="text-emerald-700"> ✓ right answer</span>}
              </li>
            ))}
          </ol>
        </div>
        <div className="order-first basis-full sm:order-none sm:basis-auto">
          <StatusPill status={row.explanationStatus} />
        </div>
      </div>

      {/* A question with no key cannot be explained, and saying so is more
          useful than an empty row: it is a CONTENT bug in the paper, and the
          fix is in the Quiz editor rather than here. */}
      {!Number.isInteger(row.correctIndex) && (
        <p className="mt-3 text-xs font-bold text-rose-700">
          Nobody has chosen the answer to this question, so it cannot be explained. Choose it in the quiz editor first.
        </p>
      )}

      {(row.why || row.example || editing) && (
        <div className="mt-3 space-y-2 text-sm">
          {editing ? (
            <>
              <label className="block">
                <span className="text-xs font-black uppercase tracking-widest theme-text-muted">
                  {`Why ${correctLetter} is right`}
                </span>
                <textarea
                  className="w-full rounded-xl border-2 theme-border theme-input px-3 py-2 text-sm mt-1"
                  rows={2}
                  value={why}
                  onChange={(e) => setWhy(e.target.value)}
                />
              </label>
              {letters.map((l) => (
                <label className="block" key={l}>
                  <span className="text-xs font-black uppercase tracking-widest theme-text-muted">
                    {`Why ${l} is wrong`}
                  </span>
                  <textarea
                    className="w-full rounded-xl border-2 theme-border theme-input px-3 py-2 text-sm mt-1"
                    rows={2}
                    value={distractors[l] || ''}
                    onChange={(e) => setDistractors((d) => ({ ...d, [l]: e.target.value }))}
                  />
                </label>
              ))}
              <label className="block">
                <span className="text-xs font-black uppercase tracking-widest theme-text-muted">
                  Remember it like this
                </span>
                <textarea
                  className="w-full rounded-xl border-2 theme-border theme-input px-3 py-2 text-sm mt-1"
                  rows={2}
                  value={example}
                  onChange={(e) => setExample(e.target.value)}
                />
              </label>
            </>
          ) : (
            <>
              {row.why && (
                <p><span className="font-black">{`Why ${correctLetter}: `}</span>{row.why}</p>
              )}
              {letters.map((l) => (row.distractors?.[l] ? (
                <p key={l} className="theme-text-muted">
                  <span className="font-black">{`Why ${l}: `}</span>
                  {row.distractors[l]}
                </p>
              ) : null))}
              {row.example && (
                <p className="theme-text-muted"><span className="font-black">Example: </span>{row.example}</p>
              )}
            </>
          )}
        </div>
      )}

      {actError && (
        <p role="alert" className="mt-3 text-xs font-bold text-rose-700">{`Not saved. ${actError}`}</p>
      )}

      <div className="flex flex-wrap gap-2 mt-3">
        {editing ? (
          <>
            <button
              type="button"
              disabled={busy}
              className="rounded-full px-4 min-h-[40px] text-xs font-black bg-emerald-600 text-white disabled:opacity-50"
              onClick={() => act('edit', { why, distractors, example })}
            >
              {/* An edited explanation is APPROVED by definition — a human
                  wrote it and pressed save. There is no "edited but
                  unapproved" state to get stuck in. */}
              Save and approve
            </button>
            <button
              type="button"
              className="rounded-full px-4 min-h-[40px] text-xs font-black theme-bg-subtle theme-text"
              onClick={() => { setEditing(false); setActError('') }}
            >
              Cancel
            </button>
          </>
        ) : (
          <>
            {row.explanationStatus === 'ai_draft' && (
              <button
                type="button"
                disabled={busy}
                className="rounded-full px-4 min-h-[40px] text-xs font-black bg-emerald-600 text-white disabled:opacity-50"
                onClick={() => act('approve')}
              >
                Approve
              </button>
            )}
            {Number.isInteger(row.correctIndex) && (
              <button
                type="button"
                className="rounded-full px-4 min-h-[40px] text-xs font-black theme-bg-subtle theme-text"
                onClick={() => setEditing(true)}
              >
                {row.why ? 'Edit' : 'Write it myself'}
              </button>
            )}
            {row.explanationStatus !== 'missing' && (
              <button
                type="button"
                disabled={busy}
                className="rounded-full px-4 min-h-[40px] text-xs font-black text-rose-700 border-2 border-rose-200 disabled:opacity-50"
                onClick={() => setAskReject(true)}
              >
                {/* Reject CLEARS the prose rather than leaving it as a draft:
                    a rejected explanation that stays on the document is one
                    accidental bulk-approve away from a child reading the thing
                    a reviewer refused. */}
                Reject
              </button>
            )}
          </>
        )}
      </div>

      <ConfirmDialog
        open={askReject}
        title="Reject this explanation?"
        message={row.explanationStatus === 'approved'
          ? 'Learners can see it now. Its words are deleted, and learners see only the answer until a new one is approved.'
          : 'Its words are deleted. Learners see only the answer until a new one is approved.'}
        confirmLabel="Reject it"
        variant="danger"
        loading={busy}
        onConfirm={() => act('reject')}
        onCancel={() => setAskReject(false)}
      />
    </div>
  )
}

export default function ExplanationReview() {
  const { paperId } = useParams()
  const [queue, setQueue] = useState(null)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [filter, setFilter] = useState('ai_draft')
  const [loadError, setLoadError] = useState('')
  const [drafting, setDrafting] = useState(false)
  const [askApproveAll, setAskApproveAll] = useState(false)
  const toast = useToast()

  const [dirtyIds, setDirtyIds] = useState(() => new Set())
  const onDirty = useCallback((id, dirty) => setDirtyIds((prev) => {
    if (prev.has(id) === dirty) return prev
    const next = new Set(prev)
    if (dirty) next.add(id)
    else next.delete(id)
    return next
  }), [])

  const load = useCallback(async () => {
    setLoading(true)
    setLoadError('')
    const res = await loadExplanationQueue(paperId)
    setLoading(false)
    if (res.ok) setQueue(res.data)
    else setLoadError(res.message)
  }, [paperId])

  useEffect(() => { load() }, [load])

  const rows = useMemo(() => {
    const all = queue?.questions || []
    if (filter === 'all') return all
    return all.filter((q) => q.explanationStatus === filter || dirtyIds.has(q.id))
  }, [queue, filter, dirtyIds])
  const toApprove = rows.filter((r) => r.explanationStatus === 'ai_draft' && !dirtyIds.has(r.id))

  const runDrafter = useCallback(async (redraft) => {
    setBusy(true)
    setDrafting(true)
    const res = await draftExplanations({ paperId, redraft })
    setBusy(false)
    setDrafting(false)
    if (!res.ok) {
      // Drafts are saved one by one, so a run that stopped or timed out has
      // usually written some. Show them.
      if (res.code === 'deadline-exceeded') {
        toast.info('This is taking longer than usual. The drafts written so far are below. Wait a few minutes before you ask for more.', { duration: 12000 })
      } else toast.error(res.message, { duration: 10000 })
      load()
      return
    }
    const { drafted = 0, refused = 0, failed = 0 } = res.data
    // Every outcome is REPORTED, refusals included. A drafter that silently
    // skipped the questions it could not do would read as one that had
    // finished, and the questions it skipped are exactly the ones a person
    // needs to look at.
    const left = refused + failed
    const text = [
      drafted ? `${drafted} ${drafted === 1 ? 'draft' : 'drafts'} written. Read each one before you approve it.` : 'No drafts were written.',
      left ? `${left} ${left === 1 ? 'question still needs' : 'questions still need'} one. Check that the answer is right, or write it yourself.` : '',
    ].filter(Boolean).join(' ')
    if (drafted) toast.success(text, { duration: 10000 })
    else toast.info(text, { duration: 10000 })
    load()
  }, [paperId, load, toast])

  async function approveAllShown() {
    setBusy(true)
    const res = await bulkApprove({ quizId: queue.quizId, questionIds: toApprove.map((r) => r.id) })
    setBusy(false)
    setAskApproveAll(false)
    if (res.ok) {
      toast.success(`${res.data.approved} approved. Learners can see ${res.data.approved === 1 ? 'it' : 'them'} now.`
        + (res.data.skipped ? ` ${res.data.skipped} had changed, so ${res.data.skipped === 1 ? 'it was' : 'they were'} left for you to read.` : ''))
      load()
    } else toast.error(res.message)
  }

  // Only the first load replaces the page. A refresh keeps the list, the place
  // in it and any open edit on screen.
  if (loading && !queue) {
    return <p className="theme-text-muted text-sm">Loading the explanations…</p>
  }
  if (!queue) {
    return (
      <div className="space-y-3">
        <ContentLoadError title="The explanations could not be loaded" message={loadError || undefined} onRetry={load} />
        <Link to="/admin/papers" className="theme-accent-text font-black underline text-sm">Back to papers</Link>
      </div>
    )
  }

  const c = queue.coverage
  const pct = Math.round(c.coverage * 100)

  return (
    <div className="w-full">
      <div className="max-w-3xl mx-auto">
        <Link to={`/admin/papers/${paperId}/edit?step=quiz`} className="theme-accent-text font-black text-xs">
          ← Back to the paper
        </Link>
        <h1 className="font-display font-black text-2xl theme-text mt-2">Explanations</h1>
        <p className="theme-text-muted text-sm mt-1">
          Learners see an explanation only after you approve it. Until then a question shows
          its answer and nothing else.
        </p>

        <div className="theme-card border theme-border rounded-radius-md p-4 mt-4">
          <div className="flex flex-wrap items-baseline justify-between gap-x-3">
            <span className="font-black text-lg theme-text">{`${pct}% explained`}</span>
            <span className="theme-text-muted text-xs font-bold">
              {`${c.approved} approved, ${c.drafted} to check, ${c.missing} not written`}
            </span>
          </div>
          <div className="theme-bg-subtle rounded-full h-2 w-full overflow-hidden mt-2">
            <div className="theme-accent-fill h-full" style={{ width: `${pct}%` }} />
          </div>
          <div className="flex flex-wrap gap-2 mt-4">
            <button
              type="button"
              disabled={busy || c.missing === 0}
              className="theme-accent-fill theme-on-accent rounded-full px-4 py-2 text-sm font-black disabled:opacity-50"
              onClick={() => runDrafter(false)}
            >
              {drafting ? 'Writing…' : 'Write the missing ones with AI'}
            </button>
            <button
              type="button"
              disabled={busy || c.drafted === 0}
              className="theme-card border-2 theme-border rounded-full px-4 py-2 text-sm font-black theme-text disabled:opacity-50"
              onClick={() => runDrafter(true)}
            >
              Write the drafts again
            </button>
          </div>
          {drafting && (
            <p className="theme-text-muted text-xs mt-3" role="status">
              Writing drafts. A full paper can take several minutes. Keep this page open.
            </p>
          )}
          {loadError && (
            <p className="text-xs mt-3 font-bold text-amber-700" role="alert">
              The list below may be out of date: it could not be refreshed.{' '}
              <button type="button" onClick={load} className="underline font-black">Try again</button>
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 mt-6 mb-3">
          {FILTERS.map((f) => (
            <button
              type="button"
              key={f.id}
              aria-pressed={filter === f.id}
              className={`rounded-full px-3 min-h-[36px] text-xs font-black ${
                filter === f.id ? 'theme-accent-fill theme-on-accent' : 'theme-bg-subtle theme-text-muted'
              }`}
              onClick={() => setFilter(f.id)}
            >
              {f.label}
            </button>
          ))}
          {filter === 'ai_draft' && toApprove.length > 0 && (
            <button
              type="button"
              disabled={busy}
              className="ml-auto rounded-full px-4 min-h-[40px] text-xs font-black bg-emerald-600 text-white disabled:opacity-50"
              onClick={() => setAskApproveAll(true)}
            >
              {`Approve all ${toApprove.length}`}
            </button>
          )}
        </div>

        {rows.length === 0
          ? <p className="theme-text-muted text-sm">{EMPTY_TEXT[filter]}</p>
          : rows.map((row) => (
            <Row key={row.id} row={row} quizId={queue.quizId} onChanged={load} onDirty={onDirty} busy={busy} setBusy={setBusy} />
          ))}
      </div>

      <ConfirmDialog
        open={askApproveAll}
        title={`Approve all ${toApprove.length}?`}
        message="Learners will see these explanations straight away. Approve them only if you have read every one."
        confirmLabel={`Approve all ${toApprove.length}`}
        variant="primary"
        loading={busy}
        onConfirm={approveAllShown}
        onCancel={() => setAskApproveAll(false)}
      />
      <LeaveGuard
        when={dirtyIds.size > 0}
        up={`/admin/papers/${paperId}/edit?step=quiz`}
        message="The explanation you are writing is not saved yet. If you leave now your words are lost."
      />
    </div>
  )
}
