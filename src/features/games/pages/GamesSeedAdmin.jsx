import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { GAMES_SEED } from '../../../data/gamesSeed'
import {
  deleteGameForever,
  importSeedGame,
  listAllGamesForAdmin,
  listGameTombstonesForAdmin,
  setGameActive,
  updateGameFromSeed,
} from '../services/gamesService'
import {
  STATUS,
  STATUS_HINT,
  STATUS_LABEL,
  buildRows,
  deleteConfirmCopy,
  describeChanges,
  describeOne,
  describeReason,
  describeSummary,
  filterRows,
  isRestorableRow,
  isUpdatableRow,
  needsTypedConfirmation,
  partitionSelection,
  plainName,
  selectMissingIds,
  summariseResults,
  typeLabel,
  typedConfirmationAccepted,
  updateConfirmCopy,
  TYPE_TO_CONFIRM_WORD,
} from '../lib/gamesSeedAdminCore'
import SeoHelmet from '../../../shared/components/SeoHelmet'
import ActionMenu from '../../../shared/components/ActionMenu'
import ConfirmDialog from '../../../shared/components/ConfirmDialog'
import ContentLoadError from '../../../shared/components/ContentLoadError'
import { useToast } from '../../../shared/components/Toast'
import { isNativePlatform } from '../../../utils/runtime'

/**
 * Admin → /admin/games-seed — the games management screen.
 *
 * It compares the curated SEED catalogue (`src/data/gamesSeed.js`, a
 * bundled array) against the LIVE `games` collection in Firestore, and
 * offers the four actions that move a game between those states:
 *
 *     [ Select games not added ] [ Clear selection ] [ Add selected ] [ Delete selected ]
 *
 * A live game also has **Update from the app's copy** in its row menu, shown
 * only when its record is behind the bundled copy (the row reads "Update
 * ready"). It writes just the fields that differ, never the on/off switch,
 * and deletes nothing: the way to deliver a wording fix made in the seed
 * without deleting the game and restoring it.
 *
 * ── The two actions that must never be confused ─────────────────────────
 *
 * **Clear selection** unchecks boxes. It touches no data, ever. It was
 * previously labelled just "Clear", which reads as "clear the games" — the
 * one misreading that would be catastrophic on a screen that now also
 * deletes.
 *
 * **Delete selected** permanently removes Firestore records, behind a
 * confirmation (and, past five games, a typed DELETE). A deleted game
 * DISAPPEARS from this list and moves to the Deleted tab.
 *
 * That last part was not the first design and the first design was wrong.
 * A deleted game used to stay in the list reading "Not imported", on the
 * reasoning that the list is the seed catalogue and the seed entry really
 * does still exist. True, and beside the point: an admin who deletes a
 * game and still finds it sitting in the list has been told by the screen
 * that the deletion did not take. Deleted means gone from the list you
 * look at. It is still RESTORABLE — the seed is a file in the bundle and
 * nothing at runtime can change it — but you go to the Deleted tab to do
 * that, deliberately, rather than tripping over it every time you scroll.
 *
 * Nothing is selected by default and no action runs without an explicit
 * selection, so there is no path here that acts on the whole catalogue.
 *
 * Every decision on this screen (statuses, filtering, which action applies
 * to which selection, the confirmation copy, the result counts) lives in
 * `lib/gamesSeedAdminCore.js` under plain node. This file is the wiring.
 */

const STATUS_PILL = {
  [STATUS.LIVE]: 'bg-emerald-100 text-emerald-800',
  [STATUS.INACTIVE]: 'bg-amber-100 text-amber-900',
  [STATUS.NOT_IMPORTED]: 'bg-sky-100 text-sky-800',
  [STATUS.DELETED]: 'bg-rose-100 text-rose-800',
  [STATUS.UNKNOWN]: 'bg-slate-100 text-slate-600',
}

const STATUS_FILTERS = [
  { value: 'all', label: 'All' },
  { value: STATUS.LIVE, label: STATUS_LABEL[STATUS.LIVE] },
  { value: STATUS.INACTIVE, label: STATUS_LABEL[STATUS.INACTIVE] },
  { value: STATUS.NOT_IMPORTED, label: STATUS_LABEL[STATUS.NOT_IMPORTED] },
  // Last, and separated by its own count: the Deleted tab is where a
  // deletion goes, not a state the main list mixes in.
  { value: STATUS.DELETED, label: STATUS_LABEL[STATUS.DELETED] },
]

const BTN = 'min-h-[44px] px-3 py-2 rounded-xl font-bold text-sm border theme-border theme-text hover:bg-slate-50 disabled:opacity-50 disabled:cursor-not-allowed'

export default function GamesSeedAdmin() {
  const navigate = useNavigate()
  const toast = useToast()
  const [existing, setExisting] = useState(null)   // id -> live doc summary | null while loading/failed
  const [tombstones, setTombstones] = useState(null) // id -> deletion record | null
  const [loadError, setLoadError] = useState(false)
  const [loading, setLoading] = useState(true)
  const [selected, setSelected] = useState(() => new Set())
  const [busy, setBusy] = useState(null)           // 'import' | 'delete' | `row:${id}` | null
  const [result, setResult] = useState(null)       // { kind, rows, summary }
  const [confirm, setConfirm] = useState(null)     // { rows } for a pending deletion
  const [updating, setUpdating] = useState(null)   // the row of a pending update from the app's copy
  const [typed, setTyped] = useState('')

  // Filters and search live in the address, so coming back finds the same list.
  const [params, setParams] = useSearchParams()
  const setParam = useCallback((key, value) => setParams((current) => {
    const next = new URLSearchParams(current)
    if (value && value !== 'all') next.set(key, value)
    else next.delete(key)
    return next
  }, { replace: true }), [setParams])
  const statusFilter = STATUS_FILTERS.some((f) => f.value === params.get('status')) ? params.get('status') : 'all'
  const gradeFilter = params.get('grade') || 'all'
  const subjectFilter = params.get('subject') || 'all'
  const typeFilter = params.get('type') || 'all'
  const search = params.get('q') || ''

  /**
   * Re-read the live collection. Called on mount and after every write, so
   * the statuses on screen are the ones Firestore last reported rather
   * than a local guess about what a write did.
   */
  const refresh = useCallback(async () => {
    setLoading(true)
    try {
      // Both reads, together. A row's status is a function of the pair —
      // no live doc AND a tombstone is "Deleted", no live doc and no
      // tombstone is "Not imported" — so loading one without the other
      // would render deleted games as importable again.
      const [map, stones] = await Promise.all([
        listAllGamesForAdmin(),
        listGameTombstonesForAdmin(),
      ])
      setExisting(map)
      setTombstones(stones)
      setLoadError(false)
      return map
    } catch (err) {
      console.error('GamesSeedAdmin: failed to load the live games collection', err)
      // Deliberately left as null rather than {}: an empty map would render
      // 47 games as "Not imported" and invite an import over 47 live ones.
      setExisting(null)
      setTombstones(null)
      setLoadError(true)
      return null
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { refresh() }, [refresh])

  const deletedIds = useMemo(
    () => new Set(Object.keys(tombstones || {})),
    [tombstones],
  )
  const rows = useMemo(
    () => buildRows({ seed: GAMES_SEED, existing, deletedIds }),
    [existing, deletedIds],
  )
  // Everything the list can reach WITHOUT opening the Deleted tab. The
  // header count is drawn from this, so "0 of 45" stops counting games
  // that are no longer part of the catalogue an admin manages.
  const activeRows = useMemo(
    () => rows.filter((r) => r.status !== STATUS.DELETED),
    [rows],
  )
  const deletedRows = useMemo(
    () => rows.filter((r) => r.status === STATUS.DELETED),
    [rows],
  )

  const grades = useMemo(
    () => [...new Set(rows.map((r) => r.grade).filter((g) => g != null))].sort((a, b) => a - b),
    [rows],
  )
  const subjects = useMemo(
    () => [...new Set(rows.map((r) => r.subject).filter(Boolean))].sort(),
    [rows],
  )
  const types = useMemo(
    () => [...new Set(rows.map((r) => r.type).filter(Boolean))].sort(),
    [rows],
  )

  const visible = useMemo(
    () => filterRows(rows, {
      status: statusFilter, grade: gradeFilter, subject: subjectFilter, type: typeFilter, search,
    }),
    [rows, statusFilter, gradeFilter, subjectFilter, typeFilter, search],
  )

  const partition = useMemo(
    () => partitionSelection({ rows, visibleRows: visible, selectedIds: selected }),
    [rows, visible, selected],
  )

  const running = busy !== null
  const importable = partition.importable
  const deletable = partition.deletable
  const restorable = partition.restorable

  /* ── selection ─────────────────────────────────────────────────── */

  function toggle(id) {
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  // "Clear selection" — unchecks boxes and NOTHING else. No Firestore call
  // is reachable from this function; that is the point of it.
  function clearSelection() {
    setSelected(new Set())
  }

  // Only seed entries with no Firestore record, and only among the rows on
  // screen — so it obeys the filters rather than quietly reaching past them.
  function selectMissing() {
    if (!existing) return
    setSelected(new Set(selectMissingIds(visible)))
  }

  const allVisibleSelected = visible.length > 0 && visible.every((r) => selected.has(r.id))
  const someVisibleSelected = visible.some((r) => selected.has(r.id))

  function toggleSelectAllVisible() {
    setSelected((prev) => {
      const next = new Set(prev)
      if (allVisibleSelected) visible.forEach((r) => next.delete(r.id))
      else visible.forEach((r) => next.add(r.id))
      return next
    })
  }

  /** Say what happened: one game as a message, several as a message and a list. */
  function finish(kind, out) {
    const summary = summariseResults(out)
    const text = out.length === 1
      ? describeOne(kind, out[0])
      : `${describeSummary(kind, summary).filter((line, i) => i === 0 || !line.startsWith('0 ')).join(', ')}.`
    if (summary.failed) toast.error(text)
    else toast.success(text)
    setResult(out.length > 1 ? { kind, rows: out, summary } : null)
  }

  /* ── import ────────────────────────────────────────────────────── */

  /**
   * Import every row in `target` (the selected not-imported games by
   * default; the Restore button passes the deleted ones instead).
   *
   * Call it as `runImport()`, never as a bare `onClick={runImport}` — a
   * handler reference is invoked with the click EVENT, which would arrive
   * here as `target` and silently skip the default. The spec catches it.
   */
  async function runImport(target = importable) {
    if (!target.length || running) return
    setBusy('import')
    setResult(null)
    const kind = target.every(isRestorableRow) ? 'restore' : 'import'
    const out = []
    for (const row of target) {
      // The transaction inside importSeedGame re-checks Firestore, so a
      // row that went live in another tab since this page loaded comes
      // back 'skipped' rather than being written over.
      const r = await importSeedGame(row.seed)
      out.push({ ...r, title: row.title })
      if (target.length > 1) setResult({ kind, running: true, rows: [...out], summary: summariseResults(out) })
    }
    await refresh()
    setSelected(new Set())
    setBusy(null)
    finish(kind, out)
  }

  /**
   * Import (or restore) ONE game from its row menu. The service clears the
   * tombstone in the same transaction, so a restored game comes back on
   * the main list and leaves the Deleted tab in one write.
   */
  async function importOne(row) {
    if (running) return
    setBusy(`row:${row.id}`)
    const r = await importSeedGame(row.seed)
    await refresh()
    setBusy(null)
    finish(isRestorableRow(row) ? 'restore' : 'import', [{ ...r, title: row.title }])
  }

  /* ── delete ────────────────────────────────────────────────────── */

  function askDelete(rowsToDelete) {
    if (!rowsToDelete.length || running) return
    setTyped('')
    setConfirm({ rows: rowsToDelete })
  }

  async function runDelete() {
    const target = confirm?.rows || []
    if (!target.length) return
    setBusy('delete')
    const out = []
    for (const row of target) {
      const r = await deleteGameForever(row.id, {
        title: row.title, type: row.type, grade: row.grade, subject: row.subject,
      })
      out.push({ ...r, title: row.title })
      if (target.length > 1) setResult({ kind: 'delete', running: true, rows: [...out], summary: summariseResults(out) })
    }
    await refresh()
    setSelected((prev) => {
      const next = new Set(prev)
      out.filter((r) => r.outcome !== 'failed').forEach((r) => next.delete(r.id))
      return next
    })
    setConfirm(null)
    setTyped('')
    setBusy(null)
    finish('delete', out)
  }

  /* ── per-row actions ───────────────────────────────────────────── */

  async function toggleActive(row) {
    if (running) return
    setBusy(`row:${row.id}`)
    const turnOn = row.status !== STATUS.LIVE
    const r = await setGameActive(row.id, turnOn)
    await refresh()
    setBusy(null)
    finish(turnOn ? 'on' : 'off', [{ ...r, title: row.title }])
  }

  /* ── update from the app's copy ────────────────────────────────── */

  /**
   * Bring ONE live game up to date with the copy built into the app. Asked
   * first, because it rewrites what learners see; the service then writes
   * only the fields that differ and never the on/off switch.
   */
  function askUpdate(row) {
    if (running || !isUpdatableRow(row)) return
    setUpdating(row)
  }

  async function runUpdate() {
    const row = updating
    if (!row) return
    setBusy('update')
    setResult(null)
    const r = await updateGameFromSeed(row.seed)
    await refresh()
    setUpdating(null)
    setBusy(null)
    finish('update', [{ ...r, title: row.title }])
  }

  const updateCopy = updating ? updateConfirmCopy(updating) : null

  const copy = confirm ? deleteConfirmCopy(confirm.rows) : null
  const mustType = !!confirm && needsTypedConfirmation(confirm.rows.length)
  const canConfirm = !mustType || typedConfirmationAccepted(typed)

  return (
    <div className="max-w-4xl mx-auto p-4 sm:p-6">
      <SeoHelmet title="Games · Admin" noIndex />
      <h1 className="text-2xl font-black mb-1">Games</h1>
      <p className="theme-text-muted text-sm mb-6">
        Turn games on or off for learners. A deleted game that came with the app can be
        brought back from <strong>Deleted</strong>.
      </p>

      {loadError && (
        <ContentLoadError
          className="mb-5"
          title="The games did not load"
          message="Check your internet. Nothing can be changed here until they load."
          onRetry={refresh}
        />
      )}

      {/* ── toolbar ──────────────────────────────────────────────── */}
      <div className="theme-card border theme-border rounded-2xl p-5 mb-4">
        <div className="flex items-center justify-between flex-wrap gap-3">
          <div>
            <p className="font-black text-lg" data-testid="selection-count">
              {selected.size} of {activeRows.length} games selected
            </p>
            <p className="text-sm theme-text-muted">
              {visible.length === activeRows.length
                ? 'All games are shown'
                : `Showing ${visible.length} of ${activeRows.length}`}
              {deletedRows.length > 0 && (
                <> · {deletedRows.length} deleted</>
              )}
              {partition.hidden.length > 0 && (
                <span className="text-amber-700 font-bold">
                  {' '}· {partition.hidden.length} selected {partition.hidden.length === 1 ? 'game is' : 'games are'} hidden by the filters
                </span>
              )}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={running || !existing} onClick={selectMissing} className={BTN}>
              Select games not added
            </button>
            <button
              type="button"
              disabled={running || selected.size === 0}
              onClick={clearSelection}
              className={BTN}
            >
              Clear selection
            </button>
            <button
              type="button"
              disabled={running || importable.length === 0}
              onClick={() => runImport()}
              title={importable.length === 0 ? 'Select a game that is not added yet' : undefined}
              className="min-h-[44px] px-4 py-2 rounded-xl font-black text-white bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-600 hover:to-teal-600 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {busy === 'import' ? 'Adding…' : `Add selected${importable.length ? ` (${importable.length})` : ''}`}
            </button>
            {/* Deliberately NOT the same visual treatment as Import: outlined
                and red, so the destructive action never reads as the
                routine one at a glance. */}
            <button
              type="button"
              disabled={running || deletable.length === 0}
              onClick={() => askDelete(deletable)}
              title={deletable.length === 0 ? 'Select a game that is on or off' : undefined}
              className="min-h-[44px] px-4 py-2 rounded-xl font-black text-rose-700 border-2 border-rose-300 bg-white hover:bg-rose-50 disabled:opacity-40 disabled:cursor-not-allowed"
            >
              {busy === 'delete' ? 'Deleting…' : `Delete selected${deletable.length ? ` (${deletable.length})` : ''}`}
            </button>
            {/* Only on the Deleted tab, where it is the one thing you came
                to do. It is the same write as Import; the label is what
                differs, because undoing a deletion is not the same act as
                adding something new. */}
            {restorable.length > 0 && (
              <button
                type="button"
                disabled={running}
                onClick={() => runImport(restorable)}
                className="min-h-[44px] px-4 py-2 rounded-xl font-black text-sky-800 border-2 border-sky-300 bg-white hover:bg-sky-50 disabled:opacity-40 disabled:cursor-not-allowed"
              >
                {busy === 'import' ? 'Bringing back…' : `Bring back selected (${restorable.length})`}
              </button>
            )}
          </div>
        </div>

        {/* A mixed selection is not refused — it is explained, and each
            button says exactly how much of the selection it will act on. */}
        {partition.mixed && (
          <p className="mt-3 text-sm text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">
            <strong>Add selected</strong> adds only the {importable.length}{' '}
            {importable.length === 1 ? 'game that is' : 'games that are'} not added yet.{' '}
            <strong>Delete selected</strong> deletes only the {deletable.length}{' '}
            {deletable.length === 1 ? 'game that is' : 'games that are'} already added.
          </p>
        )}
      </div>

      {/* ── result ───────────────────────────────────────────────── */}
      {result && (
        <div className="theme-card border theme-border rounded-2xl overflow-hidden mb-4" data-testid="bulk-result">
          <div className="px-5 py-3 border-b theme-border flex items-center justify-between flex-wrap gap-2">
            <p className="font-black">
              {result.running ? 'Working…' : { delete: 'Games deleted', restore: 'Games brought back' }[result.kind] || 'Games added'}
            </p>
            <p className="text-sm theme-text-muted flex flex-wrap gap-x-4">
              {describeSummary(result.kind, result.summary).map((line, i) => (
                <span key={line} className={i === 0 ? 'font-black theme-text' : (result.summary.failed > 0 && i === 2 ? 'font-black text-rose-700' : '')}>
                  {line}
                </span>
              ))}
            </p>
          </div>
          <ul className="divide-y theme-border">
            {result.rows.map((r) => (
              <li key={r.id} className="flex items-center gap-3 px-5 py-2.5 text-sm">
                <span className={r.outcome === 'ok' ? 'text-emerald-600' : r.outcome === 'skipped' ? 'text-slate-400' : 'text-rose-600'}>
                  {r.outcome === 'ok' ? '✓' : r.outcome === 'skipped' ? '–' : '✗'}
                </span>
                <span className="min-w-0 flex-1 break-words font-bold theme-text">{r.title}</span>
                {r.outcome !== 'ok' && (
                  <span className={r.outcome === 'failed' ? 'text-rose-700 text-xs' : 'text-slate-500 text-xs'}>
                    {describeReason(r)}
                  </span>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* ── filters + search ─────────────────────────────────────── */}
      <div className="theme-card border theme-border rounded-2xl p-4 mb-4 flex flex-wrap items-center gap-2">
        <div className="flex w-full flex-wrap gap-1.5">
          {STATUS_FILTERS.map((f) => (
            <button
              key={f.value}
              type="button"
              onClick={() => setParam('status', f.value)}
              aria-pressed={statusFilter === f.value}
              className={`min-h-[40px] rounded-xl border theme-border px-3 py-1.5 text-sm font-bold ${statusFilter === f.value ? 'bg-slate-800 text-white' : 'theme-text hover:bg-slate-50'}`}
            >
              {f.label}
            </button>
          ))}
        </div>
        <label className="sr-only" htmlFor="games-search">Search games</label>
        <input
          id="games-search"
          type="search"
          value={search}
          onChange={(e) => setParam('q', e.target.value)}
          placeholder="Search games…"
          className="flex-1 min-w-[180px] px-3 py-2 rounded-xl border theme-border text-sm"
        />
        <select
          aria-label="Grade"
          value={gradeFilter}
          onChange={(e) => setParam('grade', e.target.value)}
          className="theme-input px-3 py-2 rounded-xl border theme-border text-sm font-bold"
        >
          <option value="all">All grades</option>
          {grades.map((g) => <option key={g} value={g}>Grade {g}</option>)}
        </select>
        <select
          aria-label="Subject"
          value={subjectFilter}
          onChange={(e) => setParam('subject', e.target.value)}
          className="theme-input px-3 py-2 rounded-xl border theme-border text-sm font-bold"
        >
          <option value="all">All subjects</option>
          {subjects.map((s) => <option key={s} value={s}>{plainName(s)}</option>)}
        </select>
        <select
          aria-label="Kind of game"
          value={typeFilter}
          onChange={(e) => setParam('type', e.target.value)}
          className="theme-input px-3 py-2 rounded-xl border theme-border text-sm font-bold"
        >
          <option value="all">All kinds</option>
          {types.map((t) => <option key={t} value={t}>{typeLabel(t)}</option>)}
        </select>
      </div>

      {/* ── list ─────────────────────────────────────────────────── */}
      <div className="theme-card border theme-border rounded-2xl mb-5">
        <div className="flex items-center gap-3 px-4 sm:px-5 py-3 border-b theme-border bg-slate-50/60 rounded-t-2xl">
          <input
            type="checkbox"
            checked={allVisibleSelected}
            ref={(el) => { if (el) el.indeterminate = !allVisibleSelected && someVisibleSelected }}
            disabled={running || visible.length === 0}
            onChange={toggleSelectAllVisible}
            aria-label={`Select all ${visible.length} shown`}
            className="h-4 w-4 accent-emerald-600"
          />
          <span className="text-sm font-bold theme-text">
            Select all {visible.length} shown
          </span>
        </div>
        {loading && <p className="px-5 py-6 text-sm theme-text-muted">Loading games…</p>}
        {!loading && visible.length === 0 && (
          <p className="px-5 py-6 text-sm theme-text-muted">
            {statusFilter === STATUS.DELETED
              ? 'Nothing has been deleted. A game you delete comes here, and you can bring it back.'
              : 'No games match. Try another word or another list.'}
          </p>
        )}
        <ul className="divide-y theme-border">
          {!loading && visible.map((row) => {
            const checked = selected.has(row.id)
            const rowBusy = busy === `row:${row.id}`
            return (
              <li key={row.id} className="flex items-start gap-3 px-4 sm:px-5 py-3 text-sm hover:bg-slate-50">
                <input
                  type="checkbox"
                  checked={checked}
                  disabled={running}
                  onChange={() => toggle(row.id)}
                  aria-label={row.title}
                  className="mt-0.5 h-5 w-5 shrink-0 accent-emerald-600"
                />
                {/* The name wraps and is never cut short; everything about the
                    game sits under it, so a phone shows all of it. */}
                <div className="min-w-0 flex-1 sm:flex sm:items-start sm:gap-3">
                  <span className="block min-w-0 break-words font-bold theme-text sm:flex-1">{row.title}</span>
                  <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs theme-text-muted sm:mt-0 sm:justify-end">
                    <span>
                      {[row.grade != null && `Grade ${row.grade}`, plainName(row.subject), typeLabel(row.type), !row.inSeed && 'made by an admin'].filter(Boolean).join(' · ')}
                    </span>
                    {isUpdatableRow(row) && (
                      // The live record is behind the copy built into the app.
                      // Said on the row so an admin can see which games it is
                      // without opening every menu.
                      <span
                        title={`The app has a newer ${describeChanges(row.changes)}`}
                        className="rounded-full px-2 py-0.5 text-[11px] font-bold bg-indigo-100 text-indigo-800 whitespace-nowrap"
                      >
                        Update ready
                      </span>
                    )}
                    <span
                      title={STATUS_HINT[row.status]}
                      className={`rounded-full px-2 py-0.5 text-[11px] font-bold whitespace-nowrap ${STATUS_PILL[row.status]}`}
                    >
                      {rowBusy ? 'Working…' : STATUS_LABEL[row.status]}
                    </span>
                  </span>
                </div>
                <ActionMenu
                  ariaLabel={`Actions for ${row.title}`}
                  label={<span aria-hidden="true">⋮</span>}
                  buttonClassName="shrink-0 min-h-[44px] min-w-[44px] rounded-lg border theme-border font-black leading-none"
                  disabled={running}
                  items={[
                    row.status === STATUS.LIVE && {
                      label: 'Preview as a learner',
                      onSelect: () => (isNativePlatform()
                        ? navigate(`/games/play/${row.id}`)
                        : window.open(`/games/play/${row.id}`, '_blank', 'noopener')),
                    },
                    row.status === STATUS.LIVE && {
                      label: 'Turn off',
                      hint: 'Hides it from learners. You can turn it on again',
                      onSelect: () => toggleActive(row),
                    },
                    row.status === STATUS.INACTIVE && {
                      label: 'Turn on',
                      hint: 'Shows it to learners again',
                      onSelect: () => toggleActive(row),
                    },
                    isUpdatableRow(row) && {
                      label: 'Update this game',
                      hint: `Uses the newer ${describeChanges(row.changes)} from the app. Nothing is deleted`,
                      onSelect: () => askUpdate(row),
                    },
                    row.status === STATUS.NOT_IMPORTED && row.inSeed && {
                      label: 'Add this game',
                      onSelect: () => importOne(row),
                    },
                    // Restoring is the same write as importing — the seed
                    // entry never went anywhere — but it is a different
                    // act, so it gets a different word.
                    isRestorableRow(row) && {
                      label: 'Bring this game back',
                      hint: 'Learners can play it again',
                      onSelect: () => importOne(row),
                    },
                    (row.status === STATUS.LIVE || row.status === STATUS.INACTIVE) && {
                      label: 'Delete',
                      hint: row.inSeed ? 'Removes the game. You can bring it back from Deleted' : 'Removes the game for good',
                      danger: true,
                      onSelect: () => askDelete([row]),
                    },
                  ].filter(Boolean)}
                />
              </li>
            )
          })}
        </ul>
      </div>

      <ConfirmDialog
        open={!!updating}
        title={updateCopy?.title || ''}
        confirmLabel={busy === 'update' ? 'Updating…' : 'Update the game'}
        cancelLabel="Cancel"
        variant="primary"
        loading={busy === 'update'}
        onCancel={() => { if (busy !== 'update') setUpdating(null) }}
        onConfirm={() => runUpdate()}
        message={updateCopy && (
          <div className="space-y-2">
            <p>{updateCopy.body}</p>
            <p className="text-xs">{updateCopy.note}</p>
          </div>
        )}
      />

      <ConfirmDialog
        open={!!confirm}
        title={copy?.title || ''}
        confirmLabel={busy === 'delete' ? 'Deleting…' : 'Delete'}
        cancelLabel="Cancel"
        variant="danger"
        loading={busy === 'delete'}
        confirmDisabled={!canConfirm}
        onCancel={() => { if (busy !== 'delete') { setConfirm(null); setTyped('') } }}
        onConfirm={() => { if (canConfirm) runDelete() }}
        message={copy && (
          <div className="space-y-2">
            <p>{copy.body}</p>
            <ul className="list-disc pl-5">
              {copy.names.map((n) => <li key={n}>{n}</li>)}
              {copy.more > 0 && <li>…and {copy.more} more</li>}
            </ul>
            <p className="text-xs">{copy.note}</p>
            {mustType && (
              <label className="block pt-1">
                <span className="font-bold theme-text">Type {TYPE_TO_CONFIRM_WORD} to confirm</span>
                <input
                  type="text"
                  value={typed}
                  onChange={(e) => setTyped(e.target.value)}
                  aria-label={`Type ${TYPE_TO_CONFIRM_WORD} to confirm`}
                  className="mt-1 w-full px-3 py-2 rounded-xl border-2 border-rose-300 text-sm"
                />
              </label>
            )}
          </div>
        )}
      />
    </div>
  )
}
