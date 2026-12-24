/**
 * MeaningMatchGame — the prototype-v3 tap-pair engine for
 * `type: 'memory_match'` games (learner redesign step 4, the third
 * rebuilt mechanic; it replaces the card-flip Memory Match).
 *
 * A fixed set of `ROUND_BOARDS` boards under the indigo game head: up
 * to four pairs a board, words down the left column, their meanings
 * shuffled down the right. Tap a word, tap a meaning — right locks the
 * pair green and pays 20 × combo, wrong shakes both red and resets the
 * combo. A cleared board deals the next from a recycling pool, and
 * clearing the LAST one lands on the shared win screen (140/60 star
 * thresholds).
 *
 * A wrong pairing used to shake and say nothing more, so a learner who
 * did not know a word could only tap down the column until something
 * stuck. Now the first miss says in words which pairing was wrong and
 * leaves the word picked for another go, and the second miss on the same
 * word (`MISSES_BEFORE_REVEAL`) SHOWS the right pair: it locks green with
 * a dashed edge, pays nothing, and a line under the board says what the
 * word goes with. Nothing is timed — the line stays until the learner
 * plays on.
 *
 * There is no countdown (PROMPT 7b). The head's bar fills with the
 * learner's progress through the set instead of draining, and the round
 * ends when the work is finished rather than when a clock runs out.
 *
 * The backend contract is UNCHANGED (locked scope): pairs still come
 * from the game doc's `questions` ({ question: left, answer: right } —
 * the shape memory_match games already carried, so fraction↔percent
 * and country↔capital games play unchanged), and the finished round
 * flows through useGameFinish → saveScore / badges / daily streak with
 * reportGameStart keeping the funnel. PlayGame mounts it bare; ✕
 * leaves to /games like the prototype's mmExit.
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import '../../../shared/styles/learnerTheme.css'
import '../gamesProto.css'
import { useAuth } from '../../../contexts/AuthContext'
import { useGoUp } from '../../../shared/hooks/useGoBack.js'
import { gameStudyLink } from '../lib/gameStudyLinks'
import { useGameFinish } from '../hooks/useGameFinish'
import { reportGameStart } from '../services/gamesService'
import { playCorrect, playWrong, playWin, primeSounds } from '../lib/gameSounds'
import { BadgePop, GameTopBar, WinScreen, buildSaveNote, ZSays } from './protoGameChrome'
import {
  BOARD_PAIRS,
  ROUND_BOARDS,
  dealBoard,
  matchGain,
  meaningOrder,
  missesLeft,
  pairPool,
  playablePairs,
  roundPairs,
  roundResult,
  shouldReveal,
  starsForScore,
} from '../lib/meaningMatchCore'

/** A pair side as the start of a sentence — "fragile" → "Fragile". */
const sentenceStart = (text) => text.charAt(0).toUpperCase() + text.slice(1)

/* ── Play screen ───────────────────────────────────────────────── */

function PlayScreen({ game, onExit, onEnd }) {
  const allPairs = useMemo(() => playablePairs(game?.questions), [game])
  const poolRef = useRef(null)
  const [board, setBoard] = useState([])
  const [order, setOrder] = useState([])
  const [matched, setMatched] = useState([])   // board indices the learner matched
  const [shown, setShown] = useState([])       // board indices the game had to show
  // Locked pairs in the order they locked: the number a word and its meaning
  // both carry, so a learner can see which meaning went with which word.
  const [lockOrder, setLockOrder] = useState([])
  const [selWord, setSelWord] = useState(null) // selected word's board index
  const [wrong, setWrong] = useState(null)     // { word, meaning } shaking red
  // The line under the board after a miss: { kind: 'miss', word, meaning, left }
  // or { kind: 'shown', word }. Indices into `board`.
  const [note, setNote] = useState(null)
  // Wrong tries per word on THIS board, by board index.
  const missesRef = useRef({})
  const [score, setScore] = useState(0)
  // Boards cleared so far — the round's progress, where the countdown was.
  const [boardsDone, setBoardsDone] = useState(0)
  const totalPairs = useMemo(
    () => roundPairs(Math.min(BOARD_PAIRS, allPairs.length || BOARD_PAIRS)),
    [allPairs],
  )

  // `solved` counts pairs the learner matched; `shownPairs` the ones the game
  // showed. Together they are the progress through the set.
  const round = useRef({ combo: 1, peakCombo: 1, solved: 0, shownPairs: 0, misses: 0, missed: [] })
  const startedAtRef = useRef(Date.now())
  const timeouts = useRef([])
  const later = (fn, ms) => { timeouts.current.push(setTimeout(fn, ms)) }
  useEffect(() => () => timeouts.current.forEach(clearTimeout), [])

  const nextBoard = () => {
    const dealt = dealBoard(poolRef.current ?? [], allPairs)
    poolRef.current = dealt.pool
    setBoard(dealt.board)
    setOrder(meaningOrder(dealt.board.length))
    setMatched([])
    setShown([])
    setLockOrder([])
    setSelWord(null)
    setWrong(null)
    setNote(null)
    missesRef.current = {}
  }

  // First board on mount.
  useEffect(() => {
    poolRef.current = pairPool(game?.questions)
    nextBoard()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Ending the round. `endedRef` is claimed SYNCHRONOUSLY so the last
  // match of the last board can only finish the round once, however many
  // taps land in one React batch.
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

  const isLocked = (index) => matched.includes(index) || shown.includes(index)

  // A board is cleared when every pair is locked, matched or shown. `finalScore`
  // is passed in because `setScore` is async and the end-of-round callback
  // must not close over a stale value.
  const afterLock = (lockedCount, finalScore) => {
    if (lockedCount < board.length) return
    const cleared = boardsDone + 1
    setBoardsDone(cleared)
    if (cleared >= ROUND_BOARDS) later(() => endRound(finalScore), 500)
    else later(nextBoard, 500)
  }

  const tapWord = (index) => {
    if (endedRef.current || isLocked(index) || wrong) return
    setSelWord(index)
    // Picking a different word starts a fresh thought; the old line goes.
    if (index !== selWord) setNote(null)
  }

  const tapMeaning = (index) => {
    if (endedRef.current || isLocked(index) || wrong || selWord === null) return
    if (index === selWord) {
      const comboNow = round.current.combo
      const gained = matchGain(comboNow)
      round.current.solved += 1
      round.current.peakCombo = Math.max(round.current.peakCombo, comboNow)
      round.current.combo = comboNow + 1
      playCorrect()
      setScore((s) => s + gained)
      const nowMatched = [...matched, index]
      setMatched(nowMatched)
      setLockOrder((prev) => [...prev, index])
      setSelWord(null)
      setNote(null)
      afterLock(nowMatched.length + shown.length, score + gained)
    } else {
      const word = selWord
      const missesOnWord = (missesRef.current[word] || 0) + 1
      missesRef.current[word] = missesOnWord
      round.current.misses += 1
      round.current.combo = 1
      playWrong()
      setWrong({ word, meaning: index })
      if (shouldReveal(missesOnWord)) {
        // The learner does not know this word: show its meaning. The pair
        // locks green and pays nothing. The 500ms is the shake, as before;
        // the line that follows stays for as long as the learner reads it.
        setNote(null)
        later(() => {
          round.current.shownPairs += 1
          round.current.missed.push({ q: board[word].word, a: board[word].meaning })
          const nowShown = [...shown, word]
          setWrong(null)
          setSelWord(null)
          setShown(nowShown)
          setLockOrder((prev) => [...prev, word])
          setNote({ kind: 'shown', word })
          afterLock(matched.length + nowShown.length, score)
        }, 500)
      } else {
        // Say in words which pairing was wrong, and leave the word picked so
        // "try another one" is one tap away.
        setNote({ kind: 'miss', word, meaning: index, left: missesLeft(missesOnWord) })
        later(() => setWrong(null), 500)
      }
    }
  }

  const done = round.current.solved + round.current.shownPairs
  const chipLock = (index) => (matched.includes(index) ? 'is-matched' : shown.includes(index) ? 'is-matched is-shown' : '')
  // 1 for the first pair locked on this board, 2 for the second, and so on.
  // For the eye only: a screen reader hears the word or meaning itself.
  const pairNo = (index) => {
    const at = lockOrder.indexOf(index)
    return at < 0 ? null : <span className="lhx-mm-no" aria-hidden="true">{at + 1}</span>
  }

  return (
    <>
      <div className="lhx-nt-head">
        <GameTopBar
          onExit={onExit}
          askLeave={done > 0}
          done={done}
          total={totalPairs}
          score={score}
          label={`Pair ${Math.min(totalPairs, done + 1)} of ${totalPairs}`}
        />
        <div className="lhx-nt-goal">
          <div className="lhx-nt-goal-lab">MATCH THE WORD TO ITS MEANING</div>
        </div>
        <div className="lhx-nt-best">combo ×{round.current.combo}</div>
      </div>

      <div className="lhx-mm-board">
        <div className="lhx-mm-col" aria-label="Words">
          {board.map((pair, i) => (
            <button
              key={`w-${pair.word}-${i}`}
              type="button"
              className={`lhx-mm-chip lhx-mm-word ${chipLock(i) || (selWord === i ? 'is-sel' : '')} ${wrong?.word === i ? 'is-wrong' : ''}`}
              aria-pressed={selWord === i}
              disabled={isLocked(i)}
              onClick={() => tapWord(i)}
            >
              {pairNo(i)}
              {pair.word}
            </button>
          ))}
        </div>
        <div className="lhx-mm-col" aria-label="Meanings">
          {order.map((boardIndex) => (
            <button
              key={`m-${board[boardIndex]?.meaning}-${boardIndex}`}
              type="button"
              className={`lhx-mm-chip ${chipLock(boardIndex)} ${wrong?.meaning === boardIndex ? 'is-wrong' : ''}`}
              disabled={isLocked(boardIndex)}
              onClick={() => tapMeaning(boardIndex)}
            >
              {pairNo(boardIndex)}
              {board[boardIndex]?.meaning}
            </button>
          ))}
        </div>
      </div>

      {note?.kind === 'miss' && board[note.word] && board[note.meaning] && (
        <ZSays tone="no">
          <div className="lhx-wp-feedback is-no" role="status">
            <div className="lhx-wp-verdict">Not this one.</div>
            <p className="lhx-wp-meaning">
              {sentenceStart(board[note.word].word)} does not go with “{board[note.meaning].meaning}”. Try another one.
            </p>
            <p className="lhx-mm-hint">
              {note.left === 1
                ? 'One more miss and you will see the right pair.'
                : `${note.left} more misses and you will see the right pair.`}
            </p>
          </div>
        </ZSays>
      )}
      {note?.kind === 'shown' && board[note.word] && (
        <ZSays tone="ok">
          <div className="lhx-wp-feedback is-ok" role="status">
            <div className="lhx-wp-verdict">Here is the right pair.</div>
            <p className="lhx-wp-meaning">
              {sentenceStart(board[note.word].word)} goes with “{board[note.word].meaning}”.
            </p>
            <p className="lhx-mm-hint">No points for this pair. Keep going with the others.</p>
          </div>
        </ZSays>
      )}
    </>
  )
}

/* ── The engine ────────────────────────────────────────────────── */

export default function MeaningMatchGame({ game }) {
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
            title="Meaning Match done!"
            sub={`You matched ${outcome.solved} ${outcome.solved === 1 ? 'pair' : 'pairs'}! Sharp thinking.`}
            score={outcome.score}
            saveNote={buildSaveNote({ signedIn: !!currentUser, saveResult, streakResult })}
            onContinue={goUp}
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
