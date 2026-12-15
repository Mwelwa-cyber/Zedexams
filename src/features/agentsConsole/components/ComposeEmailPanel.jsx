import { useState, useEffect } from 'react'

// "Write email" on /admin/email-drafts — an admin writes their own email to
// one learner or teacher, or to a group (all teachers, all learners, the
// learners of one grade, or everyone on the landing page's newsletter list
// who has not unsubscribed). Saving it does NOT send it: the email becomes a
// pending draft in the same queue and goes out only when an admin presses
// "Approve & send", through the same manageEmailDrafts re-checks (email
// opt-out, parent consent for under-18s, suspended accounts) and with the same
// unsubscribe link. Auto mode never sends these.
//
// Every read and write goes through `run(payload)` (the manageEmailDrafts
// callable): findRecipients, previewAudience and compose.

const GRADES = Array.from({ length: 12 }, (_, i) => String(i + 1))

const LEFT_OUT_LABEL = {
  'opted-out': 'turned off email',
  'minor-without-guardian-consent': 'under 18 without a parent’s consent',
  'no-email': 'no email address',
  suspended: 'suspended',
  'status-suspended': 'suspended',
  'status-deleted': 'deleted',
  unsubscribed: 'unsubscribed from the newsletter',
}

function errMessage(e) {
  return (e && (e.message || String(e))) || 'Something went wrong.'
}

function leftOutText(leftOut) {
  const parts = Object.entries(leftOut || {})
    .filter(([, n]) => n > 0)
    .map(([reason, n]) => `${n} ${LEFT_OUT_LABEL[reason] || reason}`)
  return parts.join(', ')
}

export default function ComposeEmailPanel({ run, onSaved, onClose }) {
  const [mode, setMode] = useState('group')
  const [group, setGroup] = useState('learners')
  const [grade, setGrade] = useState('')
  const [preview, setPreview] = useState(null)
  const [previewError, setPreviewError] = useState(null)
  const [search, setSearch] = useState('')
  const [results, setResults] = useState(null)
  const [person, setPerson] = useState(null)
  const [subject, setSubject] = useState('')
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(null)
  const [error, setError] = useState(null)

  const audience = mode === 'person'
    ? (person ? { type: 'user', uid: person.uid } : null)
    : { type: 'group', group, grade: group === 'learners' ? grade : '' }

  // Count who a group email would reach, whenever the group changes.
  useEffect(() => {
    if (mode !== 'group') return undefined
    let live = true
    setPreview(null)
    setPreviewError(null)
    run({ op: 'previewAudience', audience: { type: 'group', group, grade: group === 'learners' ? grade : '' } })
      .then((r) => { if (live) setPreview(r) })
      .catch((e) => { if (live) setPreviewError(errMessage(e)) })
    return () => { live = false }
  }, [mode, group, grade, run])

  const find = async (e) => {
    e?.preventDefault()
    if (search.trim().length < 2) return
    setBusy('find')
    setError(null)
    try {
      const r = await run({ op: 'findRecipients', query: search.trim() })
      setResults(r?.results || [])
    } catch (err) {
      setError(errMessage(err))
    }
    setBusy(null)
  }

  const save = async () => {
    setBusy('save')
    setError(null)
    try {
      const r = await run({ op: 'compose', audience, subject, text })
      onSaved?.(r)
    } catch (err) {
      setError(errMessage(err))
    }
    setBusy(null)
  }

  const groupCount = preview?.canEmail ?? null
  const ready = !!audience && subject.trim() && text.trim() &&
    (mode === 'person' ? person?.canEmail : groupCount > 0)

  return (
    <section className="theme-card border theme-border rounded-2xl p-4 space-y-4" aria-label="Write an email">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="font-black theme-text">Write an email</p>
          <p className="text-sm theme-text-muted">
            It is saved below as a draft. Nothing is sent until you press Approve &amp; send.
          </p>
        </div>
        <button type="button" onClick={onClose} className="text-sm font-black px-3 py-1.5 rounded-full border theme-border">
          Close
        </button>
      </div>

      <div role="radiogroup" aria-label="Who is it for" className="inline-flex rounded-full border theme-border p-1 text-sm font-black">
        {[['group', 'A group'], ['person', 'One person']].map(([val, lbl]) => (
          <button
            key={val} type="button" role="radio" aria-checked={mode === val}
            onClick={() => { setMode(val); setError(null) }}
            className={`px-4 py-1.5 rounded-full ${mode === val ? 'bg-gray-800 text-white' : 'theme-text-muted'}`}
          >
            {lbl}
          </button>
        ))}
      </div>

      {mode === 'group' ? (
        <div className="space-y-2">
          <div className="flex gap-2 flex-wrap">
            <label className="text-xs font-black text-gray-500 uppercase tracking-wide">
              Group
              <select
                value={group} onChange={(e) => setGroup(e.target.value)}
                className="mt-1 block rounded-xl border theme-border px-3 py-2 text-sm font-bold text-gray-800 normal-case tracking-normal"
              >
                <option value="learners">Learners</option>
                <option value="teachers">Teachers</option>
                <option value="newsletter">Newsletter subscribers</option>
              </select>
            </label>
            {group === 'learners' && (
              <label className="text-xs font-black text-gray-500 uppercase tracking-wide">
                Grade
                <select
                  value={grade} onChange={(e) => setGrade(e.target.value)}
                  className="mt-1 block rounded-xl border theme-border px-3 py-2 text-sm font-bold text-gray-800 normal-case tracking-normal"
                >
                  <option value="">All grades</option>
                  {GRADES.map((g) => <option key={g} value={g}>Grade {g}</option>)}
                </select>
              </label>
            )}
          </div>
          <p className="text-sm theme-text" aria-live="polite">
            {previewError ? <span className="text-red-700 font-bold">{previewError}</span>
              : !preview ? 'Counting…'
              : (
                <>
                  <span className="font-black">{preview.canEmail} {preview.canEmail === 1 ? 'person' : 'people'}</span>
                  {' '}in {preview.label} can get this email.
                  {preview.inGroup > preview.canEmail && (
                    <span className="theme-text-muted"> Left out: {leftOutText(preview.leftOut)}.</span>
                  )}
                </>
              )}
          </p>
          {groupCount > 100 && (
            <p className="text-xs theme-text-muted">
              It goes out 100 at a time. After each 100, press Send to the rest.
            </p>
          )}
        </div>
      ) : (
        <div className="space-y-2">
          {person ? (
            <div className="flex items-center gap-2 flex-wrap text-sm">
              <span>To <span className="font-bold">{person.name || 'No name'}</span> · <span className="break-all">{person.email}</span></span>
              <button type="button" onClick={() => { setPerson(null); setResults(null) }} className="text-xs font-black underline">
                Change
              </button>
            </div>
          ) : (
            <form onSubmit={find} className="flex gap-2 flex-wrap">
              <input
                type="search" value={search} onChange={(e) => setSearch(e.target.value)}
                placeholder="Email address or start of their name" aria-label="Find a learner or teacher"
                className="flex-1 min-w-[14rem] rounded-xl border theme-border px-3 py-2 text-sm"
              />
              <button type="submit" disabled={busy === 'find' || search.trim().length < 2}
                className="text-sm font-black px-4 py-2 rounded-full border theme-border disabled:opacity-50">
                {busy === 'find' ? 'Finding…' : 'Find'}
              </button>
            </form>
          )}
          {!person && results && (
            results.length === 0 ? (
              <p className="text-sm theme-text-muted">Nobody found. Try their full email address.</p>
            ) : (
              <ul className="space-y-1">
                {results.map((r) => (
                  <li key={r.uid} className="flex items-center justify-between gap-2 text-sm border theme-border rounded-xl px-3 py-2">
                    <span className="min-w-0">
                      <span className="font-bold">{r.name || 'No name'}</span>
                      {' · '}<span className="break-all">{r.email || 'no email'}</span>
                      {' · '}<span className="theme-text-muted">{r.role}{r.grade ? ` Grade ${r.grade}` : ''}</span>
                      {!r.canEmail && (
                        <span className="block text-xs font-bold text-orange-700">
                          Can’t email: {LEFT_OUT_LABEL[r.reason] || (r.reason === 'not-learner-or-teacher' ? 'not a learner or teacher' : r.reason)}
                        </span>
                      )}
                    </span>
                    <button
                      type="button" disabled={!r.canEmail} onClick={() => setPerson(r)}
                      aria-label={`Choose ${r.name || r.email}`}
                      className="text-xs font-black px-3 py-1.5 rounded-full bg-gray-800 text-white disabled:opacity-40"
                    >
                      Choose
                    </button>
                  </li>
                ))}
              </ul>
            )
          )}
        </div>
      )}

      <label className="block text-xs font-black text-gray-500 uppercase tracking-wide">
        Subject
        <input
          type="text" value={subject} onChange={(e) => setSubject(e.target.value)} maxLength={150}
          className="mt-1 block w-full rounded-xl border theme-border px-3 py-2 text-sm font-bold text-gray-800 normal-case tracking-normal"
        />
      </label>
      <label className="block text-xs font-black text-gray-500 uppercase tracking-wide">
        Message
        <textarea
          value={text} onChange={(e) => setText(e.target.value)} rows={10} maxLength={5000}
          className="mt-1 block w-full rounded-xl border theme-border px-3 py-2 text-sm text-gray-800 font-normal normal-case tracking-normal whitespace-pre-wrap"
        />
      </label>
      <p className="text-xs text-gray-400">
        Plain text. Links to zedexams.com become clickable. An unsubscribe link is added at the bottom when it is sent.
      </p>

      {error && <p role="alert" className="text-sm font-bold text-red-700">{error}</p>}

      <button
        type="button" onClick={save} disabled={!ready || !!busy}
        className="text-sm font-black px-4 py-2 rounded-full bg-gray-800 text-white disabled:opacity-50"
      >
        {busy === 'save' ? 'Saving…' : 'Save as draft'}
      </button>
    </section>
  )
}
