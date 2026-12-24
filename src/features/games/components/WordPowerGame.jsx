/**
 * Word Power — Grade 7 vocabulary practice (`type: 'word_power'`).
 *
 * One word at a time: the learner hears it, picks what it means from three
 * choices lettered A, B and C, and is then shown the meaning and the word used in a sentence
 * whether they were right or not. Ten words make a round. A missed word
 * comes back tomorrow; a word answered right on three separate days counts
 * as known.
 *
 * The words come from src/data/vocabularyBank.js. Which words, when they
 * come back and what a round scores are decided in lib/vocabularyCore.js.
 *
 * Progress is kept on this device (localStorage) for now, so a learner's
 * review list does not follow them to another phone. The round's score is
 * saved through useGameFinish like every other game.
 *
 * VOICE: every word and its example sentence are recorded in the Mahenga
 * voice and ship with the site (src/data/vocabularyRecordings.js). "Hear the
 * word" and "Hear the sentence" play those files; when a file will not play,
 * or a word has no recording, the device's own voice reads it instead. The
 * cloud voice is never used (speakRecorded), so Word Power spends no learner's
 * daily AI calls and no voice credits. A button that has neither a recording
 * nor a device voice behind it is not shown.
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
import { deviceSpeechAvailable, speakRecorded, speechAvailable, stopSpeech } from '../lib/spellingSpeech'
import { vocabularyAudioUrl, vocabularySentenceAudioUrl } from '../../../data/vocabularyRecordings'
import { VOCABULARY_BANK } from '../../../data/vocabularyBank'
import {
  ROUND_SIZE,
  buildDailySet,
  choiceLetter,
  choicesFor,
  countMastered,
  dayKey,
  normalizeProgress,
  recordAnswer,
  roundResult,
  starsForScore,
  storageKey,
} from '../lib/vocabularyCore'
import { BadgePop, GameTopBar, WinScreen, buildSaveNote, QLine, ZSays } from './protoGameChrome'
import GameTools from './GameTools'

function loadProgress(uid) {
  try {
    const raw = window.localStorage.getItem(storageKey(uid))
    return normalizeProgress(raw ? JSON.parse(raw) : null)
  } catch {
    return normalizeProgress(null)
  }
}

function saveProgress(uid, progress) {
  try {
    window.localStorage.setItem(storageKey(uid), JSON.stringify(progress))
  } catch {
    // A full or blocked storage loses the review list, never the round.
  }
}

function wordAudio(entry) {
  return entry?.audio || vocabularyAudioUrl(entry?.word)
}

function canHear(audioUrl) {
  if (audioUrl && speechAvailable()) return true
  return deviceSpeechAvailable()
}

function hearWord(entry) {
  if (!entry?.word) return
  speakRecorded(entry.word, { audioUrl: wordAudio(entry) })
}

function hearSentence(entry) {
  if (!entry?.sentence) return
  speakRecorded(entry.sentence, { audioUrl: vocabularySentenceAudioUrl(entry.word) })
}

/* ── One round ─────────────────────────────────────────────────── */

function PlayScreen({ gameId, words, onExit, onAnswer, onEnd }) {
  const [index, setIndex] = useState(0)
  const [picked, setPicked] = useState(null)
  const [score, setScore] = useState(0)
  const round = useRef({ correct: 0, wrong: 0, streak: 0, best: 0, missed: [] })
  const startedAtRef = useRef(Date.now())

  const entry = words[index]
  const choices = useMemo(() => (entry ? choicesFor(entry) : []), [entry])
  const answered = picked !== null
  const gotIt = answered && choices[picked]?.correct

  useEffect(() => () => stopSpeech(), [])

  const pick = (i) => {
    if (answered) return
    setPicked(i)
    const correct = choices[i].correct
    const r = round.current
    if (correct) {
      r.correct += 1
      r.streak += 1
      r.best = Math.max(r.best, r.streak)
      setScore((s) => s + 15)
      playCorrect()
    } else {
      r.wrong += 1
      r.streak = 0
      r.missed.push(entry.word)
      playWrong()
    }
    onAnswer(entry.word, correct)
  }

  const next = () => {
    stopSpeech()
    if (index + 1 >= words.length) {
      const r = round.current
      onEnd({
        correct: r.correct,
        wrong: r.wrong,
        bestStreak: r.best,
        missed: r.missed,
        timeSpent: Math.round((Date.now() - startedAtRef.current) / 1000),
      })
      return
    }
    setIndex((n) => n + 1)
    setPicked(null)
  }

  if (!entry) return null

  return (
    <>
      <div className="lhx-nt-head">
        <GameTopBar
          onExit={onExit}
          askLeave={answered || index > 0}
          done={index + (answered ? 1 : 0)}
          total={words.length}
          score={score}
          label={`Word ${index + 1} of ${words.length}`}
        />
      </div>

      <div className="lhx-wp-card">
        <div className="lhx-wp-word">{entry.word}</div>
        {canHear(wordAudio(entry)) && (
          <button type="button" className="lhx-wp-hear" onClick={() => hearWord(entry)}>
            ▶ Hear the word
          </button>
        )}
      </div>

      <GameTools
        gameId={gameId}
        questionKey={entry.word}
        questionText={`What does the word "${entry.word}" mean?`}
        options={choices.map((choice) => choice.text)}
        questionNumber={index + 1}
        chosenIndex={answered ? picked : null}
        context="Word Power"
      />
      <QLine n={index + 1}>What does this word mean?</QLine>

      <div className="lhx-pn-opts is-after-q" role="group" aria-label="Choose the meaning">
        {choices.map((choice, i) => {
          let state = ''
          if (answered && choice.correct) state = 'is-ok'
          else if (answered && i === picked) state = 'is-no'
          return (
            <button
              key={choice.text}
              type="button"
              className={`lhx-pn-opt lhx-wp-opt ${state}`}
              disabled={answered}
              aria-pressed={i === picked}
              onClick={() => pick(i)}
            >
              {/* A, B, C by place, as on the exam paper and in the duel quiz.
                  Hidden from screen readers, which read the meaning itself. */}
              <span className="lhx-opt-letter" aria-hidden="true">{choiceLetter(i)}</span>
              <span className="lhx-opt-text">{choice.text}</span>
            </button>
          )
        })}
      </div>

      {answered && (
        <ZSays tone={gotIt ? 'ok' : 'no'}>
          <div className={`lhx-wp-feedback ${gotIt ? 'is-ok' : 'is-no'}`} role="status">
            <div className="lhx-wp-verdict">{gotIt ? 'Correct!' : 'Not quite. Remember this one.'}</div>
            <p className="lhx-wp-meaning">
              <strong>{entry.word}</strong> means {entry.meaning}.
            </p>
            <p className="lhx-wp-sentence">“{entry.sentence}”</p>
            {canHear(vocabularySentenceAudioUrl(entry.word)) && (
              <button type="button" className="lhx-wp-hear" onClick={() => hearSentence(entry)}>
                ▶ Hear the sentence
              </button>
            )}
            <button type="button" className="lhx-btn lhx-btn-primary lhx-btn-block lhx-wp-next" onClick={next}>
              {index + 1 >= words.length ? 'See my score' : 'Next word'}
            </button>
          </div>
        </ZSays>
      )}
    </>
  )
}

/* ── The engine ────────────────────────────────────────────────── */

export default function WordPowerGame({ game, bank = VOCABULARY_BANK, now = () => new Date() }) {
  const goUp = useGoUp('/games')
  const { currentUser } = useAuth()
  const uid = currentUser?.uid || null
  const today = useMemo(() => dayKey(now()), [now])

  // Read once at mount: the round's words must not change while it is played.
  const [progress, setProgress] = useState(() => loadProgress(uid))
  const [words, setWords] = useState(() => buildDailySet(bank, progress, today, ROUND_SIZE))
  const [screen, setScreen] = useState('play')
  const [outcome, setOutcome] = useState({ correct: 0, wrong: 0, missed: [] })
  const { saveResult, newBadges, streakResult, finish, reset } = useGameFinish()
  const [roundNo, setRoundNo] = useState(1)

  useEffect(() => {
    primeSounds()
    reportGameStart(game)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roundNo])

  const playAgain = () => {
    reset()
    setWords(buildDailySet(bank, progress, today, ROUND_SIZE))
    setRoundNo((n) => n + 1)
    setScreen('play')
  }

  const onAnswer = (word, correct) => {
    setProgress((prev) => {
      const next = recordAnswer(prev, word, correct, today)
      saveProgress(uid, next)
      return next
    })
  }

  const endRound = (result) => {
    setOutcome(result)
    if (result.correct > 0) playWin()
    setScreen('win')
    finish(roundResult({ game, ...result }))
  }

  if (!words.length) {
    return (
      <div className="lhx lhx-bare">
        <div className="lhx-page">
          <p className="lhx-wp-empty">No words are ready yet. Please check back soon.</p>
        </div>
      </div>
    )
  }

  const total = outcome.correct + outcome.wrong
  const known = countMastered(progress)

  return (
    <div className="lhx lhx-bare">
      <div className="lhx-page">
        {screen === 'play' && (
          <PlayScreen gameId={game?.id} words={words} onExit={goUp} onAnswer={onAnswer} onEnd={endRound} />
        )}
        {screen === 'win' && (
          <WinScreen
            saved={!!saveResult?.ok}
            stars={starsForScore(outcome.correct, total)}
            title="Word Power done!"
            sub={`You knew ${outcome.correct} of ${total} words.`}
            percent={(outcome.correct / total) * 100}
            score={outcome.correct * 15}
            saveNote={buildSaveNote({ signedIn: !!currentUser, saveResult, streakResult })}
            onExit={goUp}
            onPlayAgain={playAgain}
            nothingRight={outcome.correct === 0}
            study={gameStudyLink(game)}
          >
            <div className="lhx-wp-review">
              {outcome.missed.length ? (
                <>
                  <div className="lhx-wp-review-lab">These come back tomorrow:</div>
                  <ul className="lhx-wp-review-words">
                    {words.filter((w) => outcome.missed.includes(w.word)).map((w) => (
                      <li key={w.word}><b>{w.word}</b> means {w.meaning}</li>
                    ))}
                  </ul>
                </>
              ) : (
                <div className="lhx-wp-review-lab">Every word right. Well done!</div>
              )}
              {known > 0 && (
                <div className="lhx-wp-review-known">
                  Words you know: {known} of {bank.length}
                </div>
              )}
            </div>
          </WinScreen>
        )}
      </div>
      <BadgePop badges={newBadges} />
    </div>
  )
}
