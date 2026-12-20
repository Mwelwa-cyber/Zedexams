/**
 * PapersLeaderboard — `/papers/leaderboard` (Z-Study mockup "Past papers
 * leaderboard", 2026-12).
 *
 * The weekly, grade-scoped board for past papers. A learner's FIRST on-time
 * whole-paper exam attempt at a paper earns 20 points plus 1 per percent; the server
 * writes the board when it marks the attempt (functions/papersLeaderboard),
 * so this page only reads. Game points stay on the games board.
 *
 * Inside LearnerLayout like /papers. Public route, like the games board: a
 * signed-out visitor gets a sign-in panel rather than a guard, because there
 * is no grade and no board to show them.
 */
import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../../../contexts/AuthContext'
import { useGoUp } from '../../../shared/hooks/useGoBack'
import LearnerBackButton from '../../../shared/components/LearnerBackButton'
import SeoHelmet from '../../../shared/components/SeoHelmet'
import { daysUntilWeekReset, previousWeekId, weekIdFor } from '../../../shared/utils/lusakaWeek'
import {
  EXAM_POINTS_LINE, endsLine, initialOf, msUntilLusakaMidnight, papersText, podiumOrder, pointsText,
  rankEntries, splitBoard, weekLine, youCard,
} from '../lib/papersBoardCore'
import {
  getMyPapersEntry, getMyPapersRank, getPapersBoard, subscribeToPapersBoard,
} from '../services/papersBoardService'
import '../zStudyPapersBoard.css'

function gradeOf(profile) {
  const n = Number(String(profile?.grade ?? '').trim())
  return Number.isInteger(n) && n > 0 ? n : null
}

function Avatar({ row }) {
  return (
    <span className={`zs-pb-av${row.isMe ? ' is-me' : ''}`} aria-hidden="true">
      {initialOf(row.displayName)}
    </span>
  )
}

function Row({ row }) {
  return (
    <li className={`zs-pb-row${row.isMe ? ' is-me' : ''}`}>
      <span className="zs-pb-rank">{row.rank ?? '–'}</span>
      <Avatar row={row} />
      <span className="zs-pb-row-txt">
        <span className="zs-pb-name">{row.displayName || 'Learner'}</span>
        <span className="zs-pb-sub">{row.isMe ? `That's you · ${papersText(row.papers)}` : papersText(row.papers)}</span>
      </span>
      <span className="zs-pb-pts">{pointsText(row.points)}</span>
    </li>
  )
}

export default function PapersLeaderboard() {
  const goUp = useGoUp('/papers')
  const { currentUser, userProfile } = useAuth()
  const uid = currentUser?.uid || null
  const grade = gradeOf(userProfile)

  // "Now" is re-read at each Lusaka midnight (and when the tab comes back), so
  // a page left open over Sunday night moves to the new week by itself.
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const timer = setTimeout(() => setNow(new Date()), msUntilLusakaMidnight(now) + 1000)
    const onVisible = () => {
      if (document.visibilityState !== 'visible') return
      const fresh = new Date()
      if (weekIdFor(fresh) !== weekIdFor(now) || daysUntilWeekReset(fresh) !== daysUntilWeekReset(now)) setNow(fresh)
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [now])
  const thisWeekId = useMemo(() => weekIdFor(now), [now])
  const lastWeekId = useMemo(() => previousWeekId(now), [now])
  const [which, setWhich] = useState('this')
  const lastWeek = which === 'last'
  const weekId = lastWeek ? lastWeekId : thisWeekId

  const [entries, setEntries] = useState(null)
  const [failed, setFailed] = useState(false)
  const [mine, setMine] = useState(null)
  const [myRank, setMyRank] = useState(null)

  useEffect(() => {
    if (!uid || !grade) return undefined
    setEntries(null)
    setFailed(false)
    if (lastWeek) {
      let cancelled = false
      getPapersBoard({ grade, weekId })
        .then((rows) => { if (!cancelled) setEntries(rows) })
        .catch(() => { if (!cancelled) { setEntries([]); setFailed(true) } })
      return () => { cancelled = true }
    }
    return subscribeToPapersBoard({ grade, weekId }, ({ entries: rows, error }) => {
      setEntries(rows || [])
      setFailed(Boolean(error))
    })
  }, [uid, grade, weekId, lastWeek])

  const ranked = useMemo(() => rankEntries(entries || [], uid), [entries, uid])
  const inList = ranked.find((r) => r.isMe) || null

  useEffect(() => {
    if (!uid || !grade) return undefined
    let cancelled = false
    setMine(null)
    setMyRank(null)
    getMyPapersEntry({ grade, weekId, uid }).then((entry) => {
      if (cancelled) return
      setMine(entry)
      if (entry) getMyPapersRank({ grade, weekId, points: entry.points }).then((r) => { if (!cancelled) setMyRank(r) })
    })
    return () => { cancelled = true }
  }, [uid, grade, weekId, inList?.points])

  const viewerEntry = inList || mine
  const viewerRank = inList ? inList.rank : myRank
  const { podium, rest, pinned } = splitBoard(ranked, viewerEntry, viewerRank)
  const card = youCard({ lastWeek, entry: viewerEntry, rank: viewerRank, ranked, winner: lastWeek ? ranked[0] : null })
  const loading = uid && grade && entries === null

  return (
    <div className="papers-proto">
      <SeoHelmet title="Past papers leaderboard" path="/papers/leaderboard" noIndex />
      <div className="zs-pb">
        <div className="lhx-back-row">
          <LearnerBackButton label="Back to Past papers" onClick={goUp} />
        </div>
        <header className="zs-pb-head">
          <h1 className="zs-pb-h1">Past papers leaderboard</h1>
          {grade && <p className="zs-pb-week">{weekLine({ grade, lastWeek, now })}</p>}
        </header>

        {!uid ? (
          <div className="zs-pb-panel">
            <p>Sign in to see this week's board for your grade.</p>
            <Link to="/login?redirect=/papers/leaderboard" className="zs-pb-btn">Sign in</Link>
          </div>
        ) : !grade ? (
          <div className="zs-pb-panel">
            <p>Choose your grade in Settings to see your grade's board.</p>
            <Link to="/settings" className="zs-pb-btn">Open Settings</Link>
          </div>
        ) : (
          <div className="zs-pb-grid">
            <div className="zs-pb-main">
              <div className="zs-pb-seg" role="group" aria-label="Which week">
                <button type="button" aria-pressed={!lastWeek} onClick={() => setWhich('this')}>This week</button>
                <button type="button" aria-pressed={lastWeek} onClick={() => setWhich('last')}>Last week</button>
              </div>

              {loading ? (
                <p className="zs-pb-note" role="status">Loading the board…</p>
              ) : failed && ranked.length === 0 ? (
                <p className="zs-pb-note" role="status">We could not load the board just now. Please try again later.</p>
              ) : ranked.length === 0 ? (
                <p className="zs-pb-note" role="status">
                  {lastWeek ? 'Nobody finished a paper last week.' : 'Nobody has finished a paper this week yet. Finish a whole paper in exam mode to be first.'}
                </p>
              ) : (
                <>
                  <section aria-labelledby="zs-pb-top">
                    <h2 id="zs-pb-top" className="zs-pb-h2">Top three</h2>
                    <ol className="zs-pb-podium">
                      {podiumOrder(podium).map((r) => (
                        <li key={r.uid} className={`zs-pb-step is-p${podium.indexOf(r) + 1}${r.isMe ? ' is-me' : ''}`}>
                          {podium.indexOf(r) === 0 && (
                            <svg className="zs-pb-crown" width="26" height="20" viewBox="0 0 26 20" aria-hidden="true">
                              <path d="M2 17 4 5l6 6 3-9 3 9 6-6 2 12z" fill="#f5b301" stroke="#3d2c00" strokeWidth="1.4" strokeLinejoin="round" />
                            </svg>
                          )}
                          <Avatar row={r} />
                          <span className="zs-pb-name">{r.displayName || 'Learner'}</span>
                          <span className="zs-pb-pts">{pointsText(r.points)}</span>
                          <span className="zs-pb-sub">{r.isMe ? "That's you" : papersText(r.papers)}</span>
                          <span className="zs-pb-medal" aria-label={`Place ${r.rank}`}>{r.rank}</span>
                        </li>
                      ))}
                    </ol>
                  </section>
                  {(rest.length > 0 || pinned) && (
                    <section aria-labelledby="zs-pb-rest">
                      <h2 id="zs-pb-rest" className="zs-pb-h2">Everyone else</h2>
                      <ol className="zs-pb-list">
                        {rest.map((r) => <Row key={r.uid} row={r} />)}
                        {pinned && (
                          <>
                            <li className="zs-pb-gap" aria-hidden="true">···</li>
                            <Row row={pinned} />
                          </>
                        )}
                      </ol>
                    </section>
                  )}
                </>
              )}
            </div>

            <aside className="zs-pb-side">
              <div className="zs-pb-you">
                <h2 className="zs-pb-h2">{card.head}</h2>
                <p className="zs-pb-you-line">{card.line}</p>
                <p className="zs-pb-you-next">{card.next}</p>
                {!lastWeek && <p className="zs-pb-ends">{endsLine(daysUntilWeekReset(now))}</p>}
              </div>
              <div className="zs-pb-how">
                <h2 className="zs-pb-h2">How points work</h2>
                <ul>
                  <li><span className="zs-pb-how-k">20</span><span>Finish a whole past paper in exam mode: 20 points.</span></li>
                  <li><span className="zs-pb-how-k">+%</span><span>Your score adds 1 point for every 1%. So 68% gives you 88 points.</span></li>
                  <li><span className="zs-pb-how-k">1st</span><span>Only your first full go at each paper counts, in exam mode. Practising a paper again is always fine, it just adds no points.</span></li>
                  <li><span className="zs-pb-how-k">{grade}</span><span>Each grade has its own board. It starts again every Monday at 00:00.</span></li>
                </ul>
                <p className="zs-pb-how-note">{EXAM_POINTS_LINE}</p>
                <p className="zs-pb-small">Only first names and the first letter of the surname show. Game points stay on the games leaderboard.</p>
              </div>
            </aside>
          </div>
        )}
      </div>
    </div>
  )
}
