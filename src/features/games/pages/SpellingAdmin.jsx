/**
 * Admin → /admin/spelling — spelling content management.
 *
 * Spelling words are EDUCATIONAL CONTENT, not game data, and this screen
 * treats them the way the notes and question-bank surfaces treat theirs: an
 * author writes, a human reviews, and only a reviewed record reaches a child.
 * An AI may fill in a sentence, a cut and an explanation and it lands as
 * `pending` — nothing in this screen can promote a record on its own, and the
 * Approve button is the one act that sets `approved`.
 *
 * THE VALIDATION IS NOT THIS SCREEN'S. Every rule comes from
 * `spellingContentCore`, which the bank test and the pack loader also run, so
 * the bar an admin has to clear here is exactly the bar the shipped content
 * already clears. A form with its own copy of the rules is a second
 * implementation of one decision, and the form is the copy nobody runs in CI.
 *
 * PROBLEMS ARE SHOWN BEFORE SAVE, NOT AFTER. The editor validates as you type
 * and the save button is disabled while anything is wrong, with every problem
 * listed — because "malformed spelling data must never silently reach
 * learners" is only true if the person authoring it can see what is wrong at
 * the moment they can still fix it.
 *
 * THE BUNDLED BANK IS THE BASELINE, and the importer is how it gets here. It
 * is idempotent (the doc id is derived from grade + word), it SKIPS a word
 * that already exists rather than overwriting an admin's edit, and it reports
 * every row it refused rather than dropping them quietly.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import SeoHelmet from '../../../shared/components/SeoHelmet'
import ConfirmDialog from '../../../shared/components/ConfirmDialog'
import ContentLoadError from '../../../shared/components/ContentLoadError'
import LeaveGuard from '../../../shared/components/LeaveGuard'
import ShowMore, { useShowMore } from '../../../shared/components/ShowMore'
import { useToast } from '../../../shared/components/Toast'
import { DARK_TEACHER_THEME_IDS } from '../../../contexts/teacherThemeCore'
import { useTeacherThemeValue } from '../../../contexts/teacherThemeStore'
import {
  DIFFICULTIES,
  STRATEGIES,
  normaliseWord,
  servableToLearner,
  validateWord,
  fillGap,
} from '../lib/spellingContentCore'
import {
  deleteWord,
  generateAudioForWords,
  importWords,
  listWordsForAdmin,
  saveWord,
  setApproval,
  setWordActive,
} from '../services/spellingContentService'
import { coachFor } from '../lib/spellingCoachCore'
import { speakWord } from '../lib/spellingSpeech'
import BreakItUpCoach from '../components/BreakItUpCoach'
// spelling.css draws with the learner colours, which live in this sheet. Without
// it the page has no colours at all unless a learner page was opened first.
import '../../../shared/styles/learnerTheme.css'
import '../components/spelling.css'

const EMPTY = {
  word: '', grade: 7, band: '', difficulty: 'medium', contextSentence: '',
  chunks: [], trap: null, strategy: null, hook: '', hookNote: '', why: '',
  relatedWords: [], status: 'pending', approved: false, active: true,
}

const FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'pending', label: 'Needs review' },
  { id: 'approved', label: 'Approved' },
  { id: 'draft', label: 'Drafts' },
  { id: 'rejected', label: 'Rejected' },
  { id: 'problems', label: 'Has problems' },
]

const STATUS_LABEL = {
  pending: 'Needs review', approved: 'Approved', draft: 'Draft', rejected: 'Rejected',
}

/** 'approved' without the approval itself: learners never get it, so it is still waiting. */
const statusOf = (row) => (row.status === 'approved' && !row.approved ? 'pending' : row.status)

const NO_CONNECTION = 'Check your internet and try again.'

/** What went wrong, in words: our own messages as they are, anything else as a connection problem. */
function reasonFor(err) {
  if (err?.problems?.length || String(err?.code || '').startsWith('spelling/')) return err.message
  if (err?.code === 'permission-denied') return 'Your account is not allowed to do this.'
  return NO_CONNECTION
}

export default function SpellingAdmin() {
  const toast = useToast()
  const night = DARK_TEACHER_THEME_IDS.includes(useTeacherThemeValue())
  // Grade, list and search live in the address, so coming back finds the same place.
  const [params, setParams] = useSearchParams()
  const grade = Number(params.get('grade')) || 7
  const search = params.get('q') || ''
  const setParam = useCallback((key, value) => setParams((current) => {
    const next = new URLSearchParams(current)
    if (value) next.set(key, value)
    else next.delete(key)
    return next
  }, { replace: true }), [setParams])

  const [rows, setRows] = useState([])
  const [bandTable, setBandTable] = useState([])
  const [loading, setLoading] = useState(true)
  const [loadFailed, setLoadFailed] = useState(false)
  const [editing, setEditing] = useState(null)
  const [preview, setPreview] = useState(null)
  const [busy, setBusy] = useState('')
  const [confirm, setConfirm] = useState(null)
  const [importReport, setImportReport] = useState(null)
  const [voiceReport, setVoiceReport] = useState(null)

  const bands = useMemo(() => new Set(bandTable.map((band) => band.id)), [bandTable])

  const loadToken = useRef(0)
  const load = useCallback(async () => {
    const token = ++loadToken.current
    setLoading(true)
    setLoadFailed(false)
    try {
      const [list, bank] = await Promise.all([
        listWordsForAdmin({ grade }),
        import('../../../data/spellingBank.js'),
      ])
      if (token !== loadToken.current) return
      setBandTable(bank.SPELLING_BANDS)
      setRows(list)
    } catch {
      if (token !== loadToken.current) return
      // A failed READ is reported as a failed read. Rendering an empty list
      // here would put "Add the built-in words" one click away from a screen
      // that already has 879 words behind it.
      setLoadFailed(true)
      setRows([])
    } finally {
      if (token === loadToken.current) setLoading(false)
    }
  }, [grade])

  useEffect(() => { load() }, [load])

  const counts = useMemo(() => {
    const out = { all: rows.length, pending: 0, approved: 0, draft: 0, rejected: 0, problems: 0 }
    for (const row of rows) {
      const status = statusOf(row)
      if (status in out) out[status] += 1
      if (validateWord(row, { bands }).length > 0) out.problems += 1
    }
    return out
  }, [rows, bands])

  // Opens on the words that are waiting for somebody, when there are any.
  const chosen = params.get('show')
  const filter = FILTERS.some((tab) => tab.id === chosen) ? chosen : (counts.pending ? 'pending' : 'all')

  const visible = useMemo(() => {
    const term = search.trim().toLowerCase()
    return rows.filter((row) => {
      if (term && !row.word.includes(term)) return false
      if (filter === 'problems') return validateWord(row, { bands }).length > 0
      if (filter === 'all') return true
      return statusOf(row) === filter
    })
  }, [rows, filter, search, bands])
  const { shown, more } = useShowMore(visible, 50, `${grade}|${filter}|${search}`)

  /* ── actions ─────────────────────────────────────────────────────── */
  /** Resolves to '' when it worked, or to the reason it did not. */
  const attempt = async (label, fn) => {
    setBusy(label)
    try {
      await fn()
    } catch (err) {
      setBusy('')
      return reasonFor(err)
    }
    await load()
    setBusy('')
    return ''
  }

  const run = async (label, fn, done = '') => {
    const reason = await attempt(label, fn)
    if (reason) toast.error(`That did not work. ${reason}`)
    else if (done) toast.success(done)
    return !reason
  }

  const importBank = () => run('import', async () => {
    const bank = await import('../../../data/spellingBank.js')
    const coach = await import('../../../data/spellingCoach.js')
    const payload = bank.SPELLING_BANK.map((row) => {
      const cut = coach.SPELLING_COACH[row.word] || null
      return {
        word: row.word,
        grade: bank.SPELLING_GRADE,
        band: row.band,
        contextSentence: row.sentence,
        ...(cut ? {
          chunks: cut.chunks, trap: cut.trap, strategy: cut.strategy,
          hook: cut.hook, hookNote: cut.hookNote, why: cut.why, relatedWords: cut.transfer,
        } : {}),
        source: 'bundled-bank',
        // The bundled bank IS reviewed content — it is hand-authored and
        // `test:spelling-bank` gates it in CI — so it arrives approved rather
        // than dropping 879 words into a review queue nobody could clear.
        // Anything typed into this screen, or generated, does not.
        status: 'approved',
        approved: true,
      }
    })
    const report = await importWords(payload, { bands: new Set(bank.SPELLING_BANDS.map((b) => b.id)), status: 'approved' })
    setImportReport(report)
  })

  /**
   * Voice everything not yet voiced, a server-sized page at a time.
   *
   * Pages until the server stops reporting an overflow, so an admin presses
   * once for a bank of any size. Stops on the first page that voices nothing
   * AND skips nothing — otherwise a persistent provider failure would loop.
   */
  const voiceAll = () => run('voice', async () => {
    const pending = rows.filter((row) => !row.audio)
    if (!pending.length) { setVoiceReport({ voiced: 0, failed: [], skipped: 0, done: true }); return }

    let voiced = 0
    let skipped = 0
    const failed = []
    let remaining = pending
    // A hard ceiling on pages as well as the loop's own exit: a bank of 879
    // is ~36 pages, so 60 is generous and still bounded.
    for (let page = 0; page < 60 && remaining.length; page += 1) {
      const size = voiceReport?.maxBatch || 25
      const batch = remaining.slice(0, size)
      // Serial on purpose: each page is a batch of provider round trips,
      // and firing them together would trip the callable's own rate limit.
      const report = await generateAudioForWords(batch)
      if (!report) break
      voiced += report.voiced?.length || 0
      skipped += report.skipped?.length || 0
      if (report.failed?.length) failed.push(...report.failed)
      setVoiceReport({ voiced, skipped, failed, running: true, maxBatch: report.maxBatch })
      const handled = (report.voiced?.length || 0) + (report.skipped?.length || 0) + (report.failed?.length || 0)
      if (!handled) break
      remaining = remaining.slice(batch.length)
    }
    setVoiceReport({ voiced, skipped, failed, done: true })
  })

  const unvoiced = rows.filter((row) => !row.audio).length
  const openNew = () => setEditing({ ...EMPTY, grade, band: bandTable[0]?.id || '' })

  return (
    <div className={`lhx lhx-bare${night ? '' : ' lhx-day'}`}>
      <SeoHelmet title="Spelling words · Admin" noIndex />
      <div className="lhx-page lhx-sp-admin">
        <header className="lhx-back-row">
          <Link to="/admin" className="lhx-sp-back" aria-label="Back to admin">‹</Link>
          <h1 className="lhx-back-title">Spelling words</h1>
        </header>

        <p className="lhx-sp-admin-lede">
          Learners only get words you have <b>approved</b>. A new word, or an approved word you
          change, waits under <b>Needs review</b> until you approve it.
        </p>

        <div className="lhx-sp-admin-bar">
          <label>
            Grade
            <select value={grade} onChange={(e) => setParam('grade', e.target.value === '7' ? '' : e.target.value)}>
              {[1, 2, 3, 4, 5, 6, 7].map((g) => <option key={g} value={g}>Grade {g}</option>)}
            </select>
          </label>
          <input
            type="search"
            value={search}
            placeholder="Search words"
            onChange={(e) => setParam('q', e.target.value)}
            aria-label="Search spelling words"
          />
          <button type="button" className="lhx-sp-admin-btn" onClick={openNew}>+ New word</button>
          <button type="button" className="lhx-sp-admin-btn" onClick={importBank} disabled={busy !== '' || loading || loadFailed}>
            {busy === 'import' ? 'Adding…' : 'Add the built-in words'}
          </button>
          <button type="button" className="lhx-sp-admin-btn" onClick={voiceAll} disabled={busy !== '' || !unvoiced}>
            {busy === 'voice' ? 'Making the sound…' : `Make the sound for ${unvoiced} word${unvoiced === 1 ? '' : 's'}`}
          </button>
        </div>

        <div className="lhx-sp-admin-filters" role="tablist">
          {FILTERS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={filter === tab.id}
              className={`lhx-sp-admin-tab ${filter === tab.id ? 'is-on' : ''}`}
              onClick={() => setParam('show', tab.id)}
            >
              {tab.label}
              {!loading && !loadFailed && ` ${counts[tab.id]}`}
            </button>
          ))}
        </div>

        {loadFailed && !loading && (
          <ContentLoadError
            className="mx-4 mb-3"
            title="The words did not load"
            message="Check your internet. No words were changed or lost."
            onRetry={load}
          />
        )}

        {importReport && (
          <div className="lhx-sp-admin-report" role="status">
            <p>
              <b>{importReport.imported} added</b> · {importReport.skipped} already there
              {importReport.rejected.length > 0 && <> · <b>{importReport.rejected.length} refused</b></>}
            </p>
            {/* Refused rows are NAMED. A report reading "412 imported" while
                60 malformed rows vanished is how bad content becomes
                invisible. */}
            {importReport.rejected.slice(0, 8).map((row) => (
              <p key={row.word} className="lhx-sp-admin-reject">{row.word}: {row.problems[0]}</p>
            ))}
            {importReport.rejected.length > 8 && <p>…and {importReport.rejected.length - 8} more refused</p>}
            <button type="button" className="lhx-sp-admin-btn" onClick={() => setImportReport(null)}>Close</button>
          </div>
        )}

        {voiceReport && (
          <div className="lhx-sp-admin-report" role="status">
            <p>
              <b>Sound made for {voiceReport.voiced} word{voiceReport.voiced === 1 ? '' : 's'}</b>
              {voiceReport.skipped > 0 && <> · {voiceReport.skipped} already had sound</>}
              {voiceReport.failed?.length > 0 && <> · <b>{voiceReport.failed.length} failed</b></>}
              {voiceReport.running && <> — still going…</>}
            </p>
            {/* Failures are NAMED. A pronunciation that silently never
                generated is a word that plays in the wrong voice forever. */}
            {(voiceReport.failed || []).slice(0, 6).map((row) => (
              <p key={row.word} className="lhx-sp-admin-reject">{row.word}: {row.error}</p>
            ))}
            {voiceReport.done && (
              <button type="button" className="lhx-sp-admin-btn" onClick={() => setVoiceReport(null)}>Close</button>
            )}
          </div>
        )}

        {loading && !rows.length && <p className="lhx-sp-loading">Loading spelling words…</p>}

        {/* Only when the read SUCCEEDED. "No words stored" beside a read error
            is the screen answering a question it does not know the answer to,
            and it puts a whole-bank import one click away from a bank that may
            already hold 879 words. */}
        {!loading && !loadFailed && !visible.length && (
          <p className="lhx-sp-empty">
            {rows.length
              ? (search.trim() ? 'No words match your search.' : 'No words here.')
              : `No Grade ${grade} words here yet.${grade === 7 ? ' Learners are using the built-in words. Add them here to be able to change them.' : ''}`}
          </p>
        )}

        <ul className="lhx-sp-admin-list">
          {shown.map((row) => {
            const problems = validateWord(row, { bands })
            const status = statusOf(row)
            const live = servableToLearner(row, { bands })
            return (
              <li key={row.id} className="lhx-sp-admin-row">
                <div className="lhx-sp-admin-main">
                  <b>{row.word}</b>
                  <span className={`lhx-sp-admin-pill is-${status}`}>{STATUS_LABEL[status] || status}</span>
                  {!row.active && <span className="lhx-sp-admin-pill is-off">Switched off</span>}
                  {live && <span className="lhx-sp-admin-pill is-live">Learners get it</span>}
                  {problems.length > 0 && (
                    <span className="lhx-sp-admin-pill is-bad">{problems.length} problem{problems.length > 1 ? 's' : ''}</span>
                  )}
                  <span className="lhx-sp-admin-meta">
                    {bandTable.find((band) => band.id === row.band)?.title || row.band}{row.chunks.length ? ` · ${row.chunks.join('·')}` : ''}
                  </span>
                  <span className="lhx-sp-admin-sentence">{row.contextSentence}</span>
                  {problems.length > 0 && (
                    <span className="lhx-sp-admin-problem">{problems[0]}</span>
                  )}
                </div>
                <div className="lhx-sp-admin-actions">
                  <button
                    type="button"
                    aria-label={`Hear ${row.word}`}
                    onClick={() => speakWord(row.word, { audioUrl: row.audio })}
                  >
                    {row.audio ? '🔊' : '🔈'}
                  </button>
                  <button type="button" onClick={() => setPreview(row)}>Preview</button>
                  <button type="button" onClick={() => setEditing(row)}>Edit</button>
                  {status !== 'approved' && (
                    <button
                      type="button"
                      disabled={problems.length > 0 || busy !== ''}
                      title={problems.length ? 'Fix the problems first' : 'Approve for learners'}
                      onClick={() => run('approve', () => setApproval(row.id, { approved: true, bands }), `“${row.word}” approved.${row.active ? ' Learners can get it now.' : ' It is still switched off.'}`)}
                    >
                      Approve
                    </button>
                  )}
                  {(status === 'approved' || status === 'pending') && (
                    <button type="button" disabled={busy !== ''}
                      onClick={() => run('reject', () => setApproval(row.id, { approved: false, bands }), `“${row.word}” moved to Rejected. Learners do not get it.`)}>
                      {status === 'approved' ? 'Un-approve' : 'Reject'}
                    </button>
                  )}
                  <button type="button" disabled={busy !== ''}
                    onClick={() => run('active', () => setWordActive(row.id, !row.active), row.active ? `“${row.word}” switched off.` : `“${row.word}” switched on.`)}>
                    {row.active ? 'Switch off' : 'Switch on'}
                  </button>
                  <button type="button" className="is-danger"
                    onClick={() => setConfirm(row)}>Delete</button>
                </div>
              </li>
            )
          })}
        </ul>
        <div className="px-4"><ShowMore {...more} /></div>
      </div>

      {editing && (
        <WordEditor
          value={editing}
          bandTable={bandTable}
          bands={bands}
          onClose={() => setEditing(null)}
          onSave={async (record) => {
            const reason = await attempt('save', () => saveWord({ ...record, ...(editing.id ? { id: editing.id } : {}) }, { bands }))
            if (reason) return reason
            setEditing(null)
            toast.success(`“${record.word}” saved.`)
            return ''
          }}
        />
      )}

      {preview && <LearnerPreview row={preview} onClose={() => setPreview(null)} />}

      {confirm && (
        <ConfirmDialog
          open
          title={`Delete "${confirm.word}"?`}
          // Deactivating is almost always what is wanted, and saying so on the
          // destructive dialog is cheaper than undoing a deletion.
          message="This removes the word for good. To hide it from learners and keep it, use Switch off instead."
          confirmLabel="Delete for good"
          onCancel={() => setConfirm(null)}
          onConfirm={() => { const { id, word } = confirm; setConfirm(null); run('delete', () => deleteWord(id), `“${word}” deleted.`) }}
        />
      )}
    </div>
  )
}

/** Escape, which is also what the phone's Back button sends to an open sheet. */
function useEscape(onEscape, active = true) {
  const latest = useRef(onEscape)
  latest.current = onEscape
  useEffect(() => {
    if (!active) return undefined
    const onKey = (event) => { if (event.key === 'Escape') latest.current() }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [active])
}

/* ── the editor ────────────────────────────────────────────────────── */

function WordEditor({ value, bandTable, bands, onClose, onSave }) {
  const [opened] = useState(() => ({
    ...value,
    chunkText: (value.chunks || []).join(' | '),
    relatedText: (value.relatedWords || []).join(', '),
  }))
  const [draft, setDraft] = useState(opened)
  const [saving, setSaving] = useState(false)
  const [failure, setFailure] = useState('')
  const [asking, setAsking] = useState(false)
  const dirty = JSON.stringify(draft) !== JSON.stringify(opened)
  const close = () => { if (!saving) { if (dirty) setAsking(true); else onClose() } }
  useEscape(close, !asking)

  const save = async () => {
    setSaving(true)
    setFailure('')
    const reason = await onSave(record)
    // The sheet closes only when the word was saved; otherwise everything typed stays.
    if (reason) { setFailure(reason); setSaving(false) }
  }

  const record = useMemo(() => normaliseWord({
    ...draft,
    chunks: draft.chunkText.split('|').map((c) => c.trim()).filter(Boolean),
    relatedWords: draft.relatedText.split(',').map((w) => w.trim()).filter(Boolean),
    trap: draft.trap === '' || draft.trap == null ? null : Number(draft.trap),
  }), [draft])

  const problems = validateWord(record, { bands })
  const set = (patch) => setDraft((current) => ({ ...current, ...patch }))
  const coach = coachFor({
    answer: record.word, chunks: record.chunks, trap: record.trap, strategy: record.strategy,
    why: record.why, hook: record.hook, hookNote: record.hookNote, related: record.relatedWords,
  })

  return (
    <div className="lhx-sp-sheet-wrap" role="dialog" aria-modal="true" aria-label="Edit spelling word">
      <LeaveGuard when={dirty && !saving} up="/admin" message="This word has changes that are not saved. If you leave now they are lost." />
      <button type="button" className="lhx-sp-scrim" onClick={close} aria-label="Close" />
      <div className="lhx-sp-sheet lhx-sp-editor">
        <span className="lhx-sp-grab" aria-hidden="true" />
        <h2 className="lhx-sp-sheet-title">{value.id ? `Edit "${value.word}"` : 'New spelling word'}</h2>

        <div className="lhx-sp-form">
          <label>
            Word
            <input value={draft.word} onChange={(e) => set({ word: e.target.value })} autoComplete="off" />
          </label>

          <div className="lhx-sp-form-row">
            <label>
              Grade
              <select value={draft.grade ?? ''} onChange={(e) => set({ grade: Number(e.target.value) })}>
                {[1, 2, 3, 4, 5, 6, 7].map((g) => <option key={g} value={g}>Grade {g}</option>)}
              </select>
            </label>
            <label>
              Chapter (band)
              <select value={draft.band} onChange={(e) => set({ band: e.target.value })}>
                <option value="">Choose…</option>
                {bandTable.map((band) => <option key={band.id} value={band.id}>{band.title}</option>)}
              </select>
            </label>
            <label>
              Difficulty
              <select value={draft.difficulty} onChange={(e) => set({ difficulty: e.target.value })}>
                {DIFFICULTIES.map((d) => <option key={d} value={d}>{d}</option>)}
              </select>
            </label>
          </div>

          <label>
            Context sentence — put <code>___</code> where the word goes
            <textarea
              rows={2}
              value={draft.contextSentence}
              onChange={(e) => set({ contextSentence: e.target.value })}
              placeholder="Our ___ helped us carry the water."
            />
          </label>
          {record.word && record.contextSentence && (
            <p className="lhx-sp-form-hint">
              After answering, the learner sees: <i>{fillGap(record.word, record.contextSentence)}</i>
            </p>
          )}

          <label>
            Recorded audio URL (optional — the device voice is used when empty)
            <input value={draft.audio || ''} onChange={(e) => set({ audio: e.target.value })} autoComplete="off" />
          </label>
          <button type="button" className="lhx-sp-admin-btn"
            onClick={() => speakWord(record.word, { audioUrl: record.audio })}>
            🔊 Preview the pronunciation
          </button>

          <fieldset className="lhx-sp-form-block">
            <legend>The cut (optional — most words need none)</legend>
            <label>
              Chunks, separated by <code>|</code>
              <input value={draft.chunkText} onChange={(e) => set({ chunkText: e.target.value })}
                placeholder="sep | a | rate" autoComplete="off" />
            </label>
            {/* The one automatable check, shown live: a cut that does not
                rebuild the word teaches a child a word that does not exist. */}
            {record.chunks.length > 0 && (
              <p className={`lhx-sp-form-check ${record.chunks.join('') === record.word ? 'is-ok' : 'is-bad'}`}>
                {record.chunks.join('') === record.word
                  ? `✓ rebuilds "${record.word}"`
                  : `✗ rebuilds "${record.chunks.join('')}", not "${record.word}"`}
              </p>
            )}

            <div className="lhx-sp-form-row">
              <label>
                Strategy
                <select value={draft.strategy || ''} onChange={(e) => set({ strategy: e.target.value || null })}>
                  <option value="">None</option>
                  {STRATEGIES.map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
              </label>
              <label>
                Trap — which chunk catches people
                <select value={draft.trap ?? ''} onChange={(e) => set({ trap: e.target.value === '' ? null : Number(e.target.value) })}>
                  <option value="">None</option>
                  {record.chunks.map((chunk, i) => <option key={i} value={i}>{i + 1}. {chunk}</option>)}
                </select>
              </label>
            </div>

            <label>
              Why people get it wrong
              <textarea rows={2} value={draft.why} onChange={(e) => set({ why: e.target.value })} />
            </label>

            <label>
              Memory hook (rare — leave empty rather than inventing one)
              <input value={draft.hook} onChange={(e) => set({ hook: e.target.value })} autoComplete="off" />
            </label>
            <label>
              What the hook means (required when there is a hook)
              <input value={draft.hookNote} onChange={(e) => set({ hookNote: e.target.value })} autoComplete="off" />
            </label>
            <label>
              Related words the same cut solves, comma separated
              <input value={draft.relatedText} onChange={(e) => set({ relatedText: e.target.value })} autoComplete="off" />
            </label>
          </fieldset>

        </div>

        {problems.length > 0 && (
          <div className="lhx-sp-form-problems" role="alert">
            <p><b>Fix these before saving</b></p>
            {problems.map((problem) => <p key={problem}>• {problem}</p>)}
          </div>
        )}

        {coach && (
          <div className="lhx-sp-form-preview">
            <p><b>The learner sees this cut</b></p>
            <div className="lhx-sp-chunks">
              {coach.chunks.map((chunk, i) => (
                <span key={i} className={`lhx-sp-chunk ${coach.trap === i ? 'is-trap' : ''}`}>{chunk}</span>
              ))}
            </div>
          </div>
        )}

        {failure && (
          <div className="lhx-sp-form-problems" role="alert">
            <p><b>Not saved.</b> {failure} What you typed is still here.</p>
          </div>
        )}

        <button type="button" className="lhx-sp-cta" disabled={problems.length > 0 || saving}
          onClick={save}>
          {saving ? 'Saving…' : problems.length ? `${problems.length} problem${problems.length > 1 ? 's' : ''} to fix` : 'Save'}
        </button>
        <button type="button" className="lhx-sp-ghost lhx-sp-wide" disabled={saving} onClick={close}>Cancel</button>
      </div>
      <ConfirmDialog
        open={asking}
        title="Leave without saving?"
        message={`Your changes to ${value.word ? `“${value.word}”` : 'this word'} are not saved.`}
        confirmLabel="Leave"
        cancelLabel="Keep editing"
        emphasis="cancel"
        onConfirm={() => { setAsking(false); onClose() }}
        onCancel={() => setAsking(false)}
      />
    </div>
  )
}

/* ── the learner preview ───────────────────────────────────────────── */

/**
 * What the learner actually gets — the real coach component, not a mock-up of
 * it. An admin previewing an approximation has not previewed anything.
 */
function LearnerPreview({ row, onClose }) {
  useEscape(onClose)
  const coach = coachFor({
    answer: row.word, chunks: row.chunks, trap: row.trap, strategy: row.strategy,
    why: row.why, hook: row.hook, hookNote: row.hookNote, related: row.relatedWords,
  }, { grade: row.grade })

  return (
    <div className="lhx-sp-sheet-wrap" role="dialog" aria-modal="true" aria-label="Learner preview">
      <button type="button" className="lhx-sp-scrim" onClick={onClose} aria-label="Close" />
      <div className="lhx-sp-sheet lhx-sp-editor">
        <span className="lhx-sp-grab" aria-hidden="true" />
        <h2 className="lhx-sp-sheet-title">Learner preview</h2>
        <p className="lhx-sp-sheet-sub">
          The sentence, and the coach shown after a miss.
        </p>

        <div className="lhx-sp-form-preview">
          <p><b>Before answering</b></p>
          <p className="lhx-sp-sentence">{row.contextSentence.split('___').map((part, i, all) => (
            <span key={i}>{part}{i < all.length - 1 && <b className="lhx-sp-gap">· · ·</b>}</span>
          ))}</p>
          <p><b>After answering</b></p>
          <p className="lhx-sp-sentence">{fillGap(row.word, row.contextSentence)}</p>
        </div>

        {coach
          ? <BreakItUpCoach coach={coach} attempt="" onDone={onClose} onSkip={onClose} />
          : <p className="lhx-sp-empty">This word has no cut, so a learner who misses it is shown the correct spelling and no coach.</p>}

        <button type="button" className="lhx-sp-ghost lhx-sp-wide" onClick={onClose}>Close</button>
      </div>
    </div>
  )
}
