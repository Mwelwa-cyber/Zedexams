/**
 * PunctuationProGame — the prototype-v3 tap-the-correct-sentence engine
 * for `type: 'punctuation'` games (learner redesign step 4, the fourth
 * and last rebuilt mechanic).
 *
 * A fixed set of `ROUND_ITEMS` sentences under the indigo game head:
 * each item deals two or three versions of the same sentence, shuffled,
 * with only one punctuated correctly. Tapping the right one locks it
 * green, pays 20 × combo and deals the next after a beat. A wrong tap
 * marks that sentence red, resets the combo, SHOWS the correct sentence
 * in green and waits for the learner to move on — the item is over and
 * pays nothing. The last sentence lands on the shared win screen
 * (140/60 stars).
 *
 * A wrong tap used to shake and leave the item live for another try,
 * which never told the learner which version was right: with two or
 * three options they could only tap through them. Seeing the correct
 * sentence, for as long as they want to read it, is the teaching step.
 *
 * There is no countdown (PROMPT 7b). Spotting a missing comma is a
 * reading skill, not a reflex, and the clock used to end the round on
 * exactly the learners still reading the options. The head's bar fills
 * with progress through the set instead of draining.
 *
 * Content is the repo's standard MCQ shape ({ question: optional
 * prompt, options, answer }) with the prototype's items as fallback,
 * and the finished round flows through the KEPT backend plumbing:
 * useGameFinish → saveScore / badges / daily streak, reportGameStart
 * for the funnel. PlayGame mounts it bare; ✕ leaves to /games like the
 * prototype's pnExit.
 */
import { useEffect, useRef, useState } from 'react'
import '../../../shared/styles/learnerTheme.css'
import '../gamesProto.css'
import { useAuth } from '../../../contexts/AuthContext'
import { useGoUp } from '../../../shared/hooks/useGoBack.js'
import { useGameFinish } from '../hooks/useGameFinish'
import { reportGameStart } from '../services/gamesService'
import { playCorrect, playWrong, playWin, primeSounds } from '../lib/gameSounds'
import { BadgePop, GameTopBar, WinScreen, buildSaveNote, ZSays, QLine } from './protoGameChrome'
import GameTools from './GameTools'
import {
  ROUND_ITEMS,
  dealOptions,
  itemQueue,
  pickGain,
  roundResult,
  starsForScore,
} from '../lib/punctuationCore'
import { punctuationReason } from '../lib/questionReasons'
import { gameStudyLink } from '../lib/gameStudyLinks'

/* ── Play screen ───────────────────────────────────────────────── */

function PlayScreen({ game, onExit, onEnd }) {
  const queueRef = useRef([])
  const [item, setItem] = useState(null)     // { prompt, options, answer }
  const [options, setOptions] = useState([])
  // { text, verdict: 'ok' | 'no' } — set once per item; either verdict locks it.
  const [picked, setPicked] = useState(null)
  const [score, setScore] = useState(0)

  // `answered` counts items finished either way and is what ends the round;
  // `solved` counts only the ones answered correctly.
  const round = useRef({ combo: 1, peakCombo: 1, answered: 0, solved: 0, misses: 0, missed: [] })
  const startedAtRef = useRef(Date.now())
  const timeouts = useRef([])
  const later = (fn, ms) => { timeouts.current.push(setTimeout(fn, ms)) }
  useEffect(() => () => timeouts.current.forEach(clearTimeout), [])

  const nextItem = () => {
    if (!queueRef.current.length) queueRef.current = itemQueue(game?.questions)
    const it = queueRef.current.shift()
    setItem(it)
    setOptions(dealOptions(it))
    setPicked(null)
  }

  // First item on mount.
  useEffect(() => {
    queueRef.current = itemQueue(game?.questions)
    nextItem()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Ending the round. `endedRef` is claimed SYNCHRONOUSLY so the last
  // sentence of the set can only finish the round once, however many taps
  // land inside one React batch.
  const endedRef = useRef(false)
  const onEndRef = useRef(onEnd)
  useEffect(() => { onEndRef.current = onEnd }, [onEnd])
  const endRound = (finalScore) => {
    if (endedRef.current) return
    endedRef.current = true
    onEndRef.current({
      score: finalScore,
      solved: round.current.solved,
      misses: round.current.misses,
      peakCombo: round.current.peakCombo,
      missed: round.current.missed,
      timeSpent: Math.round((Date.now() - startedAtRef.current) / 1000),
    })
  }

  const isLast = () => round.current.answered >= ROUND_ITEMS

  const pick = (text) => {
    if (endedRef.current || !item || picked) return
    round.current.answered += 1
    if (text === item.answer) {
      const comboNow = round.current.combo
      const gained = pickGain(comboNow)
      round.current.solved += 1
      round.current.peakCombo = Math.max(round.current.peakCombo, comboNow)
      round.current.combo = comboNow + 1
      playCorrect()
      setScore((s) => s + gained)
      setPicked({ text, verdict: 'ok' })
      // The score is read here, synchronously — `setScore` above is async and
      // the end-of-round callback must not close over a stale value.
      if (isLast()) later(() => endRound(score + gained), 500)
      else later(nextItem, 500)
    } else {
      round.current.misses += 1
      round.current.missed.push({ q: '', a: item.answer })
      round.current.combo = 1
      playWrong()
      // No timer follows a wrong answer: the correct sentence stays on screen
      // until the learner chooses to move on.
      setPicked({ text, verdict: 'no' })
    }
  }

  const moveOn = () => {
    if (endedRef.current || picked?.verdict !== 'no') return
    if (isLast()) endRound(score)
    else nextItem()
  }

  if (!item) return null

  const missed = picked?.verdict === 'no'
  const reason = missed ? punctuationReason(item.answer) : ''
  const optionState = (text) => {
    if (!picked) return ''
    if (text === item.answer) return 'is-ok'
    return text === picked.text ? 'is-no' : ''
  }

  return (
    <>
      <div className="lhx-nt-head">
        <GameTopBar
          onExit={onExit}
          askLeave={round.current.answered > 0}
          done={round.current.answered}
          total={ROUND_ITEMS}
          score={score}
          label={`Sentence ${Math.min(ROUND_ITEMS, round.current.answered + (picked ? 0 : 1))} of ${ROUND_ITEMS}`}
        />
        {item.prompt && (
          <div className="lhx-nt-goal">
            <div className="lhx-wb-clue">{item.prompt}</div>
          </div>
        )}
        <div className="lhx-nt-best">combo ×{round.current.combo}</div>
      </div>

      <GameTools
        gameId={game?.id}
        questionKey={item.answer}
        questionText="Which sentence is written correctly?"
        options={options}
        questionNumber={Math.min(ROUND_ITEMS, round.current.answered + (picked ? 0 : 1))}
        context="Punctuation Pro"
      />
      <QLine n={Math.min(ROUND_ITEMS, round.current.answered + (picked ? 0 : 1))}>
        Which sentence is written correctly?
      </QLine>

      <div className="lhx-pn-opts is-after-q" role="group" aria-label="Choose the sentence">
        {options.map((text, i) => {
          const state = optionState(text)
          // Words, not colour alone, say which sentence is which.
          const tag = !missed ? '' : state === 'is-ok' ? 'Right answer' : state === 'is-no' ? 'Your answer' : ''
          return (
            <button
              key={text}
              type="button"
              className={`lhx-pn-opt lhx-wp-opt ${state}`}
              onClick={() => pick(text)}
            >
              {/* A, B, C by place, as on the exam paper. Hidden from screen
                  readers, which read the sentence itself. */}
              <span className="lhx-opt-letter" aria-hidden="true">{'ABCDE'[i] || '•'}</span>
              <span className="lhx-opt-text">
                {text}
                {tag && <>{' '}<span className="lhx-pn-tag">{tag}</span></>}
              </span>
            </button>
          )
        })}
      </div>

      {missed && (
        <ZSays tone="no">
          <div className="lhx-wp-feedback is-no" role="status">
            <div className="lhx-wp-verdict">Not quite.</div>
            <p className="lhx-wp-meaning">The right sentence is: {item.answer}</p>
            {reason && <p className="lhx-wp-sentence">{reason}</p>}
            <button type="button" className="lhx-btn lhx-btn-primary lhx-btn-block lhx-wp-next" onClick={moveOn}>
              {isLast() ? 'See my score' : 'Next sentence'}
            </button>
          </div>
        </ZSays>
      )}
    </>
  )
}

/* ── The engine ────────────────────────────────────────────────── */

export default function PunctuationProGame({ game }) {
  const goUp = useGoUp('/games')
  const { currentUser } = useAuth()
  const [screen, setScreen] = useState('play')
  const [outcome, setOutcome] = useState({ score: 0, solved: 0 })
  const { saveResult, newBadges, streakResult, finish, reset } = useGameFinish()
  const [roundNo, setRoundNo] = useState(1)

  // A round starts the moment the engine mounts, and again on Play again.
  useEffect(() => {
    primeSounds()
    reportGameStart(game)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roundNo])

  const playAgain = () => {
    reset()
    setRoundNo((n) => n + 1)
    setScreen('play')
  }

  const endRound = (result) => {
    setOutcome(result)
    if (result.solved > 0) playWin()
    setScreen('win')
    // The shared end-of-round plumbing: score save, badges, daily streak.
    finish(roundResult({ game, ...result }))
  }

  return (
    <div className="lhx lhx-bare">
      <div className="lhx-page">
        {screen === 'play' && (
          <PlayScreen
            game={game}
            onExit={goUp}
            onEnd={endRound}
          />
        )}
        {screen === 'win' && (
          <WinScreen
            saved={!!saveResult?.ok}
            stars={starsForScore(outcome.score)}
            title="Punctuation Pro done!"
            sub={`You punctuated ${outcome.solved} ${outcome.solved === 1 ? 'sentence' : 'sentences'} correctly!`}
            score={outcome.score}
            saveNote={buildSaveNote({ signedIn: !!currentUser, saveResult, streakResult })}
            onExit={goUp}
            onPlayAgain={playAgain}
            nothingRight={outcome.solved === 0}
            missed={outcome.missed}
            study={gameStudyLink(game)}
          />
        )}
      </div>
      <BadgePop badges={newBadges} />
    </div>
  )
}
