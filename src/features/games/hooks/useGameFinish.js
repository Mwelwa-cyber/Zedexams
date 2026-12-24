import { useRef, useState } from 'react'
import { useAuth } from '../../../contexts/AuthContext'
import { savedRoundScore } from '../../../utils/gameScorePayload'
import { saveScore, readRoundBaseline, readRoundOutcome } from '../services/gamesService'
import { evaluateAndAwardGameBadges } from '../../../utils/gameBadgesService'
import { getTodaysChallenge, recordDailyPlay } from '../../../utils/dailyChallengeService'
import { resolveLearnerGrade } from '../lib/gamesHubCore'
import { boardStanding, isHiddenFromBoards, scoreRefused } from '../lib/boardStanding'

/**
 * Shared "end of round" plumbing for any game engine.
 *
 * Every engine (TimedQuizGame, MemoryMatchGame, WordBuilderGame, …) should:
 *   1. Construct a consistent result object with the shape below.
 *   2. Call `finish(result)` when the player is done.
 *   3. Render the returned `saveResult`, `newBadges`, and `streakResult` in
 *      its DoneCard — the UI components (SaveBanner, BadgeToast,
 *      StreakBanner) are shared in ./DoneBanners.jsx.
 *
 * Result shape:
 *   {
 *     game,          // the game doc
 *     score,         // number — the player's final score
 *     correct,       // number — correct answers
 *     wrong,         // number — wrong answers
 *     accuracy,      // 0–100
 *     bestStreak,    // number — longest streak in this round
 *     timeSpent,     // seconds
 *   }
 *
 * Returns:
 *   { phase, saveResult, newBadges, streakResult, finish(result, options),
 *     finishPractice(game), reset() }
 *   phase ∈ 'playing' | 'done'
 *
 * `options.onSaved(save)` runs as soon as the score is saved, and only then.
 * An engine that pays points once per level (Number Path, Fraction Ladder)
 * records the level as paid here, not when the round ends: a round that was
 * never saved — signed out, or a dropped connection — has earned nothing yet.
 *
 * `finishPractice(game)` ends a round that is deliberately NOT saved (a
 * replay that earns stars only). It writes no score; it still counts the play
 * towards today's daily challenge, which is a "did you play it today" streak
 * and not leaderboard points. Without it a learner who had finished every
 * level of the day's game could never complete the daily challenge.
 */
export function useGameFinish() {
  // The daily-challenge lookup below has to ask for the SAME grade the hub
  // offered, or the streak is compared against a game the learner was
  // never shown and never bumps. One function answers both.
  const { userProfile } = useAuth()
  const grade = resolveLearnerGrade(userProfile)
  const [phase, setPhase] = useState('playing')
  const [saveResult, setSaveResult] = useState(null)
  const [newBadges, setNewBadges] = useState([])
  const [streakResult, setStreakResult] = useState(null)
  const [levelChange, setLevelChange] = useState(null)
  const [personalBest, setPersonalBest] = useState(null)

  // ONE ROUND WRITES ONE SCORE.
  //
  // `saveScore` is an `addDoc`, so it mints a fresh document per call and
  // cannot converge the way an id-keyed write does. `setPhase('done')` looks
  // like the re-entry guard but is not one: it is React state, applied on the
  // next render, so a second call arriving inside the same frame — the "End"
  // button double-tapped before it unmounts — passes it and reaches the write.
  // Two rows for one round inflate the public leaderboard, the windowed level
  // total and the personal-best comparison, and `scores` is append-only for
  // learners in the rules, so the learner cannot undo it.
  //
  // A ref is claimed synchronously, which is the only thing that can refuse a
  // call made before a render. It is the pattern already used a few lines away
  // in `pickedRef`, and by `persistInFlightRef` in the Assessment Studio.
  // Released in `reset()` — per ROUND, since "Play again" re-enters without
  // remounting the hook.
  const finishingRef = useRef(false)

  function reset() {
    finishingRef.current = false
    setPhase('playing')
    setSaveResult(null)
    setNewBadges([])
    setStreakResult(null)
    setLevelChange(null)
    setPersonalBest(null)
  }

  // Daily streak — today's pick for this learner's grade, if this was it.
  async function recordDaily(gameId) {
    try {
      const { game: todaysGame } = await getTodaysChallenge({ grade })
      if (todaysGame?.id) {
        const streakOutcome = await recordDailyPlay({
          gameId,
          dailyGameId: todaysGame.id,
        })
        if (streakOutcome.isDaily) setStreakResult(streakOutcome)
      }
    } catch (err) {
      console.warn('daily streak update failed', err)
    }
  }

  async function finishPractice(game) {
    if (finishingRef.current) return
    finishingRef.current = true
    setPhase('done')
    if (game?.id) await recordDaily(game.id)
  }

  async function finish(result, { onSaved } = {}) {
    if (finishingRef.current) return
    finishingRef.current = true
    setPhase('done')

    // Snapshot progression (points total + all-time best for this game)
    // *before* saving, so a level-up / personal best can be resolved exactly.
    const baseline = await readRoundBaseline(result.game?.id)

    // The score as it will be stored, used for everything below: a personal
    // best compared on a higher number than the saved one would be "beaten"
    // again by every later perfect round.
    const score = savedRoundScore(result.score)
    const savePayload = {
      game: result.game,
      score,
      accuracy: result.accuracy,
      timeSpent: result.timeSpent,
      correct: result.correct,
      wrong: result.wrong,
      bestStreak: result.bestStreak,
      hidden: isHiddenFromBoards(userProfile),
    }
    const save = await saveScore(savePayload)
    // `standing` lets the end screen say why a score was refused.
    setSaveResult(save ? { ...save, standing: boardStanding(userProfile) } : save)

    if (!save?.ok) {
      if (scoreRefused(save)) await recordDaily(result.game?.id)
      return
    }
    try { onSaved?.(save) } catch (err) { console.warn('onSaved failed', err) }

    try {
      const { levelChange: lc, personalBest: pb } = await readRoundOutcome({
        score,
        baseline,
      })
      if (lc) setLevelChange(lc)
      if (pb) setPersonalBest(pb)
    } catch { /* progression is non-critical */ }

    // Badges
    try {
      const { newlyEarned } = await evaluateAndAwardGameBadges({
        game: result.game,
        score,
        correct: result.correct,
        wrong: result.wrong,
        accuracy: result.accuracy,
        bestStreak: result.bestStreak,
      })
      if (newlyEarned?.length) setNewBadges(newlyEarned)
    } catch (err) {
      console.warn('badge evaluation failed', err)
    }

    await recordDaily(result.game?.id)
  }

  return { phase, setPhase, saveResult, newBadges, streakResult, levelChange, personalBest, finish, finishPractice, reset }
}
