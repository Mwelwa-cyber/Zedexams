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
 *          a button either way: there is nothing to hurry. On a first play,
 *          ✕ after an answer asks first, then ends the stage with what was
 *          answered (saved like a finish), so the stage cannot be opened
 *          again as a first play with the right answers already seen.
 *   win  — stars, the score, and the questions saved for Second look.
 *
 * The first play of a stage goes through the shared end-of-round plumbing
 * (useGameFinish → saveScore, badges, daily streak), so its points reach the
 * weekly games leaderboard. Playing a cleared stage again, and the Second
 * look round, are practice: stars only, nothing saved, and the screens say
 * so before and after. Progress lives in localStorage per game id and per
 * LEARNER (learnerProgressStore.js), as the Number Path's does: it decides
 * which plays count, so two learners on one phone cannot share it.
 *
 * Content is the bundled pack (src/data/storyTrailPack.js), not the game
 * document: the texts are long and shared by every Grade 7 learner, the way
 * Word Power reads its bundled word list.
 */
import { Fragment, useEffect, useMemo, useRef, useState } from 'react'
import '../../../shared/styles/learnerTheme.css'
import '../gamesProto.css'
import './spelling.css'
import './storyTrail.css'
import { useAuth } from '../../../contexts/AuthContext'
import { useGoUp } from '../../../shared/hooks/useGoBack.js'
import { gameStudyLink } from '../lib/gameStudyLinks'
import { useGameFinish } from '../hooks/useGameFinish'
import { reportGameStart } from '../services/gamesService'
import { playCorrect, playWrong, playWin, primeSounds } from '../lib/gameSounds'
import { readJson, writeJson } from '../../../shared/utils/safeStorage'
import { BadgePop, GameTopBar, WinScreen, buildSaveNote, ZSays, QLine } from './protoGameChrome'
import GameTools from './GameTools'
import useBackHandler from '../../../shared/hooks/useBackHandler'
import SpellingStageMap from './SpellingStageMap'
import GameMapFrame from './GameMapFrame'
import LearnerBackButton from '../../../shared/components/LearnerBackButton'
import { STORY_TRAIL_CHAPTERS, STORY_TRAIL_STAGES } from '../../../data/storyTrailPack'
import {
  applySecondLook,
  applyStageRound,
  buildTrailMap,
  highlightedRuns,
  leavingEndsFirstPlay,
  normalizeProgress,
  numberedStages,
  optionLetter,
  pickGain,
  plainText,
  proofLines,
  roundResult,
  secondLookItems,
  starsForStage,
  textRuns,
  wordCount,
} from '../lib/storyTrailCore'
import { learnerProgressKey, readLearnerProgress } from '../lib/learnerProgressStore'
import { stopName } from '../lib/storyTrailStopNames'
import { useGameTextSizeOnPage } from '../lib/gameTextSize'

// What the stage map says around the trail (the games mockup's header line,
// "Next up" chips and "How to play" card).
const MAP_EXTRAS = Object.freeze({
  subject: 'English',
  description: 'Read a story or a text, then answer 5 questions about it.',
  nextMeta: Object.freeze(['1 text', '5 questions']),
  howTo: Object.freeze([
    'Read the text. Take your time.',
    'Answer 5 questions. You can read the text again at any time.',
    'Each right answer counts for stars and points.',
  ]),
})

const progressKey = (gameId) => `zx:story-trail:${gameId || 'default'}`
const STORE = { read: (key) => readJson(key, null), write: writeJson }
// Render-time reads never write; the effect that follows does any moving.
const PEEK = { read: STORE.read }

function loadProgress(gameId, uid, stageCount, store = STORE) {
  return normalizeProgress(readLearnerProgress(store, progressKey(gameId), uid), stageCount)
}

// Said on the map, where a replay starts, and again on a practice win screen.
const LEADERBOARD_NOTE = 'Your first play of each stage counts for the leaderboard. Play a stage again, or take a Second look, to win more stars.'
const PRACTICE_NOTE = 'Practice round: this one is for stars. Leaderboard points come from your first play of a stage.'
// Asked when ✕ is tapped on a first play after an answer has been shown.
const LEAVE_NOTE = 'You keep the points you have so far, and this stage\'s points end here. Playing it again later is for stars only.'

/**
 * A line of pack text, with the paper's underlines and bold kept. `proofs`
 * are the words that show a question's right answer: once the question is
 * answered the text shows them in yellow, so the learner sees WHERE the
 * answer was, not only what it was.
 */
function Marked({ text, proofs = null }) {
  const runs = proofs && proofs.length ? highlightedRuns(text, proofs) : textRuns(text)
  return runs.map((run, i) => {
    let node = run.text
    if (run.underline) node = <u>{node}</u>
    if (run.bold) node = <strong>{node}</strong>
    if (run.hit) node = <mark className="lhx-st-hl">{node}</mark>
    return <Fragment key={i}>{node}</Fragment>
  })
}

function Passage({ stage, id, proofs = null }) {
  return (
    <article className="lhx-st-text" id={id} aria-label={`The text: ${stage.source}`}>
      {stage.title && <h3 className="lhx-st-text-title">{stage.title}</h3>}
      <p className="lhx-st-text-src">{stage.source} · {wordCount(stage)} words</p>
      {stage.paragraphs.map((p, i) => (
        <p key={i} className="lhx-st-para"><Marked text={p} proofs={proofs} /></p>
      ))}
    </article>
  )
}

/**
 * "The text says": the words from the text that show the right answer, shown
 * after every answer, right or wrong — finding that line is the exam skill.
 * A question the text does not answer says that instead of quoting nothing.
 */
function ProofLine({ question }) {
  const lines = proofLines(question)
  if (!lines.length) {
    return (
      <p className="lhx-st-proof is-know">
        This answer comes from what you already know, not from a line in the text.
      </p>
    )
  }
  return (
    <div className="lhx-st-proof">
      <span className="lhx-st-proof-lab">The text says</span>
      {lines.map((line, i) => (
        <q key={i} className="lhx-st-proof-line">{line}</q>
      ))}
    </div>
  )
}

/* ── Read screen ───────────────────────────────────────────────── */

function ReadScreen({ stage, replay, onBack, onStart }) {
  // No top bar on this screen, so it carries the learner's text size itself.
  useGameTextSizeOnPage()
  return (
    <div className="lhx-st-read">
      <div className="lhx-back-row">
        <LearnerBackButton label="Back to the trail" onClick={onBack} />
        <div>
          <div className="lhx-back-title">📚 Stage {stage.number}{stage.title ? `: ${stage.title}` : ''}</div>
          <div className="lhx-back-sub">Read it first, then answer 5 questions</div>
        </div>
      </div>
      <ZSays tone="say">
        <aside className="lhx-st-tip" aria-label="Study tip">
          <span className="lhx-st-tip-lab">Z&apos;s tip before you read</span>
          <p className="lhx-st-tip-text">{stage.tip}</p>
        </aside>
      </ZSays>
      {/* Only the Aa button here: there is no question to report yet. */}
      <GameTools />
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
 * `firstPlay` is true on a stage's first play: once an answer has been shown
 * there, ✕ asks first and leaving ends the round through `onEnd` with what
 * was answered, rather than throwing the round away (see leavingEndsFirstPlay).
 */
function PlayScreen({ gameId, items, title, firstPlay = false, onExit, onEnd }) {
  const [at, setAt] = useState(0)
  const [picked, setPicked] = useState(null) // { option, right }
  const [score, setScore] = useState(0)
  const [showText, setShowText] = useState(false)
  const [leaving, setLeaving] = useState(false)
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

  const end = (early) => {
    endedRef.current = true
    onEnd({
      score,
      rightFirstTime: round.current.right,
      misses: round.current.misses,
      peakCombo: round.current.peakCombo,
      answers: round.current.answers,
      timeSpent: Math.round((Date.now() - startedAtRef.current) / 1000),
      early,
    })
  }

  const moveOn = () => {
    if (endedRef.current || !picked) return
    if (isLast) {
      end(false)
      return
    }
    setAt((n) => n + 1)
    setPicked(null)
    // A Second look question can belong to a different text: start it closed.
    setShowText(false)
  }

  const mustAsk = () => leavingEndsFirstPlay({
    mode: firstPlay ? 'stage' : 'practice', answered: round.current.answers.length,
  })
  const askToLeave = () => {
    if (endedRef.current) return
    if (mustAsk()) setLeaving(true)
    else onExit()
  }
  // The phone's back button asks the same question, and answers it with "stay".
  useBackHandler(!leaving && mustAsk(), () => setLeaving(true))
  useBackHandler(leaving, () => setLeaving(false), { overlay: true })

  const leaveNow = () => {
    if (endedRef.current) return
    end(round.current.answers.length < items.length)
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
        <GameTopBar
          onExit={askToLeave}
          done={at + (picked ? 1 : 0)}
          total={items.length}
          score={score}
          label={`Question ${at + 1} of ${items.length}`}
        />
        <div className="lhx-nt-goal">
          <div className="lhx-nt-goal-lab">{title}</div>
        </div>
      </div>

      {leaving && (
        <div className="lhx-wp-feedback is-no lhx-st-leave" role="alertdialog" aria-labelledby="lhx-st-leave-q">
          <p className="lhx-wp-verdict" id="lhx-st-leave-q">Leave this stage?</p>
          <p className="lhx-wp-meaning">{LEAVE_NOTE}</p>
          <button type="button" className="lhx-wp-next" onClick={() => setLeaving(false)}>Keep answering</button>
          <button type="button" className="lhx-btn lhx-btn-ghost lhx-btn-block lhx-st-leave-go" onClick={leaveNow}>Leave the stage</button>
        </div>
      )}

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
          <Passage stage={item.stage} id={textId} proofs={picked ? proofLines(question) : null} />
        </div>

        <div className="lhx-st-q">
          <GameTools
            gameId={gameId}
            questionKey={`${item.stage.id}-q${question.n ?? at + 1}`}
            questionText={plainText(question.question)}
            options={question.options.map((text) => plainText(text))}
            questionNumber={at + 1}
            chosenIndex={picked ? picked.option : null}
            context={`Story Trail · ${item.stage.source || ''}`}
          />
          <QLine as="h2" n={at + 1} className="lhx-st-q-text">
            <Marked text={question.question} />
          </QLine>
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
            <ZSays tone={picked.right ? 'ok' : 'no'}>
              <div className={`lhx-wp-feedback ${picked.right ? 'is-ok' : 'is-no'}`} role="status">
                <div className="lhx-wp-verdict">{picked.right ? `Right! +${picked.gained}` : 'Not quite.'}</div>
                {!picked.right && (
                  <p className="lhx-wp-meaning">
                    The right answer is {optionLetter(question.answer)}. {plainText(question.options[question.answer])}
                  </p>
                )}
                <ProofLine question={question} />
                {!picked.right && !item.key && (
                  <p className="lhx-st-saved">This question is saved for your Second look.</p>
                )}
                <button type="button" className="lhx-wp-next" onClick={moveOn}>
                  {isLast ? 'See my stars' : 'Next question'}
                </button>
              </div>
            </ZSays>
          )}
        </div>
      </div>
    </div>
  )
}

/* ── The engine ────────────────────────────────────────────────── */

export default function StoryTrailGame({ game }) {
  const goUp = useGoUp('/games')
  const { currentUser } = useAuth()
  const uid = currentUser?.uid || null
  const stages = useMemo(
    () => numberedStages(STORY_TRAIL_STAGES, STORY_TRAIL_CHAPTERS).map((s) => ({ ...s, title: stopName(s.id) })),
    [],
  )
  const [progress, setProgress] = useState(() => loadProgress(game?.id, uid, stages.length, PEEK))
  // Auth can settle after the game mounts, and a learner can sign in or out
  // on a shared device: the trail on screen is always the signed-in learner's.
  useEffect(() => { setProgress(loadProgress(game?.id, uid, stages.length)) }, [game?.id, uid, stages.length])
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
    writeJson(learnerProgressKey(progressKey(game?.id), uid), next)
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
    if (!result.early && result.rightFirstTime > 0) playWin()
    if (mode === 'review') {
      keep(applySecondLook(progress, result.answers, stages.length))
      setOutcome({ ...result, stars: starsForStage(result.rightFirstTime, result.answers.length), title: 'Second look done!' })
      setScreen('win')
      return
    }
    const firstPlay = mode === 'stage'
    const total = stage.questions.length
    keep(applyStageRound(progress, { stage: stage.number, stageId: stage.id, score: result.score, answers: result.answers, total }, stages.length))
    setOutcome({
      ...result,
      total,
      stars: starsForStage(result.rightFirstTime, total),
      title: result.early ? `Stage ${stage.number} ended` : `Stage ${stage.number} done!`,
    })
    setScreen('win')
    // Saving the round is what puts its points on the weekly leaderboard, so
    // only the first play of a stage is saved.
    if (firstPlay) finish(roundResult({ game, ...result }))
  }

  const practice = mode !== 'stage'
  const missedNow = outcome ? outcome.answers.filter((a) => !a.rightFirstTime).length : 0
  // The questions this round saved for Second look, by their own words, and
  // whether the next stage can be opened straight from the end screen.
  const missedQuestions = outcome && mode !== 'review' && stage
    ? outcome.answers.filter((a) => !a.rightFirstTime).map((a) => stage.questions[a.index]).filter(Boolean)
    : []
  const canGoOn = mode === 'stage' && !!stage && stage.number < stages.length

  const winSub = () => {
    if (!outcome) return ''
    const n = outcome.answers.length
    const got = outcome.early
      ? `You answered ${n} of ${outcome.total} questions and got ${outcome.rightFirstTime} right first time.`
      : `You got ${outcome.rightFirstTime} of ${n} right first time.`
    if (mode === 'review') {
      const left = secondLookItems(progress, stages).length
      return left ? `${got} ${left} still to try again at your Second look stop.` : `${got} Your Second look list is clear!`
    }
    const saved = missedNow ? ` ${missedNow === 1 ? 'One question is' : `${missedNow} questions are`} saved for your Second look.` : ''
    if (mode === 'replay') return `${got}${saved}`
    return stage.number < stages.length ? `${got} Stage ${stage.number + 1} is open.${saved}` : `${got} You finished the whole trail! 🎉${saved}`
  }

  return (
    <GameMapFrame menu={screen === 'map'}>
      <div className={`lhx-page ${screen === 'play' ? 'lhx-st-wide' : screen === 'map' ? 'lhx-sp-wide-page' : ''}`}>
        {screen === 'map' && (
          <>
            <SpellingStageMap
              map={map}
              grade={game?.grade || 7}
              title={game?.title || 'Story Trail'}
              {...MAP_EXTRAS}
              onPickStage={openStage}
              onPickTricky={openSecondLook}
              onExit={goUp}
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
            gameId={game?.id}
            key={mode === 'review' ? 'review' : stage?.id}
            items={mode === 'review' ? reviewItems : stage.questions.map((_, index) => ({ stage, index }))}
            title={mode === 'review' ? 'SECOND LOOK' : `STAGE ${stage.number} · ${stage.source.toUpperCase()}`}
            firstPlay={mode === 'stage'}
            onExit={() => setScreen('map')}
            onEnd={endRound}
          />
        )}
        {screen === 'win' && outcome && (
          <WinScreen
            saved={!!saveResult?.ok}
            stars={outcome.stars}
            title={outcome.title}
            sub={winSub()}
            score={outcome.score}
            xp={practice ? 0 : outcome.score}
            saveNote={practice ? PRACTICE_NOTE : buildSaveNote({ signedIn: !!currentUser, saveResult, streakResult })}
            extra={mode === 'review' ? null : (
              <>
                <p className="lhx-win-rule">All {outcome.total} right first time gets 3 stars.</p>
                {missedQuestions.length > 0 && (
                  <div className="lhx-st-win-saved">
                    <span className="lhx-st-win-saved-lab">Saved for your Second look stop</span>
                    <ul>
                      {missedQuestions.map((q, i) => <li key={q.n ?? i}>{plainText(q.question)}</li>)}
                    </ul>
                  </div>
                )}
              </>
            )}
            continueLabel={canGoOn ? 'Next stage ▸' : 'Back to the map'}
            onContinue={canGoOn ? () => openStage(stage.number + 1) : () => setScreen('map')}
            nothingRight={outcome.rightFirstTime === 0}
            study={gameStudyLink(game)}
          >
            {mode !== 'review' && (
              <button type="button" className="lhx-btn lhx-btn-ghost lhx-btn-block lhx-st-win-b" onClick={() => openStage(stage.number)}>
                Play again
              </button>
            )}
            {canGoOn && (
              <button type="button" className="lhx-btn lhx-btn-ghost lhx-btn-block lhx-st-win-b" onClick={() => setScreen('map')}>
                Back to the map
              </button>
            )}
          </WinScreen>
        )}
      </div>
      <BadgePop badges={newBadges} />
    </GameMapFrame>
  )
}
