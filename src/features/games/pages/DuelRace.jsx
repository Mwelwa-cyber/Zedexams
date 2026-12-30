/**
 * DuelRace — /games/duel, the "Race Zing!" challenge (learner redesign
 * step 7). The prototype's duel screens, honestly framed: the learner
 * races ZING — openly tagged COMPUTER COACH, with a plain sentence saying
 * no other players are involved — never a scripted bot pretending to
 * be a real learner. (Zing took the robot Zed's place in December 2026; the
 * `zed…` names in the code and in duelCore are the computer's side.)
 *
 * Flow: VS screen with a 3-2-1 countdown → a five-question race drawn
 * from an existing timed_quiz game (the learner's grade when one can
 * field a race) → the result screen with rematch. Zing's whole run is a
 * PRECOMPUTED timeline (duelCore.zedPlan/zedTimeline) read against the
 * race clock — deterministic under test, fair when the learner
 * finishes first, and never rubber-banded mid-race.
 *
 * The backend contract matches every rebuilt engine: the learner's
 * half flows through useGameFinish → saveScore / badges / daily streak
 * against the SOURCE game, with reportGameStart keeping the funnel.
 * Zing's score is displayed and then discarded — it is written nowhere.
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import '../../../shared/styles/learnerTheme.css'
import '../gamesProto.css'
import { useAuth } from '../../../contexts/AuthContext'
import { useGoUp } from '../../../shared/hooks/useGoBack.js'
import { boardStanding, savedScoreLine } from '../lib/boardStanding'
import { duelAllowed } from '../lib/duelAccess'
import { useGameFinish } from '../hooks/useGameFinish'
import { listGames, reportGameStart } from '../services/gamesService'
import { getFallbackGames } from '../../../data/gamesSeed'
import { loadDeletedGameIds } from '../../../utils/gameTombstones'
import { playCorrect, playWrong, playWin, primeSounds } from '../lib/gameSounds'
import { BadgePop, LeaveRoundButton, buildSaveNote } from '../components/protoGameChrome'
import BackToGames from '../components/BackToGames'
import SignInButton from '../components/SignInButton'
import DuelScores from '../components/DuelScores'
import Confetti from '../../../shared/components/Confetti'
import FinishCard from '../../../shared/components/FinishCard'
import { useLeaveSheet } from '../components/LeaveSheet'
import ZingFriend from '../../../shared/characters/ZingFriend'
import SeoHelmet from '../../../shared/components/SeoHelmet'
import {
  DUEL_QUESTIONS,
  answerGain,
  duelVerdict,
  maxScoreAfter,
  pickDuelSource,
  raceLine,
  roundResult,
  zedFinalScore,
  zedPlan,
  zedScoreAt,
  zedTimeline,
} from '../lib/duelCore'

// Zing beside its score. The page has this picture already: the VS screen
// stands on it until Zing moves.
const ZING_ART = '/images/characters/friends/zing-start.webp'

/* ── VS screen with countdown ──────────────────────────────────── */

function VsScreen({ grade, firstName, count }) {
  return (
    <div className="lhx-vs-wrap">
      <h1 className="lhx-vs-title">Race Zing!</h1>
      <div className="lhx-vs-kicker">CHALLENGE MODE{grade ? ` · GRADE ${grade}` : ''}</div>
      <div className="lhx-vs-avatars">
        <div>
          <div className="lhx-vs-big">
            {(firstName || 'You').charAt(0).toUpperCase()}
          </div>
          <div className="lhx-vs-name">You</div>
        </div>
        <div className="lhx-vs-label" aria-hidden="true">VS</div>
        <div>
          <div className="lhx-vs-big is-zing"><ZingFriend act="go" /></div>
          <div className="lhx-vs-name">Zing</div>
          <div><span className="lhx-vs-bot-tag">COMPUTER COACH</span></div>
        </div>
      </div>
      <div className="lhx-vs-sub">Same questions · the higher score wins</div>
      <div className="lhx-vs-count" aria-live="polite">{count > 0 ? count : 'GO!'}</div>
      <div className="lhx-vs-honest">
        Zing is played by the computer. Practise racing, no other players involved.
      </div>
    </div>
  )
}

/* ── Race screen ───────────────────────────────────────────────── */

function RaceScreen({ source, plan, firstName, onExit, onEnd }) {
  const timeline = useMemo(() => zedTimeline(plan), [plan])
  const [index, setIndex] = useState(0)
  const [picked, setPicked] = useState(null)
  const [score, setScore] = useState(0)
  const [zedScore, setZedScore] = useState(0)

  const round = useRef({ combo: 1, peakCombo: 1, correct: 0, wrong: 0, startedAt: Date.now() })
  const timeouts = useRef([])
  const later = (fn, ms) => { timeouts.current.push(setTimeout(fn, ms)) }
  useEffect(() => () => timeouts.current.forEach(clearTimeout), [])

  // Zing's score reads off its precomputed timeline as the clock runs.
  useEffect(() => {
    const iv = setInterval(() => {
      setZedScore(zedScoreAt(timeline, Date.now() - round.current.startedAt))
    }, 500)
    return () => clearInterval(iv)
  }, [timeline])

  const { requestLeave, sheet } = useLeaveSheet({
    ask: index > 0 || picked !== null,
    onLeave: onExit,
    title: 'Leave this race?',
    stayLabel: 'Keep racing',
    leaveLabel: 'Leave the race',
  })

  const question = source.questions[index]
  const maxBar = maxScoreAfter(DUEL_QUESTIONS)

  const pick = (optionIndex) => {
    if (picked !== null) return
    const isCorrect = optionIndex === question.correctIndex
    setPicked(optionIndex)
    // The final score is computed here, synchronously — the state setter
    // is async and the end-of-race callback must not read a stale value.
    let nextScore = score
    if (isCorrect) {
      const comboNow = round.current.combo
      round.current.correct += 1
      round.current.peakCombo = Math.max(round.current.peakCombo, comboNow)
      round.current.combo = comboNow + 1
      nextScore = score + answerGain(comboNow)
      playCorrect()
      setScore(nextScore)
    } else {
      round.current.wrong += 1
      round.current.combo = 1
      playWrong()
    }
    later(() => {
      if (index + 1 >= source.questions.length) {
        onEnd({
          score: nextScore,
          correct: round.current.correct,
          wrong: round.current.wrong,
          peakCombo: round.current.peakCombo,
          timeSpentMs: Date.now() - round.current.startedAt,
          zedScore: zedFinalScore(timeline),
        })
      } else {
        setIndex((i) => i + 1)
        setPicked(null)
      }
    }, 700)
  }

  return (
    <>
      {sheet}
      <div className="lhx-quiz-top">
        <LeaveRoundButton label="Leave the race" onClick={requestLeave} />
        <div className="lhx-quiz-bar" aria-hidden="true">
          <i style={{ width: `${((index + (picked !== null ? 1 : 0)) / source.questions.length) * 100}%` }} />
        </div>
        <div className="lhx-quiz-hearts" aria-label={`Combo ×${round.current.combo}`}>🔥 x{round.current.combo}</div>
      </div>

      <div className="lhx-duel-strip" aria-label="Race scores">
        <div className="lhx-duel-row">
          <span className="lhx-duel-av is-me">
            {(firstName || 'You').charAt(0).toUpperCase()}
          </span>
          <div className="lhx-gc-bar"><i style={{ width: `${Math.min(100, (score / maxBar) * 100)}%` }} /></div>
          <span className="lhx-duel-score">{score}</span>
        </div>
        <div className="lhx-duel-row">
          <span className="lhx-duel-av is-zing" role="img" aria-label="Zing"><img src={ZING_ART} alt="" width="30" height="30" /></span>
          <div className="lhx-gc-bar"><i className="is-other" style={{ width: `${Math.min(100, (zedScore / maxBar) * 100)}%` }} /></div>
          <span className="lhx-duel-score">{zedScore}</span>
        </div>
      </div>

      <div className="lhx-quiz-kicker">
        QUESTION {index + 1} OF {source.questions.length}
        {source.game.subject ? ` · ${String(source.game.subject).toUpperCase()}` : ''}
      </div>
      <div className="lhx-quiz-q">{question.question}</div>
      <div className="lhx-quiz-help">{raceLine(score, zedScore)}</div>
      <div className="lhx-opts">
        {question.options.map((option, i) => {
          const revealed = picked !== null
          const cls = revealed && i === question.correctIndex
            ? 'is-correct'
            : revealed && i === picked
              ? 'is-wrong'
              : ''
          return (
            <button
              key={`${index}-${i}`}
              type="button"
              className={`lhx-opt ${cls}`}
              disabled={revealed}
              onClick={() => pick(i)}
            >
              <span className="lhx-opt-letter" aria-hidden="true">{'ABCDE'[i] || '•'}</span>
              <span className="lhx-opt-text">{option}</span>
              {cls === 'is-correct' && <span className="lhx-opt-mark" role="img" aria-label="Right answer">✓</span>}
              {cls === 'is-wrong' && <span className="lhx-opt-mark" role="img" aria-label="Your answer, wrong">✗</span>}
            </button>
          )
        })}
      </div>
    </>
  )
}

/* ── Result screen ─────────────────────────────────────────────── */

const VERDICT_COPY = {
  win: { title: 'You beat Zing!', sub: 'Zing wants to race you again.' },
  lose: { title: 'Zing takes this one!', sub: 'Race Zing again and take it back.' },
  tie: { title: 'It’s a draw!', sub: 'One more race settles it.' },
}

function ResultScreen({ outcome, note, askToSignIn, onRematch, onBack }) {
  const verdict = duelVerdict(outcome.score, outcome.zedScore)
  const copy = VERDICT_COPY[verdict]
  return (
    <div className="lhx-win">
      {verdict === 'win' && <Confetti fire={1} pieces={14} />}
      <FinishCard
        title={copy.title}
        line={copy.sub}
        result={<DuelScores mine={outcome.score} theirName="Zing" theirs={outcome.zedScore} />}
        next={{ label: 'Race again', onClick: onRematch }}
        more={[{ label: 'Back to Games', onClick: onBack }]}
        home={null}
      >
        <p className="lhx-win-note">This was a practice race with Zing.{note ? ` ${note.replace(/\.?$/, '.')}` : ''}</p>
        {askToSignIn && <SignInButton look="second" />}
      </FinishCard>
    </div>
  )
}

/* ── The page ──────────────────────────────────────────────────── */

export default function DuelRace() {
  const goUp = useGoUp('/games')
  const { currentUser, userProfile } = useAuth()
  const firstName = (userProfile?.displayName || '').trim().split(/\s+/)[0] || ''
  const grade = Number(userProfile?.grade) || null
  const challengesAllowed = duelAllowed(currentUser, userProfile)

  const [screen, setScreen] = useState('loading') // loading | vs | race | result | empty
  const [source, setSource] = useState(null)
  const [plan, setPlan] = useState([])
  const [count, setCount] = useState(3)
  const [outcome, setOutcome] = useState(null)
  const { saveResult, newBadges, streakResult, finish, reset } = useGameFinish()

  // Draw the race: live games when they load, seed catalogue otherwise.
  useEffect(() => {
    // Nothing is drawn for a learner who may not race — the refusal below
    // is the whole screen, so loading a question bank behind it spends a
    // read on something nobody will see.
    if (!challengesAllowed) return undefined
    let cancelled = false
    async function load() {
      let games = []
      try { games = await listGames() } catch { /* seed below */ }
      // A game an admin permanently deleted must not supply the duel's
      // question bank either. The bundled seed ships in the app, so the
      // fallback below is the third place a deleted game could come back
      // — the hub and the play route already exclude it.
      const deletedIds = await loadDeletedGameIds()
      if (cancelled) return
      const pool = games.length ? games : getFallbackGames({ exclude: deletedIds })
      const drawn = pickDuelSource(pool, { grade })
      if (!drawn) { setScreen('empty'); return }
      setSource(drawn)
      setPlan(zedPlan(drawn.questions.length))
      setScreen('vs')
      setCount(3)
    }
    load()
    return () => { cancelled = true }
  }, [grade, challengesAllowed])

  // The 3-2-1-GO! countdown, then the race.
  useEffect(() => {
    if (screen !== 'vs') return undefined
    if (count < 0) return undefined
    const t = setTimeout(() => {
      if (count === 0) {
        primeSounds()
        reportGameStart(source.game)
        setScreen('race')
      } else {
        setCount((c) => c - 1)
      }
    }, count === 0 ? 500 : 900)
    return () => clearTimeout(t)
  }, [screen, count, source])

  const endRace = (result) => {
    setOutcome(result)
    if (result.correct > 0) playWin()
    setScreen('result')
    // Only the learner's half is saved, against the SOURCE game.
    finish(roundResult({ game: source.game, ...result }))
  }

  const rematch = () => {
    reset()
    const games = source ? [source.game] : []
    const drawn = pickDuelSource(games, { grade }) || source
    setSource(drawn)
    setPlan(zedPlan(drawn.questions.length))
    setOutcome(null)
    setScreen('vs')
    setCount(3)
  }

  // Said only once the score IS saved, and only what is true of this learner.
  const raceNote = buildSaveNote({ signedIn: !!currentUser, saveResult, streakResult })
    || (saveResult?.ok ? savedScoreLine(boardStanding(userProfile)).text : '')

  // The route, not just the hub card. A bookmark or a typed URL reaches
  // here directly, so the refusal is the whole screen rather than a branch
  // inside it — and it NAMES who switched it off, because "not available"
  // with no reason reads as the app being broken.
  if (!challengesAllowed) {
    return (
      <div className="lhx lhx-bare">
        <SeoHelmet title="Race Zing!" description="Race Zing through five quick questions on ZedExams." path="/games/duel" noIndex />
        <div className="lhx-page">
          <div className="lhx-vs-wrap">
            <h1 className="lhx-vs-title">Race Zing!</h1>
            <div className="lhx-vs-sub">
              Challenges are switched off for this account. A parent or guardian
              can turn them back on in the Guardian Zone.
            </div>
            <BackToGames className="lhx-btn lhx-btn-primary lhx-btn-block" />
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="lhx lhx-bare">
      <SeoHelmet title="Race Zing!" description="Race Zing through five quick questions on ZedExams." path="/games/duel" noIndex />
      <div className="lhx-page">
        {/* The way out is there from the first moment, not only once racing. */}
        {(screen === 'loading' || screen === 'vs') && (
          <div className="lhx-quiz-top"><LeaveRoundButton label="Leave the race" onClick={goUp} /></div>
        )}
        {screen === 'loading' && <div className="lhx-vs-wrap"><h1 className="lhx-vs-title">Race Zing!</h1><div className="lhx-vs-sub">Getting the race ready…</div></div>}
        {screen === 'empty' && (
          <div className="lhx-vs-wrap">
            <h1 className="lhx-vs-title">Race Zing!</h1>
            <div className="lhx-vs-sub">No race can start right now — check back soon!</div>
            <BackToGames className="lhx-btn lhx-btn-primary lhx-btn-block" />
          </div>
        )}
        {screen === 'vs' && <VsScreen grade={source?.game?.grade || grade} firstName={firstName} count={count} />}
        {/* The race and its result have no room for a title on screen. */}
        {(screen === 'race' || screen === 'result') && <h1 className="lhx-sr-only">Race Zing!</h1>}
        {screen === 'race' && (
          <RaceScreen
            source={source}
            plan={plan}
            firstName={firstName}
            onExit={goUp}
            onEnd={endRace}
          />
        )}
        {screen === 'result' && (
          <ResultScreen
            outcome={outcome}
            note={raceNote}
            askToSignIn={!currentUser}
            onRematch={rematch}
            onBack={goUp}
          />
        )}
      </div>
      <BadgePop badges={newBadges} />
    </div>
  )
}
