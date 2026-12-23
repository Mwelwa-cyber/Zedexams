/**
 * /my-papers — My attempts on past papers, on the Z-Study look, inside the
 * learner shell (2026-12-20, the owner's pick from the "old look" mockup).
 *
 * Three lists, one card per paper:
 *   - Quiz results: the paper quizzes this account has finished, best score
 *     in each card (paperQuizAttempts, through listMyPaperRecord).
 *   - Practised: quiz practice they reached the end of. Not scored; the card
 *     opens the answers they gave.
 *   - Timed practice: the timed runs over a paper's pages, best time in each
 *     card (paperAttempts). Timed practice stays on every paper (owner,
 *     2026-12-20), so its history stays here too.
 * The grouping and the wording of numbers live in lib/myAttemptsCore.js.
 *
 * Auth-gated by its route (ProtectedRoute). The quiz cover's "Best" button
 * opens the marked answers directly (`?answers=exam`), as each card here does.
 */

import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import '../../../shared/styles/learnerTheme.css'
import '../zStudyMyAttempts.css'
import { useAuth } from '../../../contexts/AuthContext'
import { whenAppCheckReady } from '../../../firebase/config'
import { listMyPaperAttempts, getCachedPublishedPapers, loadPublishedPapers } from '../../../utils/pastPapers'
import { listMyPaperRecord } from '../quiz/services/paperQuizHistory'
import { quizPath, viewPath } from '../lib/paperNav'
import { paperRowName } from '../lib/papersRowCore'
import { subjectMeta } from '../lib/paperVisuals'
import {
  finishedPractice, formatRunTime, formatWhen, groupPracticeRuns, groupQuizAttempts, triesLine,
} from '../lib/myAttemptsCore'
import { answersPath } from '../quiz/lib/pastAnswers'
import SeoHelmet from '../../../shared/components/SeoHelmet'
import Skeleton from '../../../shared/components/Skeleton'
import LearnerBackButton from '../../../shared/components/LearnerBackButton'
import { useGoUp } from '../../../shared/hooks/useGoBack.js'

function paperFacts(paper, fallback = {}) {
  const subject = paper?.subject ?? fallback.subject ?? null
  const meta = subjectMeta(subject)
  const grade = paper?.grade ?? fallback.grade ?? null
  const name = paper ? paperRowName(paper) : (fallback.title || 'Past paper')
  return {
    meta,
    title: paper || subject ? meta.fullLabel : (fallback.title || 'Past paper'),
    sub: [grade ? `Grade ${grade}` : '', name].filter(Boolean).join(' · '),
    viewTo: paper ? viewPath(paper) : `/papers/${fallback.paperId}`,
  }
}

function PaperTile({ meta }) {
  const { Icon } = meta
  return (
    <span className={`zs-ma-tile ${meta.tile}`} aria-hidden="true">
      <Icon size={20} strokeWidth={2.2} />
    </span>
  )
}

function QuizCard({ group, paper }) {
  const f = paperFacts(paper, { paperId: group.paperId })
  return (
    <article className="lhx-card zs-ma-card">
      <div className="zs-ma-row">
        <PaperTile meta={f.meta} />
        <div className="zs-ma-main">
          <h3 className="zs-ma-title">{f.title}</h3>
          <p className="zs-ma-sub">{f.sub}</p>
          <div className="zs-ma-bar" aria-hidden="true"><span style={{ width: `${Math.max(0, Math.min(100, group.bestPercent))}%` }} /></div>
          <p className="zs-ma-meta">
            <strong>Best {group.bestPercent}%</strong> · {triesLine(group.tries)} · {formatWhen(group.lastMs)}
          </p>
        </div>
      </div>
      <div className="zs-ma-actions">
        <Link to={answersPath(group.paperId, 'exam')} className="lhx-btn lhx-btn-sm lhx-btn-white is-wide">See my answers</Link>
        <Link to={f.viewTo} className="lhx-btn lhx-btn-sm lhx-btn-white">Open paper</Link>
        <Link to={quizPath(group.paperId)} className="lhx-btn lhx-btn-sm lhx-btn-primary">Try again</Link>
      </div>
    </article>
  )
}

function PractisedCard({ run, paper }) {
  const f = paperFacts(paper, { paperId: run.paperId })
  return (
    <article className="lhx-card zs-ma-card">
      <div className="zs-ma-row">
        <PaperTile meta={f.meta} />
        <div className="zs-ma-main">
          <h3 className="zs-ma-title">{f.title}</h3>
          <p className="zs-ma-sub">{f.sub}</p>
          <p className="zs-ma-meta">
            <strong>{`${run.answered} ${run.answered === 1 ? 'question' : 'questions'} practised`}</strong>
            {run.lastMs ? ` · ${formatWhen(run.lastMs)}` : ''}
          </p>
        </div>
      </div>
      <div className="zs-ma-actions">
        <Link to={answersPath(run.paperId, 'practice')} className="lhx-btn lhx-btn-sm lhx-btn-white">See my answers</Link>
        <Link to={`${quizPath(run.paperId)}?mode=practice`} className="lhx-btn lhx-btn-sm lhx-btn-primary">Practise again</Link>
      </div>
    </article>
  )
}

function PracticeCard({ group, paper }) {
  const f = paperFacts(paper, group)
  return (
    <article className="lhx-card zs-ma-card">
      <div className="zs-ma-row">
        <PaperTile meta={f.meta} />
        <div className="zs-ma-main">
          <h3 className="zs-ma-title">{f.title}</h3>
          <p className="zs-ma-sub">{f.sub}</p>
          <p className="zs-ma-meta">
            <strong>Best time {formatRunTime(group.bestSeconds)}</strong> · {triesLine(group.tries)} · {formatWhen(group.lastMs)}
          </p>
        </div>
      </div>
      <div className="zs-ma-actions">
        <Link to={f.viewTo} className="lhx-btn lhx-btn-sm lhx-btn-white">Open paper</Link>
        <Link to={`/papers/${group.paperId}/practice`} className="lhx-btn lhx-btn-sm lhx-btn-primary">Practise again</Link>
      </div>
    </article>
  )
}

export default function MyPapersHistory() {
  const { currentUser } = useAuth()
  const goUp = useGoUp('/papers')
  const [quizRows, setQuizRows] = useState([])
  const [practiceRows, setPracticeRows] = useState([])
  const [runs, setRuns] = useState([])
  const [papers, setPapers] = useState(() => getCachedPublishedPapers() || [])
  const [loading, setLoading] = useState(true)
  // A read failed, so an empty page may not be the truth.
  const [errored, setErrored] = useState(false)

  useEffect(() => {
    if (!currentUser) return
    let cancelled = false
    setLoading(true)
    const uid = currentUser.uid
    Promise.allSettled([
      whenAppCheckReady().then(() => listMyPaperRecord(uid)),
      listMyPaperAttempts(uid, { limit: 60 }),
    ]).then(([record, practice]) => {
      if (cancelled) return
      if (record.status === 'fulfilled') {
        setQuizRows(record.value?.submitted || [])
        setPracticeRows(record.value?.practice || [])
      }
      if (practice.status === 'fulfilled') setRuns(practice.value || [])
      else console.warn('[MyPapersHistory] practice runs failed', practice.reason)
      setErrored(record.status === 'rejected' || practice.status === 'rejected' || record.value?.incomplete === true)
      setLoading(false)
    }).catch(() => {
      if (!cancelled) { setErrored(true); setLoading(false) }
    })
    whenAppCheckReady()
      .then(() => loadPublishedPapers())
      .then((list) => { if (!cancelled && Array.isArray(list)) setPapers(list) })
      .catch(() => { /* names fall back to what the runs saved */ })
    return () => { cancelled = true }
  }, [currentUser])

  const byId = useMemo(() => new Map(papers.map((p) => [p.id, p])), [papers])
  const quizGroups = useMemo(() => groupQuizAttempts(quizRows), [quizRows])
  const practiceGroups = useMemo(() => groupPracticeRuns(runs), [runs])
  const practised = useMemo(() => finishedPractice(practiceRows), [practiceRows])
  const empty = quizGroups.length === 0 && practiceGroups.length === 0 && practised.length === 0

  return (
    <>
      <SeoHelmet title="My attempts" description="Your past-paper quiz results and timed practice." path="/my-papers" noIndex />

      <div className="lhx-back-row">
        <LearnerBackButton label="Back to Papers" onClick={goUp} />
      </div>

      <div className="zs-ma">
        <h1 className="zs-ma-h1">My attempts</h1>
        <p className="zs-ma-lead">Every past paper you have tried, newest first.</p>

        {loading ? (
          <div className="zs-ma-list">
            {[0, 1, 2].map((i) => <Skeleton key={i} className="h-28 rounded-3xl" />)}
          </div>
        ) : errored && empty ? (
          <div role="alert" className="lhx-card zs-ma-empty">
            <p>We could not load your attempts. Check your connection and open this page again.</p>
          </div>
        ) : empty ? (
          <div className="lhx-card zs-ma-empty">
            <h2 className="zs-ma-section">Nothing here yet</h2>
            <p>Open a past paper and take its quiz, or start a timed practice. Your results gather here.</p>
            <Link to="/papers" className="lhx-btn lhx-btn-primary">Go to Papers</Link>
          </div>
        ) : (
          <>
            {quizGroups.length > 0 && (
              <section aria-labelledby="zs-ma-quiz" className="zs-ma-list">
                <h2 id="zs-ma-quiz" className="zs-ma-section">Quiz results</h2>
                {quizGroups.map((g) => <QuizCard key={g.paperId} group={g} paper={byId.get(g.paperId)} />)}
              </section>
            )}
            {practised.length > 0 && (
              <section aria-labelledby="zs-ma-practised" className="zs-ma-list">
                <h2 id="zs-ma-practised" className="zs-ma-section">Practised</h2>
                {practised.map((r) => <PractisedCard key={r.paperId} run={r} paper={byId.get(r.paperId)} />)}
              </section>
            )}
            {practiceGroups.length > 0 && (
              <section aria-labelledby="zs-ma-practice" className="zs-ma-list">
                <h2 id="zs-ma-practice" className="zs-ma-section">Timed practice</h2>
                {practiceGroups.map((g) => <PracticeCard key={g.paperId} group={g} paper={byId.get(g.paperId)} />)}
              </section>
            )}
          </>
        )}
      </div>
    </>
  )
}
