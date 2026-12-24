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
import LearnerPageTop from '../../../shared/components/LearnerPageTop'
import LearnerBoardRow, { LearnerPodium } from '../../../shared/components/LearnerBoardRow'
import LearnerLoading from '../../../shared/components/LearnerLoading'
import SeoHelmet from '../../../shared/components/SeoHelmet'
import { useBackTo } from '../../../shared/hooks/useGoBack'
import '../dailyQuiz.css'

const TOP_N = 10

const placeOf = (r) => ({
  rank: r.position, isMe: r.isViewer,
  name: r.isViewer ? 'You' : (r.displayName || 'Learner'),
  points: `${Number(r.points) || 0} pts`,
})

export default function DailyQuizLeaderboard() {
  const back = useBackTo('/daily')
  const { currentUser, userProfile } = useAuth()
  const grade = userProfile?.grade
  const weekId = useMemo(() => weekIdFor(new Date()), [])

  const [entries, setEntries] = useState([])
  const [mine, setMine] = useState(null)
  const [ahead, setAhead] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [tries, setTries] = useState(0)

  useEffect(() => {
    let cancelled = false
    if (!grade) { setLoading(false); return undefined }
    setLoading(true)
    setError(null)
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
  }, [grade, weekId, currentUser?.uid, tries])

  const { rows, viewer } = useMemo(
    () => rankWithViewer(entries, currentUser?.uid, { mine, ahead }),
    [entries, currentUser?.uid, mine, ahead],
  )
  const week = buildWeekSummary(mine || viewer)
  const below = viewer && !rows.slice(0, TOP_N).includes(viewer)
  // A dash until the numbers are really known: 0 says "you did nothing".
  const known = !loading && !error

  return (
    <div className="dq">
      <SeoHelmet title="Today’s Quiz leaderboard" path="/daily/leaderboard" noIndex />
      <LearnerPageTop
        className="dq-top"
        // The page behind is Today’s Quiz itself when it has no name of its own.
        back={back.label === 'Back' ? { ...back, label: 'Back to Today’s Quiz' } : back}
        title="Today’s Quiz leaderboard"
        sub={`${grade ? `Grade ${grade} · ` : ''}This week, ${weekDates()}`}
      />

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

        {loading && <LearnerLoading shape="board" label="Loading the board…" />}

        {!loading && error && (
          // A failed read is never rendered as an empty board — an empty
          // board is a claim that nobody has played.
          <div className="dq-say">
            <p>We couldn’t load the board just now. Check your connection and try again.</p>
            <button type="button" className="lhx-btn lhx-btn-second" onClick={() => setTries((n) => n + 1)}>Try again</button>
          </div>
        )}

        {!loading && !error && rows.length === 0 && (
          <p className="dq-row-small">Nobody has played yet this week. Be the first.</p>
        )}

        {!loading && !error && rows.length > 0 && (
          <>
            <LearnerPodium label="Top three this week" places={rows.slice(0, 3).map(placeOf)} />
            {(rows.length > 3 || below) && (
              <ol className="lhx-rank-list dq-lb-rest">
                {rows.slice(3, TOP_N).map((r) => <LearnerBoardRow key={r.uid} {...placeOf(r)} />)}
                {/* The viewer's own row, when they are below the visible top. */}
                {below && (
                  <>
                    <li className="lhx-rank-gap" aria-hidden="true">···</li>
                    <LearnerBoardRow {...placeOf(viewer)} />
                  </>
                )}
              </ol>
            )}
          </>
        )}
      </div>

      <div className="dq-card">
        <h2 className="dq-kicker">How points work</h2>
        <div className="dq-row-text">
          10 points for each right answer, and 10 more if you get all five right.<br />
          If two learners have the same points, the one who finished faster is higher.<br />
          A new board starts every <b>Monday</b>. Only learners whose parent or guardian has said
          it’s OK appear here.
        </div>
      </div>
    </div>
  )
}
