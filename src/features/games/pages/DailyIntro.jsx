/**
 * DailyIntro — the prototype's view-daily-intro: the Zing-hosted screen a
 * learner sees before playing today's challenge, with the facts that make
 * the daily loop legible (same challenge for everyone, points count on the
 * weekly board, the challenge days in a row, once-a-day counting) and the two doors: Play
 * and See the leaderboard.
 *
 * Every fact is one the system enforces, with two corrections from the
 * mockup's wording:
 * - "5 quick questions" is absent — the rotation can pick ANY mechanic
 *   (Number Target, Word Builder, …), so the hero names the actual game
 *   instead of promising a question count it may not have.
 * - "Just once a day" is stated as what recordDailyPlay actually does:
 *   a challenge day counts once. Replays are allowed; they simply don't
 *   double-count. It is called "challenge days" and not a streak because
 *   Home's streak is a different count (any learning), and the two numbers
 *   side by side read as a mistake.
 */
import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import '../gamesProto.css'
import { isPendingLearnerGrade } from '../../../config/curriculum'
import { useAuth } from '../../../contexts/AuthContext'
import { getTodaysChallenge, getMyStreak, todaysDateId } from '../../../utils/dailyChallengeService'
import { resolveLearnerGrade } from '../lib/gamesHubCore'
import { STANDING, boardStanding, whyNotOnBoard } from '../lib/boardStanding'
import { SectionSkeleton } from '../../learnerHome'
import SeoHelmet from '../../../shared/components/SeoHelmet'
import { useBackTo } from '../../../shared/hooks/useGoBack.js'
import LearnerPageTop from '../../../shared/components/LearnerPageTop'
import ZingFriend from '../../../shared/characters/ZingFriend'
import BackToGames from '../components/BackToGames'

function todayLabel(d = new Date()) {
  return d.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })
}

export default function DailyIntro() {
  const navigate = useNavigate()
  const back = useBackTo('/games')
  const { currentUser, userProfile } = useAuth()
  // The SAME grade the hub scoped its daily card to. If these two ever
  // disagreed, the card would open on a different quiz than the one it
  // advertised — see gamesHubCore.
  const grade = resolveLearnerGrade(userProfile)
  // What may be said about points. "Your best score is kept" only for a learner
  // whose scores the rules accept: with approval still to come, or the board
  // turned off by a guardian, a score can be refused, so say why instead.
  const standing = boardStanding(userProfile)
  const offBoard = standing === STANDING.HIDDEN || standing === STANDING.STAFF
    ? 'Your best score is kept each time you play.'
    : whyNotOnBoard(standing)?.text || null
  const [state, setState] = useState({ loading: true, game: null, streak: 0, done: false })

  useEffect(() => {
    let cancelled = false
    Promise.allSettled([getTodaysChallenge({ grade }), getMyStreak()]).then(([c, s]) => {
      if (cancelled) return
      setState({
        loading: false,
        game: c.status === 'fulfilled' ? c.value?.game || null : null,
        streak: s.status === 'fulfilled' ? Number(s.value?.streak) || 0 : 0,
        done: s.status === 'fulfilled' && s.value?.lastPlayedDate === todaysDateId(),
      })
      return null
    }).catch(() => { /* allSettled never rejects; satisfies promise/catch-or-return */ })
    return () => { cancelled = true }
  }, [currentUser, grade])

  const { loading, game, streak, done } = state

  return (
    <div className="lhx-stack">
      <SeoHelmet title="Today's Challenge" path="/games/daily" noIndex />
      <LearnerPageTop back={back} title="Today’s Challenge" />

      {loading ? (
        <div className="lhx-card"><SectionSkeleton lines={5} height={52} /></div>
      ) : !game ? (
        <div className="lhx-card" style={{ textAlign: 'center', padding: 24 }}>
          <p style={{ fontWeight: 800 }}>
            {isPendingLearnerGrade(grade)
              ? `Grade ${grade} challenges are coming soon. The other games are open.`
              : 'We couldn’t load today’s challenge.'}
          </p>
          <BackToGames className="lhx-btn lhx-btn-second lhx-btn-block" />
        </div>
      ) : (
        <>
          <div className="lhx-dq-hero">
            <div className="lhx-dq-zing"><ZingFriend act={done ? 'right' : 'go'} once /></div>
            <div className="lhx-dq-date">{todayLabel()}</div>
            <div className="lhx-dq-title">{game.title}</div>
            <div className="lhx-dq-sub">{done ? '✅ Done today. Come back tomorrow' : 'Today’s challenge with Zing'}</div>
          </div>

          <div className="lhx-dq-facts">
            <div className="lhx-dq-fact"><span className="em" aria-hidden="true">🎯</span><div>Everyone in your grade gets the <b>same challenge</b> today, and it is <b>free to play</b>.</div></div>
            <div className="lhx-dq-fact"><span className="em" aria-hidden="true">🏆</span><div>{offBoard || <>Points from your plays count on <b>this week’s leaderboard</b>.</>}</div></div>
            <div className="lhx-dq-fact">
              <span className="em" aria-hidden="true">📅</span>
              <div>
                {streak > 0
                  ? <>Challenge days in a row: <b>{streak}</b>. {done ? 'Today is counted.' : 'Play today to add one.'}</>
                  : 'Play today to start counting your challenge days in a row.'}
              </div>
            </div>
            <div className="lhx-dq-fact"><span className="em" aria-hidden="true">⏱️</span><div>Each day counts <b>once</b>. There is a new challenge tomorrow.</div></div>
          </div>

          <button
            type="button"
            className={`lhx-btn lhx-btn-block ${done ? 'lhx-btn-second' : 'lhx-btn-primary'}`}
            // Replaced, so leaving the game lands on Games and not back here.
            onClick={() => navigate(`/games/play/${game.id}`, { replace: true })}
          >
            {done ? 'Play again' : 'Play today’s challenge'}
          </button>
          <Link to="/games/leaderboard" className="lhx-btn lhx-btn-second lhx-btn-block">
            See the leaderboard
          </Link>
        </>
      )}
    </div>
  )
}
