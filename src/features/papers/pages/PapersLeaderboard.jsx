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
import { useBackTo } from '../../../shared/hooks/useGoBack'
import LearnerPageTop from '../../../shared/components/LearnerPageTop'
import LearnerBoardRow, { LearnerPodium } from '../../../shared/components/LearnerBoardRow'
import LearnerLoading from '../../../shared/components/LearnerLoading'
import SeoHelmet from '../../../shared/components/SeoHelmet'
import { daysUntilWeekReset, previousWeekId, weekIdFor } from '../../../shared/utils/lusakaWeek'
import {
  EXAM_POINTS_LINE, endsLine, initialOf, msUntilLusakaMidnight, ordinal, papersText, pointsText,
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

function placeOf(r) {
  const papers = papersText(r.papers)
  const name = r.displayName || 'Learner'
  return {
    rank: r.rank, name, initial: initialOf(r.displayName), isMe: r.isMe,
    points: pointsText(r.points),
    sub: r.isMe ? `That's you · ${papers}` : papers,
    spoken: `${r.rank ? `${ordinal(r.rank)}: ` : ''}${name}${r.isMe ? ' (you)' : ''}, ${pointsText(r.points)}, ${papers}`,
  }
}

export default function PapersLeaderboard() {
  const back = useBackTo('/papers')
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
  const [tries, setTries] = useState(0)
  const retry = () => setTries((n) => n + 1)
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
  }, [uid, grade, weekId, lastWeek, tries])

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
        <LearnerPageTop
          back={back}
          title="Past papers leaderboard"
          sub={grade ? weekLine({ grade, lastWeek, now }) : undefined}
        />

        {!uid ? (
          <div className="zs-pb-panel">
            <p>Sign in to see this week's board for your grade.</p>
            <Link to="/login?redirect=/papers/leaderboard" className="lhx-btn lhx-btn-primary">Sign in</Link>
          </div>
        ) : !grade ? (
          <div className="zs-pb-panel">
            <p>Choose your grade in Settings to see your grade's board.</p>
            <Link to="/settings" className="lhx-btn lhx-btn-primary">Open Settings</Link>
          </div>
        ) : (
          <div className="zs-pb-grid">
            {/* Four parts, in reading order for a phone: which week, where
                the learner stands, the board, then the rules (folded). From
                1000px the CSS grid puts "you" and the rules in a side column. */}
            <div className="zs-pb-seg" role="group" aria-label="Which week">
              <button type="button" aria-pressed={!lastWeek} onClick={() => setWhich('this')}>This week</button>
              <button type="button" aria-pressed={lastWeek} onClick={() => setWhich('last')}>Last week</button>
            </div>

            <section className="zs-pb-you" aria-labelledby="zs-pb-you-h">
              <h2 id="zs-pb-you-h" className="zs-pb-h2">{card.head}</h2>
              <p className="zs-pb-you-line">{card.line}</p>
              <p className="zs-pb-you-next">{card.next}</p>
              {!lastWeek && <p className="zs-pb-ends">{endsLine(daysUntilWeekReset(now))}</p>}
            </section>

            <div className="zs-pb-main">
              {loading ? (
                <LearnerLoading shape="board" label="Loading the board…" onRetry={retry} />
              ) : failed && ranked.length === 0 ? (
                <div className="zs-pb-note" role="status">
                  <p>We could not load the board just now. Check your connection.</p>
                  <button type="button" className="lhx-btn lhx-btn-second" onClick={retry}>Try again</button>
                </div>
              ) : ranked.length === 0 ? (
                <p className="zs-pb-note" role="status">
                  {lastWeek ? 'Nobody finished a paper last week.' : 'Nobody has finished a paper this week yet. Finish a whole paper in exam mode to be first.'}
                </p>
              ) : (
                <>
                  <section aria-labelledby="zs-pb-top">
                    <h2 id="zs-pb-top" className="zs-pb-h2">Top three</h2>
                    <LearnerPodium label="Top three" places={podium.map((r) => ({ ...placeOf(r), sub: r.isMe ? "That's you" : papersText(r.papers) }))} />
                  </section>
                  {(rest.length > 0 || pinned) && (
                    <section aria-labelledby="zs-pb-rest">
                      <h2 id="zs-pb-rest" className="zs-pb-h2">Everyone else</h2>
                      <ol className="lhx-rank-list">
                        {rest.map((r) => <LearnerBoardRow key={r.uid} {...placeOf(r)} />)}
                        {pinned && (
                          <>
                            <li className="lhx-rank-gap" aria-hidden="true">···</li>
                            <LearnerBoardRow {...placeOf(pinned)} />
                          </>
                        )}
                      </ol>
                    </section>
                  )}
                </>
              )}
            </div>

            {/* The rules are the same on every visit, so they are folded. The
                one line a free learner needs (why they have no points yet)
                stays in view under them. */}
            <aside className="zs-pb-how">
              <details className="lhx-more">
                <summary>How points work</summary>
                <ul>
                  <li>Finish a whole past paper in exam mode: 20 points.</li>
                  <li>Plus 1 point for every 1% you score. So 68% gives you 88 points.</li>
                  <li>Only your first full go at each paper counts, in exam mode. Practice adds no points.</li>
                  <li>Each grade has its own board. A new one starts every Monday at 00:00.</li>
                  <li>Only first names and the first letter of the surname show.</li>
                  <li>Game points stay on the games leaderboard.</li>
                </ul>
              </details>
              <p className="zs-pb-how-note">{EXAM_POINTS_LINE}</p>
            </aside>
          </div>
        )}
      </div>
    </div>
  )
}
