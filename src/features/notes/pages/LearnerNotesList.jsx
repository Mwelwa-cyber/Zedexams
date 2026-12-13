// src/features/notes/pages/LearnerNotesList.jsx
//
// /notes — the REVISION HUB, rendered inside the learner shell (Notes is
// one of the four tabs).
//
// Three steps, so a learner never meets every note for the grade at once:
//
//   /notes                       → the subjects that have notes
//   /notes?subject=science       → Term 1 / 2 / 3 tabs for that subject,
//                                  and the chosen term's notes
//   tap a note                   → the reader, in Revise mode
//
// The page used to be one long list of every subject's notes. With the
// Grade 7 English, Science and Maths sets published it ran to dozens of
// rows, which read as "all the notes open at once".
//
// A note's term comes from `lib/hubTerms` (its own term field, then the
// subject screen's term order, then its numbered topic). Notes no rule can
// place show under every term as "Other notes" rather than disappearing.
// The subject opens on the term the subject screen would open on (the
// school calendar), and the URL carries both choices so back, the Android
// back button and a returning note all land on the same list.
//
// The hub lists ONLY reader-format notes — `noteFormat: 'study'` whose
// blocks pass `isReaderNote` — because the redesign retired the old note
// formats. The Conjunctions demo (the prototype's working note) stands in
// for English ONLY while no real English reader note exists; the moment
// one is published the demo leaves (both are "Conjunctions", so listing
// them together reads as a duplicate note).
//
// Search still runs across every subject and term at once — it is the
// quick way to a topic whose term the learner does not know.
import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import '../../../shared/styles/learnerTheme.css'
import '../notesHub.css'
import { useLearnerProfile } from '../hooks/useLearnerProfile'
import { useLearnerNotes } from '../hooks/useLearnerNotes'
import { useNoteProgressMap } from '../hooks/useNoteProgressMap'
import { useDownloadedNotes } from '../hooks/useDownloadedNotes'
import { NOTE_PROGRESS_STATUS } from '../lib/progress'
import { fetchNoteForCache } from '../hooks/useOfflineNote'
import { downloadForOffline } from '../../../offline/contentCache.js'
import { buildNoteSearchText, isReaderNote, matchesNoteSearch, reviseMinutes } from '../reader/readerCore'
import { coerceStudyBlocks } from '../lib/studySchema'
import { HUB_TERMS, assignNoteTerms } from '../lib/hubTerms'
import { NOTE_FORMAT, getGradeSubjects } from '../../../config/curriculum'
import { reportClientError } from '../../../utils/clientErrorReporting'
import { resolveLearnerCalendar } from '../../../utils/learnerCalendar'
import useDayKey, { dayKeyDate } from '../../../hooks/useDayKey'
import SeoHelmet from '../../../shared/components/SeoHelmet'
import Skeleton from '../../../shared/components/Skeleton'
import { useGoUp } from '../../../shared/hooks/useGoBack.js'
import LearnerBackButton from '../../../shared/components/LearnerBackButton'

// Per-subject row icon (the prototype gives each topic a small emoji
// tile; per-note art is a content field the pipeline can add later).
const SUBJECT_ICONS = {
  english: '🔗',
  mathematics: '🔢',
  'integrated-science': '🧪',
  'integrated science': '🧪',
  science: '🧪',
  'social-studies': '🌍',
  'social studies': '🌍',
  social: '🌍',
}

const subjectIcon = (subject) => SUBJECT_ICONS[String(subject || '').toLowerCase()] || '📘'
const subjectLabel = (subject) =>
  String(subject || '')
    .split('-')
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ')

/** The prototype's working note — a fixture, listed ONLY until real
 * English reader notes exist so the hub always demonstrates the
 * experience. Never listed beside a real note: the pipeline's first
 * English note IS Conjunctions, so both showing reads as a duplicate.
 * Term 2, where the owner's English plan places Conjunctions. */
const DEMO_ROW = {
  id: '__reader-demo__',
  icon: '🔗',
  title: 'Conjunctions — Joining Words',
  minutes: 2,
  to: '/notes/reader-preview?mode=revise',
  searchText: 'conjunctions joining words and but so because english',
  downloadable: false,
  term: 2,
}

/**
 * The subject screen's term order and term default, loaded through the
 * learnerHome front door on demand (as the reader's Up next card does) so
 * this page's chunk does not carry that feature's hooks and components.
 * Null until it arrives, or for good if it fails — the hub then files
 * notes by their own term field and numbered topic only.
 */
function useSubjectOrder() {
  const [state, setState] = useState({ order: null, settled: false })
  useEffect(() => {
    let stale = false
    import('../../learnerHome')
      .then((m) => { if (!stale) setState({ order: m, settled: true }) })
      .catch((err) => {
        reportClientError(err, 'notes.hubTermOrder')
        if (!stale) setState({ order: null, settled: true })
      })
    return () => { stale = true }
  }, [])
  return state
}

export function LearnerNotesList() {
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const { profile } = useLearnerProfile()
  const grade = profile?.grade

  const [search, setSearch] = useState('')
  const [saving, setSaving] = useState(null) // null | {done, total} | 'done'
  const [downloadingId, setDownloadingId] = useState(null)

  const { allNotes, loading, error, reload } = useLearnerNotes({ grade })
  const { progressById } = useNoteProgressMap()
  const { downloadedIds, refresh: refreshDownloads } = useDownloadedNotes()
  const { order, settled: orderSettled } = useSubjectOrder()

  // Reader-format notes only, with their honest revise time.
  //
  // The hub holds NO content — it is an index over the same `notes/*`
  // the Subjects doorway opens. Each row is a reference (the note id)
  // plus state (progress, downloaded); nothing here can drift from the
  // note because nothing here is authored.
  const baseRows = useMemo(
    () =>
      allNotes
        .filter((n) => n.noteFormat === NOTE_FORMAT.STUDY)
        .map((n) => ({ note: n, blocks: coerceStudyBlocks(n.blocks) }))
        .filter(({ blocks }) => isReaderNote(blocks))
        .map(({ note, blocks }) => ({
          id: note.id,
          subject: note.subject,
          topic: note.topic,
          rawTerm: note.term,
          icon: subjectIcon(note.subject),
          title: note.title,
          minutes: reviseMinutes(blocks),
          to: `/notes/${note.id}?mode=revise`,
          // Stamped on write; recomputed here for notes authored before
          // the field existed, by the same function that stamps it.
          searchText: note.searchText || buildNoteSearchText(note, blocks),
          downloadable: true,
        })),
    [allNotes],
  )

  const readerNotes = useMemo(() => {
    const terms = assignNoteTerms({
      rows: baseRows.map((r) => ({ id: r.id, subject: r.subject, title: r.title, topic: r.topic, term: r.rawTerm })),
      grade,
      order,
    })
    return baseRows.map((r) => ({ ...r, term: terms.get(r.id) ?? null }))
  }, [baseRows, grade, order])

  // Group by the grade's subject order; English leads (the demo lives there).
  const sections = useMemo(() => {
    // Subject OBJECTS for the grade. This used to take the band-wide LABEL
    // list and lowercase it ("Integrated Science" → "integrated science"),
    // which never equals the id notes are tagged with ("science"), so every
    // multi-word subject dropped out of the grade's order into the
    // catch-all below.
    const subjects = getGradeSubjects(grade) || []
    const bySubject = new Map()
    for (const row of readerNotes) {
      const key = String(row.subject || 'other').toLowerCase()
      if (!bySubject.has(key)) bySubject.set(key, [])
      bySubject.get(key).push(row)
    }
    const english = bySubject.get('english') || []
    bySubject.delete('english')
    const out = [{ key: 'english', label: 'English', rows: english.length > 0 ? english : [DEMO_ROW] }]
    for (const s of subjects) {
      const key = String(s.id).toLowerCase()
      if (key === 'english') continue
      if (bySubject.has(key)) {
        out.push({ key, label: s.label, rows: bySubject.get(key) })
        bySubject.delete(key)
      }
    }
    for (const [key, rows] of bySubject) out.push({ key, label: subjectLabel(key), rows })
    return out
  }, [readerNotes, grade])

  // The term a subject opens on: the subject screen's own default (the
  // school calendar; in the holidays, the term that just closed).
  const dayKey = useDayKey()
  const defaultTerm = useMemo(() => {
    if (!order?.resolveActiveTerm || !order?.calendarTermInputs) return 1
    const calendar = resolveLearnerCalendar(dayKeyDate(dayKey))
    return order.resolveActiveTerm(order.calendarTermInputs(calendar.recent)).term
  }, [order, dayKey])

  const q = search.trim()
  const subjectKey = params.get('subject')
  const openSection = !q && subjectKey ? sections.find((s) => s.key === subjectKey) : null

  const downloadableIds = readerNotes.map((r) => r.id)

  // Per-note download. The hub is where revision is planned, so a
  // learner picks the topics they will study without data — downloading
  // every note is the other button, not the only one.
  async function downloadOne(id) {
    if (!id || downloadingId) return
    setDownloadingId(id)
    try {
      await downloadForOffline({ type: 'note', id, fetcher: () => fetchNoteForCache(id) })
      await refreshDownloads()
    } catch (err) {
      reportClientError(err, 'notes.downloadOne')
    } finally {
      setDownloadingId(null)
    }
  }

  async function downloadAll() {
    if (saving || downloadableIds.length === 0) return
    setSaving({ done: 0, total: downloadableIds.length })
    let done = 0
    for (const id of downloadableIds) {
      try {
        await downloadForOffline({ type: 'note', id, fetcher: () => fetchNoteForCache(id) })
      } catch (err) {
        reportClientError(err, 'notes.downloadAll')
      }
      done += 1
      setSaving({ done, total: downloadableIds.length })
    }
    setSaving('done')
    await refreshDownloads()
  }

  const renderRow = (row) => {
    const learned = progressById[row.id]?.status === NOTE_PROGRESS_STATUS.COMPLETED
    const downloaded = downloadedIds.has(row.id)
    return (
      <div key={row.id} className="lhx-note-row">
        <button
          type="button"
          className="lhx-topic-row"
          onClick={() => navigate(row.to)}
        >
          <span className="lhx-topic-ic" aria-hidden="true">{row.icon}</span>
          <span style={{ flex: 1, minWidth: 0 }}>
            <span className="lhx-topic-name" style={{ display: 'block' }}>{row.title}</span>
            <span className="lhx-topic-sub" style={{ display: 'block' }}>
              {learned ? '✓ Learned' : 'Not learned yet'} · {row.minutes} min revise
              {downloaded && <span className="lhx-note-offline-badge"> · ⬇ Offline</span>}
            </span>
          </span>
          <span className="lhx-gc-chev" aria-hidden="true">›</span>
        </button>
        {row.downloadable && !downloaded && (
          <button
            type="button"
            className="lhx-note-dl"
            aria-label={`Download ${row.title} for offline`}
            disabled={downloadingId === row.id}
            onClick={() => downloadOne(row.id)}
          >
            {downloadingId === row.id ? '…' : '⬇'}
          </button>
        )}
      </div>
    )
  }

  if (openSection) {
    const urlTerm = Number(params.get('term'))
    const term = HUB_TERMS.includes(urlTerm) ? urlTerm : defaultTerm
    return (
      <SubjectTerms
        section={openSection}
        grade={grade}
        term={term}
        onTerm={(t) => {
          const next = new URLSearchParams(params)
          next.set('term', String(t))
          setParams(next, { replace: true })
        }}
        renderRow={renderRow}
        // Until the term order arrives a note's term is not known yet;
        // listing it under "Other notes" for a moment and then moving it
        // reads as the list jumping about.
        loading={loading || !orderSettled}
      />
    )
  }

  // Search reaches into the note (title, headings, key points) and runs
  // across every subject and term at once.
  const searchSections = q
    ? sections
        .map((s) => ({ ...s, rows: s.rows.filter((r) => matchesNoteSearch(r.searchText || r.title.toLowerCase(), q)) }))
        .filter((s) => s.rows.length > 0)
    : []

  // PUSH, so the back arrow and the Android back button return here.
  const openSubject = (key) => navigate(`/notes?subject=${encodeURIComponent(key)}`)

  return (
    <SubjectListShell grade={grade}>
      <input
        type="search"
        className="lhx-note-search"
        placeholder="🔍 Search topics… try 'conjunctions'"
        aria-label="Search notes"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
      />

      {loading ? (
        <div style={{ display: 'grid', gap: 12 }}>
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} height={68} className="lhx-skel" style={{ borderRadius: 20 }} />
          ))}
        </div>
      ) : (
        <>
          {error && allNotes.length === 0 && (
            <div className="lhx-card" style={{ padding: 16 }}>
              <p className="lhx-topic-sub">We hit a snag loading your notes.</p>
              <div style={{ height: 10 }} />
              <button type="button" className="lhx-btn lhx-btn-primary" onClick={reload}>Try again</button>
            </div>
          )}

          {q ? (
            <>
              {searchSections.map((section) => (
                <section key={section.key} className="lhx-section" aria-label={section.label}>
                  <div className="lhx-section-head">
                    <h2 className="lhx-section-title">{section.label}</h2>
                  </div>
                  <div className="lhx-note-grid" style={{ display: 'grid', gap: 10 }}>
                    {section.rows.map(renderRow)}
                  </div>
                </section>
              ))}
              {searchSections.length === 0 && (
                <p className="lhx-topic-sub" style={{ textAlign: 'center', marginTop: 8 }}>
                  Nothing matches “{q}” yet.
                </p>
              )}
            </>
          ) : (
            <section className="lhx-section" aria-label="Subjects">
              <div className="lhx-section-head">
                <h2 className="lhx-section-title">Pick a subject</h2>
              </div>
              <div className="lhx-note-grid" style={{ display: 'grid', gap: 10 }}>
                {sections.map((section) => (
                  <button
                    key={section.key}
                    type="button"
                    className="lhx-topic-row"
                    onClick={() => openSubject(section.key)}
                  >
                    <span className="lhx-topic-ic" aria-hidden="true">{subjectIcon(section.key)}</span>
                    <span style={{ flex: 1, minWidth: 0 }}>
                      <span className="lhx-topic-name" style={{ display: 'block' }}>{section.label}</span>
                      <span className="lhx-topic-sub" style={{ display: 'block' }}>
                        {section.rows.length} {section.rows.length === 1 ? 'note' : 'notes'} · by term
                      </span>
                    </span>
                    <span className="lhx-gc-chev" aria-hidden="true">›</span>
                  </button>
                ))}
              </div>
            </section>
          )}

          {downloadableIds.length > 0 && (
            <button
              type="button"
              className="lhx-btn lhx-btn-block"
              style={{ background: 'var(--lhx-card)', color: 'var(--lhx-indigo-text)', boxShadow: 'var(--lhx-shadow)' }}
              onClick={downloadAll}
              disabled={!!saving && saving !== 'done'}
            >
              {saving === 'done'
                ? '✓ Notes saved for offline'
                : saving
                  ? `Saving ${saving.done} / ${saving.total}…`
                  : '💾 Download all notes for offline'}
            </button>
          )}
        </>
      )}
    </SubjectListShell>
  )
}

/**
 * The first step's header. Its own component so its "Back to Home" arrow
 * declares Home as the page's "up" only while this step shows — the
 * subject step declares Notes instead (navHistoryCore.declarePageParent).
 *
 * Fragment root, like every learner page: `.lhx-page` is a flex column
 * with the design system's 20px gap, and only DIRECT children receive it.
 * A wrapper div here collapsed the whole hub into one unspaced stack.
 */
function SubjectListShell({ grade, children }) {
  const goUp = useGoUp('/dashboard')
  return (
    <>
      <SeoHelmet title="Notes" path="/notes" noIndex />
      <div className="lhx-back-row">
        <LearnerBackButton label="Back to Home" onClick={goUp} />
        <div>
          <div className="lhx-back-title">Notes</div>
          <div className="lhx-back-sub">Quick revision{grade ? ` · Grade ${grade}` : ''}</div>
        </div>
      </div>
      {children}
    </>
  )
}

/** Step two: one subject, the Term 1/2/3 tabs, and the chosen term's notes. */
function SubjectTerms({ section, grade, term, onTerm, renderRow, loading }) {
  const goUp = useGoUp('/notes')
  const termRows = section.rows.filter((r) => r.term === term)
  const otherRows = section.rows.filter((r) => r.term == null)
  return (
    <>
      <SeoHelmet title={`${section.label} notes`} path="/notes" noIndex />
      <div className="lhx-back-row">
        <LearnerBackButton label="Back to Notes" onClick={goUp} />
        <div>
          <div className="lhx-back-title">{section.label}</div>
          <div className="lhx-back-sub">Notes{grade ? ` · Grade ${grade}` : ''} · Term {term}</div>
        </div>
      </div>

      <div className="lhx-terms" role="tablist" aria-label="School terms">
        {HUB_TERMS.map((t) => (
          <button
            key={t}
            type="button"
            role="tab"
            aria-selected={term === t}
            className="lhx-term-tab"
            onClick={() => onTerm(t)}
          >
            Term {t}
          </button>
        ))}
      </div>

      {loading ? (
        <div style={{ display: 'grid', gap: 12 }}>
          {Array.from({ length: 3 }).map((_, i) => (
            <Skeleton key={i} height={68} className="lhx-skel" style={{ borderRadius: 20 }} />
          ))}
        </div>
      ) : (
      <section className="lhx-section" aria-label={`${section.label} notes for Term ${term}`}>
        {termRows.length > 0 ? (
          <div className="lhx-note-grid" style={{ display: 'grid', gap: 10 }}>
            {termRows.map(renderRow)}
          </div>
        ) : (
          <p className="lhx-topic-sub">No {section.label} notes for Term {term} yet. Try another term.</p>
        )}
      </section>
      )}

      {!loading && otherRows.length > 0 && (
        <section className="lhx-section" aria-label={`Other ${section.label} notes`}>
          <div className="lhx-section-head">
            <h2 className="lhx-section-title">Other notes</h2>
          </div>
          <div className="lhx-note-grid" style={{ display: 'grid', gap: 10 }}>
            {otherRows.map(renderRow)}
          </div>
        </section>
      )}
    </>
  )
}
