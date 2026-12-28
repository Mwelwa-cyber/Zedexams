/**
 * The dashboard's own mobile content — everything BELOW the shell chrome.
 *
 * The mobile information architecture for `/teacher` specifically: a
 * greeting, today's lessons on a school day, one row back to the last
 * document, a "This week" bar that folds the term, the weekly
 * checklist and the AI recommendations away until it is tapped, and then
 * EVERY teacher tool, grouped in the same tinted panels and cards as the
 * "All Teacher Tools" screen. Tools come first on a phone because opening
 * one is what a teacher came to the page to do; the week's status is one tap
 * away instead of three screens of scrolling.
 *
 * The tools include what a computer keeps in its sidebar (`usePhoneTools`): a
 * phone has no side menu, so this page is where everything is found.
 *
 * A CONTENT decision only; the header and bottom bar around it belong to
 * `TeacherLayout` at every width and live in `MobileChrome.jsx`.
 */

import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, BellOff, CalendarCheck, CalendarDays, CheckCircle2, ChevronDown, ChevronRight, Circle, Crown, ListChecks, School, Search, Sparkles, X } from 'lucide-react'
import { useAuth } from '../../../contexts/AuthContext'
import { usePressFeedback } from '../../../hooks/useGlassTile'
import BottomSheet from '../../../shared/components/BottomSheet'
import { FeedStatusCard } from './InsightCards'
import CardPlaceholder from './CardPlaceholder'
import ClassesPromptCard from './ClassesPromptCard'
import MobileToolsScreen from './MobileToolsScreen'
import TodayCard from './TodayCard'
import StudioGroupPanels, { groupStudiosByCategory } from './StudioGroupPanels'
import usePhoneTools from '../hooks/usePhoneTools'
import { PHONE_TOOL_CATEGORIES } from '../../../shared/constants/teacherPhoneTools'
import { iconForTool } from '../../../shared/constants/dashboardV2Config'
import { progressFraction } from '../lib/dashboardV2Core'

/**
 * A Link that presses. Feedback comes from the shared glass hook, so its
 * timing matches every other pressable surface on the dashboard, and it
 * lands on the LINK rather than on something inside it — the studio artwork
 * now floats with no tile behind it, so there is no inner surface left to
 * press.
 */
function PressLink({ to, className, children, onClick, ...rest }) {
  const ref = useRef(null)
  usePressFeedback(ref)
  return (
    <Link ref={ref} to={to} className={className} onClick={onClick} {...rest}>
      {children}
    </Link>
  )
}

/**
 * A checklist row that leads somewhere. Only rows with a destination get
 * the press response — a row that goes nowhere would be promising a tap it
 * cannot honour.
 */
function CheckRowLink({ to, children }) {
  return (
    <PressLink to={to} className="tdv2m-check-row is-pressable">
      {children}
    </PressLink>
  )
}

/**
 * The weekly checklist: every row, the finished ones ticked. Between terms the
 * rows are next term's, so nothing is behind yet and no counts are shown.
 */
function WeeklyChecklistCard({ items = [], title = 'This week’s checklist', holiday = false, loading = false, unavailable = false }) {
  const complete = items.filter((i) => (i.done || 0) >= i.total).length
  return (
    <section className="tdv2-card tdv2m-check glass-surface" aria-labelledby="tdv2m-check-h">
      <div className="tdv2m-check-head">
        <h2 className="tdv2-eyebrow" id="tdv2m-check-h">
          <ListChecks size={16} strokeWidth={2} aria-hidden="true" />
          {title}
        </h2>
        {items.length > 0 && !holiday ? (
          <span className="tdv2m-check-count">{complete} of {items.length} done</span>
        ) : null}
      </div>

      {loading ? (
        <CardPlaceholder label="Loading your checklist…" />
      ) : unavailable ? (
        <div className="tdv2-empty">Your checklist will show once your library loads.</div>
      ) : items.length === 0 ? (
        <div className="tdv2-empty">Nothing on your checklist yet.</div>
      ) : (
        items.map((item) => {
          const done = (item.done || 0) >= item.total
          const inner = (
            <>
              {done ? (
                <CheckCircle2 size={20} strokeWidth={2} className="tdv2m-check-done" aria-hidden="true" />
              ) : (
                <Circle size={20} strokeWidth={2} className="tdv2m-check-circle" aria-hidden="true" />
              )}
              <span className="tdv2m-check-label">
                {item.label}
                {done ? <span className="sr-only">, done</span> : null}
              </span>
              {holiday ? null : <span className="tdv2m-check-meta">{item.done || 0}/{item.total}</span>}
            </>
          )
          return item.to ? (
            <CheckRowLink key={item.id} to={item.to}>{inner}</CheckRowLink>
          ) : (
            <div key={item.id} className="tdv2m-check-row">{inner}</div>
          )
        })
      )}
    </section>
  )
}

// Device-local dismiss/snooze state for AI recommendations. Stores only
// stable recommendation ids + timestamps (no content) — same pattern as the
// launcher's recents. Dismissed = forever (until the rec itself changes id);
// snoozed = hidden for 24h.
//
// Keyed per signed-in teacher (…:uid), mirroring useRecentStudios: on a shared
// device recommendation ids (record-behind, worksheet-missing, per-subject
// scheme ids…) repeat across accounts, so a global key would leak one teacher's
// dismissals to another. Falls back to :anon before sign-in.
const REC_HIDDEN_KEY_BASE = 'zedexams:tdv2m-recs-hidden'
const recHiddenKey = (uid) => `${REC_HIDDEN_KEY_BASE}:${uid || 'anon'}`
const SNOOZE_MS = 24 * 60 * 60 * 1000

function loadHiddenRecs(storageKey) {
  try {
    const parsed = JSON.parse(localStorage.getItem(storageKey) || '{}')
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch {
    return {}
  }
}

function saveHiddenRecs(storageKey, map) {
  try { localStorage.setItem(storageKey, JSON.stringify(map)) } catch { /* non-fatal */ }
}

/**
 * The recommendations this teacher has not dismissed or snoozed on this
 * device. Lifted out of the card so the "This week" bar can count the same
 * list the card shows.
 */
function useVisibleRecommendations(recommendations = []) {
  const { currentUser } = useAuth() || {}
  const storageKey = recHiddenKey(currentUser?.uid)
  const [hidden, setHidden] = useState(() => loadHiddenRecs(storageKey))

  // Re-read from storage when the signed-in teacher changes (sign-in/out on a
  // shared device swaps to that account's dismissals).
  useEffect(() => {
    setHidden(loadHiddenRecs(storageKey))
  }, [storageKey])

  const visible = useMemo(() => {
    const now = Date.now()
    return recommendations.filter((r) => {
      const until = hidden[r.id]
      if (until === 'dismissed') return false
      if (typeof until === 'number' && until > now) return false
      return true
    })
  }, [recommendations, hidden])

  const hide = useCallback((id, value) => {
    setHidden((prev) => {
      const next = { ...prev, [id]: value }
      saveHiddenRecs(storageKey, next)
      return next
    })
  }, [storageKey])

  return { visible, hide, storageKey }
}

/**
 * One collapsed AI recommendation. Tapping opens a bottom sheet with the
 * full text and actions (create, dismiss, remind later, next, view all).
 * All recommendations still come from the existing
 * buildProfileRecommendations output — this only changes presentation.
 */
function MobileAiRecommendation({ visible, onHide, storageKey, loading = false, unavailable = false }) {
  const [index, setIndex] = useState(0)
  const [view, setView] = useState(null) // null | 'detail' | 'all'

  useEffect(() => {
    setIndex(0)
  }, [storageKey])

  const rec = visible.length ? visible[index % visible.length] : null

  const hide = (id, value) => {
    onHide(id, value)
    setIndex(0)
    if (visible.length <= 1) setView(null)
  }

  if (!rec) {
    return (
      <section className="tdv2-card tdv2m-ai glass-panel glass-panel--ai" aria-labelledby="tdv2m-ai-h" data-tour="ai-recs">
        <div className="tdv2m-ai-top">
          <h2 className="tdv2-eyebrow tdv2m-ai-eyebrow" id="tdv2m-ai-h">
            <Sparkles size={16} strokeWidth={2} aria-hidden="true" />
            AI Recommendation
          </h2>
        </div>
        {loading ? (
          <CardPlaceholder label="Loading suggestions…" lines={2} />
        ) : unavailable ? (
          <p className="tdv2m-ai-meta">Suggestions will show once your library loads.</p>
        ) : (
          <>
            <p className="tdv2m-ai-title is-quiet">No suggestions right now</p>
            <p className="tdv2m-ai-meta">New ones show here as the term goes on.</p>
          </>
        )}
      </section>
    )
  }

  const metaBits = [rec.context?.grade, rec.context?.subject].filter(Boolean)

  return (
    <>
      <section className="tdv2-card tdv2m-ai glass-panel glass-panel--ai" aria-labelledby="tdv2m-ai-h" data-tour="ai-recs">
        <button
          type="button"
          className="tdv2m-ai-open"
          aria-haspopup="dialog"
          onClick={() => setView('detail')}
        >
          <div className="tdv2m-ai-top">
            <h2 className="tdv2-eyebrow tdv2m-ai-eyebrow" id="tdv2m-ai-h">
              <Sparkles size={16} strokeWidth={2} aria-hidden="true" />
              AI Recommendation
            </h2>
            <span className="tdv2m-ai-count" aria-label={`${visible.length} recommendations`}>
              {visible.length}
            </span>
            <ChevronRight size={18} strokeWidth={2} className="tdv2m-ai-chev" aria-hidden="true" />
          </div>
          <p className="tdv2m-ai-title">{rec.title}</p>
          {metaBits.length ? (
            <p className="tdv2m-ai-meta">{metaBits.join(' · ')}</p>
          ) : null}
        </button>
      </section>

      <BottomSheet
        open={view !== null}
        onClose={() => setView(null)}
        title={view === 'all' ? 'All Recommendations' : 'AI Recommendation'}
      >
        {view === 'all' ? (
          <div className="tdv2m-sheet-list">
            {visible.map((r) => (
              <button
                key={r.id}
                type="button"
                className="tdv2m-recall-row"
                onClick={() => {
                  setIndex(visible.indexOf(r))
                  setView('detail')
                }}
              >
                <span style={{ minWidth: 0 }}>
                  <span className="tdv2m-recall-title">{r.title}</span>
                  <span className="tdv2m-recall-text">{r.text}</span>
                </span>
                <ChevronRight size={17} strokeWidth={2} aria-hidden="true" />
              </button>
            ))}
          </div>
        ) : (
          <div className="tdv2m-rec-detail">
            <h3 className="tdv2m-rec-title">{rec.title}</h3>
            {metaBits.length ? (
              <div className="tdv2-ai-context">
                {metaBits.map((bit) => (
                  <span key={bit} className="tdv2-ai-chip">{bit}</span>
                ))}
              </div>
            ) : null}
            <p className="tdv2m-rec-text">{rec.text}</p>
            <div className="tdv2m-rec-actions">
              {/* Link, not button — the copper visual survives the .tdv2
                  button reset only on anchors */}
              <Link
                to={rec.to}
                className="tdv2-btn-copper tdv2m-rec-primary"
                onClick={() => setView(null)}
              >
                {rec.actionLabel || 'Open'}
                <ArrowRight size={16} strokeWidth={2} aria-hidden="true" />
              </Link>
              <div className="tdv2m-rec-secondary">
                <button type="button" onClick={() => hide(rec.id, Date.now() + SNOOZE_MS)}>
                  <BellOff size={15} strokeWidth={1.9} aria-hidden="true" />
                  Remind me later
                </button>
                <button type="button" onClick={() => hide(rec.id, 'dismissed')}>
                  <X size={15} strokeWidth={2} aria-hidden="true" />
                  Dismiss
                </button>
              </div>
              {visible.length > 1 ? (
                <div className="tdv2m-rec-nav">
                  <button type="button" onClick={() => setIndex((i) => (i + 1) % visible.length)}>
                    Next recommendation
                  </button>
                  <button type="button" onClick={() => setView('all')}>
                    View all ({visible.length})
                  </button>
                </div>
              ) : null}
            </div>
          </div>
        )}
      </BottomSheet>
    </>
  )
}

/** "Good afternoon, Mahenga 👋" with the plan pill beside it — one line. */
function GreetingRow({ greeting, plan }) {
  return (
    <div className="tdv2m-greet">
      <h1 className="tdv2m-greet-name">
        {greeting.label}, {greeting.name}{' '}
        <span aria-hidden="true">👋</span>
      </h1>
      {plan?.label ? (
        <span className={`tdv2m-greet-pill tier-${plan.tier || 'free'}`}>
          {plan.tier === 'max' ? <Crown size={13} strokeWidth={2.2} aria-hidden="true" /> : null}
          {plan.label}
        </span>
      ) : null}
    </div>
  )
}

/** School, term progress and days left — or the holiday reopen date. */
function TermRows({ hero }) {
  const term = hero?.term
  const weekKnown = Number.isFinite(term?.weekNumber) && Number.isFinite(term?.totalWeeks)
  const fraction = weekKnown ? progressFraction(term.weekNumber, term.totalWeeks) : 0
  if (!hero?.schoolName && !term && !hero?.nextTermOpens) return null
  return (
    <div className="tdv2-card tdv2m-week-term glass-surface">
      {hero?.schoolName ? (
        <p className="tdv2m-week-row tdv2m-week-school">
          <School size={16} strokeWidth={1.9} aria-hidden="true" />
          <span>{hero.schoolName}</span>
        </p>
      ) : null}
      {term ? (
        <>
          <p className="tdv2m-week-row">
            <CalendarCheck size={16} strokeWidth={1.9} aria-hidden="true" />
            <span>
              Term {term.termNumber}
              {weekKnown ? <> · Week {term.weekNumber} of {term.totalWeeks}</> : null}
            </span>
          </p>
          {weekKnown ? (
            <div
              className="tdv2m-week-progress"
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={term.totalWeeks}
              aria-valuenow={term.weekNumber}
              aria-label={`Week ${term.weekNumber} of ${term.totalWeeks}`}
            >
              <span style={{ width: `${Math.round(fraction * 100)}%` }} />
            </div>
          ) : null}
          {Number.isFinite(term.daysLeft) ? (
            <p className="tdv2m-week-row tdv2m-week-days">
              <CalendarDays size={14} strokeWidth={1.9} aria-hidden="true" />
              <span>{term.daysLeft} teaching day{term.daysLeft === 1 ? '' : 's'} left</span>
            </p>
          ) : null}
        </>
      ) : hero?.nextTermOpens ? (
        // The reopen date is the one fact this row exists to show, so it
        // wraps rather than ellipsising (.tdv2m-week-holiday).
        <p className="tdv2m-week-row tdv2m-week-holiday">
          <CalendarCheck size={16} strokeWidth={1.9} aria-hidden="true" />
          <span>School holiday · next term opens {hero.nextTermOpens}</span>
        </p>
      ) : null}
    </div>
  )
}

/**
 * "This week" — one bar holding what used to be the hero, the checklist and
 * the AI card. Collapsed it shows only the counts; tapped it opens the term
 * rows, the checklist and the recommendation in place.
 */
function ThisWeek({
  hero, checklist = [], checklistTitle, holiday = false, checklistError, libraryError,
  loading, needsProfile, recommendations,
}) {
  const [open, setOpen] = useState(false)
  const panelId = useId()
  const { visible, hide, storageKey } = useVisibleRecommendations(recommendations)
  const complete = checklist.filter((i) => (i.done || 0) >= i.total).length
  // Between terms the rows are next term's, so nothing is behind yet and the
  // bar shows no "0 of 4".
  const label = holiday ? checklistTitle : 'This week'
  const showCount = checklist.length > 0 && !holiday
  const summary = [
    showCount ? `checklist ${complete} of ${checklist.length} done` : null,
    visible.length ? `${visible.length} AI suggestion${visible.length === 1 ? '' : 's'}` : null,
  ].filter(Boolean).join(', ')
  return (
    <section className="tdv2m-week" data-tour="hero">
      <button
        type="button"
        className="tdv2m-week-bar"
        aria-expanded={open}
        aria-controls={panelId}
        aria-label={summary ? `${label}: ${summary}` : label}
        onClick={() => setOpen((v) => !v)}
      >
        <span className="tdv2m-week-label">{label}</span>
        {showCount ? (
          <span className="tdv2m-week-chip tone-copper" aria-hidden="true">
            <ListChecks size={15} strokeWidth={2} />
            <span className="tdv2m-week-count">{complete}/{checklist.length}</span>
          </span>
        ) : null}
        {visible.length ? (
          <span className="tdv2m-week-chip tone-ai" aria-hidden="true">
            <Sparkles size={15} strokeWidth={2} />
            <span className="tdv2m-week-count">{visible.length}</span>
          </span>
        ) : null}
        <ChevronDown size={18} strokeWidth={2} className="tdv2m-week-chev" aria-hidden="true" />
      </button>
      {open ? (
        <div className="tdv2m-week-panel" id={panelId}>
          <TermRows hero={hero} />
          <WeeklyChecklistCard
            items={checklist}
            title={checklistTitle}
            holiday={holiday}
            loading={loading}
            unavailable={checklistError}
          />
          {/* A teacher with no classes yet has the "Tell us your classes" card
              on the page itself. */}
          {needsProfile ? null : (
            <MobileAiRecommendation
              visible={visible}
              onHide={hide}
              storageKey={storageKey}
              loading={loading}
              unavailable={libraryError}
            />
          )}
        </div>
      ) : null}
    </section>
  )
}

/** One row back to the document saved last. A grey row holds its place. */
function LastDocumentRow({ doc, loading }) {
  if (loading) return <div className="tdv2m-last zx-sk" aria-hidden="true" />
  if (!doc) return null
  const DocIcon = iconForTool(doc.tool)
  return (
    <PressLink to={doc.to} className="tdv2-card tdv2m-last" aria-label={`Open your last document: ${doc.title}`}>
      <span className="tdv2-doc-icon" aria-hidden="true">
        <DocIcon size={19} strokeWidth={1.75} />
      </span>
      <span className="tdv2m-last-text">
        <span className="tdv2m-last-title">{doc.title}</span>
        <span className="tdv2m-last-meta">
          {[doc.type, doc.ago ? `Saved ${doc.ago}` : ''].filter(Boolean).join(' · ')}
        </span>
      </span>
      <ChevronRight size={18} strokeWidth={2} aria-hidden="true" />
    </PressLink>
  )
}

/** How many of today's lessons a phone shows before "See all". */
const PHONE_TODAY_ROWS = 3

/**
 * Dedicated MOBILE information architecture for the dashboard (< 768px) —
 * a greeting, today's lessons on a school day, one row back to the last
 * document, the folded "This week" bar, then every teacher tool
 * in the All Teacher Tools panels. Same props contract as the desktop layout
 * inside DashboardView, so live data and the mock preview both flow through
 * unchanged.
 */
export default function MobileDashboardContent({
  greeting,
  hero = null,
  today = [],
  lastOpened = null,
  needsProfile = null,
  recommendations,
  savedCounts = null,
  launcherWarnings = [],
  checklist,
  checklistTitle,
  holiday = false,
  checklistError = false,
  libraryError = false,
  loadErrors = [],
  onRetryFeed,
  loading = false,
  banner = null,
}) {
  const [toolsOpen, setToolsOpen] = useState(false)
  const closeTools = useCallback(() => setToolsOpen(false), [])
  const tools = usePhoneTools()
  const groups = useMemo(() => groupStudiosByCategory(tools, PHONE_TOOL_CATEGORIES), [tools])

  return (
    <div className="tdv2m">
      <main className="tdv2m-content">
        <GreetingRow greeting={greeting} plan={hero?.plan} />

        <TodayCard lessons={today} limit={PHONE_TODAY_ROWS} />
        {needsProfile ? <ClassesPromptCard /> : null}
        <LastDocumentRow doc={lastOpened} loading={loading} />

        <ThisWeek
          hero={hero}
          checklist={checklist}
          checklistTitle={checklistTitle}
          holiday={holiday}
          needsProfile={needsProfile}
          checklistError={checklistError}
          libraryError={libraryError}
          loading={loading}
          recommendations={recommendations}
        />

        {/* The feed card is desktop only; a failed load must still be said
            here, with its Retry. */}
        {loadErrors.length > 0 ? <FeedStatusCard items={loadErrors} onRetry={onRetryFeed} /> : null}

        {banner}

        <section className="tdv2m-alltools-list" aria-labelledby="tdv2m-alltools-h" data-tour="quick-create">
          <div className="tdv2m-section-head">
            <h2 className="tdv2-eyebrow" id="tdv2m-alltools-h">All Teacher Tools</h2>
            <button type="button" className="tdv2-link-action" onClick={() => setToolsOpen(true)}>
              <Search size={15} strokeWidth={2} aria-hidden="true" />
              Search tools
            </button>
          </div>
          <StudioGroupPanels
            groups={groups}
            savedCounts={savedCounts}
            warnings={launcherWarnings}
            loading={loading}
          />
        </section>
      </main>

      {toolsOpen ? (
        <MobileToolsScreen
          onClose={closeTools}
          savedCounts={savedCounts}
          warnings={launcherWarnings}
          loading={loading}
        />
      ) : null}
    </div>
  )
}
