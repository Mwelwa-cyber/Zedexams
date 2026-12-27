// src/features/notes/components/SeedImportPanel.jsx
//
// Admin-only one-click importer for the Grade-7 sample content (Integrated
// Science + Social Studies): creates the study notes + their practice quizzes (published) and
// links them. Idempotent — notes already imported (matched by seedKey) are
// skipped, so it's safe to re-run. The heavy seed bundle is lazy-loaded only
// when the panel is opened, to keep the admin notes list lean.

import { useEffect, useRef, useState } from 'react'
import { useAuth } from '../../../contexts/AuthContext'
import { Loader2, Check, X as XIcon } from '../../../shared/components/icons'
import { createNote, updateNote, publishNote } from '../lib/firestore'
import { findNoteBySeedKey, forgetDeletedNotes, loadQuizDeps, readSeedSyncMarker, recordSeedSync, wasNoteDeleted } from '../lib/seedAutoSync'
import { seedSyncStatusLine } from '../lib/seedSyncCore'

const STATUS_META = {
  created:   { icon: '✓', cls: 'text-emerald-600' },
  updated:   { icon: '↻', cls: 'text-blue-600' },
  // A note that existed but was never learner-visible. Its own icon and
  // colour because it is the outcome an admin is most likely looking for:
  // the note was in the studio the whole time and in the app for nobody.
  published: { icon: '👁', cls: 'text-emerald-600' },
  skipped:   { icon: '↷', cls: 'text-neutral-400' },
  kept:      { icon: '✎', cls: 'text-neutral-500' },
  failed:    { icon: '✗', cls: 'text-red-600' },
}

export function SeedImportPanel({ open, onClose }) {
  const { currentUser } = useAuth()
  const [summary, setSummary] = useState(null)
  const [running, setRunning] = useState(false)
  const [log, setLog] = useState([])
  const [result, setResult] = useState(null)
  // What the last import did, whether it ran by itself (NotesSeedAutoSync)
  // or from this button.
  const [lastRun, setLastRun] = useState(null)
  // Built-in notes an admin deleted. They stay deleted unless this is ticked.
  const [deletedCount, setDeletedCount] = useState(0)
  const [restore, setRestore] = useState(false)
  const modRef = useRef(null)

  const start = async () => {
    setResult(null); setLog([]); setSummary(null); setRestore(false)
    // import() is module-cached, so re-awaiting it on repeat opens is cheap;
    // we assign the ref without reading it first to avoid a stale-read race.
    const mod = await import('../lib/seedImport')
    modRef.current = mod
    setSummary(mod.seedSummary())
    readSeedSyncMarker().then((m) => {
      setLastRun(seedSyncStatusLine(m))
      setDeletedCount(m?.deletedSeedKeys?.length || 0)
    })
  }
  const startRef = useRef(start)
  startRef.current = start
  useEffect(() => { if (open) startRef.current().catch(() => setResult({ error: true })) }, [open])
  const close = () => { if (!running) onClose?.() }
  const closeRef = useRef(close)
  closeRef.current = close
  useEffect(() => {
    if (!open) return undefined
    const onKey = (e) => { if (e.key === 'Escape') closeRef.current() }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [open])

  const run = async () => {
    if (!modRef.current || !currentUser?.uid) return
    setRunning(true); setLog([]); setResult(null)
    try {
      if (restore) await forgetDeletedNotes()
      const res = await modRef.current.importGrade7Seed({
        ...(await loadQuizDeps()), createNote, updateNote, publishNote,
        findBySeedKey: findNoteBySeedKey,
        wasDeleted: wasNoteDeleted,
        currentUid: currentUser.uid,
        onProgress: (evt) => setLog((l) => [...l, evt]),
      })
      setResult(res)
      // Tell the auto-import this bundle is in, so it does not run it again.
      recordSeedSync(modRef.current.seedFingerprint(), res, { auto: false })
    } catch (err) {
      console.error('notes import failed', err)
      setResult({ error: true })
    } finally {
      setRunning(false)
    }
  }

  return (
    <>
      {open && (
        <div role="dialog" aria-modal="true" aria-label="Import sample content" className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center notes-studio">
          <div aria-hidden="true" onClick={close} className="absolute inset-0 bg-black/50 backdrop-blur-sm" />
          <div className="sheet-safe relative w-full sm:max-w-lg max-h-[90vh] bg-white border border-neutral-200 rounded-t-3xl sm:rounded-3xl shadow-2xl overflow-hidden flex flex-col">
            <header className="p-4 border-b border-neutral-100 flex items-center justify-between gap-2">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wide text-neutral-400">Sample content</p>
                <h3 className="font-display text-xl text-neutral-900 mt-0.5">Import Grade-7 study notes</h3>
              </div>
              <button type="button" onClick={close} disabled={running} aria-label="Close" className="text-neutral-400 hover:text-neutral-700 disabled:opacity-40 rounded-full p-2"><XIcon size={18} /></button>
            </header>

            <div className="flex-1 overflow-y-auto p-4">
              {!result && (
                <p className="text-sm text-neutral-700 leading-relaxed">
                  {summary
                    ? <>This creates <strong>{summary.notes} study notes</strong> + <strong>{summary.quizzes} practice quizzes</strong> ({summary.questions} questions), published for Grade&nbsp;7, plus the Grade&nbsp;4 new-curriculum notes, <strong>hidden for now</strong> (only admins can open them). Notes already imported are <strong>skipped</strong>, so it's safe to run again.{summary.oldNotes ? <> The {summary.oldNotes} old-style notes are <strong>left as they are</strong>, so notes you took offline stay offline.</> : ''} A note or quiz you unpublish stays unpublished, and a note you delete stays deleted.</>
                    : 'Loading…'}
                </p>
              )}
              {!result && (
                <p className="mt-3 text-xs text-neutral-500 leading-relaxed">
                  The app also runs this import by itself when an admin opens it after the notes change, so you rarely need this button.
                  {lastRun ? <> {lastRun}</> : null}
                </p>
              )}

              {!result && deletedCount > 0 && (
                <label className="mt-3 flex items-start gap-2 text-sm text-neutral-800">
                  <input type="checkbox" className="mt-1" checked={restore} disabled={running} onChange={(e) => setRestore(e.target.checked)} />
                  Also bring back the {deletedCount === 1 ? 'built-in note' : `${deletedCount} built-in notes`} you deleted
                </label>
              )}

              {(running || log.length > 0) && (
                <ul className="mt-4 space-y-1 text-sm">
                  {log.map((e, i) => {
                    const m = STATUS_META[e.status] || STATUS_META.skipped
                    return (
                      <li key={i} className="flex items-start gap-2">
                        <span className={`${m.cls} font-bold`}>{m.icon}</span>
                        <span className="flex-1 min-w-0">
                          <span className="text-neutral-800">{e.title}</span>
                          {e.status === 'published' && <span className="block text-xs text-emerald-700">was not published — learners could not open it</span>}
                          {e.status === 'updated' && e.republished && <span className="block text-xs text-emerald-700">also published — learners could not open it</span>}
                          {e.quizFilled && <span className="block text-xs text-emerald-700">its quiz had no questions — they are in now</span>}
                          {e.quizOff && <span className="block text-xs text-neutral-500">its quiz was left unpublished — an admin took it off</span>}
                          {e.status === 'kept' && e.reason !== 'quiz-unpublished' && <span className="block text-xs text-neutral-500">{e.reason === 'deleted' ? 'left deleted — an admin deleted it' : e.reason === 'unpublished' ? 'left unpublished — an admin took it off' : e.reason === 'newer' ? 'left as it is — the live note is newer than this page. Refresh and try again' : 'left as it is — it was edited in Notes Studio'}</span>}
                          {e.status === 'failed' && e.error && <span className="block text-xs text-red-600 truncate">{e.error}</span>}
                        </span>
                      </li>
                    )
                  })}
                  {running && <li className="flex items-center gap-2 text-neutral-400"><Loader2 size={14} className="animate-spin" /> Working…</li>}
                </ul>
              )}

              {result && (
                <div className="mt-4 rounded-xl border border-neutral-200 bg-neutral-50 p-3 text-sm">
                  {result.error ? (
                    <p className="text-red-600">It could not finish. Check your connection and open this again. What is already in stays.</p>
                  ) : (
                    <p className="text-neutral-800">
                      <Check size={14} className="inline text-emerald-600" /> Done — <strong>{result.created}</strong> created
                      {result.updated ? <>, <strong>{result.updated}</strong> updated</> : ''}
                      {result.published ? <>, <strong>{result.published}</strong> published</> : ''}
                      {', '}{result.skipped} skipped{result.kept ? <>, {result.kept} kept as they are</> : ''}{result.old ? <>, {result.old} old-style left as they are</> : ''}{result.failed ? <>, <span className="text-red-600">{result.failed} failed</span></> : ''}
                      {result.quizzes ? <> · {result.quizzes} quizzes created{result.repaired ? <> ({result.repaired} relinked)</> : ''}{result.replaced ? <> ({result.replaced} replaced older quizzes, now unpublished)</> : ''}</> : ''}
                      {result.filled ? <> · {result.filled} empty {result.filled === 1 ? 'quiz' : 'quizzes'} given questions</> : ''}
                      {result.emptyOff ? <> · {result.emptyOff} empty extra {result.emptyOff === 1 ? 'copy' : 'copies'} unpublished</> : ''}.
                    </p>
                  )}
                </div>
              )}
            </div>

            <footer className="p-4 border-t border-neutral-100 flex justify-end gap-2">
              {!result ? (
                <>
                  <button type="button" onClick={close} disabled={running} className="px-4 py-2 rounded-lg border border-neutral-200 text-sm text-neutral-700 hover:bg-neutral-50 disabled:opacity-40">Cancel</button>
                  <button type="button" onClick={run} disabled={running || !summary} className="px-4 py-2 rounded-lg bg-emerald-600 text-white text-sm font-medium hover:opacity-90 disabled:opacity-40 inline-flex items-center gap-1.5">
                    {running ? <><Loader2 size={14} className="animate-spin" /> Importing…</> : 'Import now'}
                  </button>
                </>
              ) : (
                <button type="button" onClick={close} className="admin-game-btn-primary min-h-[44px] text-sm">Done</button>
              )}
            </footer>
          </div>
        </div>
      )}
    </>
  )
}

export default SeedImportPanel
