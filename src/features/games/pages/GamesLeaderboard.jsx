/**
 * GamesLeaderboard — `/games/leaderboard`.
 *
 * The weekly, grade-scoped board that replaced `GlobalLeaderboard`. That one
 * ranked raw `scores` ROWS: one row per round played, so a learner who
 * played four rounds took four places on it, there was no grade scope, its
 * "This Week" tab was a rolling seven days rather than a week, and it printed
 * whatever was in `scores.displayName` — which on the live board included an
 * email address.
 *
 * What this renders instead is one row per LEARNER per ISO week within their
 * own grade, from `gamesLeaderboards/{grade}/weeks/{weekId}/entries/{uid}` —
 * a rollup only the `gameScoreOnCreate` trigger can write. So the Daily
 * Challenge's promise, "points from your plays count on this week's
 * leaderboard", is now literally what happens: a finished round writes a
 * `scores` row, the trigger folds it into this week's entry, and the two
 * listeners below show it land.
 *
 * ── Where the numbers come from ──────────────────────────────────────────
 *
 * Nothing on this page is computed from the prototype. The grade is the
 * learner's profile (`resolveLearnerGrade`, the same function the games hub
 * and the daily challenge scope themselves by, so the three cannot
 * disagree). The points and rank are the board. The CHALLENGE DAYS are
 * `dailyStreaks/{uid}` via `getMyStreak` — deliberately the same document
 * the Daily Challenge screen reads and `recordDailyPlay` writes, because two
 * counters would eventually disagree in front of a child who had been
 * told the number matters. Never called a streak: that is Home's number.
 *
 * ── Shell ────────────────────────────────────────────────────────────────
 *
 * Rendered inside `LearnerLayout`, like `/games` and `/games/daily`. The old
 * board mounted the legacy `GamesShell` chrome ("ZedExams Games · PLAY •
 * LEARN • LEVEL UP"), which is why it looked like a different application
 * from the Daily Challenge screen that links to it.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import '../gamesProto.css'
import '../gamesLeaderboard.css'
import { useAuth } from '../../../contexts/AuthContext'
import { getMyStreak } from '../../../utils/dailyChallengeService'
import { resolveLearnerGrade } from '../lib/gamesHubCore'
import { STANDING, boardStanding, whyNotOnBoard } from '../lib/boardStanding'
import {
  subscribeToWeeklyBoard,
  subscribeToMyWeekEntry,
  getMyWeeklyRank,
  getLastWeekTop,
} from '../services/gamesLeaderboardService'
import {
  BOARD_STATE,
  avatarFor,
  buildFooterNote,
  buildHeaderStats,
  buildPinnedCard,
  buildResetPill,
  describeRow,
  formatPoints,
  labelFor,
  previousWeekId,
  rankEntries,
  resolveBoardState,
  resolveLastWeekWinner,
  splitBoard,
  weekIdFor,
} from '../lib/gamesLeaderboardCore'
import SeoHelmet from '../../../shared/components/SeoHelmet'
import LearnerBoardRow, { LearnerBoardStats, LearnerPodium } from '../../../shared/components/LearnerBoardRow'
import LearnerLoading from '../../../shared/components/LearnerLoading'
import LearnerPageTop from '../../../shared/components/LearnerPageTop'
import { useBackTo } from '../../../shared/hooks/useGoBack.js'

export default function GamesLeaderboard() {
  const back = useBackTo('/games')
  const { currentUser, userProfile } = useAuth()
  const uid = currentUser?.uid || null
  const grade = resolveLearnerGrade(userProfile)

  // The week is resolved ONCE per mount. Re-deriving it on every render
  // would rebuild both listeners every second on the one night of the week
  // it changes, and a learner sitting on the page at Lusaka midnight on
  // Sunday gets the new board on their next navigation — which is the
  // moment it becomes true for them.
  const weekId = useMemo(() => weekIdFor(new Date()), [])
  const lastWeek = useMemo(() => previousWeekId(new Date()), [])
  const resetPill = useMemo(() => buildResetPill(new Date()), [])

  const [board, setBoard] = useState({ entries: null, error: null })
  const [mine, setMine] = useState(null)
  const [myRank, setMyRank] = useState(null)
  const [streak, setStreak] = useState(0)
  const [winner, setWinner] = useState(null)
  const [retryToken, setRetryToken] = useState(0)

  /* ── the board ──────────────────────────────────────────────────── */

  useEffect(() => {
    if (!uid) return undefined
    setBoard({ entries: null, error: null })
    return subscribeToWeeklyBoard({ grade, weekId }, setBoard)
  }, [uid, grade, weekId, retryToken])

  // The learner's own row, separately, because a learner outside the top 50
  // is not in the query above and their header would otherwise read "—"
  // beside a board showing everyone else's live points.
  useEffect(() => {
    if (!uid) return undefined
    return subscribeToMyWeekEntry({ grade, weekId, uid }, ({ entry }) => setMine(entry))
  }, [uid, grade, weekId, retryToken])

  /* ── the streak: the Daily Challenge's, not a second one ────────── */

  useEffect(() => {
    if (!uid) { setStreak(0); return undefined }
    let cancelled = false
    getMyStreak()
      .then((s) => { if (!cancelled) setStreak(Number(s?.streak) || 0); return null })
      .catch(() => { /* a missing streak is 0, never a broken header */ })
    return () => { cancelled = true }
  }, [uid, retryToken])

  /* ── last week's winner ─────────────────────────────────────────── */

  useEffect(() => {
    if (!uid) return undefined
    let cancelled = false
    getLastWeekTop({ grade, weekId: lastWeek })
      .then((rows) => { if (!cancelled) setWinner(resolveLastWeekWinner(rows)); return null })
      .catch(() => { /* advisory: no crown is a fine outcome */ })
    return () => { cancelled = true }
  }, [uid, grade, lastWeek, retryToken])

  /* ── the rank, counted rather than downloaded ───────────────────── */

  const ranked = useMemo(() => rankEntries(board.entries, uid), [board.entries, uid])
  const { podium, rest } = useMemo(() => splitBoard(ranked.rows), [ranked.rows])

  // A learner inside the fetched page already has an exact rank from the
  // list; only one outside it needs the count query. Guarded on the POINTS
  // value so a board update that does not move the learner does not re-ask.
  const myPoints = Number(mine?.points) || 0
  const countedFor = useRef(null)
  useEffect(() => {
    if (!uid) return undefined
    if (ranked.viewer) { setMyRank(ranked.viewer.rank); return undefined }
    if (!mine) { setMyRank(null); return undefined }
    const key = `${weekId}:${myPoints}`
    if (countedFor.current === key) return undefined
    countedFor.current = key
    let cancelled = false
    getMyWeeklyRank({ grade, weekId, points: myPoints })
      .then((r) => { if (!cancelled) setMyRank(r); return null })
      .catch(() => { if (!cancelled) setMyRank(null) })
    // Without this, a count that resolves after the learner's points have
    // moved writes the rank they USED to hold back over the newer one.
    return () => { cancelled = true }
  }, [uid, grade, weekId, myPoints, mine, ranked.viewer])

  const retry = useCallback(() => {
    countedFor.current = null
    setRetryToken((n) => n + 1)
  }, [])

  /* ── what to draw ───────────────────────────────────────────────── */

  const state = resolveBoardState({
    loading: board.entries == null,
    signedIn: Boolean(uid),
    error: board.error,
    rowCount: ranked.rows.length,
  })

  const stats = buildHeaderStats({ viewerEntry: mine, viewerRank: myRank, streak })
  const pinned = buildPinnedCard({ viewerEntry: mine, viewerRank: myRank, inList: !!ranked.viewer })
  const pinnedRow = pinned && { uid, rank: pinned.rank, points: pinned.points, isViewer: true }
  // Why this learner has no place here, from the profile alone. Not shown to
  // one who does have a row (they were on the board before it changed).
  const offBoard = mine ? null : whyNotOnBoard(boardStanding(userProfile))
  const footer = buildFooterNote(grade)
  // Free places on the podium are an invitation, so only for a learner the
  // server really would put there, and only while they are not on the board.
  const canJoin = !mine && !ranked.viewer && boardStanding(userProfile) === STANDING.SHOWN

  return (
    <div className="lhx-lb">
      <SeoHelmet title="Leaderboard" path="/games/leaderboard" noIndex />

      <LearnerPageTop back={back} title="Games leaderboard" sub={uid ? `Grade ${grade} · This week` : null} />

      {state === BOARD_STATE.SIGNED_OUT && <SignedOutPanel />}
      {state === BOARD_STATE.ERROR && <ErrorPanel onRetry={retry} />}
      {state === BOARD_STATE.LOADING && <LearnerLoading shape="board" label="Loading the board…" onRetry={retry} />}

      {(state === BOARD_STATE.READY || state === BOARD_STATE.EMPTY) && (
        <>
          <LearnerBoardStats stats={stats} />

          {offBoard && (
            <p className="lhx-lb-why">
              {offBoard.text}
              {offBoard.link && <>{' '}<Link to={offBoard.link.to}>{offBoard.link.label}</Link></>}
            </p>
          )}

          <div className="lhx-lb-meta">
            <div className="lhx-lb-meta-card lhx-lb-meta-reset">
              <span className="lhx-lb-meta-em" aria-hidden="true">🗓</span>
              <span>
                {resetPill.label} · <b>{resetPill.detail}</b>
              </span>
            </div>
            {/* No previous winner → no card at all. "Last week: —" is a
                puzzle, and an invented name is worse than both. */}
            {winner && (
              <div className="lhx-lb-meta-card lhx-lb-meta-winner">
                <span className="lhx-lb-meta-em" aria-hidden="true">👑</span>
                <span>
                  Last week: <b>{winner.name}</b>
                </span>
              </div>
            )}
          </div>

          {state === BOARD_STATE.EMPTY ? (
            <EmptyPanel canJoin={canJoin} />
          ) : (
            <>
              <LearnerPodium label="Top three this week" places={podiumPlaces(podium, canJoin)} />

              {rest.length > 0 && (
                <>
                  <h2 className="lhx-lb-h2">Everyone else</h2>
                  <ol className="lhx-rank-list">
                    {rest.map((row) => <LearnerBoardRow key={row.uid} {...placeOf(row)} />)}
                  </ol>
                </>
              )}

              <p className="lhx-lb-note">
                {footer[0]}
                <br />
                {footer[1]}
              </p>
            </>
          )}

          {pinned && (
            <div className="lhx-lb-pinned">
              <ol className="lhx-rank-list">
                <LearnerBoardRow {...placeOf(pinnedRow)} rank={pinned.rankLabel} spoken={`Your position. ${describeRow(pinnedRow)}`} />
              </ol>
            </div>
          )}
        </>
      )}
    </div>
  )
}

/* ── pieces ────────────────────────────────────────────────────────── */

/** One ranked row as the shared board parts take it. */
function placeOf(row) {
  return {
    rank: row.rank,
    name: labelFor(row, { emphatic: row.isViewer }),
    initial: avatarFor({ uid: row.uid, displayName: labelFor(row) }).letter,
    points: formatPoints(row.points),
    isMe: Boolean(row.isViewer),
    spoken: describeRow(row),
  }
}

/** The top three, and the free places when this learner could take one. */
function podiumPlaces(rows, canJoin) {
  const places = rows.map((row) => ({ ...placeOf(row), name: labelFor(row) }))
  if (!canJoin) return places
  while (places.length < 3) places.push({ key: `open-${places.length}`, open: true, name: 'This could be you' })
  return places
}

/* ── states ────────────────────────────────────────────────────────── */

function EmptyPanel({ canJoin }) {
  return (
    <div className="lhx-lb-panel">
      <div className="lhx-lb-panel-em" aria-hidden="true">🏆</div>
      <h2>The leaderboard is waiting for its first scores</h2>
      <p>{canJoin ? 'Play today’s challenge to start the week. Your points will show here.' : 'Nobody in your grade has points this week yet.'}</p>
      <Link to="/games/daily" className="lhx-btn lhx-btn-primary lhx-btn-block">
        Play today’s challenge
      </Link>
    </div>
  )
}

function ErrorPanel({ onRetry }) {
  return (
    // No Firestore code, no index-building explanation, no stack. A learner
    // can act on "try again"; they can do nothing with FAILED_PRECONDITION,
    // which is what the old board showed them.
    <div className="lhx-lb-panel" role="alert">
      <div className="lhx-lb-panel-em" aria-hidden="true">📡</div>
      <h2>We couldn’t load the board</h2>
      <p>Check your connection and try again — your points are safe.</p>
      <button type="button" className="lhx-btn lhx-btn-primary lhx-btn-block" onClick={onRetry}>
        Try again
      </button>
    </div>
  )
}

function SignedOutPanel() {
  return (
    <div className="lhx-lb-panel">
      <div className="lhx-lb-panel-em" aria-hidden="true">🏆</div>
      <h2>Sign in to see your grade’s board</h2>
      <p>The leaderboard ranks everyone in your grade for the week, so it needs to know yours.</p>
      <Link to="/login?redirect=/games/leaderboard" className="lhx-btn lhx-btn-primary lhx-btn-block">
        Sign in
      </Link>
    </div>
  )
}
