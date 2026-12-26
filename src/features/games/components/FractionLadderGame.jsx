/**
 * FractionLadderGame — the `fraction_ladder` engine.
 *
 * Not a fraction quiz: a learning path. A learner sees a picture, names what
 * it shows, is told which mistake they made when they are wrong, walks the
 * working a step at a time, does the SAME question again unaided, and only
 * then moves on. Fractions → level → stage → question, and everything but the
 * shape of the screen is data.
 *
 * Ported from four prototypes in docs/learner/ — zedexams-fractions-level1,
 * -fraction-levels, -maths-notation and -maths-game — and the rules each one
 * argues for are the ones this engine holds to:
 *
 *   PICTURES BEFORE THE SYMBOL. The first stage of level 1 has no written
 *   fraction in any question, caption or option; the symbol appears in the
 *   feedback after a correct answer and nowhere else. That is a content rule
 *   `test:fraction-content` fails the build on, not a convention.
 *
 *   THE LADDER GATES ON PREREQUISITES, NEVER ON STARS. A level opens when the
 *   one before it is passed and every level it names is passed; a locked level
 *   NAMES what opens it. A learner who scrapes one star still moves on.
 *
 *   A WRONG ANSWER HAS A NAME. The question's own misconception list answers
 *   "1/2 + 1/4 = 2/6" with "you added the bottoms too" instead of a red cross.
 *
 *   SEEING A SOLUTION IS NOT LEARNING ONE. The retry after the working counts
 *   as RECOVERY, not mastery — three first-try corrects in three separate
 *   sessions is mastery, and `fractionProgressCore` is where that lives.
 *
 * The state machine is `fractionStageMachine`, and it is a module because the
 * states that must not exist — submitting twice, retrying with the answer on
 * screen, advancing before the stage is saved — are simply not in its table.
 *
 * Progress lives on the device (localStorage, like the spelling pool and the
 * Number Path level path), one record per LEARNER (learnerProgressStore.js):
 * mastery counts sessions and there is no server-side per-skill model to hang
 * it on. Score, XP and badges stay the server-backed truth through
 * `useGameFinish`.
 *
 * THE FIRST PLAY OF A STAGE COUNTS; A REPLAY IS PRACTICE. A stage counts
 * until a play of it has been SAVED for this learner, and saving is what puts
 * its points on the weekly games leaderboard. After that, a stage played
 * again can raise its stars and pays nothing else (`stageRound`, owner
 * decision 2026-12-19 — the rule Number Path already follows). The stage list
 * says so before any tap, and a replay's win screen says it again.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import '../../../shared/styles/learnerTheme.css'
import '../gamesProto.css'
import { useAuth } from '../../../contexts/AuthContext'
import { useGoUp } from '../../../shared/hooks/useGoBack.js'
import useBackHandler from '../../../shared/hooks/useBackHandler'
import { gameStudyLink } from '../lib/gameStudyLinks'
import { useGameFinish } from '../hooks/useGameFinish'
import { reportGameStart } from '../services/gamesService'
import { playCorrect, playWrong, playWin, primeSounds } from '../lib/gameSounds'
import { BadgePop, GameTopBar, WinScreen, buildSaveNote, KeepInView, useRoundTop, ZSays } from './protoGameChrome'
import GameTools from './GameTools'
import { readJson, writeJson } from '../../../shared/utils/safeStorage'
import { learnerProgressKey, readLearnerProgress } from '../lib/learnerProgressStore'
import { Frac } from '../../../shared/components/Fraction'
import FractionVisual from './FractionVisual'
import FractionAnswerPad, { emptyEntry, firstField, padShape } from './FractionAnswerPad'
import FractionWorking, { MathLine } from './FractionWorking'
import GameMapFrame from './GameMapFrame'
import {
  FRACTION_LEVELS,
  answerGain,
  blockerText,
  levelById,
  levelState,
  roundResult,
} from '../lib/fractionLadderCore'
import {
  COMPARE_SYMBOLS,
  MISCONCEPTION_CODES,
  hasWorking,
  workingSteps,
} from '../lib/fractionQuestionCore'
import {
  claimStage,
  clearResume,
  composeStage,
  resumeStage,
  globalStageOrdinal,
  levelPassed,
  levelStars,
  masteryState,
  nextStageNumber,
  passedLevels,
  readProgress,
  recordCorrect,
  recordMiss,
  recordRecovery,
  recordStage,
  resumable,
  reviewList,
  skillEntry,
  snapshotStage,
  stageDone,
  stageRound,
  stagesForLevel,
  starsFor,
  starsForStage,
  totalStars,
} from '../lib/fractionProgressCore'
import * as machine from '../lib/fractionStageMachine'

const progressKey = (gameId) => `zedexams:fraction-ladder:${gameId || 'default'}`
const STORE = { read: (key) => readJson(key, null), write: writeJson }
// Render-time reads never write; the effect that follows does any moving.
const PEEK = { read: STORE.read }

function loadProgress(gameId, uid, store = STORE) {
  return readProgress(readLearnerProgress(store, progressKey(gameId), uid))
}

// Shown on the stage list, where a replay starts, and repeated on a replay's
// win screen: a learner should know before they tap that a replay is for
// stars. The same rule, in the same words, as Number Path's level path.
const LEADERBOARD_NOTE = 'Your first play of each stage counts for the leaderboard. Play a stage again to win more stars.'
const PRACTICE_NOTE = 'Practice round: this one is for stars. Leaderboard points come from your first play of a stage.'

// A practice round can still be today's daily challenge.
function practiceNote(streakResult) {
  const daily = buildSaveNote({ signedIn: true, saveResult: null, streakResult })
  return daily ? `${PRACTICE_NOTE} ${daily}` : PRACTICE_NOTE
}

/* ── the ladder ────────────────────────────────────────────────────── */

function Stars({ earned, of = 3 }) {
  return (
    <span className="lhx-fl-stars" aria-label={`${earned} of ${of} stars`}>
      <span aria-hidden="true">{'★'.repeat(earned)}{'☆'.repeat(Math.max(0, of - earned))}</span>
    </span>
  )
}

function LadderScreen({ game, progress, onPick, onExit, onReview }) {
  const passed = passedLevels(progress, game)
  const stars = totalStars(progress, game)
  const review = reviewList(progress.pool)

  const groups = []
  for (const level of FRACTION_LEVELS) {
    if (!groups.length || groups[groups.length - 1].name !== level.group) {
      groups.push({ name: level.group, levels: [] })
    }
    groups[groups.length - 1].levels.push(level)
  }

  return (
    <>
      <div className="lhx-nt-head">
        <div className="lhx-nt-top">
          <button type="button" className="lhx-nt-x" aria-label="Leave the game" onClick={onExit}>✕</button>
          <div className="lhx-nt-title">{game?.title || 'Fraction Ladder'}</div>
        </div>
        <div className="lhx-nt-best">
          {passed.length} of {FRACTION_LEVELS.length} levels passed · ⭐ {stars.earned} / {stars.possible}
        </div>
      </div>

      {review.length > 0 && (
        <button type="button" className="lhx-fl-review" onClick={onReview}>
          <span className="lhx-fl-review-t">
            📌 {review.length} {review.length === 1 ? 'thing' : 'things'} to come back to
          </span>
          <span className="lhx-fl-review-s">They turn up again inside the stages. Tap to see them.</span>
        </button>
      )}

      <div className="lhx-fl-ladder">
        {groups.map((group) => (
          <div key={group.name}>
            <div className="lhx-fl-group">{group.name}</div>
            {group.levels.map((level) => {
              const state = levelState(level.id, passed)
              const stages = stagesForLevel(game, level.id)
              const playable = state.state !== 'locked' && stages.length > 0
              const earned = levelStars(progress, game, level.id)
              const doneCount = stages.filter((s) => stageDone(progress, level.id, s.number)).length
              // The lock reason sits inside the button, so it lands in the
              // button's accessible name by default — and an explicit label
              // keeps the level's own identity first.
              const label = `Level ${level.order}: ${level.name}`
                + (state.state === 'done' ? ', passed' : '')
                + (state.state === 'locked' ? `, locked — opens after ${blockerText(state.blockers)}` : '')
                + (state.state !== 'locked' && !stages.length ? ', no questions in this pack yet' : '')
                + (playable && stages.length ? `, ${doneCount} of ${stages.length} stages done` : '')
              return (
                <button
                  key={level.id}
                  type="button"
                  className={`lhx-fl-level is-${state.state}`}
                  aria-label={label}
                  disabled={!playable}
                  onClick={() => onPick(level.id)}
                >
                  <span className={`lhx-fl-badge is-${state.state}`} aria-hidden="true">
                    {state.state === 'done' ? '✓' : state.state === 'locked' ? '🔒' : level.order}
                  </span>
                  <span className="lhx-fl-text">
                    <b>{level.name}</b>
                    <small>{level.blurb}</small>
                    {state.state === 'locked' && (
                      <em className="lhx-fl-why">Opens after {blockerText(state.blockers)}</em>
                    )}
                    {state.state !== 'locked' && !stages.length && (
                      <em className="lhx-fl-why">No questions in this pack yet</em>
                    )}
                  </span>
                  {playable && stages.length > 0 && (
                    <span className="lhx-fl-rt" aria-hidden="true">
                      <Stars earned={Math.round((earned.earned / Math.max(1, earned.possible)) * 3)} />
                      <span className="lhx-fl-cnt">{doneCount}/{stages.length} stages</span>
                    </span>
                  )}
                </button>
              )
            })}
          </div>
        ))}
      </div>
    </>
  )
}

/* ── inside a level ────────────────────────────────────────────────── */

function LevelScreen({ game, levelId, progress, onPlay, onBack }) {
  const level = levelById(levelId)
  const stages = stagesForLevel(game, levelId)
  const doneCount = stages.filter((s) => stageDone(progress, levelId, s.number)).length
  const next = nextStageNumber(progress, game, levelId)

  return (
    <>
      <div className="lhx-nt-head">
        <div className="lhx-nt-top">
          <button type="button" className="lhx-nt-x" aria-label="Back to the levels" onClick={onBack}>‹</button>
          <div className="lhx-nt-title">Level {level.order}</div>
        </div>
        <div className="lhx-nt-best">{doneCount} of {stages.length} stages done</div>
      </div>

      <div className="lhx-fl-levelcard">
        <h2>{level.name}</h2>
        <p>{level.blurb}</p>
        <div className="lhx-fl-bar" aria-hidden="true">
          <i style={{ width: `${(doneCount / Math.max(1, stages.length)) * 100}%` }} />
        </div>
      </div>

      <p className="lhx-path-note">{LEADERBOARD_NOTE}</p>

      <ol className="lhx-fl-stages">
        {stages.map((stage) => {
          const done = stageDone(progress, levelId, stage.number)
          const stars = starsFor(progress, levelId, stage.number)
          const isNext = stage.number === next
          // Every stage of an open level is playable, so none of them may be
          // drawn the way the ladder draws a LOCKED level. A stage that is
          // neither done nor next used to get a pale grey number and nothing
          // else, which read as locked and left learners waiting for a stage
          // that was already theirs to play. `is-o` (open) is a full-ink
          // number, and every row carries a word that says what a tap does.
          return (
            <li key={stage.number}>
              <button
                type="button"
                className={`lhx-fl-stage ${done ? 'is-done' : ''} ${isNext ? 'is-next' : ''}`.trim()}
                aria-label={`Stage ${stage.number}: ${stage.title}. ${done ? `Done, ${stars} of 3 stars. Play it again` : 'Not played yet. Play it'}`}
                onClick={() => onPlay(stage.number)}
              >
                <span className={`lhx-fl-sd ${done ? 'is-d' : isNext ? 'is-n' : 'is-o'}`} aria-hidden="true">
                  {done ? '✓' : stage.number}
                </span>
                <span className="lhx-fl-text">
                  <b>{stage.title}</b>
                  <small>{stage.blurb || `${stage.questions.length} questions`}</small>
                </span>
                <span className="lhx-fl-stage-rt">
                  {done && <Stars earned={stars} />}
                  <span className={`lhx-fl-go ${isNext ? 'is-primary' : ''}`.trim()} aria-hidden="true">
                    {done ? 'Again' : 'Play ▸'}
                  </span>
                </span>
              </button>
            </li>
          )
        })}
      </ol>

      {/* Every stage stays replayable, at every level, for ever. A replay can
          raise a star count and can never add a second reward — `recordStage`
          keeps the best and is idempotent, and `stageRound` is what keeps a
          replay's score off the leaderboard. Both guards live in the core,
          not here. */}
      <button type="button" className="lhx-btn lhx-btn-primary lhx-btn-block lhx-fl-check" onClick={() => onPlay(next)}>
        {doneCount >= stages.length ? 'Play stage 1 again ▸' : `Play stage ${next} ▸`}
      </button>
    </>
  )
}

/* ── the review list ───────────────────────────────────────────────── */

const STATE_WORDS = {
  needs_review: 'Missed — coming back',
  recovering: 'Got it with help — coming back',
  learning: 'Getting there',
  mastered: 'Learnt',
  new: 'Not met yet',
}

function ReviewScreen({ progress, onBack }) {
  const list = reviewList(progress.pool)
  return (
    <>
      <div className="lhx-nt-head">
        <div className="lhx-nt-top">
          <button type="button" className="lhx-nt-x" aria-label="Back to the levels" onClick={onBack}>‹</button>
          <div className="lhx-nt-title">Coming back for you</div>
        </div>
        <div className="lhx-nt-best">These turn up again inside your next stages.</div>
      </div>
      <ul className="lhx-fl-reviewlist">
        {list.map((item) => {
          const entry = skillEntry(progress.pool, item.skill)
          return (
            <li key={item.skill} className="lhx-fl-reviewrow">
              <div className="lhx-fl-reviewrow-t">{skillLabel(item.skill)}</div>
              <div className="lhx-fl-reviewrow-s">
                {STATE_WORDS[masteryState(entry)]}
                {item.code && MISCONCEPTION_CODES[item.code] ? ` · ${MISCONCEPTION_CODES[item.code].toLowerCase()}` : ''}
              </div>
            </li>
          )
        })}
        {!list.length && <li className="lhx-fl-reviewrow"><div className="lhx-fl-reviewrow-t">Nothing waiting. Good.</div></li>}
      </ul>
    </>
  )
}

/** "add-same-denominator" → "Add same denominator". The skill id IS the label. */
function skillLabel(skill) {
  const words = String(skill).replace(/-/g, ' ')
  return words.charAt(0).toUpperCase() + words.slice(1)
}

/* ── one question ──────────────────────────────────────────────────── */

function ChoiceOptions({ question, chosen, locked, correct, onPick }) {
  const pictorial = (question.options || []).some((o) => o.visual)
  return (
    <div className={pictorial ? 'lhx-fl-picopts' : 'lhx-fl-opts'}>
      {(question.options || []).map((option) => {
        const picked = chosen === option.id
        const isAnswer = option.id === question.answer
        // Once the question is settled the right one is shown — but only then,
        // and never in the retry, where `locked` is false and nothing is marked.
        const cls = locked
          ? (picked && !correct ? 'is-no' : isAnswer ? 'is-ok' : '')
          : (picked ? 'is-picked' : '')
        return (
          <button
            key={option.id}
            type="button"
            className={`${pictorial ? 'lhx-fl-po' : 'lhx-fl-opt'} ${cls}`.trim()}
            disabled={locked}
            aria-pressed={picked}
            onClick={() => onPick(option.id)}
          >
            {option.visual && <FractionVisual visual={option.visual} size="sm" />}
            {option.fraction && <Frac n={option.fraction.n} d={option.fraction.d} size="lg" />}
            {option.label && <span className="lhx-fl-optlab">{option.label}</span>}
          </button>
        )
      })}
    </div>
  )
}

function CompareOptions({ question, chosen, locked, correct, onPick }) {
  const [left, right] = question.pair || []
  return (
    <>
      <div className="lhx-fl-compare">
        {left && <Frac n={left.n} d={left.d} size="lg" />}
        <span className="lhx-fl-compare-slot" aria-hidden="true">{chosen || '?'}</span>
        {right && <Frac n={right.n} d={right.d} size="lg" />}
      </div>
      <div className="lhx-fl-opts is-row">
        {COMPARE_SYMBOLS.map((symbol) => {
          const picked = chosen === symbol
          const isAnswer = symbol === question.answer
          const cls = locked
            ? (picked && !correct ? 'is-no' : isAnswer ? 'is-ok' : '')
            : (picked ? 'is-picked' : '')
          return (
            <button
              key={symbol}
              type="button"
              className={`lhx-fl-opt is-sym ${cls}`.trim()}
              disabled={locked}
              aria-label={symbol === '>' ? 'is bigger than' : symbol === '<' ? 'is smaller than' : 'is the same as'}
              onClick={() => onPick(symbol)}
            >
              <span aria-hidden="true">{symbol}</span>
            </button>
          )
        })}
      </div>
    </>
  )
}

function OrderOptions({ question, chosen, locked, onPick, onClear }) {
  const order = chosen || []
  return (
    <>
      <div className="lhx-fl-orderslots" aria-live="polite">
        {order.length
          ? order.map((id, index) => {
            const option = question.options.find((o) => String(o.id) === String(id))
            return (
              <span key={id} className="lhx-fl-orderslot">
                <span className="lhx-fl-ordern" aria-hidden="true">{index + 1}</span>
                {option?.fraction && <Frac n={option.fraction.n} d={option.fraction.d} />}
              </span>
            )
          })
          : <span className="lhx-fl-orderempty">Tap them in order below.</span>}
      </div>
      <div className="lhx-fl-opts is-row">
        {question.options.map((option) => {
          const at = order.indexOf(String(option.id))
          return (
            <button
              key={option.id}
              type="button"
              className={`lhx-fl-opt is-tile ${at >= 0 ? 'is-picked' : ''}`.trim()}
              disabled={locked || at >= 0}
              onClick={() => onPick(option.id)}
            >
              <Frac n={option.fraction.n} d={option.fraction.d} size="lg" />
            </button>
          )
        })}
      </div>
      {!locked && order.length > 0 && (
        <button type="button" className="lhx-fl-clear" onClick={onClear}>Start the order again</button>
      )}
    </>
  )
}

/**
 * What a correct answer reveals. This is the ONE place a written fraction
 * appears in the first stage of level 1 — the child has met the picture and
 * said the name, and now they are shown how it is written.
 */
function Reveal({ reveal }) {
  if (!reveal) return null
  return (
    <div className="lhx-fl-reveal">
      <Frac n={reveal.n} d={reveal.d} size="lg" />
      {reveal.also && (
        <>
          <span className="lhx-fl-eq" aria-label="is the same as">=</span>
          <Frac n={reveal.also.n} d={reveal.also.d} size="lg" />
        </>
      )}
    </div>
  )
}

/* ── the playable stage ────────────────────────────────────────────── */

/**
 * A fresh answer draft for one question, stamped with what it belongs to.
 * A tapped type starts as an empty list, a written one as an empty pad.
 */
function blankDraft(question, stamp) {
  const type = question?.type
  return {
    stamp,
    chosen: type === 'shade' || type === 'select' || type === 'order' ? [] : null,
    entry: emptyEntry(question || {}),
    field: firstField(padShape(question || {})),
  }
}

function StageScreen({ game, levelId, stageNumber, progress, session, onExit, onFinish }) {
  const { composed, resume } = useMemo(
    () => {
      const fresh = composeStage({ game, levelId, stageNumber, pool: progress.pool, salt: game?.id || 'default' })
      const saved = progress.resume
      const same = saved
        && saved.levelId === levelId
        && Number(saved.stageNumber) === Number(stageNumber)
      // A resume plays the list the learner was playing, not a new draw.
      const held = same ? resumeStage({ game, resume: saved, composed: fresh }) : null
      return held && saved.answered.length < held.questions.length
        ? { composed: held, resume: saved }
        : { composed: fresh, resume: null }
    },
    // The stage is composed ONCE per mount, deliberately: recomposing as the
    // pool changes mid-stage would swap the questions under the learner's feet
    // the moment they got one wrong.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [game?.id, levelId, stageNumber],
  )
  const questions = composed.questions
  const stage = composed.stage
  const ordinal = useMemo(
    () => globalStageOrdinal(game, levelId, stageNumber),
    [game, levelId, stageNumber],
  )

  const [state, setState] = useState(() => {
    const base = machine.initialState({ intro: !resume, total: questions.length })
    if (!resume) return base
    // Resuming replays neither the questions nor the rewards: the answered
    // list and the score come back from the snapshot, and the index with them.
    return {
      ...base,
      phase: 'asking',
      index: Math.min(resume.answered.length, questions.length - 1),
      answered: resume.answered.map((a, i) => ({ index: i, correct: a.correct, firstTry: a.firstTry })),
      score: resume.score,
    }
  })
  const question = questions[state.index]
  const steps = useMemo(() => workingSteps(question || {}), [question])

  const poolRef = useRef(progress.pool)

  /**
   * What the learner has entered, STAMPED with what they entered it for.
   *
   * This was three pieces of state cleared by an effect on the question index,
   * and it was wrong twice. An effect runs AFTER the render, so the first frame
   * of a new question still held the previous one's answer — a choice id
   * arriving at a shading picture, which expects a list of regions. And the
   * RETRY does not change the index at all, so the pad came back still holding
   * the wrong answer the learner had just been shown the working for, which is
   * exactly the help the retry exists to remove.
   *
   * Stamping and deriving fixes both by construction: a draft belongs to one
   * question and one attempt, and anything else reads as blank on the render
   * it happens, not one frame later.
   */
  const stamp = `${state.index}:${state.phase === 'retrying' ? 'retry' : 'first'}`
  const [draft, setDraft] = useState(() => blankDraft(question, stamp))
  const topRef = useRoundTop(state.index)
  const live = draft.stamp === stamp ? draft : blankDraft(question, stamp)
  const { chosen, entry, field } = live
  const setChosen = (next) => setDraft({
    ...live,
    chosen: typeof next === 'function' ? next(live.chosen) : next,
    stamp,
  })

  const persist = useCallback((nextState, pool) => {
    onFinish.snapshot({
      levelId,
      stageNumber,
      index: nextState.index,
      answered: nextState.answered.map((a) => ({ id: questions[a.index]?.id, correct: a.correct, firstTry: a.firstTry })),
      score: nextState.score,
      session,
      questionIds: questions.map((q) => q.id),
      pool,
    })
  }, [levelId, stageNumber, questions, session, onFinish])

  /**
   * Submit one response.
   *
   * `given` is passed by the tap-to-answer types (a choice IS its own submit —
   * one tap, not tap-then-confirm), because `chosen` state set in the same
   * event has not applied yet. The written and tapped-region types pass
   * nothing and are read from state, since their Check button is a second act.
   */
  const check = (given) => {
    if (!machine.canSubmit(state) || !question) return
    const response = given !== undefined
      ? given
      : (question.type === 'write' ? entry : chosen)
    const result = machine.submit(state, question, response, {
      pointsFor: ({ firstTry }) => (firstTry ? answerGain(1) : Math.round(answerGain(1) / 2)),
    })
    setState(result.state)
    if (!result.outcome) return

    // The skill pool moves HERE, on the outcome, once. A miss is recorded on
    // the wrong answer rather than when the question finally resolves, so a
    // reload in between cannot lose it.
    let pool = poolRef.current
    if (result.outcome.correct && result.outcome.firstTry) {
      pool = recordCorrect(pool, question.skill, { session, stage: ordinal, at: Date.now() })
      playCorrect()
    } else if (result.outcome.recovery) {
      pool = recordRecovery(pool, question.skill, { stage: ordinal, at: Date.now() })
      playCorrect()
    } else {
      pool = recordMiss(pool, question.skill, { stage: ordinal, code: result.outcome.misconception, at: Date.now() })
      playWrong()
    }
    poolRef.current = pool
    persist(result.state, pool)
  }

  const advance = () => {
    const nextState = machine.next(state)
    setState(nextState)
    if (nextState.phase === 'complete') {
      const summary = machine.tally(nextState)
      onFinish.complete({
        levelId,
        stageNumber,
        stars: starsForStage(summary.firstTry, summary.total),
        summary,
        bestStreak: machine.bestRun(nextState),
        score: nextState.score,
        pool: poolRef.current,
        reviewIds: composed.review,
      })
    } else {
      persist(nextState, poolRef.current)
    }
  }

  if (!question && state.phase !== 'complete') {
    return <div className="lhx-fl-empty">This stage has no questions yet.</div>
  }

  // Which game and which stage, under the top bar.
  const levelOrder = levelById(levelId)?.order
  const stageTags = [
    game?.title || 'Fraction Ladder',
    levelOrder ? `Level ${levelOrder} · Stage ${stageNumber}` : `Stage ${stageNumber}`,
  ]

  if (state.phase === 'intro') {
    return (
      <>
        <div className="lhx-nt-head">
          <div className="lhx-nt-top">
            <button type="button" className="lhx-nt-x" aria-label="Leave the stage" onClick={onExit}>✕</button>
            <div className="lhx-nt-title">{stage?.title || `Stage ${stageNumber}`}</div>
          </div>
        </div>
        <div className="lhx-fl-intro">
          <div className="lhx-fl-intro-n" aria-hidden="true">{stageNumber}</div>
          <h2>{stage?.title}</h2>
          <p>{stage?.blurb}</p>
          {composed.review.length > 0 && (
            <p className="lhx-fl-intro-rev">
              📌 {composed.review.length} {composed.review.length === 1 ? 'question' : 'questions'} you missed before
              {' '}will come up in here again.
            </p>
          )}
          <p className="lhx-fl-intro-count">{questions.length} questions · no timer</p>
        </div>
        <button type="button" className="lhx-btn lhx-btn-primary lhx-btn-block lhx-fl-check" onClick={() => setState(machine.begin(state))}>Start ▸</button>
      </>
    )
  }

  if (machine.showsWorking(state)) {
    return (
      <>
        <div className="lhx-nt-head">
          <GameTopBar
            onExit={onExit}
            done={state.answered.length}
            total={questions.length}
            score={state.score}
            label={`Question ${state.index + 1} of ${questions.length}`}
            tags={stageTags}
          />
        </div>
        <FractionWorking
          question={question}
          steps={steps}
          revealed={state.revealed}
          onReveal={() => setState(machine.revealStep(state, steps.length))}
          onRetry={() => setState(machine.startRetry(state))}
        />
      </>
    )
  }

  const retrying = state.phase === 'retrying'
  const settled = machine.isSettled(state)
  const verdict = state.verdict
  const isWrite = question.type === 'write'
  const answerState = settled ? (verdict?.correct ? 'ok' : 'no') : null
  const tappable = question.type === 'shade' || question.type === 'select'
  // A naming round is the one shape that reads picture-first.
  const promptFirst = !(question.type === 'choice' && question.visual)

  /**
   * The picture, wherever it sits. `chosen` is passed for a tappable question
   * even once it is settled, so the learner's own shading stays on the screen
   * while they are being told about it; `interactive` decides only whether the
   * regions are still buttons.
   *
   * CALLED, never rendered as `<Picture />`: a component declared in here is a
   * new type on every render, so React would throw the drawing away on each
   * tap and a learner on a keyboard would lose their place in it.
   */
  function renderPicture() {
    return (
      <>
        {question.visual && (
          <FractionVisual
            visual={question.visual}
            interactive={tappable && !settled}
            chosen={tappable ? (chosen || []) : null}
            onToggle={(index) => {
              if (settled) return
              setChosen((current) => {
                const list = current || []
                return list.includes(index) ? list.filter((i) => i !== index) : [...list, index]
              })
            }}
            caption={question.caption}
          />
        )}
        {question.fraction && (
          <div className="lhx-fl-shown"><Frac n={question.fraction.n} d={question.fraction.d} size="lg" /></div>
        )}
        {question.compare && (
          <div className="lhx-fl-sidebyside">
            {question.compare.map((side, index) => (
              <div key={index} className="lhx-fl-side">
                <FractionVisual visual={side.visual} size="sm" />
                {side.fraction && <Frac n={side.fraction.n} d={side.fraction.d} />}
              </div>
            ))}
          </div>
        )}
      </>
    )
  }

  return (
    <>
      <div ref={topRef} className="lhx-nt-head">
        <GameTopBar
          onExit={onExit}
          done={state.answered.length}
          total={questions.length}
          score={state.score}
          label={`Question ${state.index + 1} of ${questions.length}`}
          tags={stageTags}
        />
        <div className="lhx-nt-goal">
          <div className="lhx-nt-goal-lab">{(stage?.title || levelById(levelId)?.name || '').toUpperCase()}</div>
        </div>
        {composed.review.includes(question.id) && <div className="lhx-nt-best">One you missed before</div>}
      </div>

      <GameTools
        gameId={game?.id}
        questionKey={question.id}
        questionText={question.prompt}
        questionNumber={state.index + 1}
        context={stageTags.join(' · ')}
      />

      {retrying && (
        <div className="lhx-fl-retry" role="status">
          Your turn — no help this time.
        </div>
      )}

      {/* From 900px the question and the answer sit side by side rather than a
          scroll apart, so the picture stays on screen while the pad is used.
          Below that the grid collapses and this is one ordinary column. */}
      <div className="lhx-fl-play">
      <div className="lhx-fl-card">
        {question.kicker && !retrying && <div className="lhx-fl-kick">{question.kicker}</div>}

        {/* WHERE THE QUESTION SITS DEPENDS ON WHAT IT ASKS.
            "See it, then name it" is the whole order of level 1 (§4), so a
            naming round shows the picture, says what it is, and only then asks
            — the child meets the thing before the question about it. A round
            that asks the learner to DO something is an instruction, and an
            instruction printed under the thing it is about is read second. */}
        {!promptFirst && renderPicture()}
        <div className="lhx-fl-q">
          <span className="lhx-qbadge" aria-hidden="true">Q{state.index + 1}</span>
          <MathLine text={question.prompt} />
        </div>
        {promptFirst && renderPicture()}
        {!question.visual && question.caption && <p className="lhx-fl-cap">{question.caption}</p>}
      </div>

      {question.type === 'choice' && (
        <ChoiceOptions
          question={question}
          chosen={chosen}
          locked={settled}
          correct={!!verdict?.correct}
          onPick={(id) => { setChosen(id); check(id) }}
        />
      )}
      {question.type === 'compare' && (
        <CompareOptions
          question={question}
          chosen={chosen}
          locked={settled}
          correct={!!verdict?.correct}
          onPick={(symbol) => { setChosen(symbol); check(symbol) }}
        />
      )}
      {question.type === 'order' && (
        <>
          <OrderOptions
            question={question}
            chosen={chosen}
            locked={settled}
            onPick={(id) => setChosen((current) => [...(current || []), String(id)])}
            onClear={() => setChosen([])}
          />
          {!settled && (
            <button
              type="button"
              className="lhx-btn lhx-btn-primary lhx-btn-block lhx-fl-check"
              disabled={(chosen || []).length < question.options.length}
              onClick={() => check()}
            >
              Check my answer
            </button>
          )}
        </>
      )}
      {(question.type === 'shade' || question.type === 'select') && !settled && (
        <button
          type="button"
          className="lhx-btn lhx-btn-primary lhx-btn-block lhx-fl-check"
          disabled={!(chosen || []).length}
          onClick={() => check()}
        >
          Check my answer
        </button>
      )}
      {isWrite && (
        <FractionAnswerPad
          question={question}
          entry={entry}
          field={field}
          onChange={({ entry: nextEntry, field: nextField }) => setDraft({ ...live, entry: nextEntry, field: nextField, stamp })}
          onFocusField={(next) => setDraft({ ...live, field: next, stamp })}
          onCheck={() => check()}
          disabled={settled}
          state={answerState}
        />
      )}

      </div>

      {/* The buttons sit under Z's bubble, so the two come into view together. */}
      <KeepInView when={settled ? `${state.index}-${state.phase}` : ''}>
      <div className="lhx-fl-feedback" aria-live="polite">
        {verdict && (
          <ZSays tone={verdict.correct ? 'ok' : 'no'} still>
            <div className={`lhx-fl-fb ${verdict.correct ? 'is-ok' : 'is-no'}`}>
              <div className="lhx-fl-fb-title">
                <span aria-hidden="true">{verdict.correct ? '✓' : '✗'}</span>
                <span>{verdict.headline}</span>
              </div>
              {verdict.body && <div><MathLine text={verdict.body} /></div>}
              {verdict.correct && !retrying && <Reveal reveal={question.reveal} />}
              {verdict.correct && state.phase === 'recovered' && (
                <div className="lhx-fl-fb-note">
                  This one goes on your practice list — it will come back later with no help.
                </div>
              )}
            </div>
          </ZSays>
        )}
      </div>

      {settled && (
        <div className="lhx-fl-actions">
          {state.phase === 'wrong' && hasWorking(question) && (
            <button
              type="button"
              className="lhx-btn lhx-btn-primary lhx-btn-block lhx-fl-check"
              onClick={() => setState(machine.openWorking(state, question))}
            >
              📝 Show me the working
            </button>
          )}
          {state.phase === 'wrong' && (
            <button
              type="button"
              className="lhx-btn lhx-btn-second lhx-btn-block lhx-fl-ghost"
              onClick={() => { const next = machine.skip(state); setState(next); }}
            >
              {hasWorking(question) ? 'Skip — I see it' : 'I see it'}
            </button>
          )}
          {state.phase !== 'wrong' && (
            <button type="button" className="lhx-btn lhx-btn-primary lhx-btn-block lhx-fl-check" onClick={advance}>
              {state.index + 1 >= questions.length ? 'Finish the stage ▸' : 'Next question ▸'}
            </button>
          )}
        </div>
      )}
      </KeepInView>
    </>
  )

}

/* ── stage complete ────────────────────────────────────────────────── */

function StageDoneScreen({ outcome, saved, saveNote, study, onContinue, onReplay }) {
  const { summary, stars } = outcome
  const nothingRight = summary.correct === 0
  return (
    <WinScreen
      saved={saved}
      stars={stars}
      title={stars >= 3 ? 'Stage cleared!' : stars ? 'Stage done' : 'Have another go'}
      sub={`${summary.firstTry} of ${summary.total} right first time${summary.recovered ? ` · ${summary.recovered} got there after the working` : ''}`}
      score={outcome.score}
      // A replay is not saved, so its points line must not promise points.
      xp={outcome.xp}
      saveNote={saveNote}
      percent={(summary.firstTry / summary.total) * 100}
      continueLabel="Back to the stages"
      onContinue={onContinue}
      nothingRight={nothingRight}
      playAgainLabel="Practise this stage again"
      onPlayAgain={onReplay}
      study={study}
    />
  )
}

/* ── the engine ────────────────────────────────────────────────────── */

export default function FractionLadderGame({ game }) {
  const goUp = useGoUp('/games')
  const { currentUser } = useAuth()
  const uid = currentUser?.uid || null
  const [screen, setScreen] = useState('ladder')
  // The phone's Back goes up one step, as each screen's own way out does.
  useBackHandler(screen !== 'ladder', () => setScreen(screen === 'stage' || screen === 'done' ? 'level' : 'ladder'))
  const [levelId, setLevelId] = useState(null)
  const [stageNumber, setStageNumber] = useState(1)
  const [outcome, setOutcome] = useState(null)
  const [progress, setProgress] = useState(() => loadProgress(game?.id, uid, PEEK))
  // Auth can settle after the game mounts, and a learner can sign in or out
  // on a shared device: the ladder on screen is always the signed-in learner's.
  useEffect(() => { setProgress(loadProgress(game?.id, uid)) }, [game?.id, uid])
  const { saveResult, newBadges, streakResult, finish, finishPractice, reset } = useGameFinish()

  // One session id per mount. It is what makes "three corrects in three
  // separate sessions" mean anything — a second right answer for the same
  // skill in this sitting carries the same id and is refused by recordCorrect.
  const sessionRef = useRef(`s${Date.now().toString(36)}`)
  const stageStartedAt = useRef(Date.now())

  useEffect(() => {
    primeSounds()
    reportGameStart(game)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const save = useCallback((next) => {
    setProgress(next)
    writeJson(learnerProgressKey(progressKey(game?.id), uid), next)
  }, [game?.id, uid])

  // A stage abandoned mid-way is resumable. Offered on the ladder rather than
  // forced, because a learner who left is allowed to have meant it.
  const pending = useMemo(() => resumable(progress, game), [progress, game])

  const stageHandlers = useMemo(() => ({
    snapshot: ({ pool, ...rest }) => {
      save({ ...progress, pool, resume: snapshotStage(rest) })
    },
    complete: ({ levelId: lid, stageNumber: sn, stars, summary, bestStreak, score, pool }) => {
      // Read BEFORE the stage is recorded — afterwards every stage is "done".
      const round = stageRound(progress, lid, sn, score)
      // The snapshot is cleared in the SAME write that records the stage: a
      // snapshot outliving its stage is how a finished stage reopens itself.
      const recorded = clearResume(recordStage({ ...progress, pool }, lid, sn, stars))
      save(recorded)
      setOutcome({ levelId: lid, stageNumber: sn, stars, summary, score, isReplay: round.isReplay, xp: round.xp })
      if (summary.correct > 0) playWin()
      setScreen('done')
      // A replay saves nothing — saving the round is what puts its points on
      // the weekly leaderboard, and a replay is for stars only — but still
      // counts for the daily challenge.
      if (!round.counts) {
        finishPractice(game)
        return
      }
      // The shared end-of-round plumbing: score save, badges, daily streak.
      // The stage is marked as paid only once its score is saved, for the
      // learner who saved it — read back from storage, because the save
      // resolves after the stage ended, possibly after the learner left.
      finish(roundResult({
        game,
        score,
        solved: summary.correct,
        misses: summary.total - summary.correct,
        peakCombo: bestStreak,
        timeSpent: Math.round((Date.now() - stageStartedAt.current) / 1000),
      }), {
        onSaved: () => {
          if (!uid) return
          const key = learnerProgressKey(progressKey(game?.id), uid)
          writeJson(key, claimStage(readProgress(readJson(key, null)), lid, sn))
          setProgress((p) => claimStage(p, lid, sn))
        },
      })
    },
  }), [progress, save, game, finish, finishPractice, uid])

  const openStage = (lid, sn) => {
    // One stage is one round. `finish` latches after its first call so a
    // double tap cannot write two scores, and only `reset` releases it; with
    // no reset here the SECOND stage finished in one sitting was never saved,
    // and its win screen repeated the first stage's save note. It also clears
    // that note and the badge pop before a practice replay, which saves
    // nothing of its own to replace them.
    reset()
    setLevelId(lid)
    setStageNumber(sn)
    stageStartedAt.current = Date.now()
    setScreen('stage')
  }

  return (
    <GameMapFrame menu={screen === 'ladder' || screen === 'level'}>
      <div className="lhx-page">
        {screen === 'ladder' && (
          <>
            {pending && (
              <button
                type="button"
                className="lhx-fl-resume"
                onClick={() => openStage(pending.levelId, pending.stageNumber)}
              >
                ▸ Carry on where you stopped — {levelById(pending.levelId)?.name}, stage {pending.stageNumber}
              </button>
            )}
            <LadderScreen
              game={game}
              progress={progress}
              onExit={goUp}
              onReview={() => setScreen('review')}
              onPick={(id) => { setLevelId(id); setScreen('level') }}
            />
          </>
        )}
        {screen === 'level' && (
          <LevelScreen
            game={game}
            levelId={levelId}
            progress={progress}
            onBack={() => setScreen('ladder')}
            onPlay={(sn) => openStage(levelId, sn)}
          />
        )}
        {screen === 'review' && (
          <ReviewScreen progress={progress} onBack={() => setScreen('ladder')} />
        )}
        {screen === 'stage' && (
          <StageScreen
            key={`${levelId}:${stageNumber}:${screen}`}
            game={game}
            levelId={levelId}
            stageNumber={stageNumber}
            progress={progress}
            session={sessionRef.current}
            onExit={() => setScreen('level')}
            onFinish={stageHandlers}
          />
        )}
        {screen === 'done' && outcome && (
          <StageDoneScreen
            outcome={outcome}
            saved={!outcome.isReplay && !!saveResult?.ok}
            saveNote={outcome.isReplay ? practiceNote(streakResult) : buildSaveNote({ signedIn: !!currentUser, saveResult, streakResult })}
            study={gameStudyLink(game)}
            onContinue={() => setScreen('level')}
            onReplay={() => openStage(outcome.levelId, outcome.stageNumber)}
          />
        )}
        {screen === 'done' && outcome && levelPassed(progress, game, outcome.levelId) && (
          <div className="lhx-sr-only" role="status">Level passed. The next level is open.</div>
        )}
      </div>
      <BadgePop badges={newBadges} />
    </GameMapFrame>
  )
}

export { Frac }
