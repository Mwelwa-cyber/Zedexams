/**
 * Spelling Bee challenge — the round (/games/bee/:id/play).
 *
 * Built on Spelling as it is today: the word is said aloud (the same
 * three-tier ladder — recorded file, cloud voice, device voice — through
 * spellingSpeech), "Hear it again", and the sentence with the word left out.
 * The learner types on a 26-letter keyboard (or their own), one slot per
 * letter, and nothing is judged until "Check my spelling". A missed word
 * does not put anyone out: all 10 are spelled, then the round is sent and
 * the SERVER marks it against its own copy of the words.
 *
 * `?practise=1` replays just the words the learner missed, with nothing
 * sent and nothing scored.
 *
 * Mounted bare (outside the learner shell) like the other play screens, so
 * the phone's bottom bar does not sit on top of the keyboard. Progress
 * through a round is kept on the device (safeStorage), so a reload mid-round
 * picks up at the same word; it is cleared when the round is sent. It is kept
 * per learner: both players of a challenge can share one phone.
 */
import { useCallback, useEffect, useMemo, useRef, useState, useLayoutEffect } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import '../../../shared/styles/learnerTheme.css'
import '../gamesProto.css'
import '../spellingBee.css'
import { useAuth } from '../../../contexts/AuthContext'
import SeoHelmet from '../../../shared/components/SeoHelmet'
import { bundledAudioUrl } from '../../../data/spellingRecordings'
import { speakWord, speechAvailable, stopSpeech, warmWord } from '../lib/spellingSpeech'
import { playCorrect, playWrong } from '../lib/gameSounds'
import { loadBeeChallenge, submitBeeRound } from '../services/spellingBeeService'
import { isRight, normaliseAnswer, reasonText, splitSentence } from '../lib/spellingBeeCore'
import { readJson, removeKey, writeJson } from '../../../shared/utils/safeStorage'
import LearnerLoading from '../../../shared/components/LearnerLoading'
import { useGoUp } from '../../../shared/hooks/useGoBack.js'
import { GameTopBar, ZSays } from '../components/protoGameChrome'
import SignInButton from '../components/SignInButton'

const LETTERS = 'abcdefghijklmnopqrstuvwxyz'.split('')
const progressKey = (id, uid) => `zedexams:spelling-bee:${id}:${uid}`

function readProgress(id, uid, count) {
  const saved = readJson(progressKey(id, uid), null)
  if (!saved || !Array.isArray(saved.answers)) return []
  return saved.answers.slice(0, count).map((a) => normaliseAnswer(a))
}

export default function SpellingBeePlay() {
  const { challengeId } = useParams()
  const [params] = useSearchParams()
  const practise = params.get('practise') === '1'
  const navigate = useNavigate()
  // ✕ goes back to the challenge rather than putting a second copy of it on
  // top. The words already spelled are kept on this device, so it never asks.
  const leave = useGoUp(`/games/bee/${challengeId}`)
  const { currentUser } = useAuth()
  const uid = currentUser?.uid || null

  const [view, setView] = useState(null)
  const [error, setError] = useState('')
  const [answers, setAnswers] = useState([])
  const [typed, setTyped] = useState('')
  const [checked, setChecked] = useState(null) // null | {right:boolean}
  const [sending, setSending] = useState(false)
  const [practiseDone, setPractiseDone] = useState(false)
  const nextRef = useRef(null)

  useEffect(() => {
    if (!currentUser) return undefined
    let live = true
    loadBeeChallenge(challengeId)
      .then((res) => { if (live) setView(res.challenge) })
      .catch((err) => { if (live) setError(reasonText(err.reason)) })
    return () => { live = false; stopSpeech() }
  }, [challengeId, currentUser])

  const words = useMemo(() => {
    if (!view) return []
    if (practise) return (view.myWords || []).filter((w) => !w.right)
    return view.words || []
  }, [view, practise])

  // Resume a round left part-way (a reload, a dropped connection).
  useEffect(() => {
    if (!view || practise || !words.length) return
    setAnswers(readProgress(view.id, uid, words.length))
  }, [view, uid, practise, words.length])

  const index = Math.min(answers.length, Math.max(words.length - 1, 0))
  const item = words[index] || null
  const finished = words.length > 0 && answers.length >= words.length
  const audioUrl = item ? bundledAudioUrl(item.word) : ''
  const letters = item ? normaliseAnswer(item.word).length : 0

  const hear = useCallback(() => {
    if (item) speakWord(item.word, { audioUrl })
  }, [item, audioUrl])

  // Say each word as it arrives, and warm the next one.
  useEffect(() => {
    if (!item || finished) return undefined
    const t = setTimeout(() => speakWord(item.word, { audioUrl }), 350)
    const after = words[index + 1]
    if (after) warmWord(after.word, { audioUrl: bundledAudioUrl(after.word), cloud: true })
    return () => clearTimeout(t)
  }, [item, finished, audioUrl, words, index])

  const send = useCallback(async (all) => {
    if (practise) { setPractiseDone(true); return }
    setSending(true)
    try {
      await submitBeeRound(challengeId, all)
      removeKey(progressKey(challengeId, uid))
      navigate(`/games/bee/${challengeId}`, { replace: true })
    } catch (err) {
      setError(reasonText(err.reason))
      setSending(false)
    }
  }, [practise, challengeId, uid, navigate])

  // A reload after the last word but before the round reached the server
  // leaves every answer saved on the device and nothing sent. Send it once,
  // here, or the screen waits on "Sending your round…" for ever. A retry the
  // server already has is harmless: it hands back the challenge as it stands.
  const resent = useRef(false)
  useEffect(() => {
    if (practise || !view || !finished || sending || error || resent.current) return
    resent.current = true
    send(answers)
  }, [practise, view, finished, sending, error, answers, send])

  const check = useCallback(() => {
    if (!item || checked || !typed) return
    const right = isRight(item.word, typed)
    setChecked({ right })
    if (right) playCorrect(); else playWrong()
  }, [item, checked, typed])

  const next = useCallback(() => {
    if (!checked) return
    const all = [...answers, typed]
    setAnswers(all)
    if (!practise) writeJson(progressKey(challengeId, uid), { answers: all })
    if (all.length >= words.length) { send(all); return }
    // Cleared together with the move to the next word. Clearing in an effect
    // after it is drawn would wipe a letter tapped straight away.
    setTyped('')
    setChecked(null)
  }, [checked, answers, typed, practise, challengeId, uid, words.length, send])

  const press = useCallback((ch) => {
    if (checked) return
    setTyped((t) => (t.length >= letters ? t : t + ch))
  }, [checked, letters])
  const rubOut = useCallback(() => { if (!checked) setTyped((t) => t.slice(0, -1)) }, [checked])

  // A real keyboard works too: letters, Backspace, Enter. Only while a word is
  // on the screen, and Enter on a focused link or button is left to it.
  // A layout effect, so the first key pressed as the word appears is not lost.
  const playing = Boolean(currentUser && item) && !error && !finished && !sending && !practiseDone
  useLayoutEffect(() => {
    if (!playing) return undefined
    const onKey = (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return
      if (e.target && ['INPUT', 'TEXTAREA'].includes(e.target.tagName)) return
      const key = e.key
      if (key === 'Enter' && e.target?.closest?.('a, button')) return
      if (/^[a-zA-Z]$/.test(key)) { press(key.toLowerCase()); e.preventDefault() }
      else if (key === 'Backspace') { rubOut(); e.preventDefault() }
      else if (key === 'Enter') { if (checked) next(); else check(); e.preventDefault() }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [playing, press, rubOut, check, next, checked])

  useEffect(() => { if (checked) nextRef.current?.focus() }, [checked])

  const page = (children) => (
    // Mounted bare, outside the learner shell: `lhx-bare` keeps the round
    // centred on a computer (there is no sidebar to make room for).
    <div className="lhx lhx-bare">
      <SeoHelmet title="Spelling Bee" path="/games/bee" noIndex />
      <div className="lhx-page bee-page bee-play">{children}</div>
    </div>
  )

  if (!currentUser) {
    return page(<div className="bee-card bee-centre"><p className="bee-sub">Sign in to play.</p><SignInButton to={`/games/bee/${challengeId}`} /></div>)
  }
  if (error) {
    return page(<div className="bee-card bee-centre" role="alert"><p className="bee-sub">{error}</p><Link to={`/games/bee/${challengeId}`} className="lhx-btn lhx-btn-primary lhx-btn-block">Back to the challenge</Link></div>)
  }
  if (!view) return page(<div className="bee-card"><LearnerLoading shape="list" label="Getting your words ready…" /></div>)
  if (!words.length) {
    return page(<div className="bee-card bee-centre"><p className="bee-sub">{practise ? 'No missed words to practise.' : 'This round is not open to play.'}</p><Link to={`/games/bee/${challengeId}`} className="lhx-btn lhx-btn-primary lhx-btn-block">Back to the challenge</Link></div>)
  }
  if (practiseDone) {
    return page(<div className="bee-card bee-centre"><h1 className="bee-title">Practice done</h1><p className="bee-sub">Well done for going over the words you missed.</p><Link to={`/games/bee/${challengeId}`} className="lhx-btn lhx-btn-primary lhx-btn-block">Back to the challenge</Link></div>)
  }
  if (finished || sending) {
    return page(<div className="bee-card bee-centre" role="status"><p className="bee-sub">Sending your round…</p><div className="lhx-skel" style={{ height: 10, borderRadius: 99 }} /></div>)
  }

  const gap = splitSentence(item.sentence)
  const rightSoFar = answers.filter((a, i) => isRight(words[i]?.word, a)).length

  return page(
    <>
      {/* The same top bar as every other game. No score in it: a bee's
          points are for the result (win, draw, taking part), not per word. */}
      <div className="bee-top">
        <GameTopBar
          onExit={leave}
          done={answers.length}
          total={words.length}
          label={`Word ${index + 1} of ${words.length}`}
          tags={[practise ? 'Practise' : 'Spelling Bee', practise ? '' : `against ${view.theirName}`]}
        />
      </div>
      <ol className="bee-dots" aria-hidden="true">
        {words.map((w, i) => (
          <li key={w.word} className={i < answers.length ? (isRight(w.word, answers[i]) ? 'is-right' : 'is-miss') : (i === index ? 'is-now' : '')} />
        ))}
      </ol>
      {!practise && answers.length > 0 && <div className="bee-sub bee-centre-text">{rightSoFar} right so far</div>}

      <div className="bee-card bee-centre">
        <div className="bee-hear">
          <button type="button" className="lhx-btn lhx-btn-second" onClick={hear} disabled={!speechAvailable()}>🔊 Hear the word</button>
          <button type="button" className="lhx-btn lhx-btn-second" onClick={hear} disabled={!speechAvailable()}>Hear it again</button>
        </div>
        <div className="bee-label">The sentence, with the word left out</div>
        <p className="bee-sentence">
          {gap.before}<span className="bee-gap" aria-label="missing word">{'\u00a0'.repeat(8)}</span>{gap.after}
        </p>
      </div>

      <div className="bee-card">
        <div className="bee-label">Your word <span className="bee-sub">· {letters} letters</span></div>
        <div className={`bee-slots${checked ? (checked.right ? ' is-right' : ' is-miss') : ''}`} aria-live="polite" aria-label={`Your spelling: ${typed || 'empty'}`}>
          {Array.from({ length: letters }, (_, i) => (
            <span key={i} className={i < typed.length ? 'is-filled' : ''}>{typed[i] || ''}</span>
          ))}
        </div>
        {checked && (
          // Z says it, as in every other game.
          <ZSays tone={checked.right ? 'ok' : 'no'}>
            <div className={checked.right ? 'bee-verdict is-right' : 'bee-verdict is-miss'} role="status">
              {checked.right ? 'Right!' : <>Not quite. It is spelled <b>{item.word}</b>.</>}
            </div>
          </ZSays>
        )}
      </div>

      {!checked ? (
        <>
          <div className="bee-label bee-centre-text">All 26 letters · Use a letter as often as you need</div>
          <div className="bee-keys">
            {LETTERS.map((ch) => (
              <button key={ch} type="button" className="bee-key" onClick={() => press(ch)} aria-label={`Letter ${ch}`}>{ch}</button>
            ))}
          </div>
          <div className="bee-two">
            <button type="button" className="lhx-btn lhx-btn-second" onClick={rubOut} disabled={!typed}>Rub out</button>
            <button type="button" className="lhx-btn lhx-btn-primary" onClick={check} disabled={!typed}>Check my spelling</button>
          </div>
        </>
      ) : (
        <button ref={nextRef} type="button" className="lhx-btn lhx-btn-primary lhx-btn-block" onClick={next}>
          {answers.length + 1 >= words.length ? (practise ? 'Finish' : 'Send my round') : 'Next word'}
        </button>
      )}
      {!practise && <p className="bee-note bee-centre-text">A missed word does not put you out. You spell all {words.length}.</p>}
    </>,
  )
}
