import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  BoltIcon,
  ArrowPathIcon,
} from '@heroicons/react/24/solid'
import { useAuth } from '../../../contexts/AuthContext'
import { useAssessmentEngineFlag } from '../../../hooks/useAssessmentEngineFlag'
import { fromGame, markAttempt, unrenderableTypes } from '../../../engines/assessment-engine'
import { ChoiceQuestion } from '../../../engines/assessment-engine/render'
import { reportClientError } from '../../../utils/clientErrorReporting'
import { capture } from '../../../utils/analytics'
import { BUILD_ID } from '../../../utils/buildId'
import { saveScore, shuffle, readRoundBaseline, readRoundOutcome, reportGameStart } from '../services/gamesService'
import { evaluateAndAwardGameBadges } from '../../../utils/gameBadgesService'
import { getTodaysChallenge, recordDailyPlay } from '../../../utils/dailyChallengeService'
import { playCorrect, playWrong, playWin, playStreak, primeSounds } from '../lib/gameSounds'
import { resolveLearnerGrade } from '../lib/gamesHubCore'
import { boardStanding, isHiddenFromBoards, savedScoreLine, scoreRefused, whyNotOnBoard } from '../lib/boardStanding'
import { gameStudyLink } from '../lib/gameStudyLinks'
import { quizReason } from '../lib/questionReasons'
import BackToGames from './BackToGames'
import BadgeToast from './BadgeToast'
import ShareButton from './ShareButton'
import Confetti from '../../../shared/components/Confetti'
import MascotCelebration from './MascotCelebration'
import MascotGreeting from './MascotGreeting'
import SmartFeedback from './SmartFeedback'
import ComboPill from './ComboPill'
import ScorePops, { useScorePops } from './ScorePops'
import { LevelUpBanner, XpProgressBar, PersonalBestBanner } from './Progress'
import { comboHeat } from '../lib/gameFeel'
import { DoneStat, SaveBanner, StreakBanner } from './DoneBanners'
import { GameTopBar, MissedList, TRY_AGAIN, ZED_POSES, ZSays, showTop, useRoundTop } from './protoGameChrome'
import GameTools from './GameTools'
import {
  accuracyPct,
  advanceDeck,
  correctIndexFor,
  moveOnLabel,
  optionDisplayOrder,
  optionLetter,
  questionAt,
  quizStarRule,
  quizStars,
  resolveGameConfig,
  resolveRoundLength,
  revealBeatMs,
  rightAnswerFor,
  shouldCelebrate,
} from '../lib/timedQuizCore'
import { EMPTY_ROUND, applyPick, roundOutcome } from '../lib/timedQuizRound'

/**
 * Engine for any `type: "timed_quiz"` game document.
 *
 * Mechanics:
 *   1. The player sees a "Ready?" splash that explains the rules.
 *   2. A round is a FIXED SET of `resolveRoundLength` questions, drawn
 *      from a shuffled deck of game.questions. When the deck runs out it
 *      gets reshuffled — and we make sure the first question of the new
 *      deck is NOT the same as the last question of the old deck, so
 *      nothing ever feels like an immediate repeat.
 *   3. The score is points-per-correct (`game.points`) minus a small
 *      penalty for wrong answers, with a streak bonus.
 *   4. A RIGHT answer moves on by itself after a short beat. A WRONG one
 *      does not: the card names the right answer and waits for the
 *      learner to tap on. The beat used to follow every answer, which
 *      gave a learner who got one wrong under a second to find the green
 *      row and read it. The wait is not a clock — nothing counts down and
 *      nothing is scored on it (`revealBeatMs`).
 *   5. On the last question the player sees their stats, the leaderboard,
 *      and a sign-in nudge if their score wasn't saved.
 *
 * There is NO COUNTDOWN (PROMPT 7b). This engine used to run `game.timer`
 * seconds for the whole round and end it at zero, which meant the score a
 * learner reached was mostly a function of how fast they read. The round
 * now ends when the set is finished, so the score is a function of how
 * many they got right — and `game.timer` no longer counts anything (see
 * `resolveGameConfig`). Elapsed time is still recorded on the `scores`
 * document; nothing ranks on it.
 */
export default function TimedQuizGame({ game, onPlayingChange }) {
  // The learner's grade, for the daily-challenge lookup at the end of a
  // round. `useAuth` is already mounted around every game surface (the
  // ReadyCard sub-component below reads it too).
  const { userProfile } = useAuth()
  const learnerGrade = resolveLearnerGrade(userProfile)
  const { points, duration } = resolveGameConfig(game)
  const pool = useMemo(() => game.questions || [], [game.questions])
  // The round's fixed set — what replaced the clock as the thing that ends
  // a round. Capped by the pool so the deck never recycles inside one round.
  const roundLength = useMemo(() => resolveRoundLength(game, pool), [game, pool])

  const [phase, setPhase] = useState('ready') // ready | playing | done
  // The page around the game hides its own back row while a round is on the
  // screen: the round's top bar has the way out. Told through a ref'd
  // callback so a new function identity from the page never re-fires it.
  const onPlayingChangeRef = useRef(onPlayingChange)
  useEffect(() => { onPlayingChangeRef.current = onPlayingChange }, [onPlayingChange])
  useEffect(() => {
    onPlayingChangeRef.current?.(phase === 'playing')
    return () => { onPlayingChangeRef.current?.(false) }
  }, [phase])
  const [seed, setSeed] = useState(0)
  // Salts the per-question option display order (optionDisplayOrder), so the
  // same question shows its options in a different order each round while a
  // re-render mid-question keeps them still.
  const [roundSalt, setRoundSalt] = useState(() => Date.now())
  const [deck, setDeck] = useState(() => shuffle(pool, Date.now()))
  const [pos, setPos] = useState(0)
  const [questionNo, setQuestionNo] = useState(0) // total questions seen in this round
  const [picked, setPicked] = useState(null)
  const [revealedAt, setRevealedAt] = useState(0)
  // The round's five numbers as ONE value, advanced by the shared reducer in
  // `timedQuizRound.js`. They used to be five `useState`s mutated together
  // inside `pick()`, which meant the only way to observe what a round scored
  // was to drive this component under jsdom — and §5.1's byte-compatibility
  // comparison has to produce a round outcome without a browser. Folding them
  // into one value is what lets the component and the harness run the SAME
  // arithmetic rather than two copies of it.
  const [round, setRound] = useState(EMPTY_ROUND)
  const { score, correct, wrong, streak, bestStreak } = round
  const [saveResult, setSaveResult] = useState(null)
  const [newBadges, setNewBadges] = useState([])
  const [streakResult, setStreakResult] = useState(null)
  const [confettiKey, setConfettiKey] = useState(0)
  const [shakeAt, setShakeAt] = useState(-1) // questionNo that got a wrong answer (drives card shake)
  const [levelChange, setLevelChange] = useState(null)
  const [personalBest, setPersonalBest] = useState(null)
  const { pops, pushPop } = useScorePops()
  const startedAtRef = useRef(null)
  // This round's misses with their right answers, for the end screen.
  const missesRef = useRef([])
  // Back to the top at the start of a round and at each new question.
  const roundTopRef = useRoundTop(questionNo)
  const roundRoot = useCallback((node) => { roundTopRef.current = node; showTop(node) }, [roundTopRef])
  // Mirrors `picked`, but synchronously — see the guard in `pick()`. It is the
  // authority for "has this question been answered"; `picked` remains the
  // authority for what the card DRAWS, which is a render concern.
  const pickedRef = useRef(null)
  // The same synchronous-authority idea, for ending the round. `finish()` opens
  // with `setPhase('done')`, which reads like a re-entry guard and is not one —
  // it lands on the next render, so a second "End" tap inside the same frame
  // (the button is still mounted) re-enters and reaches a SECOND `saveScore`.
  // `saveScore` is an `addDoc`, so that is two score rows for one round.
  // Cleared per ROUND in `start()`, because "Play again" re-enters without
  // remounting.
  const finishingRef = useRef(false)

  // ── Assessment Engine cutover (docs/phase3-plan.md §10.1 step 8) ───────────
  //
  // Games is the LAST of the three cutovers and the write-heaviest: a finished
  // round touches `scores`, `badges`, `dailyStreaks` and `learner_profiles`.
  // None of those four writes moves here. The flag selects exactly two things —
  // the CHOICE CARD and the VERDICT — and every number the four writes are
  // built from flows through `timedQuizRound.js`, which is the same code on
  // both paths. So a divergence in a written document can only come from the
  // verdict, which is what makes the replay comparison able to isolate one.
  //
  // The visible half is real and intended: the engine draws §4's single
  // vertical column with A/B/C/D badges, where this game's own card is a
  // two-column grid on desktop (D3 in §1.6, resolved to vertical). A learner in
  // the rollout sees a different answer layout; that is the cutover, not a
  // regression, and it is why the flag ramps.
  const engineFlag = useAssessmentEngineFlag('game')

  // The canonical assessment, or null when the engine path must not serve.
  //
  // Null on ANY doubt — the fallback is the known-good card. Unlike the quiz
  // cutover there is no id refusal to make: nothing the engine produces reaches
  // a written document, because `buildGameScorePayload` is built from the
  // `games` doc directly and never from the canonical model. That is deliberate
  // (D5: `scores` stores grade as a Number and subject lowercased, and every
  // games read query depends on it), and it is the reason the engine can serve
  // this runner without `persist/` being involved at all.
  const engineAssessment = useMemo(() => {
    // `resolved` gates the decision, per the hook's contract.
    if (!engineFlag.resolved || !engineFlag.engine || !game || pool.length === 0) return null
    try {
      const assessment = fromGame({ game })
      // Position IS identity for a game question (`fromGame` ids them
      // `game-q{n}` by their index in the pool), and this component looks the
      // canonical question up by the pool index of the deck slot it drew. If
      // the two lists ever differed in length, that lookup would silently mark
      // an answer against a DIFFERENT question — no throw, no red test, just a
      // learner's correct answer scored wrong. Refused structurally.
      if (assessment.questions.length !== pool.length) {
        reportClientError(new Error('canonical questions misaligned with the game pool'), 'game-engine')
        return null
      }
      // "Can this learner be shown this whole round." Every `timed_quiz` item
      // normalises to `mcq`, so this is vacuous today — kept because it is the
      // question a cutover is required to ask, and a normaliser that learns a
      // second type must not quietly start serving one nobody drew.
      if (unrenderableTypes(assessment).length > 0) return null
      // A question whose stored `answer` matches none of its options. Game
      // documents "store answers loosely" and `fromGame` reports that honestly
      // as `correctIndex: null` rather than as -1.
      //
      // The old card is no better here — `correctIndexFor` returns -1 and every
      // pick is marked wrong — so refusing does not rescue the learner. What it
      // buys is attribution: the engine never serves a round that is unwinnable
      // for a reason predating the cutover, so a report of "the new card marked
      // me wrong" is always about the new card. The corpus is also the ramp's
      // input, and a round nobody can win would depress it for the wrong reason.
      if (assessment.questions.some((q) => q.correctIndex == null)) return null
      // Per-option MEDIA, the refusal the type check cannot make because it is
      // a property of the data (the quiz cutover's fourth P2, and the open
      // question it left about the canary). Inventoried for games: a
      // `timed_quiz` option is a bare string — this card renders `{opt}`
      // directly, so an option that were an object would already throw here
      // today. The check is therefore a tripwire rather than a live refusal: it
      // is what fails FIRST if the games schema ever grows picture options,
      // instead of the engine drawing four blank-looking rows because
      // `String({…})` is '[object Object]'.
      const hasNonTextOption = pool.some((q) => (Array.isArray(q?.options) ? q.options : [])
        .some((o) => o !== null && typeof o === 'object'))
      if (hasNonTextOption) return null
      return assessment
    } catch (err) {
      reportClientError(err, 'game-engine')
      return null
    }
  }, [engineFlag.resolved, engineFlag.engine, game, pool])

  // The decision is LATCHED for the duration of a round, in ONE direction.
  //
  // Keyed on `seed` rather than on `phase`, because "Play again" goes from
  // `done` straight back to `playing` without passing through `ready` — a latch
  // re-armed on the ready card would pin a whole sitting to the first round's
  // decision. `start()` bumps the seed, so every round re-decides.
  //
  // false→true is held: a round that began before the decision landed finishes
  // on the old card, because swapping a learner onto the engine mid-question is
  // the harm. true→false is NOT held: an operator disabling the flag is an
  // emergency rollback and must reach the learners currently on the engine, who
  // are precisely the population it is for. A latch on a rollback path is
  // one-directional or it is not a latch (Codex P1 on #2336).
  const roundEngineRef = useRef(null)
  const latchedSeedRef = useRef(null)
  const roundStarted = phase !== 'ready'
  if (roundStarted && latchedSeedRef.current !== seed) {
    latchedSeedRef.current = seed
    roundEngineRef.current = engineAssessment
  } else if (!roundStarted && latchedSeedRef.current !== null) {
    latchedSeedRef.current = null
    roundEngineRef.current = null
  }
  const roundAssessment = roundStarted
    ? (engineAssessment ? roundEngineRef.current : null)
    : engineAssessment
  // The round-level hold the hook's own `latched` cannot see: this game was
  // ELIGIBLE and the engine was on, but the round had already started before
  // the decision landed. Counting it as a refusal would understate how much of
  // the games corpus the engine can serve, and the refusal rate is the number
  // the ramp decision is made on.
  const heldByRoundLatch = roundStarted && engineAssessment != null && roundAssessment == null
  const engineActive = roundAssessment != null

  // §7.2: ONE PostHog event per round, both paths, aggregate only. `engine`
  // records which card actually SERVED — a flag that said engine while
  // normalisation refused it reports false, because false is what the learner
  // saw.
  //
  // Keyed on `seed`, like the latch, so it is genuinely once per ROUND and not
  // once per mount. "Play again" starts a new round that re-decides, and a
  // report-once-per-mount ref would leave every round after the first
  // unreported — with the first round's card attributed to the whole sitting.
  const reportedSeedRef = useRef(null)
  useEffect(() => {
    // Gated on `final`, not `resolved`: under a partial rollout the hook's
    // answer is provisional during the auth watchdog window, and a once-only
    // event recorded then is permanently wrong whenever settlement overturns it.
    if (reportedSeedRef.current === seed || !engineFlag.final || !game || !roundStarted) return
    reportedSeedRef.current = seed
    capture('assessment_engine_path', {
      runner: 'game',
      engine: engineActive,
      flagSource: engineFlag.source,
      // Separates the watchdog hold (engine:false, latched:true) from a
      // normalisation refusal (engine:false, latched:false).
      latched: engineFlag.latched,
      // A dead `settings/global` subscription forces the decision closed and
      // reports the same `runner-off` source as a deliberate rollback, so
      // without this a client that lost its config feed is indistinguishable in
      // PostHog from an intentional one.
      live: engineFlag.live,
      heldByRoundLatch,
      build: BUILD_ID,
    })
  }, [engineFlag.final, engineFlag.source, engineFlag.latched, engineFlag.live,
    engineActive, heldByRoundLatch, game, roundStarted, seed])

  /**
   * Is this option correct? The verdict seam.
   *
   * On the engine path the round asks `markAttempt` and never compares inline;
   * the card paints its ✓/✗ from the same canonical `correctIndex`, so the
   * score, the highlight and the four writes cannot disagree. The old path
   * keeps `correctIndexFor`'s loose string comparison, untouched.
   */
  function isPickCorrect(poolIndex, optionIndex) {
    const engineQuestion = engineActive ? roundAssessment.questions[poolIndex] : null
    if (!engineQuestion) return optionIndex === correctIndexFor(pool[poolIndex])
    return markAttempt({
      assessment: roundAssessment,
      answers: { [engineQuestion.id]: optionIndex },
      strategy: 'clientKey',
    }).score > 0
  }


  // Auto-advance after a brief reveal beat (simulates quiz feel) — after a
  // RIGHT answer only. A wrong one has no beat (`revealBeatMs` is null): the
  // card stays on the question, names the right answer, and `moveOn` below
  // is the only way forward. `shakeAt` is set to this question by the same
  // `pick()` that set `revealedAt`, so both are committed when this runs.
  useEffect(() => {
    if (picked === null) return
    const beat = revealBeatMs(shakeAt !== questionNo)
    if (beat === null) return
    const t = setTimeout(() => {
      advanceToNextQuestion()
    }, beat)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [revealedAt])

  /**
   * The learner's own step on from a question they got wrong.
   *
   * Guarded by the same ref `pick()` claims: `advanceToNextQuestion` clears
   * it synchronously, so a second call inside one React batch finds nothing
   * to move on from and cannot skip a question. On the last question the ref
   * stays set and `finish()`'s own latch refuses the repeat.
   */
  function moveOn() {
    if (phase !== 'playing' || pickedRef.current === null) return
    advanceToNextQuestion()
  }

  /**
   * The top bar's way out: back to the start card, and NOTHING is saved.
   * "End round early" below the card is the way to keep a part round's
   * score. The reveal beat is cancelled with it (`revealedAt` is the reveal
   * effect's only dependency, so resetting it clears the pending timeout):
   * a beat that fired after leaving would move a round nobody is playing,
   * and on the last question it would save one.
   */
  function leaveRound() {
    if (phase !== 'playing' || finishingRef.current) return
    pickedRef.current = null
    setPicked(null)
    setRevealedAt(0)
    setShakeAt(-1)
    setRound(EMPTY_ROUND)
    setPhase('ready')
  }

  function advanceToNextQuestion() {
    // The set is what ends the round now, and it is checked HERE — after the
    // reveal beat — so the learner always sees the verdict on their last
    // answer before the done screen replaces it.
    if (questionNo + 1 >= roundLength) { finish('set_complete'); return }
    pickedRef.current = null
    setPicked(null)
    setQuestionNo((n) => n + 1)
    // Deck sequencing (reshuffle-on-exhaustion + no immediate repeat) lives
    // in timedQuizCore; the fresh seed keeps runtime shuffles varied.
    const next = advanceDeck({
      deck,
      pos,
      pool,
      shuffle,
      seed: Date.now() + Math.random() * 9999,
    })
    setDeck(next.deck)
    setPos(next.pos)
  }

  function start() {
    primeSounds()
    // Per ROUND, not per mount: "Play again" re-enters start() without
    // remounting, and saveScore() fires once per finished round.
    reportGameStart(game)
    finishingRef.current = false
    setSeed((s) => s + 1)
    setRoundSalt(Date.now())
    setPhase('playing')
    setDeck(shuffle(pool, Date.now()))
    setPos(0)
    setQuestionNo(0)
    pickedRef.current = null
    setPicked(null)
    setRound(EMPTY_ROUND)
    setSaveResult(null)
    setNewBadges([])
    setStreakResult(null)
    setShakeAt(-1)
    setLevelChange(null)
    setPersonalBest(null)
    startedAtRef.current = Date.now()
    missesRef.current = []
  }

  function pick(i) {
    // The guard is the REF, not the state, and that is the whole point.
    //
    // `picked !== null` catches ordinary rapid clicking, because the browser
    // dispatches each click as its own task and React commits between them. It
    // does NOT catch two handlers running inside one React batch — both read
    // the pre-commit `picked === null` and both proceed. That path scored one
    // question twice before this extraction (`setScore(s => s + gained)` and
    // `setCorrect(c => c + 1)` are functional updates, so both applied and a
    // single question landed as `correct: 1` AND `wrong: 1`), and after it the
    // second write silently replaced the first. Neither is protection.
    //
    // A ref claimed synchronously before any state update is — the same idiom
    // `useAiOperationLock` uses for the same reason: "a synchronous `useRef`
    // claims the lock BEFORE any await, so a second call in the same tick is
    // refused; React `status` state alone updates too late to catch this."
    if (phase !== 'playing' || pickedRef.current !== null) return
    pickedRef.current = i
    // The verdict comes from the seam — `correctIndexFor` on the old path,
    // `markAttempt` against the canonical assessment on the engine's — and
    // everything after it is the same code either way.
    const isCorrect = isPickCorrect(poolIndexOf(currentQuestion()), i)
    const step = applyPick(round, { correct: isCorrect, points })
    setPicked(i)
    setRevealedAt(Date.now())
    setRound(step.round)
    if (isCorrect) {
      playCorrect()
      const heat = comboHeat(step.round.streak)
      if (heat.level > 0) playStreak(heat.level)
      // Drawn from the same arithmetic that scored the round, never recomputed.
      pushPop(step.gained)
    } else {
      playWrong()
      pushPop(-step.penalty)
      setShakeAt(questionNo)
      const asked = currentQuestion()
      const right = (asked.options || [])[rightIndexOf(asked)]
      if (right != null) missesRef.current.push({ q: asked.question, a: String(right) })
    }
  }

  // The A / B / C / D keys, for a learner on a laptop. The letter is the one
  // the card DRAWS beside the option, and it goes through `pick()`, so it has
  // the same guards as a tap. No dependency list: the handler reads the
  // question on screen, so it is replaced whenever that is.
  useEffect(() => {
    if (phase !== 'playing' || picked !== null) return undefined
    const onKey = (event) => {
      if (event.metaKey || event.ctrlKey || event.altKey || event.repeat || event.defaultPrevented) return
      // Typing in the report form, or an open menu or dialog, is not an answer.
      const tag = event.target?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return
      if (document.querySelector('[aria-modal="true"]')) return
      const at = ['a', 'b', 'c', 'd'].indexOf(String(event.key).toLowerCase())
      const order = optionDisplayOrder((currentQuestion().options || []).length, roundSalt + questionNo * 7919)
      if (at < 0 || at >= order.length) return
      event.preventDefault()
      pick(order[at])
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  async function finish(endedBy = 'set_complete') {
    if (finishingRef.current) return
    finishingRef.current = true
    setPhase('done')
    // Closed through the shared function, so a live round and a replayed one
    // reach the four writes by the same road (see timedQuizRound.js).
    const outcome = roundOutcome({
      round,
      duration,
      startedAtMs: startedAtRef.current,
      nowMs: Date.now(),
    })
    const { accuracy } = outcome
    // Celebrate if they played well
    if (outcome.correct > 0 && shouldCelebrate(outcome.score, accuracy)) {
      playWin()
      setConfettiKey((k) => k + 1)
    }
    // Snapshot progression (windowed total + all-time best for this game)
    // before saving, so level-up / personal best resolve exactly.
    const baseline = await readRoundBaseline(game.id)

    // `endedBy` rides the analytics side-channel only — see saveScore.
    const result = await saveScore({
      game, ...outcome, hidden: isHiddenFromBoards(userProfile), endedBy,
    })
    setSaveResult(result ? { ...result, standing: boardStanding(userProfile) } : result)

    // Only evaluate/award badges if the score actually saved (i.e. signed in).
    if (result?.ok) {
      try {
        const { levelChange: lc, personalBest: pb } = await readRoundOutcome({ score: outcome.score, baseline })
        if (lc) setLevelChange(lc)
        if (pb) setPersonalBest(pb)
      } catch { /* progression is non-critical */ }
      try {
        // Every one of the four writes is handed a subset of the SAME outcome
        // object, which is what makes one identical outcome the
        // byte-compatibility argument for all four rather than only for `scores`.
        const { newlyEarned } = await evaluateAndAwardGameBadges({
          game,
          score: outcome.score,
          correct: outcome.correct,
          wrong: outcome.wrong,
          accuracy: outcome.accuracy,
          bestStreak: outcome.bestStreak,
        })
        if (newlyEarned?.length) {
          setNewBadges(newlyEarned)
          playWin()
          setConfettiKey((k) => k + 1)
        }
      } catch (err) {
        console.warn('badge evaluation failed', err)
      }
    }

    // Today's challenge day counts the play, not the points, so it is counted
    // for a round whose score the rules refused as well.
    if (result?.ok || scoreRefused(result)) {
      try {
        // Same grade the hub offered the challenge for — an unscoped
        // lookup here compares against a different game and silently
        // never bumps the streak. See gamesHubCore.
        const { game: todaysGame } = await getTodaysChallenge({ grade: learnerGrade })
        if (todaysGame?.id) {
          const streakOutcome = await recordDailyPlay({
            gameId: game.id,
            dailyGameId: todaysGame.id,
          })
          if (streakOutcome.isDaily) setStreakResult(streakOutcome)
        }
      } catch (err) {
        console.warn('daily streak update failed', err)
      }
    }
  }

  if (phase === 'ready') return <ReadyCard game={game} roundLength={roundLength} onStart={start} />
  if (phase === 'done') {
    const accuracy = accuracyPct(correct, wrong)
    return (
      <>
        <Confetti fire={confettiKey} />
        <DoneCard
          game={game}
          score={score}
          correct={correct}
          wrong={wrong}
          accuracy={accuracy}
          bestStreak={bestStreak}
          saveResult={saveResult}
          newBadges={newBadges}
          streakResult={streakResult}
          levelChange={levelChange}
          personalBest={personalBest}
          roundLength={roundLength}
          missed={missesRef.current}
          onRestart={start}
        />
      </>
    )
  }

  const q = currentQuestion()
  const poolIndex = poolIndexOf(q)
  const engineQuestion = engineActive ? roundAssessment.questions[poolIndex] : null
  const correctIdx = correctIndexFor(q)
  // The order the card DRAWS the options in — deterministic within a question
  // (salt + questionNo), fresh across rounds. Every index that leaves the card
  // (pick, verdict paint) is translated back to the stored option index, so
  // scoring and the recorded round never see display order.
  const displayOrder = optionDisplayOrder((q.options || []).length, roundSalt + questionNo * 7919)
  // The engine path renders the canonical question through ChoiceQuestion,
  // which speaks its own index space — hand it a view permuted the same way,
  // with `answer`/`correctIndex` mapped into display space and taps mapped out.
  const engineDisplayQuestion = engineQuestion
    ? {
      ...engineQuestion,
      options: displayOrder.map((oi) => engineQuestion.options[oi]),
      correctIndex: displayOrder.indexOf(engineQuestion.correctIndex),
    }
    : null
  // This question was answered wrong and is waiting for the learner — the
  // same test the reveal effect uses to decide not to move on by itself.
  const missed = picked !== null && shakeAt === questionNo
  // Named from the same index that painted the rows: the engine's canonical
  // `correctIndex` on its path, `correctIndexFor` on the old one. Both are in
  // stored-option space, so the option's text is read from the same array.
  const rightAnswer = missed
    ? rightAnswerFor(q.options, engineQuestion ? engineQuestion.correctIndex : correctIdx, displayOrder)
    : null

  const reason = rightAnswer ? quizReason(game.id, q.question, rightAnswer.text) : ''

  return (
    <div className="space-y-5" ref={roundRoot}>
      {/* The same top bar as every other game: leave, where the round is,
          sound, score, and the game's tags. The score pops rise from it. */}
      <div className="lhx-tq-top relative">
        <GameTopBar
          onExit={leaveRound}
          askLeave={correct + wrong > 0}
          done={questionNo}
          total={roundLength}
          score={score}
          label={`Question ${Math.min(questionNo + 1, roundLength)} of ${roundLength}`}
          tags={[game.title, subjectLabel(game.subject)]}
        />
        <ScorePops pops={pops} />
      </div>

      <div className="grid grid-cols-2 gap-2 sm:gap-3">
        <ComboPill streak={streak} />
        <Pill label="Wrong"  value={wrong}   tone="rose" />
      </div>

      <div
        key={`card-${seed}-${questionNo}-${shakeAt === questionNo ? 'w' : 'q'}`}
        className={`zx-card rounded-[22px] bg-white p-6 sm:p-8 ${shakeAt === questionNo ? 'zx-shake' : ''}`}
        style={shakeAt === questionNo ? undefined : { animation: 'zx-question-in 0.3s ease-out both' }}
      >
        <GameTools
          gameId={game.id}
          questionKey={q.question}
          questionText={q.question}
          options={displayOrder.map((oi) => (q.options || [])[oi])}
          questionNumber={questionNo + 1}
          chosenIndex={picked === null ? null : displayOrder.indexOf(picked)}
          context={game.title}
        />
        {/* The badge sits BESIDE the heading, not in it: the heading's text
            stays the question alone. */}
        <div className="lhx-tq-qrow mb-6">
          <span className="lhx-qbadge" aria-hidden="true">Q{questionNo + 1}</span>
          <h2 className="font-display text-2xl sm:text-3xl font-bold leading-tight text-slate-900">
            {q.question}
          </h2>
        </div>
        {engineQuestion ? (
          // §4's layout contract: one vertical column of full-width rows with
          // A/B/C/D badges. The game's own two-column grid below is D3, and
          // this is the resolved side of it.
          <div key={`engine-${seed}-${questionNo}`}>
            <ChoiceQuestion
              question={engineDisplayQuestion}
              answer={picked === null ? null : displayOrder.indexOf(picked)}
              revealed={picked !== null}
              onAnswer={(displayIndex) => pick(displayOrder[displayIndex])}
            />
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3" key={`${seed}-${questionNo}`}>
            {displayOrder.map((optIdx, i) => (
              <Choice
                key={`${seed}-${questionNo}-${i}`}
                label={q.options[optIdx]}
                letter={optionLetter(i)}
                picked={picked}
                isPicked={picked === optIdx}
                isAnswer={correctIdx === optIdx}
                onClick={() => pick(optIdx)}
              />
            ))}
          </div>
        )}
        {missed && (
          // Outside both option grids on purpose: the rows above stay the
          // only buttons in them. The colours are ones the `.lhx-tq` bridge
          // in gamesProto.css already remaps, so Night follows the tokens.
          // Z says it, as in every other game.
          <div className="mt-5">
            <ZSays tone="no" still>
              <div ref={showMissNote} className="zx-card rounded-[14px] bg-rose-100 p-4 text-slate-900">
                <div role="status">
                  <p className="font-display text-lg font-bold text-rose-900">Not quite</p>
                  {rightAnswer && (
                    <p className="mt-1 font-bold leading-snug">
                      Right answer: {rightAnswer.letter ? `${rightAnswer.letter}. ` : ''}{rightAnswer.text}
                    </p>
                  )}
                  {reason && <p className="mt-1 leading-snug">{reason}</p>}
                </div>
                <button
                  type="button"
                  onClick={moveOn}
                  className="zx-sticker-btn zx-sticker-btn-primary mt-3 rounded-[14px] px-4 py-2.5 text-sm"
                >
                  {moveOnLabel(questionNo, roundLength)}
                </button>
              </div>
            </ZSays>
          </div>
        )}
      </div>

      <div className="text-center">
        <button
          type="button"
          onClick={() => finish('ended_early')}
          className="text-sm font-bold text-slate-500 hover:text-slate-900 underline"
        >
          End round early
        </button>
      </div>
    </div>
  )

  function currentQuestion() {
    return questionAt(deck, pos)
  }

  /** The right option, from the same key that marks the pick. */
  function rightIndexOf(question) {
    const engineQuestion = engineActive ? roundAssessment.questions[poolIndexOf(question)] : null
    return engineQuestion ? engineQuestion.correctIndex : correctIndexFor(question)
  }

  /**
   * Where the drawn question sits in the POOL — which is the canonical
   * question's identity (`fromGame` ids them `game-q{n}` by pool position).
   *
   * `shuffle` reorders the same object references, so this is exact rather than
   * a content match. A deck slot that fell back to `EMPTY_QUESTION` is not in
   * the pool and yields -1, which both verdict paths already treat as "nothing
   * is correct here" — the same answer they gave before this cutover.
   */
  function poolIndexOf(question) {
    return pool.indexOf(question)
  }
}

/** "social-studies" → "Social studies", for the top bar's tag. */
function subjectLabel(subject) {
  const text = String(subject || '').replace(/[-_]+/g, ' ').trim()
  return text ? text.charAt(0).toUpperCase() + text.slice(1) : ''
}

/* ── Keeping the next tap on the screen ─────────────────────────────
 *
 * A ref callback with a stable identity, so React calls it ONCE, when its
 * node mounts — not on every render. That matters: a learner who
 * scrolls back up to re-read the question must not be dragged down again by
 * the next re-render.
 *
 * `scrollIntoView` is optional-called because jsdom does not implement it.
 */

/**
 * The "Not quite" note and its button. On a phone the four answers fill the
 * screen, so the note mounted below it: the round sat waiting for a "Next
 * question" tap the learner could not see. `nearest` does nothing when the
 * note is already in view, which is every laptop.
 */
function showMissNote(node) {
  node?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' })
}

/* ── Sub-components ─────────────────────────────────────────────── */

function ReadyCard({ game, roundLength, onStart }) {
  const { currentUser, userProfile } = useAuth()
  const offBoard = !!whyNotOnBoard(boardStanding(userProfile))
  return (
    <div className="zx-card rounded-[22px] bg-white p-8 sm:p-10 text-center">
      <MascotGreeting game={game} intro={`Ready for ${game.title}?`} />
      {/* Decoration, and 80px of it: dropped on a phone so the button below
          is on the first screen. */}
      <span className="mx-auto hidden h-16 w-16 place-items-center rounded-[18px] border-2 border-slate-900 bg-orange-100 text-slate-900 sm:grid">
        <BoltIcon className="h-8 w-8" />
      </span>
      <h2 className="font-display text-3xl font-bold mb-2 mt-4 text-slate-900">{game.title}</h2>
      <p className="text-slate-700 max-w-md mx-auto mb-5">
        {game.description}
      </p>
      {/* START COMES BEFORE THE RULES. It used to be the last thing on the
          card, under the four rule lines: on a phone that put the one button
          the screen exists for below the fold, and on a laptop on its bottom
          edge. The rules are still here for whoever wants them, under it. */}
      <button
        type="button"
        onClick={onStart}
        className="zx-sticker-btn zx-sticker-btn-primary rounded-[14px] px-5 py-3 text-base"
      >
        <BoltIcon className="h-4 w-4" />
        Start round
      </button>
      <ul className="text-sm text-slate-700 max-w-sm mx-auto text-left mt-6 space-y-1.5">
        <li><b>{roundLength} questions</b> — no clock, take your time</li>
        <li><b>+{game.points}</b> for each right answer, and more when you get several right in a row</li>
        <li>A wrong answer takes away a few points</li>
        {currentUser
          ? <li>{offBoard ? 'Play again as often as you like' : 'Your points count on this week’s leaderboard'}</li>
          : <li>Sign in to save your score and join the leaderboard</li>}
      </ul>
      <p className="mt-5 text-xs text-slate-500">Tip: tap the answer or use the A / B / C / D keys.</p>
    </div>
  )
}

function DoneCard({ game, score, correct, wrong, accuracy, bestStreak, saveResult, newBadges, streakResult, levelChange, personalBest, roundLength, missed, onRestart }) {
  const { userProfile } = useAuth()
  const savedLine = savedScoreLine(boardStanding(userProfile))
  const nothingRight = correct === 0
  const study = userProfile ? gameStudyLink(game) : null
  // Stars out of 3, as on every other game's end screen.
  const stars = quizStars(correct, roundLength)
  const rule = quizStarRule(roundLength)
  return (
    <div className="space-y-5" ref={showTop}>
      <div className="zx-card rounded-[22px] bg-white p-8 text-center">
        {!nothingRight && <MascotCelebration game={game} accuracy={accuracy} score={score} />}
        <img
          className="lhx-win-z mx-auto"
          src={stars >= 2 ? ZED_POSES.ok : ZED_POSES.go}
          alt=""
          aria-hidden="true"
          width="92"
          height="120"
        />
        <div className="lhx-win-stars" role="img" aria-label={`${stars} of 3 stars`}>
          {'⭐'.repeat(stars)}{'☆'.repeat(3 - stars)}
        </div>
        <h2 className="font-display text-3xl font-bold mb-1 text-slate-900">{nothingRight ? TRY_AGAIN.title : 'Round done!'}</h2>
        <p className="text-slate-600 mb-4">
          {nothingRight ? (missed.length ? TRY_AGAIN.withAnswers : TRY_AGAIN.sub) : `${correct} of ${roundLength} right`}
        </p>
        <div className="lhx-win-points max-w-md mx-auto">
          <div className="lhx-win-points-n"><b>{score >= 0 ? `+${score}` : score}</b> points</div>
          {score > 0 && saveResult?.ok && (
            <div className="lhx-win-points-lab">
              {savedLine.text}
              {savedLine.link && <>{' '}<Link className="lhx-win-points-link" to={savedLine.link.to}>{savedLine.link.label}</Link></>}
            </div>
          )}
        </div>
        {rule && stars < 3 && <p className="lhx-win-rule">{rule}</p>}
        <div className="grid grid-cols-3 gap-3 max-w-md mx-auto mb-6">
          <DoneStat label="Correct" value={correct} tone="emerald" />
          <DoneStat label="Accuracy" value={`${accuracy}%`} tone="amber" />
          <DoneStat label="Best streak" value={bestStreak} tone="rose" />
        </div>
        <SaveBanner saveResult={saveResult} />
        {levelChange?.after && (
          <div className="mt-4"><XpProgressBar progress={levelChange.after} gained={score} /></div>
        )}
        <div className="mt-6 flex flex-wrap gap-3 justify-center">
          <button
            type="button"
            onClick={onRestart}
            className="zx-sticker-btn zx-sticker-btn-primary rounded-[14px] px-4 py-2.5 text-sm"
          >
            <ArrowPathIcon className="h-4 w-4" />
            Play again
          </button>
          <ShareButton game={game} score={score} accuracy={accuracy} bestStreak={bestStreak} />
          <BackToGames className="zx-sticker-btn zx-sticker-btn-secondary rounded-[14px] px-4 py-2.5 text-sm">
            More games
          </BackToGames>
        </div>
        {study && (
          <Link className="lhx-btn lhx-btn-ghost lhx-btn-block lhx-win-more" to={study.to}>{study.label}</Link>
        )}
        <Link className="lhx-btn lhx-btn-ghost lhx-btn-block lhx-win-more" to="/games/leaderboard">
          See the leaderboard
        </Link>
        <MissedList missed={missed} />
        <SmartFeedback
          game={game}
          result={{ score, accuracy, correct, wrong, bestStreak }}
          saveResult={saveResult}
        />
      </div>

      {/* Under the score card, so the score is the first thing on the screen. */}
      {streakResult?.isDaily && <StreakBanner result={streakResult} />}
      {personalBest?.isBest && <PersonalBestBanner personalBest={personalBest} />}
      {levelChange?.leveledUp && <LevelUpBanner change={levelChange} />}
      {newBadges?.length > 0 && <BadgeToast badges={newBadges} />}
    </div>
  )
}

const PILL_TONE = {
  emerald: 'bg-emerald-100',
  amber:   'bg-amber-100',
  rose:    'bg-rose-100',
  slate:   'bg-slate-100',
}

function Pill({ label, value, tone = 'slate' }) {
  return (
    <div className={`zx-card rounded-[14px] px-3 py-2 text-center text-slate-900 ${PILL_TONE[tone]}`}>
      <div className="text-[10px] font-extrabold uppercase tracking-[0.12em] opacity-70">{label}</div>
      <div className="font-display text-xl font-bold leading-none mt-1">{value}</div>
    </div>
  )
}

function Choice({ label, letter, picked, isPicked, isAnswer, onClick }) {
  let cls = 'bg-white text-slate-900'
  let pop = ''
  if (picked !== null) {
    if (isAnswer) { cls = 'bg-emerald-100 text-emerald-900'; pop = 'zx-correct-pop' }
    else if (isPicked) cls = 'bg-rose-100 text-rose-900'
    else cls = 'bg-slate-50 text-slate-500 opacity-70'
  }
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={picked !== null}
      className={`zx-card lhx-tq-opt w-full flex items-center gap-3 text-left p-4 rounded-[14px] font-bold text-lg transition active:translate-y-[2px] active:shadow-none ${cls} ${pop}`}
    >
      <span className="shrink-0 w-9 h-9 rounded-[10px] border-2 border-slate-900 bg-white flex items-center justify-center font-black text-slate-900">
        {letter}
      </span>
      <span className="flex-1 leading-tight">{label}</span>
      {/* After the answer, in words as well as colour: which row was the
          learner's, and which was right. */}
      {picked !== null && isAnswer && <span className="lhx-tq-tag is-right">Right answer ✓</span>}
      {picked !== null && isPicked && !isAnswer && <span className="lhx-tq-tag is-yours">Your answer ✗</span>}
    </button>
  )
}
