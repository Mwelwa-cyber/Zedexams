/**
 * LearnerSubjectPage — one subject organised by Term 1/2/3, in the
 * mockup's shape: a back row carrying the subject and "Grade N · Term T
 * · X of Y topics done", the Term 1/2/3 segment, a one-line note about
 * the term, and the topic list. A topic row is an icon tile, the topic
 * name, and a status pill (\u2713 done / \u25b6 current / \u25cb to do); tapping
 * it opens that topic's note. Topics that open come first; the ones with no
 * note yet are folded under one closed "Coming soon (N)" row, and notes no
 * topic names are listed last under "More notes".
 *
 * WHICH TERM: `?term=` is always obeyed. Without it the page opens on the term
 * Home counts (`subjectsTermFor`), or on the nearest term that has a note when
 * that one has none (`bestOpenTerm`), and one line says so.
 *
 * What is deliberately NOT here, because the mockup has none of it: the
 * per-topic Lessons / Quiz / Past Qs action buttons, the bookmark
 * control, the term-overview card and the "Term N Resources" list. An
 * earlier pass carried those over from the pre-redesign screen; two of
 * them were the last learner entry points into /lessons and /quizzes,
 * which the mockup does not contain at all.
 *
 * TERM ASSIGNMENT comes from one of three places, in this order:
 *
 *   1. A published term plan for the grade+subject (`config/gradeTermPlan`).
 *      Grade 7 English and Integrated Science have one — the owner's own
 *      allocation, transcribed from the prototype. Rows carry an icon and a
 *      curriculum strand, and the row IS the sub-topic (Science's strands
 *      are its five parent topics).
 *   2. Otherwise the catalogue divided across the three terms
 *      (`config/termDivision`): the published sub-topic order cut into three
 *      consecutive slices, each roughly a third of the year's sub-topics, so
 *      a wide topic takes a proportionally wider share. Labelled on screen as
 *      a suggested split, because it is pacing rather than the syllabus's own
 *      word — the ECZ 2013 syllabus has no term column, and allocating it is a
 *      school's scheme of work. Nothing is invented: every row is a title
 *      already in the catalogue, in the order the catalogue publishes it.
 *   3. Otherwise the topic's quizzes' term tags, as before.
 *
 * With none of the three — a catalogue too small to divide and no tagged
 * quizzes — the full syllabus shows on every tab and the screen SAYS SO,
 * because three identical tabs with no explanation is indistinguishable from
 * a broken switcher.
 *
 * A topic with no note published yet says so rather than leading nowhere.
 */
import { Fragment, useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { collection, getDocs, limit as fsLimit, query, where } from 'firebase/firestore'
import { db } from '../../../firebase/config'
import { useAuth } from '../../../contexts/AuthContext'
import { useLearnerFirestore } from '../../../hooks/useLearnerFirestore'
import { SUBJECT_MAP, normalizeSubject } from '../../../config/curriculum'
import { resolveLearnerCalendar, whenPhrase } from '../../../utils/learnerCalendar'
import useDayKey, { dayKeyDate } from '../../../hooks/useDayKey'
import SeoHelmet from '../../../shared/components/SeoHelmet'
import LearnerIcon, { subjectIconName } from '../components/LearnerIcon'
import { EmptyState, ErrorState, ProgressBar } from '../components/LearnerPrimitives'
import {
  resolveActiveTerm, calendarTermInputs, normalizeTerm, deriveTopicTerms,
  subjectsTermFor, termNoteFor, topicOpenTarget, LEARNER_RECORDS_LIMIT,
} from '../lib/learnerHomeCore'
import {
  arrangeTopicRows, bestOpenTerm, computeSubjectProgress, notesWithoutRow, strandGroups, subjectRowMeta, TOPIC_PASS_MARK,
} from '../lib/subjectProgressCore'
import { loadGradeMaterials } from '../lib/gradeMaterials'
import { readJson, writeJson, preferredTermKey } from '../lib/learnerLocal'
import { capture } from '../../../utils/analytics'
import { subjectPictureUrl } from '../lib/subjectPictures'
import { useBackTo } from '../../../shared/hooks/useGoBack.js'
import LearnerPageTop from '../../../shared/components/LearnerPageTop'
import LearnerLoading from '../../../shared/components/LearnerLoading'
import '../learnerSubject.css'

const TERMS = [1, 2, 3]

const noteCount = (n) => `${n} ${n === 1 ? 'note' : 'notes'}`

function subjectMatches(value, subjectId, subjectLabel) {
  if (!value) return false
  return value === subjectId || normalizeSubject(value) === subjectLabel
}

export default function LearnerSubjectPage() {
  const { subjectId } = useParams()
  const navigate = useNavigate()
  const back = useBackTo('/dashboard')
  const [params, setParams] = useSearchParams()
  const { currentUser, userProfile } = useAuth()
  const { getQuizzes, getUserResults } = useLearnerFirestore()

  const uid = currentUser?.uid || null
  const grade = userProfile?.grade ? String(userProfile.grade) : null
  const subject = SUBJECT_MAP[subjectId] || null
  const subjectLabel = subject?.label || normalizeSubject(subjectId)

  const [attempt, setAttempt] = useState(0)
  const [state, setState] = useState({ loading: true, error: null, materials: [], quizzes: [], results: [], noteProgress: [] })

  useEffect(() => {
    if (!uid || !grade || !subject) { setState((s) => ({ ...s, loading: false })); return undefined }
    let stale = false
    // Quizzes, results and progress may each fail on their own. The notes may
    // not: they are the only thing a row opens, and without them every topic
    // would wrongly read "coming soon". That is an error the learner can retry.
    const FAILED = Symbol('failed')
    const safe = (p) => p.catch(() => FAILED)
    Promise.all([
      safe(loadGradeMaterials(grade)),
      safe(getQuizzes({ grade })),
      safe(getUserResults(uid, 50)),
      safe(getDocs(query(collection(db, 'noteProgress'), where('uid', '==', uid), fsLimit(LEARNER_RECORDS_LIMIT)))),
    ]).then(([rawMaterials, rawQuizzes, rawResults, rawNp]) => {
      if (stale) return
      const ok = (v) => (v === FAILED ? null : v)
      const gradeMaterials = ok(rawMaterials)
      // No notes from a phone with no internet is not "no notes yet": saying
      // "coming soon" over notes that exist would be false.
      if (!gradeMaterials || (gradeMaterials.materials.length === 0 && !gradeMaterials.fromServer)) {
        setState((s) => ({ ...s, loading: false, error: new Error('the notes could not be loaded') }))
        return
      }
      const quizzes = ok(rawQuizzes)
      const results = ok(rawResults)
      const npSnap = ok(rawNp)
      setState({
        loading: false,
        error: null,
        materials: gradeMaterials.materials,
        quizzes: quizzes || [],
        results: results || [],
        noteProgress: npSnap ? npSnap.docs.map((d) => ({ id: d.id, ...d.data() })) : [],
      })
    }).catch((error) => {
      if (!stale) setState((s) => ({ ...s, loading: false, error }))
    })
    return () => { stale = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uid, grade, subjectId, attempt])
  const retry = () => {
    setState((s) => ({ ...s, loading: true, error: null }))
    setAttempt((n) => n + 1)
  }

  // Active term: URL ?term wins (deep link), else calendar/saved default,
  // moved to the nearest term with a note when that one has none (below).
  //
  // ONE resolution for the page. There used to be two — this one, and a
  // second further down feeding the note under the tabs that did NOT pass
  // `savedTerm` — so on the one date they can disagree (a calendar with no
  // answer plus a stored preference) the page told the learner their tab was
  // finished while showing them a different tab's default.
  const dayKey = useDayKey()
  const calendar = useMemo(() => resolveLearnerCalendar(dayKeyDate(dayKey)), [dayKey])
  const active = useMemo(() => resolveActiveTerm({
    ...calendarTermInputs(calendar.recent),
    savedTerm: normalizeTerm(readJson(preferredTermKey(uid))),
  }), [uid, calendar])
  // In the holiday this is the term about to open, as Home's cards count it.
  const startTerm = subjectsTermFor(active, calendar)
  const urlTerm = normalizeTerm(params.get('term'))
  const selectTerm = (t) => {
    setParams({ term: String(t) }, { replace: true })
    writeJson(preferredTermKey(uid), t)
  }

  // All three terms at once: which one to open on, and what an empty one can
  // offer instead, both depend on what the others hold.
  const terms = useMemo(() => {
    const { materials, quizzes, results, noteProgress } = state
    const mine = (row) => subjectMatches(row.subject, subjectId, subjectLabel)
    const subjectNotes = materials.filter((m) => m.noteFormat && mine(m))
    const subjectQuizzes = quizzes.filter(mine)
    const subjectResults = results.filter(mine)
    const extraNotes = notesWithoutRow({ subjectId, grade, notes: subjectNotes })
    const inTerm = (t) => (n) => {
      const own = normalizeTerm(n.term)
      return own == null || own === t
    }
    const finished = new Set(noteProgress.filter((p) => p.status === 'completed').map((p) => p.noteId))

    return Object.fromEntries(TERMS.map((t) => {
      // The rows, their statuses and the term verdict all come from
      // `subjectProgressCore` — the same function the home row calls with the
      // same inputs. Two formulas over one question is how the row and the
      // screen came to print different numbers about the same term.
      const progress = computeSubjectProgress({
        subjectId,
        grade,
        term: t,
        subjectNotes,
        termNotes: subjectNotes.filter(inTerm(t)),
        subjectQuizzes,
        results: subjectResults,
        noteProgress,
      })
      const { rows, soon, readyCount } = arrangeTopicRows(progress.topics)
      const moreNotes = extraNotes.filter(inTerm(t))
        .map((n) => ({ ...n, noteTarget: n, done: finished.has(n.id) }))
      return [t, {
        ...progress,
        rows,
        soon,
        readyCount,
        moreNotes,
        // Everything on this tab that opens: a topic's note, or a loose one.
        openable: [...rows, ...moreNotes].filter((row) => topicOpenTarget(row)),
        hasTermData: progress.hasPlan
          || deriveTopicTerms(subjectQuizzes).size > 0
          || subjectNotes.some((n) => normalizeTerm(n.term) != null),
      }]
    }))
  }, [state, subjectId, subjectLabel, grade])

  const rowsByTerm = Object.fromEntries(TERMS.map((t) => [t, terms[t].openable]))
  const term = urlTerm || Number(bestOpenTerm({ rowsByTerm, preferredTerm: startTerm }))
  const model = terms[term]
  // Set only when this term has nothing to open and another one has.
  const otherTerm = model.openable.length === 0
    ? TERMS.find((t) => String(t) === bestOpenTerm({ rowsByTerm, preferredTerm: term }) && terms[t].openable.length > 0)
    : null
  const otherNotes = otherTerm
    ? new Set(terms[otherTerm].openable.map((row) => row.noteTarget.id)).size
    : 0

  if (!subject) {
    return (
      <div className="lhx-card">
          <EmptyState icon="learn">This subject isn’t available for your grade.</EmptyState>
          <button type="button" className="lhx-btn lhx-btn-primary lhx-btn-block" onClick={() => navigate('/dashboard')}>Back to Home</button>
      </div>
    )
  }

  // A topic row opens that topic's note (the mockup's only tap target).
  // A row with no destination is not a button, so this cannot be reached
  // without one — the guard stays as the belt to that braces.
  const openTopic = (topic, from = 'subject_topic') => {
    const target = topicOpenTarget(topic)
    if (!target) return
    capture('note_opened', { from, noteId: target.id })
    navigate(target.path)
  }

  // What to open now: the first topic of this term that is not done.
  const nextUp = model.rows.find((row) => row.status !== 'completed' && topicOpenTarget(row)) || null
  const picture = subjectPictureUrl(subjectId)

  // The page chose this term itself, away from the one being studied.
  const moved = !state.loading && !urlTerm && term !== startTerm
  const termNote = moved ? `Term ${startTerm} has no notes yet, so this is Term ${term}.` : termNoteFor({
    term,
    activeTerm: active.term,
    source: active.source,
    // "Term 3 opens in 18 days" beats "Term 3 starts later" on every day of
    // the holiday, and the calendar already knows which day it is.
    opensIn: calendar.status === 'ok' && calendar.nextTerm
      ? { termNumber: calendar.nextTerm.termNumber, phrase: whenPhrase(calendar.nextTerm.daysUntilOpen) }
      : null,
  })

  return (
    <>
      <SeoHelmet title={subjectLabel} path={`/subjects/${subjectId}`} noIndex />
      <LearnerPageTop
        back={back}
        title={(
          <span className="lhx-subj-title">
            {picture && <img src={picture} alt="" width="52" height="52" decoding="async" />}
            <span>{subjectLabel}</span>
          </span>
        )}
        sub={[
          grade ? `Grade ${grade}` : null,
          // The tab the learner is ON, always — this line names the
          // content below it. The calendar's own reading (holiday and
          // all) is on the chip that opens the School Calendar, and
          // repeating it here would label the wrong thing.
          `Term ${term}`,
          state.loading ? null : subjectRowMeta({ summary: model.summary }),
        ].filter(Boolean).join(' · ')}
      />

      <div className="lhx-terms" role="tablist" aria-label="School terms">
        {TERMS.map((t) => (
          <button
            key={t}
            type="button"
            role="tab"
            aria-selected={term === t}
            className="lhx-term-tab"
            onClick={() => selectTerm(t)}
          >
            Term {t}
          </button>
        ))}
      </div>

      {state.loading ? (
        <LearnerLoading shape="list" label="Loading the topics…" onRetry={retry} />
      ) : state.error ? (
        <div className="lhx-card">
          <ErrorState onRetry={retry}>We could not load these notes. Check your internet and try again.</ErrorState>
        </div>
      ) : (
        <>
          {/* Nothing to open here: the card below says that, and "revise any
              topic" would not be true. */}
          {model.openable.length > 0 && (
            <p className="lhx-back-sub" style={{ textAlign: 'center', marginTop: -6 }}>{termNote}</p>
          )}

          {/* The row on Home and this screen are one measurement, so this is
              the number the learner just tapped — not a second opinion. It is
              drawn only once there is something to draw: a bar at 0% and a bar
              over material that does not exist read identically, and the line
              above already says which case this is. */}
          {model.summary.measurable && model.summary.started && (
            <div className="lhx-card" style={{ padding: '12px 14px' }}>
              <ProgressBar
                percent={model.summary.percent}
                tone="var(--lhx-green)"
                label={`${subjectLabel} Term ${term}: ${model.summary.percent}% complete`}
              />
            </div>
          )}

          {nextUp && <NextUp topic={nextUp} onOpen={(topic) => openTopic(topic, 'subject_next_up')} />}

          {/* Three identical tabs with no explanation reads as a broken
              switcher. Say which case this is instead. */}
          {!model.hasTermData && model.topics.length > 0 && (
            <p className="lhx-back-sub" style={{ textAlign: 'center' }}>
              Showing the full {subjectLabel} syllabus — the term plan for this subject
              isn’t published yet.
            </p>
          )}

          <section className="lhx-section" aria-label={`Topics in Term ${term}`}>
            {model.topics.length === 0 && model.openable.length === 0 && !otherTerm ? (
              <div className="lhx-card">
                <EmptyState icon="learn">
                  {subjectLabel} notes are being prepared.
                </EmptyState>
              </div>
            ) : (
              <>
                {model.openable.length === 0 && (
                  <div className="lhx-card" style={{ display: 'grid', gap: 12 }}>
                    <p className="lhx-topic-name" style={{ margin: 0, textAlign: 'center' }}>
                      {otherTerm ? `No notes for Term ${term} yet.` : `${subjectLabel} notes are coming soon.`}
                    </p>
                    {otherTerm && (
                      <button type="button" className="lhx-btn lhx-btn-second lhx-btn-block" onClick={() => selectTerm(otherTerm)}>
                        Open Term {otherTerm} ({noteCount(otherNotes)})
                      </button>
                    )}
                  </div>
                )}
                {model.rows.length > 0 && (
                  <div style={{ display: 'grid', gap: 10 }}>
                    {/* A heading only where a strand's topics sit together in
                        the plan. The plan's own order is never changed. */}
                    {strandGroups(model.rows).map((group) => (
                      <Fragment key={group.rows[0].key}>
                        {group.heading && <h2 className="lhx-subj-strand">{group.heading}</h2>}
                        {/* One card for the group, a hairline between topics
                            (the Notes list does the same), not a card each. */}
                        <div className="lhx-topic-list">
                          {group.rows.map((topic) => (
                            <TopicRow key={topic.key} topic={topic} subjectId={subjectId} onOpen={openTopic} hideStrand={Boolean(group.heading)} />
                          ))}
                        </div>
                      </Fragment>
                    ))}
                  </div>
                )}
                {/* Closed until asked for: a list of topics that open nothing
                    is a wall of dead ends. A new term starts closed again. */}
                {model.soon.length > 0 && <SoonTopics key={term} topics={model.soon} subjectId={subjectId} />}
                {model.moreNotes.length > 0 && (
                  <div style={{ display: 'grid', gap: 10 }}>
                    <h2 className="lhx-section-title" style={{ margin: 0 }}>More notes</h2>
                    <div className="lhx-topic-list">
                      {model.moreNotes.map((note) => (
                        <TopicRow
                          key={note.id}
                          topic={{ name: note.title, noteTarget: note, status: note.done ? 'completed' : 'available', subtopics: [] }}
                          subjectId={subjectId}
                          onOpen={(topic) => openTopic(topic, 'subject_more_notes')}
                        />
                      ))}
                    </div>
                  </div>
                )}
              </>
            )}
          </section>

          {/* About the list, so under it: none of it is needed to start. */}
          <div className="lhx-subj-foot">
            {model.readyCount > 0 && model.soon.length > 0 && (
              <p>{model.readyCount} {model.readyCount === 1 ? 'topic has notes' : 'topics have notes'} now.</p>
            )}
            {/* A divided catalogue is pacing, not the syllabus's own word.
                Saying so is the difference between a plan and a claim. */}
            {model.planSource === 'derived' && model.topics.length > 0 && (
              <p>Suggested split. Your school may teach these in a different order.</p>
            )}
            {model.hasPlan && model.unplacedCount > 0 && (
              <p>
                Plus {model.unplacedCount} {model.unplacedCount === 1 ? 'topic' : 'topics'} not
                yet placed in a term — {model.unplacedCount === 1 ? 'it shows' : 'they show'} on
                every tab.
              </p>
            )}
          </div>
        </>
      )}
    </>
  )
}

/** The one thing to open now. The whole card answers a tap; it has one button. */
function NextUp({ topic, onOpen }) {
  const action = topic.status === 'in-progress' ? 'Continue' : 'Start'
  return (
    <section className="lhx-card lhx-subj-next" aria-labelledby="lhx-subj-next-k">
      <div className="lhx-subj-next-main">
        <p id="lhx-subj-next-k" className="lhx-kicker">Next up</p>
        <p className="lhx-subj-next-name">{topic.name}</p>
      </div>
      <button
        type="button"
        className="lhx-btn lhx-btn-primary lhx-subj-next-btn"
        aria-label={`${action}: ${[topic.name, topic.strand].filter(Boolean).join(' — ')}`}
        onClick={() => onOpen(topic)}
      >
        {action}
      </button>
    </section>
  )
}

/** The topics with no note yet, behind one closed row. */
function SoonTopics({ topics, subjectId }) {
  // The shared fold (.lhx-more): a quiet line with an arrow, like every other
  // closed list on the learner side, not a card of its own.
  return (
    <details className="lhx-more">
      <summary>Coming soon ({topics.length})</summary>
      <div className="lhx-topic-list" style={{ marginTop: 4 }}>
        {topics.map((topic) => <TopicRow key={topic.key} topic={topic} subjectId={subjectId} />)}
      </div>
    </details>
  )
}

function TopicRow({ topic, subjectId, onOpen, hideStrand = false }) {
  const openable = Boolean(topicOpenTarget(topic))
  // Started and current are both ▶, and they are different facts: one is
  // evidence, one is the mockup's "you are here". The accessible name says
  // which, so the two are not collapsed for a screen reader the way they are
  // visually.
  const st = topic.status === 'completed'
    ? { cls: 'lhx-st-done', mark: '✓', label: 'done' }
    : (topic.status === 'in-progress' || topic.current)
      ? {
          cls: 'lhx-st-now',
          mark: '▶',
          label: topic.status === 'in-progress' ? 'started' : 'current topic',
        }
      : { cls: 'lhx-st-todo', mark: '○', label: 'not started' }
  // A row with nothing to open is not a button. It was one, marked
  // `aria-disabled` and wired to a handler that returned silently — so it took
  // focus, invited a tap, and answered with nothing. As plain content it still
  // shows the topic and why it is not ready; it stops claiming to be a way in.
  const Row = openable ? 'button' : 'div'
  const rowProps = openable
    ? {
        type: 'button',
        onClick: () => onOpen(topic),
        // The strand is part of the accessible name, not decoration:
        // "Multiplication" alone names two different rows on the Grade 7
        // Mathematics tab.
        'aria-label': [topic.name, topic.strand, st.label].filter(Boolean).join(' — '),
      }
    : {}
  return (
    <Row className={`lhx-topic-row${openable ? '' : ' lhx-topic-row--soon'}`} {...rowProps}>
      <span className="lhx-topic-ic" aria-hidden="true">
        {topic.icon
          ? <span style={{ fontSize: 18 }}>{topic.icon}</span>
          : <LearnerIcon name={subjectIconName(subjectId)} size={20} />}
      </span>
      <span style={{ flex: 1, minWidth: 0 }}>
        <span className="lhx-topic-name" style={{ display: 'block' }}>{topic.name}</span>
        {topic.strand && !hideStrand && (
          <span className={`lhx-strand-tag lhx-sd-${topic.tone}`}>{topic.strand}</span>
        )}
        {topic.subtopics.length > 0 && (
          <span className="lhx-topic-sub" style={{ display: 'block' }}>
            {topic.subtopics.slice(0, 3).join(' · ')}
            {topic.subtopics.length > 3 ? ` · +${topic.subtopics.length - 3} more` : ''}
          </span>
        )}
        {/* The mark behind the status. A topic sitting at "started" with a
            40% beside it explains itself; the pill alone leaves the learner
            guessing what would finish it. */}
        {topic.bestScore != null && (
          <span className="lhx-topic-sub" style={{ display: 'block' }}>
            {topic.status === 'completed'
              ? `Best score ${topic.bestScore}%`
              : `Best score ${topic.bestScore}% — ${TOPIC_PASS_MARK}% finishes this topic`}
          </span>
        )}
        {!openable && (
          <span className="lhx-topic-sub" style={{ display: 'block' }}>Note coming soon</span>
        )}
      </span>
      <span className={`lhx-topic-st ${st.cls}`} aria-hidden="true">{st.mark}</span>
    </Row>
  )
}
