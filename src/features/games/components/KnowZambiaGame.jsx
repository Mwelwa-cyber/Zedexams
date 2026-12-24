/**
 * KnowZambiaGame — the tap-to-place map engine for `type: 'map_place'`
 * games, and the fifth catalogue mechanic.
 *
 * Ported from the prototype at docs/learner/zedexams-zambia-game.html. A
 * round places the ten provinces in three waves — three, then two more,
 * then the last five — and everything already placed stays on the map in
 * grey WITH ITS NAME, because that is what the next hint points at.
 *
 * Four decisions the prototype made that survive the port intact:
 *
 *   TAP, THEN TAP. Tap a name, then tap the province. Dragging on a phone
 *   puts a finger over the target, so drag is not offered at all here —
 *   the desktop affordance is not worth a second code path on a surface
 *   that is overwhelmingly Android.
 *
 *   EVERY TARGET IS 44px. Lusaka is the smallest province and measures
 *   about 32px tall on a 360px screen, so each province carries an
 *   invisible halo that `haloRadius` switches on only when the shape
 *   itself comes up short AT THE MEASURED WIDTH — and the halos are
 *   stacked smallest-last so Lusaka wins the tap over Central.
 *
 *   A WRONG TAP TEACHES DIRECTION. It names what was tapped, then gives
 *   the hint for what was being placed. The selected name stays selected,
 *   so a second try costs one tap. Nothing is taken away.
 *
 *   CORRECT AND WRONG ARE NOT COLOURS. A placed province carries a ✓ and
 *   its name; a wrong tap flashes a ✗. The palette agrees with the glyph
 *   rather than carrying the message, which is what makes the map readable
 *   to a colour-blind learner and on a photocopied classroom projector.
 *
 * No clock (PROMPT 7b): the head's bar fills with progress through the ten
 * rather than draining. The backend contract is the shared one — the round
 * ends through useGameFinish → saveScore / badges / daily streak, with
 * reportGameStart keeping the funnel intact.
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import '../../../shared/styles/learnerTheme.css'
import '../gamesProto.css'
import { useAuth } from '../../../contexts/AuthContext'
import { gameStudyLink } from '../lib/gameStudyLinks'
import { useGameFinish } from '../hooks/useGameFinish'
import { reportGameStart } from '../services/gamesService'
import { playCorrect, playWrong, playWin, primeSounds } from '../lib/gameSounds'
import { BadgePop, GameTopBar, KeepInView, WinScreen, buildSaveNote, useRoundTop } from './protoGameChrome'
import { useGoUp } from '../../../shared/hooks/useGoBack.js'
import { ZAMBIA_FACTS, ZAMBIA_PROVINCES_GEO } from '../../../data/zambiaGeography'
import ZambiaMap from './ZambiaMap'
import { MODE_SCREENS } from './KnowZambiaModes'
import {
  anchorsBefore,
  buildGeometry,
  factFor,
  hintFor,
  modeOf,
  placeGain,
  placementsIn,
  roundResult,
  starsForScore,
  wavesFor,
} from '../lib/knowZambiaCore'

const GEO = buildGeometry(ZAMBIA_PROVINCES_GEO.provinces)
const VIEW_BOX = ZAMBIA_PROVINCES_GEO.viewBox || '0 0 100 81.5'

/* This mode says "placed" where the question modes say "correct" — an anchor
   from an earlier wave is placed too, so both read the same to a screen
   reader, which is what they are. */
const PLACE_WORDS = { ok: ', placed', anchor: ', placed', no: ', wrong' }

/* ── Play screen ───────────────────────────────────────────────── */

function PlayScreen({ game, onExit, onEnd }) {
  const waves = useMemo(() => wavesFor(game), [game])
  const total = useMemo(() => placementsIn(waves).length, [waves])

  const [waveIndex, setWaveIndex] = useState(0)
  const [placed, setPlaced] = useState({})     // code → the wave it was placed in
  const [selected, setSelected] = useState(null)
  const [wrong, setWrong] = useState(null)     // the code flashing ✗
  const [score, setScore] = useState(0)
  const [feedback, setFeedback] = useState(null)
  const round = useRef({ combo: 1, peakCombo: 1, solved: 0, misses: 0, missed: {} })
  const startedAtRef = useRef(Date.now())
  const timeouts = useRef([])
  const later = (fn, ms) => { timeouts.current.push(setTimeout(fn, ms)) }
  useEffect(() => () => timeouts.current.forEach(clearTimeout), [])

  const topRef = useRoundTop(waveIndex)

  const wave = waves[waveIndex] || []
  const remaining = wave.filter((code) => !(code in placed))
  const anchors = useMemo(() => anchorsBefore(waves, waveIndex), [waves, waveIndex])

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
      missed: Object.values(round.current.missed),
      timeSpent: Math.round((Date.now() - startedAtRef.current) / 1000),
    })
  }

  const tapName = (code) => {
    if (endedRef.current || code in placed) return
    setSelected((current) => (current === code ? null : code))
  }

  const tapProvince = (code) => {
    if (endedRef.current || wrong) return
    if (!selected) {
      setFeedback({ tone: 'say', title: 'Pick a name first', body: 'Tap one of the names below, then tap where it goes on the map.' })
      return
    }
    if (code === selected) {
      const comboNow = round.current.combo
      const gained = placeGain(comboNow)
      round.current.solved += 1
      round.current.peakCombo = Math.max(round.current.peakCombo, comboNow)
      round.current.combo = comboNow + 1
      playCorrect()
      const nextScore = score + gained
      setScore(nextScore)
      setPlaced((current) => ({ ...current, [code]: waveIndex }))
      setSelected(null)
      setFeedback({
        tone: 'ok',
        title: `${GEO[code].name} — correct`,
        body: factFor(ZAMBIA_FACTS, ZAMBIA_PROVINCES_GEO.provinces, code),
      })
      const done = round.current.solved
      if (done >= total) later(() => endRound(nextScore), 900)
      else if (remaining.length <= 1) later(() => { setWaveIndex((i) => i + 1); setFeedback(null) }, 900)
    } else {
      round.current.misses += 1
      round.current.combo = 1
      playWrong()
      setWrong(code)
      const hint = hintFor(ZAMBIA_FACTS, ZAMBIA_PROVINCES_GEO.provinces, selected)
      round.current.missed[selected] = { q: GEO[selected].name, a: hint }
      setFeedback({
        tone: 'no',
        title: `That one is ${GEO[code].name}`,
        body: `${hint} Try again. Nothing is lost.`,
      })
      later(() => setWrong(null), 800)
    }
  }

  /* An anchor is a province placed in an EARLIER wave: it keeps its name on
     the map without its ✓, because it is what the next hint points at. */
  const mapState = useMemo(() => {
    const out = {}
    for (const code of Object.keys(placed)) out[code] = placed[code] === waveIndex ? 'ok' : 'anchor'
    if (wrong) out[wrong] = 'no'
    return out
  }, [placed, waveIndex, wrong])

  return (
    <>
      <div ref={topRef} className="lhx-nt-head">
        <GameTopBar
          onExit={onExit}
          askLeave={round.current.solved > 0}
          done={round.current.solved}
          total={total}
          score={score}
          label={`Round ${waveIndex + 1} of ${waves.length}`}
          tags={['Know Zambia', 'Provinces']}
        />
        <div className="lhx-nt-goal">
          <div className="lhx-nt-goal-lab">
            {selected ? `NOW TAP WHERE ${GEO[selected].name.toUpperCase()} GOES` : 'TAP A NAME, THEN TAP WHERE IT GOES'}
          </div>
        </div>
        <div className="lhx-nt-best">
          {round.current.solved} of {total} placed · combo ×{round.current.combo}
        </div>
      </div>

      <ZambiaMap
        geo={GEO}
        provinces={ZAMBIA_PROVINCES_GEO.provinces}
        viewBox={VIEW_BOX}
        state={mapState}
        stateWords={PLACE_WORDS}
        onTapProvince={tapProvince}
      />

      <div className="lhx-kz-names">
        {wave.map((code) => {
          const done = code in placed
          return (
            <button
              key={code}
              type="button"
              className={`lhx-kz-name ${done ? 'is-done' : ''} ${selected === code ? 'is-sel' : ''}`}
              disabled={done}
              aria-pressed={selected === code}
              onClick={() => tapName(code)}
            >
              {done ? '✓ ' : ''}{GEO[code].name}
            </button>
          )
        })}
      </div>

      {/* Only a miss is brought into view: its hint is what the next try needs. */}
      <KeepInView when={wrong ? feedback?.title : ''} className="lhx-kz-feedback" aria-live="polite">
        {feedback && (
          <div className={`lhx-kz-fb is-${feedback.tone}`}>
            <div className="lhx-kz-fb-title">
              <span aria-hidden="true">{feedback.tone === 'ok' ? '✓' : feedback.tone === 'no' ? '✗' : '•'}</span>
              <span>{feedback.title}</span>
            </div>
            <div className="lhx-kz-fb-body">{feedback.body}</div>
          </div>
        )}
        {!feedback && anchors.length > 0 && (
          <div className="lhx-kz-anchor-note">
            Still on the map: {anchors.map((code) => GEO[code].name).join(', ')}
          </div>
        )}
      </KeepInView>
    </>
  )
}

/* ── The engine ────────────────────────────────────────────────── */

/**
 * What the win screen says, per mode. A round that named ceremonies and one
 * that drove to Kasama should not both report "you placed N of the ten
 * provinces" — that sentence was true of exactly one mode.
 */
function winCopy(mode, outcome) {
  const copy = modeCopy(mode, outcome)
  // More missed than right: "You know the capitals!" would not be true.
  return outcome.missed?.length > outcome.solved ? { ...copy, title: 'Keep practising!' } : copy
}

function modeCopy(mode, outcome) {
  switch (mode) {
    case 'capital':
      return { title: 'You know the capitals!', sub: `${outcome.solved} provincial ${outcome.solved === 1 ? 'capital' : 'capitals'} placed on the map.` }
    case 'journey':
      return { title: 'You made the journey!', sub: `${outcome.solved} provinces crossed, in order, without a shortcut.` }
    case 'odd':
      return { title: 'You spotted the odd ones!', sub: `${outcome.solved} of them found by what the provinces have in common.` }
    case 'neighbours':
      return { title: 'You know the neighbours!', sub: `${outcome.solved} of the eight countries that touch Zambia.` }
    case 'ceremony':
      return { title: 'You know the ceremonies!', sub: `${outcome.solved} answers about where they are held, whose they are and when.` }
    default:
      return { title: 'You know Zambia!', sub: `You placed ${outcome.solved} of the ten provinces.` }
  }
}

export default function KnowZambiaGame({ game }) {
  // The six map games are picked from the Know Zambia menu, so leaving one
  // goes back up to it: a step back when the menu is the page behind,
  // otherwise (the daily challenge, a shared link) straight to the menu.
  const goUp = useGoUp('/games/know-zambia')
  const { currentUser } = useAuth()
  const [screen, setScreen] = useState('play')
  const [outcome, setOutcome] = useState({ score: 0, solved: 0 })
  const { saveResult, newBadges, streakResult, finish, reset } = useGameFinish()
  const [roundNo, setRoundNo] = useState(1)

  /* One engine, six modes. The pack names which; a pack that names none plays
     the original place-the-province round, which is what the pack that
     shipped first does. */
  const mode = modeOf(game)
  const ModeScreen = MODE_SCREENS[mode] || PlayScreen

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
    finish(roundResult({ game, ...result }))
  }

  const copy = winCopy(mode, outcome)

  return (
    <div className="lhx lhx-bare">
      <div className="lhx-page">
        {screen === 'play' && (
          <ModeScreen game={game} geo={GEO} onExit={goUp} onEnd={endRound} />
        )}
        {screen === 'win' && (
          <WinScreen
            saved={!!saveResult?.ok}
            stars={starsForScore(outcome.score)}
            title={copy.title}
            sub={copy.sub}
            score={outcome.score}
            saveNote={buildSaveNote({ signedIn: !!currentUser, saveResult, streakResult })}
            onExit={goUp}
            exitLabel="Back to Know Zambia"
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
