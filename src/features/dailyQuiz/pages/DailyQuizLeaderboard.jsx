/**
 * DailyQuizLeaderboard — the weekly board at `/daily/leaderboard`.
 *
 * Everyone in a grade sits the same five questions on the same day, which is
 * the only reason this board means anything: a personalised daily quiz
 * cannot be ranked, because you would be comparing a child who drew easy
 * questions with one who drew hard ones.
 *
 * Two rules the copy has to keep:
 *   - ties break on how quickly the quiz was finished, RECORDED QUIETLY and
 *     never shown as a countdown while the child plays;
 *   - only guardian-approved learners appear here, per /child-safety. A
 *     learner who is not approved still plays and still keeps their score.
 */
import { useEffect, useMemo, useState } from 'react'
import { getWeeklyBoard, getMyWeekEntry, countAheadOnBoard, weekIdFor } from '../services/dailyQuizService'
import { rankWithViewer, buildWeekSummary, weekDates } from '../lib/dailyQuizCore'
import { useAuth } from '../../../contexts/AuthContext'
import LearnerBackButton from '../../../shared/components/LearnerBackButton'
import SeoHelmet from '../../../shared/components/SeoHelmet'
import { useGoUp } from '../../../shared/hooks/useGoBack'
import '../dailyQuiz.css'

const TOP_N = 10

export default function DailyQuizLeaderboard() {
  const goUp = useGoUp('/daily')
  const { currentUser, userProfile } = useAuth()
  const grade = userProfile?.grade
  const weekId = useMemo(() => weekIdFor(new Date()), [])

  const [entries, setEntries] = useState([])
  const [mine, setMine] = useState(null)
  const [ahead, setAhead] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)

  useEffect(() => {
    let cancelled = false
    if (!grade) { setLoading(false); return undefined }
    ;(async () => {
      try {
        const [board, own] = await Promise.all([
          getWeeklyBoard({ grade, weekId }),
          getMyWeekEntry({ grade, weekId, uid: currentUser?.uid }),
        ])
        // Below the fetched rows, their place has to be counted.
        const outside = own && !board.some((e) => e.uid === own.uid)
        const count = outside ? await countAheadOnBoard({ grade, weekId, points: own.points }) : null
        if (cancelled) return
        setAhead(count)
        setEntries(board)
        setMine(own)
      } catch (err) {
        console.error('weekly board load failed', err)
        if (!cancelled) setError(err)
      } finally {
        if (!cancelled) setLoading(false)
      }
    })()
    return () => { cancelled = true }
  }, [grade, weekId, currentUser?.uid])

  const { rows, viewer } = useMemo(
    () => rankWithViewer(entries, currentUser?.uid, { mine, ahead }),
    [entries, currentUser?.uid, mine, ahead],
  )
  const week = buildWeekSummary(mine || viewer)
  // A dash until the numbers are really known: 0 says "you did nothing".
  const known = !loading && !error

  return (
    <div className="dq">
      <SeoHelmet title="Today’s Quiz leaderboard" path="/daily/leaderboard" noIndex />
      <div className="lhx-back-row dq-back">
        <LearnerBackButton label="Back to Today’s Quiz" onClick={goUp} />
      </div>
      <h1 className="dq-title">Today’s Quiz leaderboard</h1>
      <p className="dq-title-sub">{grade ? `Grade ${grade} · ` : ''}This week, {weekDates()}</p>

      <div className="dq-stats">
        <div className="dq-stat">
          <div className="dq-stat-v">{known ? week.label : '—'}</div>
          <div className="dq-stat-l">Days this week</div>
        </div>
        <div className="dq-stat">
          <div className="dq-stat-v">{known ? week.points : '—'}</div>
          <div className="dq-stat-l">Points this week</div>
        </div>
        <div className="dq-stat">
          <div className="dq-stat-v">{known && viewer?.position ? `#${viewer.position}` : '—'}</div>
          <div className="dq-stat-l">Grade {grade || '—'} rank</div>
        </div>
      </div>

      <div className="dq-card">
        <h2 className="dq-kicker">Top {TOP_N}</h2>

        {loading && <p role="status" style={{ fontSize: 13.5 }}>Loading the board…</p>}

        {!loading && error && (
          // A failed read is never rendered as an empty board — an empty
          // board is a claim that nobody has played.
          <p style={{ fontSize: 13.5 }}>
            We couldn’t load the board just now. Check your connection and try again.
          </p>
        )}

        {!loading && !error && rows.length === 0 && (
          <p style={{ fontSize: 13.5, color: 'var(--lhx-muted)' }}>
            Nobody has played yet this week. Be the first.
          </p>
        )}

        {!loading && !error && rows.slice(0, TOP_N).map((r) => (
          <div key={r.uid} className={`dq-lb-row${r.isViewer ? ' is-viewer' : ''}`}>
            <div className="dq-lb-pos">{r.position}</div>
            <div className="dq-lb-name">{r.isViewer ? 'You' : (r.displayName || 'Learner')}</div>
            <div className="dq-lb-points">{r.points}</div>
          </div>
        ))}

        {/* The viewer's own row, when they are below the visible top. */}
        {!loading && !error && viewer && !rows.slice(0, TOP_N).includes(viewer) && (
          <>
            <div style={{ textAlign: 'center', color: 'var(--lhx-faint)', fontWeight: 900, padding: 6 }}>
              · · ·
            </div>
            <div className="dq-lb-row is-viewer">
              <div className="dq-lb-pos">{viewer.position ?? '—'}</div>
              <div className="dq-lb-name">You</div>
              <div className="dq-lb-points">{viewer.points}</div>
            </div>
          </>
        )}
      </div>

      <div className="dq-card">
        <h2 className="dq-kicker">How points work</h2>
        <div style={{ fontSize: 13, lineHeight: 1.65 }}>
          10 points for each right answer, and 10 more if you get all five right.<br />
          If two learners have the same points, the one who finished faster is higher.<br />
          A new board starts every <b>Monday</b>. Only learners whose parent or guardian has said
          it’s OK appear here.
        </div>
      </div>
    </div>
  )
}
