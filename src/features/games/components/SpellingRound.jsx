/**
 * One stage of spelling: hear it, build it, check it.
 *
 * The mechanic is the mock-up's and every one of its refusals is deliberate.
 * NO COUNTDOWN, no lives, no game-over, no penalty for thinking — for spelling
 * the skill being measured is accuracy, and a clock punishes exactly the
 * learners the game exists for: the slower reader, the child on a cheap phone
 * with a laggy touchscreen, anyone who stops to work it out. The pull comes
 * from the streak, the stage bar and finishing the set.
 *
 * FOUR THINGS ARE NOT WHAT THE OLD ENGINE DID, and each is a correctness fix
 * rather than a preference:
 *
 *   THE LEARNER SUBMITS. The old engine auto-checked the moment the last slot
 *   filled, so a child who put the last letter in and THEN spotted their
 *   mistake had already been marked wrong. Nothing is judged until Check.
 *
 *   AN INTERFACE TAP IS NOT A SPELLING MISTAKE. Undo, Clear and re-hearing the
 *   word touch nothing that is scored. Only Check is an answer.
 *
 *   THERE ARE DECOY LETTERS. Tiles that are exactly the word's own letters
 *   make long words solvable by elimination — the last three slots fill
 *   themselves. Decoys are drawn only from letters the word does NOT use
 *   (`decoysFor`), so the exercise is never made impossible or misleading.
 *
 *   THE CONTEXT SENTENCE IS ON SCREEN, WITH THE WORD HIDDEN. "Our ___ helped
 *   us carry the water" gives the meaning without giving the spelling, which
 *   is the whole reason the bank carries a sentence per word.
 *
 * A HARD STAGE HAS NO GIVEN LETTERS AT ALL (`alphabet`). The board is the
 * whole alphabet, A to Z, and a letter can be tapped as often as the word
 * needs it, so nothing on screen says which letters the word has or how many
 * times. Everything else about the round is the same: the slots still show
 * how long the word is, nothing is judged until Check, and a keyboard works
 * as well as the tiles.
 *
 * A miss re-queues the word LATER IN THE SAME STAGE (`REQUEUE_GAP`), with no
 * scaffolding when it returns. Getting it right the second time unaided is the
 * point of the exercise; it does not restore the first-try credit, which is
 * what the stars are counted from.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { coachFor, coachOutcome } from '../lib/spellingCoachCore'
import { recordCorrect, recordMiss } from '../lib/spellingStagesCore'
import { alphabetTiles, guessFrom, tilesWithDecoys } from '../lib/wordBuilderCore'
import { requeueMiss } from '../lib/spellingProgressCore'
import { fillGap } from '../lib/spellingContentCore'
import { playCorrect, playWrong } from '../lib/gameSounds'
import BreakItUpCoach from './BreakItUpCoach'
import { GameTopBar } from './protoGameChrome'
import { speakWord, speechAvailable, warmWord } from '../lib/spellingSpeech'

/** Points for a word spelled right first time. The stage's score is this × those. */
export const POINTS_PER_WORD = 20

/** Where the learner's own attempt first differs from the answer. */
export function firstDifference(guess, answer) {
  const a = String(guess || '')
  const b = String(answer || '')
  for (let i = 0; i < Math.max(a.length, b.length); i += 1) {
    if (a[i] !== b[i]) return i
  }
  return -1
}

export default function SpellingRound({
  words = [],
  stage,
  band = null,
  chapterTitle = '',
  grade = null,
  alphabet = false,
  session,
  initialQueue = null,
  startIndex = 0,
  initialFirstTry = 0,
  initialMissed = [],
  onPoolChange,
  onPosition,
  onExit,
  onFinish,
  onEvent,
}) {
  /**
   * The queue is `words` plus re-queued misses, so its length grows during the
   * stage. `stageSize` is the number of DISTINCT words the stage is scored
   * over and never changes — the progress bar and the star thresholds both
   * read it, and a bar that got longer every time a child made a mistake
   * would tell them they were going backwards.
   */
  const stageSize = words.length
  // A resumed stage brings its own queue, with the missed words already back
  // in it: `startIndex` is a position in THAT list, not in `words`.
  const queueRef = useRef(initialQueue || words.map((item) => ({ ...item, retry: false })))
  const [index, setIndex] = useState(startIndex)

  const [tiles, setTiles] = useState([])
  const [placed, setPlaced] = useState([])
  const [verdict, setVerdict] = useState(null)      // null | 'ok' | 'no'
  const [coach, setCoach] = useState(null)          // the coach panel, when open
  const [streak, setStreak] = useState(0)
  const [bestStreak, setBestStreak] = useState(0)
  const [heard, setHeard] = useState(false)
  const firstTryRef = useRef(initialFirstTry)
  const missedRef = useRef([...initialMissed])
  const attemptedRef = useRef(new Set(queueRef.current.slice(0, startIndex).map((w) => w.word)))
  // True once the word on screen has been answered wrong. The panel then shows
  // its spelling, so nothing the learner does before moving on is a first try.
  const missedHereRef = useRef(false)
  const startedAtRef = useRef(Date.now())
  const timeouts = useRef([])
  const later = useCallback((fn, ms) => { timeouts.current.push(setTimeout(fn, ms)) }, [])
  useEffect(() => () => timeouts.current.forEach(clearTimeout), [])

  const item = queueRef.current[index] || null
  const answer = item?.word || ''
  const canSpeak = speechAvailable()

  const savePosition = (at) => {
    if (onPosition) onPosition({ index: at, firstTryCorrect: firstTryRef.current, missedWords: [...missedRef.current] })
  }

  /* ── set up each word ────────────────────────────────────────────── */
  useEffect(() => {
    if (!item) return
    setTiles(alphabet ? alphabetTiles() : tilesWithDecoys(item.word))
    setPlaced([])
    setVerdict(null)
    setCoach(null)
    setHeard(false)
    missedHereRef.current = false
    // The word is spoken on arrival. Listening then producing is the strongest
    // form of the exercise, and the word is never on screen to copy.
    //
    // FETCHING starts here and SPEAKING starts on the beat below, because they
    // are not the same act. A pre-generated word is a Storage round trip and a
    // cloud word is a synthesis call, and until this line neither began until
    // the instant the word was due — so on a narrow connection the learner was
    // already looking at the tiles, and often already guessing, when the voice
    // finally arrived. Warming buys the whole beat plus however long the
    // previous word took to solve.
    //
    // The NEXT word is warmed behind it, and that spends nothing extra: every
    // word in a stage is spoken when it arrives, so the call was always going
    // to be made. It is chained rather than fired alongside so a background
    // download never competes with the word being listened to.
    //
    // TWO words ahead, not one: a learner who spells quickly can finish a
    // word before a cloud-voiced next word has come back, and then hears it
    // late. Both are certain to be spoken (the stage plays every word), so
    // this spends nothing that would not have been spent anyway.
    warmWord(item.word, { audioUrl: item.audio, cloud: true })
      .then(() => {
        const upcoming = queueRef.current[index + 1]
        return upcoming ? warmWord(upcoming.word, { audioUrl: upcoming.audio, cloud: true }) : null
      })
      .then(() => {
        const after = queueRef.current[index + 2]
        if (after) warmWord(after.word, { audioUrl: after.audio, cloud: true })
      })
      .catch(() => { /* a warm that fails just means the word waits, as before */ })
    later(() => { speakWord(item.word, { audioUrl: item.audio }); setHeard(true) }, 350)
    savePosition(index)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index])

  const guess = useMemo(() => guessFrom(placed, tiles), [placed, tiles])
  const full = placed.length === answer.length && answer.length > 0

  /* ── building ────────────────────────────────────────────────────── */
  const place = (tileIndex) => {
    if (verdict === 'ok' || coach || !item) return
    if (tiles[tileIndex]?.used || placed.length >= answer.length) return
    // On the full alphabet a tile is never used up: a word may need the same
    // letter twice, and a tile that vanished would say how many times.
    if (!alphabet) setTiles(tiles.map((t, i) => (i === tileIndex ? { ...t, used: true } : t)))
    setPlaced([...placed, tileIndex])
    // A learner correcting themselves clears the previous verdict rather than
    // leaving a red panel above a fresh attempt.
    setVerdict(null)
  }

  const undo = () => {
    if (verdict === 'ok' || coach || !placed.length) return
    const last = placed[placed.length - 1]
    setPlaced(placed.slice(0, -1))
    if (!alphabet) setTiles(tiles.map((t, i) => (i === last ? { ...t, used: false } : t)))
    setVerdict(null)
  }

  const clearAll = () => {
    if (verdict === 'ok' || coach) return
    setPlaced([])
    setTiles(tiles.map((t) => ({ ...t, used: false })))
    setVerdict(null)
  }

  /**
   * Typing is offered as well as tapping, for a learner on a laptop.
   *
   * It is NOT the primary interaction and it does not bypass the tiles: a
   * keystroke claims the matching unused tile, so the same decoy rules and the
   * same letter counts apply, and a letter the word does not have does nothing
   * at all rather than being recorded as a mistake.
   *
   * On the full alphabet every letter has a tile and none is used up, so any
   * letter key types. The tiles stay on screen all the same: a phone has no
   * keyboard, and a computer's may have a key that does not work.
   */
  useEffect(() => {
    if (!item || coach) return undefined
    const onKey = (event) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return
      const target = event.target
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return
      if (event.key === 'Backspace') { event.preventDefault(); undo(); return }
      if (event.key === 'Enter' && verdict === 'no') {
        // The miss panel is up. Enter on a button presses that button; from
        // anywhere else it moves on. It never sends the same guess again.
        const button = target?.closest?.('button')
        if (button && !button.classList.contains('lhx-sp-tile')) return
        event.preventDefault()
        if (!event.repeat) skipCoaching()
        return
      }
      if (event.key === 'Enter' && full && verdict !== 'ok') { event.preventDefault(); submit(); return }
      if (!/^[a-zA-Z]$/.test(event.key)) return
      const letter = event.key.toUpperCase()
      const at = tiles.findIndex((t) => !t.used && t.letter === letter)
      if (at >= 0) { event.preventDefault(); place(at) }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  /* ── checking ────────────────────────────────────────────────────── */
  const advance = () => {
    if (index + 1 >= queueRef.current.length) return finish()
    setIndex(index + 1)
    return undefined
  }

  const finishedRef = useRef(false)
  const finish = () => {
    // Claimed SYNCHRONOUSLY, so however many taps land inside one React batch
    // the stage settles once. The duplicate-reward guard upstream
    // (`applyStageResult`, keyed by runId) is the second line, not the first.
    if (finishedRef.current) return undefined
    finishedRef.current = true
    onFinish({
      firstTryCorrect: firstTryRef.current,
      bestStreak: Math.max(bestStreak, streak),
      missedWords: [...new Set(missedRef.current)],
      words: words.map((w) => w.word),
      timeSpent: Math.round((Date.now() - startedAtRef.current) / 1000),
      solved: attemptedRef.current.size,
    })
    return undefined
  }

  const submit = () => {
    // Any verdict still showing belongs to THIS guess: changing a letter clears
    // it, so a second Check on the same letters is not a second answer.
    if (!item || !full || verdict) return
    const right = guess === answer
    // Correcting a word after its spelling was shown is a retry like any other:
    // no first-try credit, no second miss, no second copy in the queue.
    const corrected = missedHereRef.current
    const isRetry = Boolean(item.retry) || corrected
    attemptedRef.current.add(answer)

    // One event per submitted answer, whatever the verdict — the denominator
    // for every rate the learning analytics computes. Emitted BEFORE the
    // branch so a correct and an incorrect answer cannot drift apart.
    emit('word_attempted', { retry: isRetry })

    if (right) {
      playCorrect()
      setVerdict('ok')
      if (!corrected) setStreak((s) => { const next = s + 1; setBestStreak((b) => Math.max(b, next)); return next })
      // FIRST-TRY ONLY counts toward mastery and stars. A word spelled
      // correctly on the second pass after being shown the answer is not a
      // word the learner knows yet — it comes back in a later stage to prove
      // it, which is what `recordCorrect`'s session rule is for.
      if (!isRetry) {
        firstTryRef.current += 1
        onPoolChange((current) => recordCorrect(current, answer, { session, stage, at: Date.now() }))
        emit('word_correct_first_try')
      } else {
        emit('word_correct_retry')
      }
      later(advance, 900)
      return
    }

    playWrong()
    setVerdict('no')
    setStreak(0)
    missedHereRef.current = true
    if (!isRetry) {
      missedRef.current.push(answer)
      onPoolChange((current) => recordMiss(current, answer, { stage, at: Date.now() }))
      emit('word_missed')
      // Back later in this same stage, with no help. Placed at a fixed gap so
      // it is not the very next thing — recall after other work is the bit
      // that proves it stuck.
      queueRef.current = requeueMiss(queueRef.current, index)
      // Saved now, not on the next word: leaving from this panel must not
      // bring the word back as a first try with its spelling just seen.
      savePosition(index + 1)
    }
  }

  const emit = (name, extra = {}) => {
    // The ANSWER never travels in an analytics payload. A client event stream
    // carrying the correct spelling of every word served is an answer key.
    if (onEvent) onEvent(name, { stage, band, ...extra })
  }

  /* ── after a miss: coach, or carry on ────────────────────────────── */
  const availableCoach = item ? coachFor(item.source, { grade }) : null

  const openCoach = () => {
    emit('coach_started')
    setCoach(availableCoach)
  }

  const closeCoach = (kind) => {
    coachOutcome(kind)  // the word returns later whatever happened here
    emit(kind === 'completed' ? 'coach_completed' : 'coach_skipped')
    setCoach(null)
    advance()
  }

  const skipCoaching = () => {
    emit(availableCoach ? 'coach_skipped' : 'coach_unavailable')
    advance()
  }

  if (!item) return null

  if (coach) {
    return (
      <BreakItUpCoach
        coach={coach}
        attempt={guess}
        audioUrl={item?.audio || ''}
        onDone={() => closeCoach('completed')}
        onSkip={() => closeCoach('skipped')}
      />
    )
  }

  const diffAt = verdict === 'no' ? firstDifference(guess, answer) : -1
  const doneCount = Math.min(stageSize, firstTryRef.current + missedRef.current.length)
  const stageLabel = `${stage === 'tricky' ? 'Your tricky words' : `Stage ${stage}`}${chapterTitle ? ` · ${chapterTitle}` : ''}`

  return (
    <div className="lhx-sp-round">
      {/* The same top bar as every other game: leave, "Word 5 of 8", the
          sound switch, the points so far and the stage's tags. It carries
          the mute control this round used to draw for itself. */}
      <div className="lhx-sp-top">
        <GameTopBar
          onExit={onExit}
          done={doneCount}
          total={stageSize}
          score={firstTryRef.current * POINTS_PER_WORD}
          label={`Word ${Math.min(stageSize, doneCount + 1)} of ${stageSize}`}
          tags={alphabet ? ['Spelling', stageLabel, 'Full alphabet'] : ['Spelling', stageLabel]}
        />
      </div>

      <section className="lhx-sp-hero">
        {(item.retry || streak > 1) && (
          <p className="lhx-sp-kicker">
            {item.retry && <span className="lhx-sp-again">This is one you missed</span>}
            {item.retry && streak > 1 ? ' · ' : ''}
            {streak > 1 && <span className="lhx-sp-streak" aria-label={`Streak ${streak}`}>🔥 {streak} in a row</span>}
          </p>
        )}

        {canSpeak ? (
          <div className="lhx-sp-hear-row">
            <button type="button" className="lhx-sp-hear" onClick={() => { speakWord(answer, { audioUrl: item.audio }); setHeard(true) }}>
              🔊 {heard ? 'Hear it again' : 'Hear the word'}
            </button>
            {/* The same word, said slowly. It is a listen like any other:
                nothing is scored on it. */}
            <button type="button" className="lhx-sp-slower" onClick={() => { speakWord(answer, { audioUrl: item.audio, slow: true }); setHeard(true) }}>
              🐢 Slower
            </button>
          </div>
        ) : (
          // No speech on this device. The sentence is then the only clue, so
          // it is promoted rather than the learner being left with nothing —
          // never a dead button that does nothing when tapped.
          <p className="lhx-sp-nospeech">Read the sentence and spell the missing word.</p>
        )}

        {item.clue && (
          <>
            <p className="lhx-sp-lab">Fill the gap</p>
            <p className="lhx-sp-sentence">
              {item.clue.split('___').map((part, i, all) => (
                <span key={i}>
                  {part}
                  {i < all.length - 1 && <b className="lhx-sp-gap" aria-label="the missing word">· · ·</b>}
                </span>
              ))}
            </p>
          </>
        )}
      </section>

      <p className="lhx-sp-lab lhx-sp-yourword">
        Your word <span className="lhx-sp-lab-n">{answer.length} letters</span>
      </p>
      <div className="lhx-sp-slots" aria-label={`${answer.length} letters`}>
        {Array.from({ length: answer.length }, (_, i) => {
          const letter = placed[i] !== undefined ? tiles[placed[i]].letter : ''
          const state = verdict === 'ok' ? 'is-ok' : verdict === 'no' && letter && letter !== answer[i] ? 'is-no' : letter ? 'is-filled' : ''
          return <span key={i} className={`lhx-sp-slot ${state}`}>{letter}</span>
        })}
      </div>

      {alphabet && (
        <p className="lhx-sp-lab lhx-sp-allletters">
          All 26 letters <span className="lhx-sp-lab-n">Use a letter as often as you need</span>
        </p>
      )}
      <div
        className={alphabet ? 'lhx-sp-tiles is-alphabet' : 'lhx-sp-tiles'}
        role={alphabet ? 'group' : undefined}
        aria-label={alphabet ? 'Alphabet, A to Z' : undefined}
      >
        {tiles.map((tile, i) => (
          <button
            key={i}
            type="button"
            className={`lhx-sp-tile ${tile.used ? 'is-used' : ''}`}
            disabled={tile.used || verdict === 'ok'}
            aria-label={tile.used ? `${tile.letter}, already used` : `Add the letter ${tile.letter}`}
            onClick={() => place(i)}
          >
            {tile.letter}
          </button>
        ))}
      </div>

      <div className="lhx-sp-controls">
        <button type="button" className="lhx-btn lhx-btn-second lhx-sp-ghost" onClick={undo} disabled={!placed.length || verdict === 'ok'}>
          ⌫ Undo
        </button>
        <button type="button" className="lhx-btn lhx-btn-second lhx-sp-ghost" onClick={clearAll} disabled={!placed.length || verdict === 'ok'}>
          ↺ Clear
        </button>
      </div>

      {verdict !== 'ok' && (
        <button type="button" className="lhx-btn lhx-btn-primary lhx-btn-block lhx-sp-check" onClick={submit} disabled={!full || verdict === 'no'}>
          {full ? 'Check' : `${placed.length} of ${answer.length} letters`}
        </button>
      )}

      <div className="lhx-sp-feedback" aria-live="polite">
        {verdict === 'ok' && (
          <div className="lhx-sp-fb is-ok">
            <p className="lhx-sp-fb-title">✓ {item.retry || missedHereRef.current ? 'You got it this time' : 'Correct'}</p>
            <p className="lhx-sp-fb-word">{answer}</p>
            {item.clue && <p className="lhx-sp-fb-sentence">{fillGap(answer.toLowerCase(), item.clue)}</p>}
          </div>
        )}

        {verdict === 'no' && (
          <div className="lhx-sp-fb is-no">
            <p className="lhx-sp-fb-title">Not quite — look again</p>
            <p className="lhx-sp-fb-you">You built <b>{guess}</b></p>
            <p className="lhx-sp-fb-word">
              {answer.split('').map((letter, i) => (
                <span key={i} className={i === diffAt ? 'lhx-sp-fb-mark' : ''}>{letter}</span>
              ))}
            </p>
            {diffAt >= 0 && (
              <p className="lhx-sp-fb-where">
                It goes wrong at letter {diffAt + 1} — you put <b>{guess[diffAt] || 'nothing'}</b>, it is <b>{answer[diffAt]}</b>.
              </p>
            )}
            <div className="lhx-sp-fb-actions">
              {/* The coach is offered, never forced — a learner who has seen
                  the answer and understood it should not be made to sit
                  through a lesson. Both doors re-queue the word identically. */}
              {availableCoach && (
                <button type="button" className="lhx-btn lhx-btn-primary" onClick={openCoach}>✂️ Let&apos;s fix this</button>
              )}
              <button type="button" className="lhx-btn lhx-btn-second lhx-sp-ghost" onClick={skipCoaching}>
                {availableCoach ? 'Skip — I’ve got it' : 'Got it →'}
              </button>
            </div>
            <p className="lhx-sp-fb-note">This one comes back later with no help.</p>
          </div>
        )}
      </div>
    </div>
  )
}
