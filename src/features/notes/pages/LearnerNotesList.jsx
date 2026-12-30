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
//   tap a note                   → the reader: Learn for a topic not
//                                  learned yet (the guided read, the only
//                                  mode that records progress), Revise
//                                  for one already learned
//
// The page used to be one long list of every subject's notes. With the
// Grade 7 English, Science and Maths sets published it ran to dozens of
// rows, which read as "all the notes open at once".
//
// A note's term comes from `lib/hubTerms` (its own term field, then the
// subject screen's term order, then its numbered topic). Notes no rule can
// place show under every term as "Other notes" rather than disappearing.
// The subject opens on the term the subject screen would open on (the
// term Home counts, or the nearest one with a note when that has none), and
// the URL carries both choices so back, the Android back button and a
// returning note all land on the same list.
//
// The page lists notes and never shows their words, so it works from the
// small list the server keeps (hooks/useLearnerNotes.js, lib/hubNote.js).
//
// The hub lists ONLY reader-format notes — `noteFormat: 'study'` whose
// blocks pass `isReaderNote` — because the redesign retired the old note
// formats. The Conjunctions demo (the prototype's working note) stands in
// for English ONLY while no real English reader note exists; the moment
// one is published the demo leaves (both are "Conjunctions", so listing
// them together reads as a duplicate note).
//
// Search still runs across every subject and term at once — it is the
// quick way to a topic whose term the learner does not know. The words
// typed are kept in the address (?q=), so back from a note finds them.
// When nothing matches it offers the nearest title word (lib/searchSuggest.js),
// a button that empties the box, and the subjects underneath.
//
// The term's list is design A (chosen by the owner, 2026-12-14): topics
// in textbook order (1.1 first — Firestore hands them over newest
// published first), a progress bar for the term, a number badge and a
// real state per topic (Learned / Started · N% / Not started) with the
// learner's best score on the topic's quiz, and a labelled Save button
// for offline in place of a bare ⬇ glyph (lib/topicList.js).
//
// The first step, Pick a subject, is the owner's design of 2026-12-19: a
// soft-coloured card per subject with Home's subject picture, its note
// count, the learner's real "N/M completed", and a Download all notes for
// offline card that shows how many notes this device already holds
// (lib/subjectCards.js).
//
// The less-crowded pass (2026-12-24) kept both designs and took boxes and
// repeated words out of them. Pick a subject: the completed count is words
// on the line under the name ("23 notes · 4 of 23 done"), not a pill; the
// subjects with no notes yet are one line under the cards, not a card each;
// "N subjects available" and "by term" are gone. A term's topics: one card
// with a hairline between rows on a phone, each row showing at most three
// facts on one quiet line (nothing for "Not started"), and Save sitting at
// the row's right edge, where a tick and "Saved" go once the note is saved. A screen
// reader still hears every fact (the row's aria-label).
//
// A subject's own page takes the look of the subject screen the left bar opens
// (the owner, 2026-12-27): a Next up card, then the term's notes under their
// topic headings, each row with a small picture and a tick, play or ring mark
// (lib/topicGroups.js). It keeps this page's numbers, facts line and Save
// buttons: the number leads the name instead of filling the tile. Search
// results keep the number badge, having no topic headings to sit under.
//
// Maths topics carry a small drawing of the topic as their picture (a
// fraction, a little graph), and the Maths card has faint maths drawings
// behind it in its empty space: the owner's picture of 2026-12-21
// (lib/topicDrawings.js, components/TopicDrawings.jsx). The Maths titles carry
// no topic number, so the list takes their syllabus place, and the number it
// shows, from each note's seed key (lib/topicList.js).
//
// Beside the notes stands a Lessons tab (`?tab=lessons`), in a grade that has
// guided lessons (features/guidedLessons, 2026-12). Notes is what opens, and
// nothing in it changed.
import { Fragment, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import '../../../shared/styles/learnerTheme.css'
import '../notesHub.css'
import { useAuth } from '../../../contexts/AuthContext'
import { LessonsTab, lessonsForGrade } from '../../guidedLessons'
import { useLearnerProfile } from '../hooks/useLearnerProfile'
import { useLearnerNotes } from '../hooks/useLearnerNotes'
import { useNoteProgressMap } from '../hooks/useNoteProgressMap'
import { useDownloadedNotes } from '../hooks/useDownloadedNotes'
import { useNoteQuizScores } from '../hooks/useNoteQuizScores'
import {
  quizScoreLabel, searchTopicSections, sortTopicRows, splitTopicTitle, termProgress, topicHref, topicPlace, topicState,
} from '../lib/topicList'
import {
  comingSoonSubjects, offlineMegabytes, offlineSummary, subjectCardTone, subjectCompleted, subjectKeyOf,
} from '../lib/subjectCards'
import { groupByTopic, noteTopics } from '../lib/topicGroups'
import { hasSubjectCardArt, topicDrawingKind } from '../lib/topicDrawings'
import { SubjectCardArt, TopicDrawing } from '../components/TopicDrawings'
import { hubNote } from '../lib/hubNote'
import { saveNoteOffline } from '../lib/saveNoteOffline'
import { PHONE_FULL, isPhoneFull } from '../../../shared/utils/deviceSpace'
import { FREE_NOTE_SECTIONS } from '../lib/notePreview'
import { suggestSearch } from '../lib/searchSuggest'
import { matchesNoteSearch } from '../reader/readerCore'
import { HUB_TERMS, assignNoteTerms } from '../lib/hubTerms'
import { pickedSubjectsFirst } from '../../../shared/utils/learnerSubjects'
import { getGradeSubjects } from '../../../config/curriculum'
import { reportClientError } from '../../../utils/clientErrorReporting'
import { isNativePlatform } from '../../../utils/runtime'
import { resolveLearnerCalendar } from '../../../utils/learnerCalendar'
import useDayKey, { dayKeyDate } from '../../../hooks/useDayKey'
import SeoHelmet from '../../../shared/components/SeoHelmet'
import { useBackTo } from '../../../shared/hooks/useGoBack.js'
import LearnerBackButton from '../../../shared/components/LearnerBackButton'
import LearnerLoading from '../../../shared/components/LearnerLoading'
import LearnerPageTop from '../../../shared/components/LearnerPageTop'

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
  reviseMinutes: 2,
  to: '/notes/reader-preview?mode=revise',
  searchText: 'conjunctions joining words and but so because english',
  downloadable: false,
  term: 2,
}

/** Notes that failed one after another before Download all gives up. */
const GIVE_UP_AFTER = 3

/**
 * The search box's words, kept in the address as `?q=` (replacing the entry, so
 * typing adds nothing to go back through). Written a moment after the typing
 * stops: a browser refuses a page that rewrites its address on every key.
 */
function useSearchWords(params, setParams) {
  const inUrl = params.get('q') || ''
  const [text, setText] = useState(inUrl)
  const written = useRef(inUrl)
  const save = () => {
    const q = text.trim()
    if (q === written.current) return
    written.current = q
    setParams((prev) => {
      const next = new URLSearchParams(prev)
      if (q) next.set('q', q)
      else next.delete('q')
      return next
    }, { replace: true })
  }
  const saveRef = useRef(save)
  useEffect(() => { saveRef.current = save })
  useEffect(() => {
    const t = setTimeout(() => saveRef.current(), 300)
    return () => clearTimeout(t)
  }, [text])
  // The address changed from outside (the Notes tab tapped again, back).
  useEffect(() => {
    if (inUrl === written.current) return
    written.current = inUrl
    setText(inUrl)
  }, [inUrl])
  return [text, setText, () => saveRef.current()]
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

  const { canAccessFullContent } = useAuth()

  const [search, setSearch, keepSearch] = useSearchWords(params, setParams)
  const [saving, setSaving] = useState(null) // null | {done, total}
  const [saveFailed, setSaveFailed] = useState(0) // notes the last Download all could not save
  const [phoneFull, setPhoneFull] = useState(false)
  const stopSaving = useRef(false)
  const searchRef = useRef(null)
  const [downloadingId, setDownloadingId] = useState(null)
  const [failedId, setFailedId] = useState(null) // the last row whose Save failed

  const { allNotes, loading, error, reload } = useLearnerNotes({ grade })
  const { progressById } = useNoteProgressMap()
  const quizScores = useNoteQuizScores()
  const { downloadedIds, refresh: refreshDownloads } = useDownloadedNotes()
  const { order, settled: orderSettled } = useSubjectOrder()

  // Reader-format notes only, with their honest reading times.
  //
  // The hub holds NO content — it is an index over the same `notes/*`
  // the Subjects doorway opens. Each row is a reference (the note id)
  // plus state (progress, downloaded); nothing here can drift from the
  // note because nothing here is authored.
  const baseRows = useMemo(
    () =>
      allNotes
        .map(hubNote)
        .filter(Boolean)
        .map((row) => ({ ...row, icon: subjectIcon(row.subject), downloadable: true })),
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
    // Keyed by curriculum id, whatever form the note stores its subject in
    // (most store the label). Lowercasing the stored label instead left a
    // two-word subject under its own key, beside an empty "coming soon"
    // card for the same subject under its id.
    for (const row of readerNotes) {
      const key = subjectKeyOf(row.subject)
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
    // The subjects the learner picked lead, as on Home.
    return pickedSubjectsFirst(out, profile?.learnerSubjects, (s) => s.key)
  }, [readerNotes, grade, profile?.learnerSubjects])

  // The grade's subjects with no notes yet (three of Grade 7's seven at the
  // time of writing). Listed under the others as cards that
  // say so, rather than left off the page as if the grade did not take them.
  const soonSubjects = useMemo(
    () => comingSoonSubjects(getGradeSubjects(grade) || [], sections.map((s) => s.key)),
    [grade, sections],
  )

  // The term a subject opens on, as Home counts it: the running term, or in
  // the holidays the one about to open. A subject with nothing in that term
  // opens on the nearest term that has a note, as the subject screen does.
  const dayKey = useDayKey()
  const homeTerm = useMemo(() => {
    if (!order) return 1
    const calendar = resolveLearnerCalendar(dayKeyDate(dayKey))
    return order.subjectsTermFor(order.resolveActiveTerm(order.calendarTermInputs(calendar.recent)), calendar)
  }, [order, dayKey])

  const q = search.trim()
  const subjectKey = params.get('subject')
  // A link saved before the hub keyed subjects by id (?subject=social%20studies)
  // still opens its subject.
  const openSection = subjectKey
    ? sections.find((s) => s.key === subjectKey) || sections.find((s) => s.key === subjectKeyOf(subjectKey))
    : null

  const inApp = isNativePlatform()
  const downloadableIds = readerNotes.map((r) => r.id)
  const offline = offlineSummary({
    saved: downloadableIds.filter((id) => downloadedIds.has(id)).length,
    total: downloadableIds.length,
    saving,
    failed: saveFailed,
    phoneFull,
    megabytes: offlineMegabytes(readerNotes.filter((r) => !downloadedIds.has(r.id)), { withPictures: !inApp }),
  })

  // Per-note download. The hub is where revision is planned, so a
  // learner picks the topics they will study without data — downloading
  // every note is the other button, not the only one.
  async function downloadOne(id) {
    if (!id || downloadingId) return
    setDownloadingId(id)
    setFailedId(null)
    setPhoneFull(false)
    try {
      await saveNoteOffline(id)
      await refreshDownloads()
    } catch (err) {
      setFailedId(id)
      setPhoneFull(isPhoneFull(err))
      reportClientError(err, 'notes.downloadOne')
    } finally {
      setDownloadingId(null)
    }
  }

  async function downloadAll() {
    if (saving || downloadableIds.length === 0) return
    // Notes already on the device are left alone, unless every one is: then
    // the learner tapped a finished card, and this checks them all again.
    const missing = downloadableIds.filter((id) => !downloadedIds.has(id))
    const ids = missing.length > 0 ? missing : downloadableIds
    stopSaving.current = false
    setSaveFailed(0)
    setPhoneFull(false)
    setSaving({ done: 0, total: ids.length })
    let done = 0
    let failed = 0
    let inARow = 0
    for (const id of ids) {
      if (stopSaving.current) break
      try {
        await saveNoteOffline(id)
        done += 1
        inARow = 0
      } catch (err) {
        reportClientError(err, 'notes.downloadAll')
        failed += 1
        inARow += 1
        if (isPhoneFull(err)) { setPhoneFull(true); failed = ids.length - done; break }
      }
      setSaving({ done, total: ids.length })
      // The connection has gone: the rest would only fail one by one.
      if (inARow >= GIVE_UP_AFTER) { failed = ids.length - done; break }
    }
    await refreshDownloads()
    setSaveFailed(failed)
    setSaving(null)
  }

  const stateOf = (row) => topicState(progressById[row.id], { freeSections: canAccessFullContent ? null : FREE_NOTE_SECTIONS })
  // The demo row keeps its fixed link; every real note opens by its state.
  const openNote = (row) => { keepSearch(); navigate(row.to || topicHref(row.id, stateOf(row))) }

  /**
   * One note's row. `place` is given on a subject's own page and makes the row
   * the subject screen's: `{ picture, topic, next }` — its small picture, the
   * topic's name when no heading above says it, and whether it is Next up.
   * Without it (search results) the row keeps the number badge.
   */
  const renderRow = (row, place = null) => {
    const state = stateOf(row)
    const downloaded = downloadedIds.has(row.id)
    const { name, ...title } = splitTopicTitle(row.title)
    const number = place ? topicPlace(row).number : title.number
    // The owner's 2026-12-21 picture: a small drawing of the topic (a
    // fraction, a graph). Maths only for now.
    const drawing = topicDrawingKind(subjectKeyOf(row.subject), row)
    const best = (row.quizIds || []).map((qid) => quizScores.get(qid)).find(Boolean)
    // Reading a new topic and going over a learned one take different times.
    const time = state.kind === 'learned' ? `${row.reviseMinutes} min to revise` : `${row.minutes} min`
    const saveFailedHere = failedId === row.id && downloadingId !== row.id && !downloaded
    // One sentence for a screen reader, with every fact. The row itself
    // shows fewer: see `facts` below.
    const spoken = [
      number ? `${number} ${name}` : name,
      place?.topic,
      state.label,
      time,
      best ? `quiz ${quizScoreLabel(best)}` : null,
      downloaded ? 'saved offline' : null,
    ].filter(Boolean).join(', ')
    // One quiet line under the name, at most three facts. "Not started" on
    // every untouched row said nothing, so those rows show the reading time
    // alone; a learned topic with a quiz score shows the score in place of
    // the revising time.
    const showTime = !(state.kind === 'learned' && best)
    return (
      <div key={row.id} className={`lhx-note-row is-${state.kind}`}>
        <button
          type="button"
          className="lhx-topic-row"
          aria-label={spoken}
          onClick={() => openNote(row)}
        >
          {drawing ? (
            <span className="lhx-topic-num lhx-topic-drawing" aria-hidden="true"><TopicDrawing kind={drawing} /></span>
          ) : place ? (
            <span className="lhx-topic-ic" aria-hidden="true">{place.picture || row.icon}</span>
          ) : number ? (
            <span className="lhx-topic-num" aria-hidden="true">{number}</span>
          ) : (
            <span className="lhx-topic-ic" aria-hidden="true">{row.icon}</span>
          )}
          <span className="lhx-note-row-text">
            <span className="lhx-topic-name">
              {place && number && <span className="lhx-topic-code">{number} </span>}{name}
            </span>
            <span className="lhx-topic-sub lhx-topic-meta">
              {place?.topic && <span>{place.topic}</span>}
              {state.kind !== 'new' && (
                <span className={`lhx-topic-state is-${state.kind}`}>
                  {/* The mark at the row's edge is the tick on a subject's page. */}
                  {state.kind === 'learned' && !place && <CheckIcon />}{state.label}
                </span>
              )}
              {showTime && <span>{time}</span>}
              {best && <span className="lhx-topic-quiz">Quiz {quizScoreLabel(best)}</span>}
            </span>
            {saveFailedHere && (
              <span className="lhx-note-save-failed" role="status">{phoneFull ? PHONE_FULL : 'Not saved. Check your internet and tap Save again.'}</span>
            )}
          </span>
          {place && <StatusMark kind={state.kind === 'new' && place.next ? 'started' : state.kind} />}
          {/* The right edge holds one thing. Saved: a tick and the word, in
              the place Save had. A note that cannot be saved: the arrow. */}
          {downloaded ? (
            <span className="lhx-note-offline-badge" aria-hidden="true"><CheckIcon /><span>Saved</span></span>
          ) : !row.downloadable && <span className="lhx-note-chev" aria-hidden="true"><ChevronIcon /></span>}
        </button>
        {row.downloadable && !downloaded && (
          <button
            type="button"
            className="lhx-note-dl"
            aria-label={`Save ${name} for offline`}
            disabled={downloadingId === row.id}
            onClick={() => downloadOne(row.id)}
          >
            {downloadingId === row.id ? <span aria-hidden="true">…</span> : <DownloadIcon />}
            <span className="lhx-note-dl-label">{downloadingId === row.id ? 'Saving' : 'Save'}</span>
          </button>
        )}
      </div>
    )
  }

  if (openSection) {
    const urlTerm = Number(params.get('term'))
    const term = HUB_TERMS.includes(urlTerm) ? urlTerm : Number(order?.bestOpenTerm({
      rowsByTerm: Object.fromEntries(HUB_TERMS.map((t) => [t, openSection.rows.filter((r) => r.term === t)])),
      preferredTerm: homeTerm,
      canOpen: () => true,
    }) || homeTerm)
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
        order={order}
        stateOf={stateOf}
        onOpen={openNote}
        renderRow={renderRow}
        picture={order?.subjectPictureUrl?.(order?.subjectIdOf?.(openSection.key) || openSection.key) || null}
        progressById={progressById}
        // Until the term order arrives a note's term is not known yet;
        // listing it under "Other notes" for a moment and then moving it
        // reads as the list jumping about.
        loading={loading || !orderSettled}
        onRetry={loading ? reload : undefined}
      />
    )
  }

  // Search reaches into the note (title, headings, key points) and runs
  // across every subject and term at once.
  const searchSections = q ? searchTopicSections(sections, q, matchesNoteSearch) : []
  const nothingFound = Boolean(q) && searchSections.length === 0
  const didYouMean = nothingFound ? suggestSearch(readerNotes, q, matchesNoteSearch) : null
  const searchFor = (words) => {
    setSearch(words)
    searchRef.current?.focus()
  }

  const lessons = lessonsForGrade(grade)
  const showLessons = lessons.length > 0 && params.get('tab') === 'lessons'
  const setTab = (tab) => setParams(tab === 'lessons' ? { tab } : {}, { replace: true })
  const tabs = lessons.length > 0 && <HubTabs lessons={showLessons} onTab={setTab} />

  if (showLessons) {
    return (
      <SubjectListShell grade={grade}>
        {tabs}
        <Suspense fallback={<LearnerLoading label="Loading lessons…" />}>
          <LessonsTab
            lessons={lessons}
            subjectOf={(id) => ({
              label: getGradeSubjects(grade)?.find((s) => s.id === id)?.label || subjectLabel(id),
              picture: order?.subjectPictureUrl?.(id) || null,
              ...subjectCardTone(id),
            })}
          />
        </Suspense>
      </SubjectListShell>
    )
  }

  // PUSH, so the back arrow and the Android back button return here.
  const openSubject = (key) => navigate(`/notes?subject=${encodeURIComponent(key)}`)

  return (
    <SubjectListShell grade={grade}>
      {tabs}
      <input
        ref={searchRef}
        type="search"
        className="lhx-note-search"
        placeholder="Search notes"
        aria-label="Search notes"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
      />

      {loading ? (
        <LearnerLoading shape="list" label="Loading your notes…" onRetry={reload} />
      ) : (
        <>
          {error && allNotes.length === 0 && (
            <div className="lhx-card" style={{ padding: 16 }}>
              <p className="lhx-page-sub" style={{ marginTop: 0 }}>Your notes did not load. Check your internet, then try again.</p>
              <button type="button" className="lhx-btn lhx-btn-primary lhx-btn-block" style={{ marginTop: 14 }} onClick={reload}>Try again</button>
            </div>
          )}

          {q && (
            <>
              {searchSections.map((section) => (
                <section key={section.key} className="lhx-section" aria-label={section.label}>
                  <div className="lhx-section-head">
                    <h2 className="lhx-section-title">{section.label}</h2>
                  </div>
                  <div className="lhx-note-grid lhx-note-list">
                    {section.rows.map((row) => renderRow(row))}
                  </div>
                </section>
              ))}
              {nothingFound && !(error && allNotes.length === 0) && (
                <div className="lhx-note-none">
                  <p role="status">
                    {readerNotes.length > 0 ? `No note matches “${q}”.` : 'There are no notes to search yet.'}
                    {didYouMean ? ` Did you mean ${didYouMean}?` : ''}
                  </p>
                  <div className="lhx-btn-row">
                    {didYouMean && (
                      <button type="button" className="lhx-btn lhx-btn-second" onClick={() => searchFor(didYouMean)}>
                        Search for {didYouMean}
                      </button>
                    )}
                    <button type="button" className="lhx-btn lhx-btn-quiet" onClick={() => searchFor('')}>Clear search</button>
                  </div>
                </div>
              )}
            </>
          )}
          {(!q || nothingFound) && (
            <section className="lhx-section" aria-label="Subjects">
              <div className="lhx-section-head">
                <h2 className="lhx-section-title">Pick a subject</h2>
              </div>
              <div className="lhx-note-grid lhx-pick-grid">
                {sections.map((section, i) => {
                  const subjectId = order?.subjectIdOf?.(section.key) || section.key
                  const picture = order?.subjectPictureUrl?.(subjectId) || null
                  const { tone, ink } = subjectCardTone(subjectId, i)
                  const completed = subjectCompleted(section.rows, progressById)
                  const count = `${section.rows.length} ${section.rows.length === 1 ? 'note' : 'notes'}`
                  return (
                    <button
                      key={section.key}
                      type="button"
                      className="lhx-pick-card"
                      style={{ '--lhx-pick-tone': tone, '--lhx-pick-ink': ink }}
                      aria-label={[section.label, count, completed ? `${completed.done} of ${completed.total} completed` : null]
                        .filter(Boolean).join(', ')}
                      onClick={() => openSubject(section.key)}
                    >
                      {/* The picture waits for the subject screen's module, which
                          carries the picture list; an empty tile holds its place
                          so the card does not jump from an emoji to a picture. */}
                      <span className="lhx-pick-pic" aria-hidden="true">
                        {picture ? (
                          <img src={picture} alt="" width="64" height="64" decoding="async" />
                        ) : orderSettled ? (
                          <span className="lhx-pick-emoji">{subjectIcon(section.key)}</span>
                        ) : null}
                      </span>
                      {/* One quiet line under the name, not a pill beside it. */}
                      <span className="lhx-pick-text">
                        <span className="lhx-pick-name">{section.label}</span>
                        <span className="lhx-pick-meta">
                          {count}{completed ? ` · ${completed.done} of ${completed.total} done` : ''}
                        </span>
                      </span>
                      <span className="lhx-pick-chev" aria-hidden="true"><ChevronIcon /></span>
                    </button>
                  )
                })}
              </div>
              {/* One line, not a card each: there is nothing inside to open
                  yet, and a card that opens nothing reads as a broken page. */}
              {soonSubjects.length > 0 && (
                <p className="lhx-pick-soon">Coming soon: {listInWords(soonSubjects.map((x) => x.label))}.</p>
              )}
            </section>
          )}

          {downloadableIds.length > 0 && (
            <button
              type="button"
              className={`lhx-pick-dl${offline.complete ? ' is-complete' : ''}`}
              onClick={downloadAll}
              disabled={offline.busy}
            >
              <span className="lhx-pick-text">
                <span className="lhx-pick-dl-title">Download all notes for offline</span>
                <span className="lhx-pick-meta" aria-live="polite">{offline.line}</span>
              </span>
              <span className="lhx-pick-ring" aria-hidden="true">
                <svg width="44" height="44" viewBox="0 0 44 44">
                  <circle cx="22" cy="22" r="19" className="lhx-pick-ring-track" />
                  {offline.fill > 0 && (
                    <circle
                      cx="22" cy="22" r="19"
                      className="lhx-pick-ring-fill"
                      pathLength="100"
                      strokeDasharray={`${Math.round(offline.fill * 100)} 100`}
                      transform="rotate(-90 22 22)"
                    />
                  )}
                </svg>
                <span className="lhx-pick-ring-ic">{offline.complete ? <CheckIcon /> : <DownloadIcon />}</span>
              </span>
            </button>
          )}
          {saving && (
            <button
              type="button"
              className="lhx-btn lhx-btn-second lhx-pick-stop"
              onClick={() => { stopSaving.current = true }}
            >
              Stop
            </button>
          )}
        </>
      )}
    </SubjectListShell>
  )
}

/**
 * The first step's header. Notes is a tab, so there is no back button here: the
 * tab bar is on the page.
 *
 * Fragment root, like every learner page: `.lhx-page` is a flex column
 * with the design system's 20px gap, and only DIRECT children receive it.
 * A wrapper div here collapsed the whole hub into one unspaced stack.
 */
function SubjectListShell({ grade, children }) {
  return (
    <>
      <SeoHelmet title="Study notes" path="/notes" noIndex />
      <LearnerPageTop title="Study notes" sub={grade ? `Grade ${grade}` : undefined} />
      {children}
    </>
  )
}

/** Notes, and the lessons beside them. */
function HubTabs({ lessons, onTab }) {
  return (
    <div className="lhx-terms" role="tablist" aria-label="Notes or lessons">
      <button type="button" role="tab" aria-selected={!lessons} className="lhx-term-tab" onClick={() => onTab('notes')}>Notes</button>
      <button type="button" role="tab" aria-selected={lessons} className="lhx-term-tab" onClick={() => onTab('lessons')}>Lessons</button>
    </div>
  )
}

const notesLabel = (n) => `${n} ${n === 1 ? 'note' : 'notes'}`

/** ["A", "B", "C"] → "A, B and C". */
const listInWords = (names) => (names.length <= 1
  ? names.join('')
  : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`)

/** The mark at a row's edge: learned, started (or next up), not started. */
const STATUS_MARKS = { learned: ['lhx-st-done', '✓'], started: ['lhx-st-now', '▶'], new: ['lhx-st-todo', '○'] }
function StatusMark({ kind }) {
  const [tone, mark] = STATUS_MARKS[kind]
  return <span className={`lhx-topic-st ${tone}`} aria-hidden="true">{mark}</span>
}

/** Step two: one subject, the Term 1/2/3 tabs, and the chosen term's notes. */
function SubjectTerms({
  section, grade, term, onTerm, order, stateOf, onOpen, renderRow, progressById, loading, onRetry, picture = null,
}) {
  const back = useBackTo('/notes')
  // Textbook order: 1.1 first. The rows arrive newest-published first.
  const termRows = sortTopicRows(section.rows.filter((r) => r.term === term))
  const otherRows = sortTopicRows(section.rows.filter((r) => r.term == null))
  const inTerm = (t) => section.rows.filter((r) => r.term === t).length
  const elsewhere = HUB_TERMS.filter((t) => t !== term && inTerm(t) > 0)
  const realRows = termRows.filter((r) => r.downloadable)
  const bar = termProgress(realRows, progressById)
  // Faint subject drawings behind the card (Maths only for now).
  const art = hasSubjectCardArt(section.key)
  // The topic each note sits under and its picture, as the subject screen has them.
  const topics = useMemo(
    () => noteTopics({ rows: section.rows, subject: section.key, grade, order }),
    [section.rows, section.key, grade, order],
  )
  const { groups, more, named } = groupByTopic(termRows, topics)
  // What to open now: the first note not learned yet. One whose free part is
  // read has nothing more for a learner without a plan, so it is not offered.
  const nextRow = [...groups.flatMap((g) => g.rows), ...more]
    .find((r) => r.downloadable && stateOf(r).kind !== 'learned' && !stateOf(r).atLock)
  const nextNumber = nextRow && topicPlace(nextRow).number
  const NextUp = order?.SubjectNextUp
  const SubjectIcon = order?.LearnerIcon
  const subjectMark = SubjectIcon ? <SubjectIcon name={order.subjectIconName(section.key)} size={20} /> : null
  const list = (rows) => (
    <div className="lhx-note-grid lhx-note-list lhx-note-topics">
      {rows.map((row) => renderRow(row, {
        picture: topics.get(row.id)?.icon || subjectMark,
        topic: named ? null : topics.get(row.id)?.topic,
        next: row === nextRow,
      }))}
    </div>
  )
  return (
    <>
      <SeoHelmet title={`${section.label} notes`} path="/notes" noIndex />
      <div className="lhx-back-row">
        <LearnerBackButton label={back.label} onClick={back.go} />
      </div>

      {/* The subject's card: where this term stands at a glance. */}
      <div className={`lhx-subject-card${art ? ' has-art' : ''}`} data-testid="subject-card">
        {art && <SubjectCardArt />}
        <div className="lhx-subject-card-top">
          <span className="lhx-subject-card-ic" aria-hidden="true">
            {picture ? <img src={picture} alt="" width="44" height="44" decoding="async" /> : <BookIcon />}
          </span>
          <div>
            <h1 className="lhx-subject-card-title">{section.label}</h1>
            {/* The number of topics is in the line under this one. */}
            <div className="lhx-subject-card-sub">
              {[grade ? `Grade ${grade}` : null, `Term ${term}`].filter(Boolean).join(' · ')}
            </div>
          </div>
        </div>
        {!loading && realRows.length > 0 && (
          <div className="lhx-term-progress" data-testid="term-progress">
            <div className="lhx-term-progress-line">
              <span>{bar.learned} of {bar.total} {bar.total === 1 ? 'topic' : 'topics'} learned</span>
              <span>{bar.percent}%</span>
            </div>
            <div
              className="lhx-term-progress-bar"
              role="progressbar"
              aria-label={`Term ${term} topics learned`}
              aria-valuemin={0}
              aria-valuemax={bar.total}
              aria-valuenow={bar.learned}
            >
              <i style={{ width: `${bar.percent}%` }} />
            </div>
          </div>
        )}
      </div>

      <div className="lhx-terms" role="tablist" aria-label="School terms">
        {HUB_TERMS.map((t) => (
          <button
            key={t}
            type="button"
            role="tab"
            aria-selected={term === t}
            className="lhx-term-tab"
            aria-label={loading ? undefined : `Term ${t}, ${notesLabel(inTerm(t))}`}
            onClick={() => onTerm(t)}
          >
            Term {t}
            {!loading && <span className="lhx-term-count">{inTerm(t)}</span>}
          </button>
        ))}
      </div>

      {loading ? (
        <LearnerLoading shape="list" label="Loading the notes…" onRetry={onRetry} />
      ) : (
      <>
      {nextRow && NextUp && (
        <NextUp
          topic={{
            name: [nextNumber, splitTopicTitle(nextRow.title).name].filter(Boolean).join(' '),
            strand: topics.get(nextRow.id)?.topic,
            status: stateOf(nextRow).kind === 'started' ? 'in-progress' : 'available',
          }}
          onOpen={() => onOpen(nextRow)}
        />
      )}
      <section className="lhx-section" aria-label={`${section.label} notes for Term ${term}`}>
        {termRows.length > 0 ? (
          <div className="lhx-note-groups">
            {groups.map((group) => (
              <Fragment key={group.rows[0].id}>
                {group.heading && <h2 className="lhx-note-topic">{group.heading}</h2>}
                {list(group.rows)}
              </Fragment>
            ))}
            {more.length > 0 && (
              <>
                {groups.length > 0 && <h2 className="lhx-note-topic">More notes</h2>}
                {list(more)}
              </>
            )}
          </div>
        ) : (
          <>
            <p className="lhx-topic-sub">No {section.label} notes for Term {term} yet.</p>
            {elsewhere.map((t) => (
              <button
                key={t}
                type="button"
                className="lhx-btn lhx-btn-second lhx-btn-block"
                style={{ marginTop: 10 }}
                onClick={() => onTerm(t)}
              >
                See {notesLabel(inTerm(t))} in Term {t}
              </button>
            ))}
          </>
        )}
      </section>
      </>
      )}

      {!loading && otherRows.length > 0 && (
        <section className="lhx-section" aria-label={`Other ${section.label} notes`}>
          <div className="lhx-section-head">
            <h2 className="lhx-section-title">Other notes</h2>
          </div>
          {list(otherRows)}
        </section>
      )}
    </>
  )
}

// Small line icons (stroke follows the text colour, so night mode needs nothing).
function BookIcon() {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <path d="M17.5 3h-11A2.5 2.5 0 0 0 4 5.5v13A2.5 2.5 0 0 0 6.5 21h11a1 1 0 0 0 1-1V4a1 1 0 0 0-1-1" />
      <path d="M4 18.5A2.5 2.5 0 0 1 6.5 16h12" />
      <path d="M9 8h6M9 11.5h4" />
    </svg>
  )
}
function CheckIcon() {
  return (
    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <path d="M5 12.5l4.5 4.5L19 7.5" />
    </svg>
  )
}
function ChevronIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <path d="M9 5.5l6.5 6.5L9 18.5" />
    </svg>
  )
}
function DownloadIcon() {
  return (
    <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <path d="M12 4v11" />
      <path d="M7 10.5l5 5 5-5" />
      <path d="M5 19.5h14" />
    </svg>
  )
}
