/**
 * StoryTrailGame — the reading game for `type: 'story_trail'` games, built
 * from the comprehension part of the Grade 7 English papers.
 *
 * Four screens:
 *   map  — the trail, drawn by the shared stage map (SpellingStageMap):
 *          chapters by text length, one node per exam text, stars on the
 *          cleared ones, and the Second look stop while any miss is saved.
 *   read — one short study tip, then the whole text. No clock, and no
 *          questions until the learner says they have read it.
 *   play — the five questions, one at a time, A to D as on the paper. On a
 *          phone the text opens above the question with "Read the text
 *          again"; on a wide screen it stays beside the questions. A right
 *          answer turns green; a wrong one turns red, shows the right answer
 *          in green and is saved for Second look. The learner moves on with
 *          a button either way: there is nothing to hurry.
 *   win  — stars, the score, and the questions saved for Second look.
 *
 * The first play of a stage goes through the shared end-of-round plumbing
 * (useGameFinish → saveScore, badges, daily streak), so its points reach the
 * weekly games leaderboard. Playing a cleared stage again, and the Second
 * look round, are practice: stars only, nothing saved, and the screens say
 * so before and after. Progress lives in localStorage per game id, as the
 * Number Path does.
 *
 * Content is the bundled pack (src/data/storyTrailPack.js), not the game
 * document: the texts are long and shared by every Grade 7 learner, the way
 * Word Power reads its bundled word list.
 */
import { Fragment, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import '../../../shared/styles/learnerTheme.css'
import '../gamesProto.css'
import './spelling.css'
import './storyTrail.css'
import { useAuth } from '../../../contexts/AuthContext'
import { useGameFinish } from '../hooks/useGameFinish'
import { reportGameStart } from '../services/gamesService'
import { playCorrect, playWrong, playWin, primeSounds } from '../lib/gameSounds'
import { readJson, writeJson } from '../../../shared/utils/safeStorage'
import { BadgePop, GameTopBar, WinScreen, buildSaveNote } from './protoGameChrome'
import SpellingStageMap from './SpellingStageMap'
import LearnerBackButton from '../../../shared/components/LearnerBackButton'
import { STORY_TRAIL_CHAPTERS, STORY_TRAIL_STAGES } from '../../../data/storyTrailPack'
import {
  applySecondLook,
  applyStageRound,
  buildTrailMap,
  normalizeProgress,
  numberedStages,
  optionLetter,
  pickGain,
  plainText,
  roundResult,
  secondLookItems,
  starsForStage,
  textRuns,
  wordCount,
} from '../lib/storyTrailCore'

const progressKey = (gameId) => `zx:story-trail:${gameId || 'default'}`

// Said on the map, where a replay starts, and again on a practice win screen.
const LEADERBOARD_NOTE = 'Your first play of each stage counts for the leaderboard. Play a stage again, or take a Second look, to win more stars.'
const PRACTICE_NOTE = 'Practice round: this one is for stars. Leaderboard points come from your first play of a stage.'

/** A line of pack text, with the paper's underlines and bold kept. */
function Marked({ text }) {
  return textRuns(text).map((run, i) => {
    let node = run.text
    if (run.underline) node = <u>{node}</u>
    if (run.bold) node = <strong>{node}</strong>
    return <Fragment key={i}>{node}</Fragment>
  })
}

function Passage({ stage, id }) {
  return (
    <article className="lhx-st-text" id={id} aria-label={`The text: ${stage.source}`}>
      <p className="lhx-st-text-src">{stage.source} · {wordCount(stage)} words</p>
      {stage.paragraphs.map((p, i) => (
        <p key={i} className="lhx-st-para"><Marked text={p} /></p>
      ))}
    </article>
  )
}

/* ── Read screen ───────────────────────────────────────────────── */

function ReadScreen({ stage, replay, onBack, onStart }) {
  return (
    <div className="lhx-st-read">
      <div className="lhx-back-row">
        <LearnerBackButton label="Back to the trail" onClick={onBack} />
        <div>
          <div className="lhx-back-title">📚 Stage {stage.number}</div>
          <div className="lhx-back-sub">Read it first, then answer 5 questions</div>
        </div>
      </div>
      <aside className="lhx-st-tip" aria-label="Study tip">
        <span className="lhx-st-tip-lab">Tip before you read</span>
        <p className="lhx-st-tip-text">{stage.tip}</p>
      </aside>
      <Passage stage={stage} />
      {replay && <p className="lhx-path-note">{PRACTICE_NOTE}</p>}
      <button type="button" className="lhx-btn lhx-btn-primary lhx-btn-block lhx-st-go" onClick={onStart}>
        I have read it. Start the questions ▸
      </button>
    </div>
  )
}

/* ── Question screen (a stage, or the Second look round) ───────── */

/**
 * `items` is [{ key?, stage, index }] — the five questions of one stage, or
 * the saved misses for Second look, each carrying the text it belongs to.
 */
function PlayScreen({ items, title, onExit, onEnd }) {
  const [at, setAt] = useState(0)
  const [picked, setPicked] = useState(null) // { option, right }
  const [score, setScore] = useState(0)
  const [showText, setShowText] = useState(false)
  const round = useRef({ combo: 1, peakCombo: 1, right: 0, misses: 0, answers: [] })
  const startedAtRef = useRef(Date.now())

  // `endedRef` is claimed synchronously so the last question can only end
  // the round once, however many taps land in one React batch.
  const endedRef = useRef(false)

  const item = items[at]
  const question = item?.stage.questions[item.index]
  const isLast = at >= items.length - 1
  const textId = 'lhx-st-text-now'

  const pick = (option) => {
    if (endedRef.current || picked || !question) return
    const right = option === question.answer
    const comboNow = round.current.combo
    if (right) {
      const gained = pickGain(comboNow)
      round.current.right += 1
      round.current.peakCombo = Math.max(round.current.peakCombo, comboNow)
      round.current.combo = comboNow + 1
      setScore((s) => s + gained)
      playCorrect()
    } else {
      round.current.misses += 1
      round.current.combo = 1
      playWrong()
    }
    round.current.answers.push({ key: item.key, index: item.index, rightFirstTime: right })
    setPicked({ option, right, gained: right ? pickGain(comboNow) : 0 })
  }

  const moveOn = () => {
    if (endedRef.current || !picked) return
    if (isLast) {
      endedRef.current = true
      onEnd({
        score,
        rightFirstTime: round.current.right,
        misses: round.current.misses,
        peakCombo: round.current.peakCombo,
        answers: round.current.answers,
        timeSpent: Math.round((Date.now() - startedAtRef.current) / 1000),
      })
      return
    }
    setAt((n) => n + 1)
    setPicked(null)
    // A Second look question can belong to a different text: start it closed.
    setShowText(false)
  }

  if (!question) return null

  const optionState = (i) => {
    if (!picked) return ''
    if (i === question.answer) return 'is-ok'
    return i === picked.option ? 'is-no' : ''
  }

  return (
    <div className="lhx-st-play">
      <div className="lhx-nt-head">
        <GameTopBar onExit={onExit} done={at + (picked ? 1 : 0)} total={items.length} score={score} />
        <div className="lhx-nt-goal">
          <div className="lhx-nt-goal-lab">{title}</div>
        </div>
        <div className="lhx-nt-best">
          Question {at + 1} of {items.length} · combo ×{round.current.combo}
        </div>
      </div>

      <div className="lhx-st-cols">
        <div className={`lhx-st-aside ${showText ? 'is-open' : ''}`}>
          <button
            type="button"
            className="lhx-st-again"
            aria-expanded={showText}
            aria-controls={textId}
            onClick={() => setShowText((v) => !v)}
          >
            {showText ? 'Hide the text ▴' : '📖 Read the text again ▾'}
          </button>
          <Passage stage={item.stage} id={textId} />
        </div>

        <div className="lhx-st-q">
          <h2 className="lhx-st-q-text">
            <span className="lhx-st-q-n">Question {question.n ?? at + 1}</span>
            <Marked text={question.question} />
          </h2>
          {item.key && <p className="lhx-st-q-src">From {item.stage.source}</p>}
          <div className="lhx-pn-opts">
            {question.options.map((text, i) => {
              const state = optionState(i)
              const tag = !picked || picked.right ? '' : state === 'is-ok' ? 'Right answer' : state === 'is-no' ? 'Your answer' : ''
              return (
                <button
                  key={i}
                  type="button"
                  className={`lhx-pn-opt lhx-wp-opt ${state}`}
                  aria-label={`${optionLetter(i)}. ${plainText(text)}`}
                  onClick={() => pick(i)}
                >
                  <span className="lhx-opt-letter" aria-hidden="true">{optionLetter(i)}</span>
                  <span className="lhx-opt-text">
                    <Marked text={text} />
                    {tag && <span className="lhx-pn-tag">{tag}</span>}
                  </span>
                </button>
              )
            })}
          </div>

          {picked && (
            <div className={`lhx-wp-feedback ${picked.right ? 'is-ok' : 'is-no'}`} role="status">
              <div className="lhx-wp-verdict">{picked.right ? `Right! +${picked.gained}` : 'Not quite.'}</div>
              {!picked.right && (
                <p className="lhx-wp-meaning">
                  The right answer is {optionLetter(question.answer)}. {plainText(question.options[question.answer])}
                </p>
              )}
              {!picked.right && !item.key && (
                <p className="lhx-st-saved">This question is saved for your Second look.</p>
              )}
              <button type="button" className="lhx-wp-next" onClick={moveOn}>
                {isLast ? 'See my stars' : 'Next question'}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

/* ── The engine ────────────────────────────────────────────────── */

export default function StoryTrailGame({ game }) {
  const navigate = useNavigate()
  const { currentUser } = useAuth()
  const stages = useMemo(() => numberedStages(STORY_TRAIL_STAGES, STORY_TRAIL_CHAPTERS), [])
  const [progress, setProgress] = useState(() => normalizeProgress(readJson(progressKey(game?.id)), stages.length))
  const [screen, setScreen] = useState('map')
  const [stage, setStage] = useState(null)
  // 'stage' (first play), 'replay' (a cleared stage) or 'review' (Second look).
  const [mode, setMode] = useState('stage')
  const [reviewItems, setReviewItems] = useState([])
  const [outcome, setOutcome] = useState(null)
  const { saveResult, newBadges, streakResult, finish, reset } = useGameFinish()

  const map = useMemo(() => buildTrailMap(progress, stages, STORY_TRAIL_CHAPTERS), [progress, stages])
  const keep = (next) => {
    setProgress(next)
    writeJson(progressKey(game?.id), next)
  }

  const openStage = (number) => {
    const s = stages.find((x) => x.number === number)
    if (!s) return
    primeSounds()
    setStage(s)
    setMode(number <= progress.completed ? 'replay' : 'stage')
    setScreen('read')
  }

  const startQuestions = () => {
    reset()
    // A practice round has no completion to match, so it reports no start.
    if (mode === 'stage') reportGameStart(game)
    setScreen('play')
  }

  const openSecondLook = () => {
    const items = secondLookItems(progress, stages)
    if (!items.length) return
    primeSounds()
    reset()
    setReviewItems(items)
    setMode('review')
    setScreen('play')
  }

  const endRound = (result) => {
    playWin()
    if (mode === 'review') {
      keep(applySecondLook(progress, result.answers, stages.length))
      setOutcome({ ...result, stars: starsForStage(result.rightFirstTime, result.answers.length), title: 'Second look done!' })
      setScreen('win')
      return
    }
    const firstPlay = mode === 'stage'
    keep(applyStageRound(progress, { stage: stage.number, stageId: stage.id, score: result.score, answers: result.answers }, stages.length))
    setOutcome({ ...result, stars: starsForStage(result.rightFirstTime, result.answers.length), title: `Stage ${stage.number} done!` })
    setScreen('win')
    // Saving the round is what puts its points on the weekly leaderboard, so
    // only the first play of a stage is saved.
    if (firstPlay) finish(roundResult({ game, ...result }))
  }

  const practice = mode !== 'stage'
  const missedNow = outcome ? outcome.answers.filter((a) => !a.rightFirstTime).length : 0

  const winSub = () => {
    if (!outcome) return ''
    const n = outcome.answers.length
    const got = `You got ${outcome.rightFirstTime} of ${n} right first time.`
    if (mode === 'review') {
      const left = secondLookItems(progress, stages).length
      return left ? `${got} ${left} still to try again at your Second look stop.` : `${got} Your Second look list is clear!`
    }
    const saved = missedNow ? ` ${missedNow === 1 ? 'One question is' : `${missedNow} questions are`} saved for your Second look.` : ''
    if (mode === 'replay') return `${got}${saved}`
    return stage.number < stages.length ? `${got} Stage ${stage.number + 1} is open.${saved}` : `${got} You finished the whole trail! 🎉${saved}`
  }

  return (
    <div className="lhx lhx-bare">
      <div className={`lhx-page ${screen === 'play' ? 'lhx-st-wide' : ''}`}>
        {screen === 'map' && (
          <>
            <SpellingStageMap
              map={map}
              grade={game?.grade || 7}
              title={game?.title || 'Story Trail'}
              onPickStage={openStage}
              onPickTricky={openSecondLook}
              onExit={() => navigate('/games')}
            />
            <p className="lhx-path-note lhx-st-map-note">{LEADERBOARD_NOTE}</p>
          </>
        )}
        {screen === 'read' && stage && (
          <ReadScreen
            stage={stage}
            replay={mode === 'replay'}
            onBack={() => setScreen('map')}
            onStart={startQuestions}
          />
        )}
        {screen === 'play' && (
          <PlayScreen
            key={mode === 'review' ? 'review' : stage?.id}
            items={mode === 'review' ? reviewItems : stage.questions.map((_, index) => ({ stage, index }))}
            title={mode === 'review' ? 'SECOND LOOK' : `STAGE ${stage.number} · ${stage.source.toUpperCase()}`}
            onExit={() => setScreen('map')}
            onEnd={endRound}
          />
        )}
        {screen === 'win' && outcome && (
          <WinScreen
            stars={outcome.stars}
            title={outcome.title}
            sub={winSub()}
            score={outcome.score}
            xp={practice ? 0 : outcome.score}
            saveNote={practice ? PRACTICE_NOTE : buildSaveNote({ signedIn: !!currentUser, saveResult, streakResult })}
            onContinue={() => setScreen('map')}
          />
        )}
      </div>
      <BadgePop badges={newBadges} />
    </div>
  )
}
