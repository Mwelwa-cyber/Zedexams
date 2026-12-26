/**
 * Label It — Grade 7 labelling game (`type: 'label_diagram'`).
 *
 * The learner picks a diagram (a map of Zambia, a flower, the digestive
 * system), puts each name in its box and presses Check. Wrong boxes turn red;
 * the learner fixes them and checks again until every box is right. The map
 * then asks exam-style questions about letters on the map, the way the last
 * part of the ECZ Grade 7 Social Studies paper does.
 *
 * Both ways of placing a name work everywhere: drag the name onto a box, or
 * tap the name and then tap the box. Tapping a filled box sends its name back
 * to the bank. Keyboard users get the tap path (Enter on a name, then on a box).
 *
 * The diagrams are src/data/labelDiagramBank.js. Placing, marking, scoring and
 * the map's geometry are lib/labelItCore.js. One diagram is one round, and the
 * round's score is saved through useGameFinish like every other game.
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import '../../../shared/styles/learnerTheme.css'
import '../gamesProto.css'
import { useAuth } from '../../../contexts/AuthContext'
import { useGoUp } from '../../../shared/hooks/useGoBack.js'
import useBackHandler from '../../../shared/hooks/useBackHandler'
import LearnerPageTop from '../../../shared/components/LearnerPageTop'
import { gameStudyLink } from '../lib/gameStudyLinks'
import { useGameFinish } from '../hooks/useGameFinish'
import { reportGameStart } from '../services/gamesService'
import { playCorrect, playWrong, playWin, primeSounds } from '../lib/gameSounds'
import { LABEL_DIAGRAMS, MAP_VIEWBOX } from '../../../data/labelDiagramBank'
import { ZAMBIA_FACTS, ZAMBIA_PHYSICAL, ZAMBIA_PROVINCES_GEO } from '../../../data/zambiaGeography'
import {
  POINTS_PER_ANSWER,
  SLOT,
  allPlaced,
  chooserProgress,
  clearSlot,
  featurePoint,
  mapLayers,
  markPlacement,
  placeLabel,
  readDone,
  roundResult,
  slotLayout,
  starsFor,
  subjectTag,
  unplacedItems,
} from '../lib/labelItCore'
import { BadgePop, GameTopBar, WinScreen, buildSaveNote, ZSays, QLine } from './protoGameChrome'
import { showTop } from '../lib/showTop'
import GameTools from './GameTools'
import { learnerProgressKey } from '../lib/learnerProgressStore'

const DEFAULT_MAP_DATA = { geo: ZAMBIA_PROVINCES_GEO, facts: ZAMBIA_FACTS, physical: ZAMBIA_PHYSICAL }
const DRAG_START_PX = 6
// The dragged copy of a name hangs off <body>, outside the .lhx root where
// these colours are set, so it takes them from the name it was copied from.
const GHOST_TOKENS = ['--lhx-card', '--lhx-line', '--lhx-ink', '--lhx-indigo-soft', '--lhx-indigo-text']

/* ── The map ───────────────────────────────────────────────────── */

function ZambiaLabelMap({ mapData, items = [], letters = [], ariaLabel }) {
  const layers = useMemo(() => mapLayers(mapData), [mapData])
  const vb = MAP_VIEWBOX
  return (
    <svg
      className="lhx-li-map"
      viewBox={`${vb.x} ${vb.y} ${vb.w} ${vb.h}`}
      role="img"
      aria-label={ariaLabel}
    >
      {layers.provinces.map((p, i) => (
        <path key={p.code} d={p.d} className={i % 2 ? 'lhx-li-land lhx-li-land-b' : 'lhx-li-land'} />
      ))}
      {layers.rivers.map((r) => (
        <polyline key={r.id} points={r.points} className={r.id === 'zambezi' ? 'lhx-li-river is-main' : 'lhx-li-river'} />
      ))}
      {layers.lakes.map((l) => (
        <ellipse
          key={l.id}
          cx={l.x}
          cy={l.y}
          rx={l.rx}
          ry={l.ry}
          transform={`rotate(${l.rot} ${l.x} ${l.y})`}
          className="lhx-li-lake"
        />
      ))}
      {/* North arrow, as on the exam map. */}
      <g transform="translate(97 71)" className="lhx-li-north" aria-hidden="true">
        <path d="M0 -6 L2 2 L0 0.6 L-2 2Z" />
        <text y="-7.5" textAnchor="middle">N</text>
      </g>
      {items.map((item) => {
        const at = featurePoint(item.at, mapData)
        if (!at) return null
        return (
          <g key={item.id} aria-hidden="true">
            <line x1={at[0]} y1={at[1]} x2={item.box[0]} y2={item.box[1]} className="lhx-li-leader" />
            <circle cx={at[0]} cy={at[1]} r="1.1" className="lhx-li-dot" />
          </g>
        )
      })}
      {letters.map((l) => {
        const at = featurePoint(l.at, mapData)
        if (!at) return null
        const lift = l.lift || 0
        return (
          <g key={l.letter} aria-hidden="true">
            {lift > 0 && <line x1={at[0]} y1={at[1]} x2={at[0]} y2={at[1] - lift} className="lhx-li-leader" />}
            {lift > 0 && <circle cx={at[0]} cy={at[1]} r="0.9" className="lhx-li-dot" />}
            <circle cx={at[0]} cy={at[1] - lift} r="3" className="lhx-li-letter-bg" />
            <text x={at[0]} y={at[1] - lift + 1.25} textAnchor="middle" className="lhx-li-letter">{l.letter}</text>
          </g>
        )
      })}
    </svg>
  )
}

function MapKey() {
  return (
    <div className="lhx-li-key" aria-hidden="true">
      <span><i className="lhx-li-key-lake" />Lake</span>
      <span><i className="lhx-li-key-river" />River</span>
      <span><i className="lhx-li-key-land" />Province</span>
    </div>
  )
}

/* ── Labelling ─────────────────────────────────────────────────── */

// Sizes come from slotLayout, which keeps the boxes apart on a 320px phone.
// The text is sized in cqi, against the picture (.lhx-li-fig is the
// container); a browser without cqi keeps the CSS's small fixed size.
function boxStyle(layout, itemId) {
  const box = layout.boxes[itemId]
  const height = `min(${layout.height}%, ${SLOT.maxHeight}px)`
  return {
    left: `${box.left}%`,
    top: `calc(${box.middle}% - ${height} / 2)`,
    width: `${layout.width}%`,
    height,
    fontSize: `min(${SLOT.maxFont}px, ${layout.font}cqi)`,
  }
}

function LabelScreen({ diagram, mapData, onExit, onDone }) {
  const items = diagram.items
  const byId = useMemo(() => Object.fromEntries(items.map((i) => [i.id, i])), [items])
  const layout = useMemo(() => slotLayout(diagram, MAP_VIEWBOX), [diagram])
  const [placed, setPlaced] = useState({})
  const [selected, setSelected] = useState(null)
  const [marks, setMarks] = useState(null)
  const [firstRight, setFirstRight] = useState(null)
  const [overSlot, setOverSlot] = useState(null)
  // A phone's own choice, off until asked for: the whole picture comes first.
  const [zoomed, setZoomed] = useState(false)
  const drag = useRef(null)
  // A drag ends in a pointerup that some browsers follow with a click on the
  // name; that click must not also select it. A time window rather than a
  // flag, because a phone often sends no click after a drag at all.
  const suppressClickUntil = useRef(0)

  const bank = unplacedItems(items, placed)
  const result = marks ? markPlacement(items, placed) : null
  const ready = allPlaced(items, placed)

  useEffect(() => () => drag.current?.ghost?.remove(), [])

  const put = (slotId, itemId) => {
    setPlaced((prev) => placeLabel(prev, slotId, itemId))
    setSelected(null)
    setMarks(null)
  }

  const tapSlot = (slotId) => {
    if (selected) {
      put(slotId, selected)
      return
    }
    if (placed[slotId]) {
      setPlaced((prev) => clearSlot(prev, slotId))
      setMarks(null)
    }
  }

  // From the "Your labels" list: the same as tapping a filled box with no
  // name picked. The other marks stay, so the learner can clear every red
  // name one after another and still see which are which.
  const takeBack = (slotId) => {
    setSelected(null)
    setPlaced((prev) => clearSlot(prev, slotId))
    setMarks((prev) => (prev ? { ...prev, [slotId]: 'empty' } : prev))
  }

  const tapChip = (itemId) => {
    if (Date.now() < suppressClickUntil.current) return
    setSelected((s) => (s === itemId ? null : itemId))
  }

  const onChipPointerDown = (e, itemId) => {
    if (e.button !== undefined && e.button !== 0) return
    drag.current = { itemId, el: e.currentTarget, x: e.clientX, y: e.clientY, ghost: null, over: null }
    e.currentTarget.setPointerCapture?.(e.pointerId)
  }

  const onChipPointerMove = (e) => {
    const d = drag.current
    if (!d) return
    if (!d.ghost) {
      if (Math.hypot(e.clientX - d.x, e.clientY - d.y) < DRAG_START_PX) return
      const ghost = d.el.cloneNode(true)
      ghost.classList.add('lhx-li-ghost')
      ghost.removeAttribute('id')
      ghost.setAttribute('aria-hidden', 'true')
      const computed = window.getComputedStyle(d.el)
      for (const token of GHOST_TOKENS) {
        const value = computed.getPropertyValue(token)
        if (value) ghost.style.setProperty(token, value)
      }
      ghost.style.fontFamily = computed.fontFamily
      document.body.appendChild(ghost)
      d.ghost = ghost
    }
    d.ghost.style.left = `${e.clientX}px`
    d.ghost.style.top = `${e.clientY}px`
    const under = document.elementFromPoint?.(e.clientX, e.clientY)?.closest?.('[data-slot]')
    const slot = under?.getAttribute('data-slot') || null
    if (slot !== d.over) {
      d.over = slot
      setOverSlot(slot)
    }
  }

  const onChipPointerUp = (cancelled) => {
    const d = drag.current
    drag.current = null
    if (!d?.ghost) return
    d.ghost.remove()
    suppressClickUntil.current = Date.now() + 400
    setOverSlot(null)
    if (!cancelled && d.over) put(d.over, d.itemId)
  }

  const check = () => {
    const r = markPlacement(items, placed)
    setMarks(r.marks)
    if (firstRight === null) setFirstRight(r.correct)
    if (r.allRight) playCorrect()
    else playWrong()
  }

  const score = (firstRight ?? 0) * POINTS_PER_ANSWER

  return (
    <>
      <div className="lhx-nt-head">
        <GameTopBar
          onExit={onExit}
          askLeave={Object.keys(placed).length > 0}
          done={Object.keys(placed).length}
          total={items.length}
          score={score}
          label={`${Object.keys(placed).length} of ${items.length} names placed`}
          tags={['Label It', diagram.title]}
        />
        <div className="lhx-nt-best">{diagram.prompt}</div>
      </div>

      {diagram.kind === 'map' && <MapKey />}
      {/* The frame a phone slides the bigger picture inside. It does nothing
          until `is-in`, and nothing at all on a wide screen. */}
      <div className={`lhx-li-zoom ${zoomed ? 'is-in' : ''}`}>
        <div className={`lhx-li-fig ${diagram.kind === 'map' ? 'is-map' : ''}`}>
          {diagram.kind === 'map' ? (
            <ZambiaLabelMap mapData={mapData} items={items} ariaLabel={diagram.alt} />
          ) : (
            <img src={diagram.src} width={diagram.width} height={diagram.height} alt={diagram.alt} draggable={false} />
          )}
          {items.map((item) => {
            const inBox = placed[item.id]
            const mark = marks?.[item.id]
            const cls = [
              'lhx-li-slot',
              inBox ? 'is-filled' : '',
              mark === 'ok' ? 'is-ok' : '',
              mark === 'no' ? 'is-no' : '',
              overSlot === item.id ? 'is-over' : '',
              selected ? 'is-armed' : '',
              `mark-${layout.boxes[item.id].markSide}`,
            ].filter(Boolean).join(' ')
            const markWord = mark === 'ok' ? ', correct' : mark === 'no' ? ', wrong' : ''
            return (
              <button
                key={item.id}
                type="button"
                data-slot={item.id}
                className={cls}
                style={boxStyle(layout, item.id)}
                aria-label={inBox ? `Box holding ${byId[inBox].label}${markWord}` : 'Empty box'}
                onClick={() => tapSlot(item.id)}
              >
                {mark === 'ok' && <span className="lhx-li-mark" aria-hidden="true">✓</span>}
                {mark === 'no' && <span className="lhx-li-mark" aria-hidden="true">✗</span>}
                {inBox ? byId[inBox].label : ''}
              </button>
            )
          })}
        </div>
      </div>

      {/* PHONES ONLY (the stylesheet hides both on a wide screen). On a 360px
          phone the boxes on a busy picture are about 17px tall with 9px
          names: readable, and hard for a finger. They cannot simply be made
          bigger, because where each box sits is fixed by the lines drawn on
          the picture. So the PICTURE is made bigger, and slides sideways. */}
      <button
        type="button"
        className="lhx-li-zoom-btn"
        aria-pressed={zoomed}
        onClick={() => setZoomed((z) => !z)}
      >
        {zoomed ? 'See the whole picture' : 'Make the picture bigger'}
      </button>
      {zoomed && (
        <p className="lhx-li-zoom-hint" role="status">Slide the picture sideways to see the rest of it.</p>
      )}

      <div className="lhx-li-bank" role="group" aria-label="Names to place">
        {bank.length ? (
          bank.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`lhx-li-chip ${selected === item.id ? 'is-selected' : ''}`}
              aria-pressed={selected === item.id}
              onClick={() => tapChip(item.id)}
              onPointerDown={(e) => onChipPointerDown(e, item.id)}
              onPointerMove={onChipPointerMove}
              onPointerUp={() => onChipPointerUp(false)}
              onPointerCancel={() => onChipPointerUp(true)}
            >
              {item.label}
            </button>
          ))
        ) : (
          <p className="lhx-li-bank-done">Every name is in a box.</p>
        )}
      </div>

      {/* After a check, the same verdict as the boxes, as a list. On a phone
          the boxes are small: a red name here is a big thing to tap, and
          tapping it takes that name back exactly as tapping its box does. */}
      {result && !result.allRight && (
        <section className="lhx-li-yours" aria-label="Your labels">
          <p className="lhx-li-yours-h">
            Your labels
            <span className="lhx-li-yours-n">{result.correct} right, {result.total - result.correct} to fix</span>
          </p>
          <ul className="lhx-li-yours-list">
            {items.filter((item) => placed[item.id]).map((item) => {
              const name = byId[placed[item.id]].label
              return marks?.[item.id] === 'ok' ? (
                <li key={item.id} className="lhx-li-yours-item is-ok">
                  <span aria-hidden="true">✓ </span>{name}<span className="lhx-sr-only">, right</span>
                </li>
              ) : (
                <li key={item.id}>
                  <button
                    type="button"
                    className="lhx-li-yours-item is-no"
                    aria-label={`${name}, wrong. Tap to take this name back`}
                    onClick={() => takeBack(item.id)}
                  >
                    <span aria-hidden="true">✗ </span>{name}
                  </button>
                </li>
              )
            })}
          </ul>
        </section>
      )}
      {result && !result.allRight && (
        <p className="lhx-li-score is-no" role="status">
          You got {result.correct} of {result.total}. Tap a red name or its box to take it back, then check again.
        </p>
      )}
      {result?.allRight && (
        <p className="lhx-li-score is-ok" role="status">Every box is right. Well done!</p>
      )}

      {result?.allRight ? (
        <button type="button" className="lhx-li-go" onClick={() => onDone(firstRight ?? 0)}>
          {diagram.questions?.length ? 'Answer the map questions' : 'See my score'}
        </button>
      ) : (
        <button type="button" className="lhx-li-go" disabled={!ready} onClick={check}>
          {ready ? 'Check my answers' : 'Place every name, then check'}
        </button>
      )}
    </>
  )
}

/* ── Map questions ─────────────────────────────────────────────── */

function QuestionScreen({ gameId, diagram, mapData, onExit, scoreSoFar, onEnd }) {
  const questions = diagram.questions
  const [index, setIndex] = useState(0)
  const [picked, setPicked] = useState(null)
  const tally = useRef({ right: 0, streak: 0, best: 0, missed: [] })
  const [right, setRight] = useState(0)

  const q = questions[index]
  const answered = picked !== null
  const gotIt = answered && q.options[picked] === q.answer

  const pick = (i) => {
    if (answered) return
    setPicked(i)
    const t = tally.current
    if (q.options[i] === q.answer) {
      t.right += 1
      t.streak += 1
      t.best = Math.max(t.best, t.streak)
      setRight(t.right)
      playCorrect()
    } else {
      t.streak = 0
      t.missed.push({ q: q.question, a: q.answer })
      playWrong()
    }
  }

  const next = () => {
    if (index + 1 >= questions.length) {
      onEnd({ questionsRight: tally.current.right, bestStreak: tally.current.best, missed: tally.current.missed })
      return
    }
    setIndex((n) => n + 1)
    setPicked(null)
  }

  return (
    <>
      <div className="lhx-nt-head">
        <GameTopBar
          onExit={onExit}
          askLeave
          done={index + (answered ? 1 : 0)}
          total={questions.length}
          score={scoreSoFar + right * POINTS_PER_ANSWER}
          label={`Question ${index + 1} of ${questions.length}`}
          tags={['Label It', 'Study the map']}
        />
      </div>

      <div className="lhx-li-fig is-map is-small">
        <ZambiaLabelMap
          mapData={mapData}
          letters={diagram.letters}
          ariaLabel="A map of Zambia with the letters P, C, L and M marking places"
        />
      </div>

      <GameTools
        gameId={gameId}
        questionKey={`${diagram.id}-q${index + 1}`}
        questionText={q.question}
        options={q.options}
        questionNumber={index + 1}
        chosenIndex={answered ? picked : null}
        context={`Label It · ${diagram.title || ''}`}
      />

      <div className="lhx-li-q">
        {q.exam && <span className="lhx-li-tag">Like the exam</span>}
        <QLine n={index + 1} className="lhx-li-q-text">{q.question}</QLine>
      </div>

      <div className="lhx-pn-opts is-after-q" role="group" aria-label="Choose your answer">
        {q.options.map((option, i) => {
          let state = ''
          if (answered && option === q.answer) state = 'is-ok'
          else if (answered && i === picked) state = 'is-no'
          // Words, not colour alone, say which answer is which after a miss.
          const tag = !answered || gotIt ? '' : state === 'is-ok' ? 'Right answer' : state === 'is-no' ? 'Your answer' : ''
          return (
            <button
              key={option}
              type="button"
              className={`lhx-pn-opt lhx-wp-opt ${state}`}
              disabled={answered}
              aria-pressed={i === picked}
              onClick={() => pick(i)}
            >
              <span className="lhx-opt-letter" aria-hidden="true">{'ABCD'[i] || '•'}</span>
              <span className="lhx-opt-text">
                {option}
                {tag && <>{' '}<span className="lhx-pn-tag">{tag}</span></>}
              </span>
            </button>
          )
        })}
      </div>

      {answered && (
        <ZSays tone={gotIt ? 'ok' : 'no'}>
          <div className={`lhx-wp-feedback ${gotIt ? 'is-ok' : 'is-no'}`} role="status">
            <div className="lhx-wp-verdict">{gotIt ? 'Correct!' : `Not quite. The answer is ${q.answer}.`}</div>
            <p className="lhx-wp-meaning">{q.why}</p>
            <button type="button" className="lhx-btn lhx-btn-primary lhx-btn-block lhx-wp-next" onClick={next}>
              {index + 1 >= questions.length ? 'See my score' : 'Next question'}
            </button>
          </div>
        </ZSays>
      )}
    </>
  )
}

/* ── Choosing a diagram ────────────────────────────────────────── */

function ChooseScreen({ diagrams, done, onPick, onExit }) {
  const progress = chooserProgress(diagrams, done)
  return (
    <>
      <div className="lhx-nt-head" ref={showTop}>
        <LearnerPageTop back={{ label: 'Back to Games', go: onExit }} title="Label It" sub="Pick a picture to label." />
      </div>

      {/* How far the learner is through the pictures, and how to play. */}
      <div className="lhx-li-prog">
        <div className="lhx-li-prog-row">
          <span>{progress.finished} of {progress.total} pictures done</span>
          <span aria-label={`${progress.stars} of ${progress.starsTotal} stars`}>⭐ {progress.stars} of {progress.starsTotal}</span>
        </div>
        <div
          className="lhx-li-prog-bar"
          role="progressbar"
          aria-label="Pictures done"
          aria-valuemin={0}
          aria-valuemax={progress.total}
          aria-valuenow={progress.finished}
        >
          <i style={{ width: `${progress.total ? (progress.finished / progress.total) * 100 : 0}%` }} />
        </div>
        <p className="lhx-li-how">Tap a name, then tap its box. You can also drag a name to its box.</p>
      </div>

      <div className="lhx-li-cards">
        {diagrams.map((d) => {
          const stars = done[d.id]
          const status = stars ? 'Done' : d.id === progress.nextId ? 'Up next' : 'Open'
          const tag = subjectTag(d.subject)
          return (
            <button key={d.id} type="button" className={`lhx-li-card is-${d.subject}`} onClick={() => onPick(d.id)}>
              <span className="lhx-li-card-top">
                {tag && <span className="lhx-li-card-subject">{tag}</span>}
                <span className={`lhx-li-card-status ${stars ? 'is-done' : status === 'Up next' ? 'is-next' : ''}`}>{status}</span>
              </span>
              <span className="lhx-li-card-title">{d.title}</span>
              <span className="lhx-li-card-sub">
                {d.items.length} names to place
                {d.questions?.length ? `, then ${d.questions.length} exam-style question${d.questions.length === 1 ? '' : 's'}` : ''}
              </span>
              <span className="lhx-li-card-foot">
                {stars ? (
                  <span className="lhx-li-card-done" aria-label={`Done, ${stars} of 3 stars`}>
                    {'⭐'.repeat(stars)}{'☆'.repeat(3 - stars)}
                  </span>
                ) : (
                  <span className="lhx-li-card-new">Not played yet</span>
                )}
                <span className="lhx-li-card-play" aria-hidden="true">{stars ? 'Play again' : 'Play'} ▸</span>
              </span>
            </button>
          )
        })}
      </div>
    </>
  )
}

/** Where this learner's best stars per picture are kept on the device. */
const DONE_KEY = 'zedexams:labelit:done'

function loadDone(gameId, uid) {
  try {
    return readDone(window.localStorage.getItem(learnerProgressKey(`${DONE_KEY}:${gameId || 'game'}`, uid)))
  } catch {
    return {}
  }
}

function saveDone(gameId, uid, done) {
  try {
    window.localStorage.setItem(learnerProgressKey(`${DONE_KEY}:${gameId || 'game'}`, uid), JSON.stringify(done))
  } catch {
    /* A full or blocked store: the stars still show until the page closes. */
  }
}

/* ── The engine ────────────────────────────────────────────────── */

export default function LabelItGame({ game, diagrams = LABEL_DIAGRAMS, mapData = DEFAULT_MAP_DATA }) {
  const goUp = useGoUp('/games')
  const { currentUser } = useAuth()
  const [screen, setScreen] = useState('choose')
  const [diagramId, setDiagramId] = useState(null)
  const [labelsRight, setLabelsRight] = useState(0)
  const [outcome, setOutcome] = useState(null)
  // Best stars per picture, kept on the device for this learner, so "1 of 3
  // pictures done" is still true the next time the game is opened.
  const uid = currentUser?.uid || null
  const [done, setDone] = useState(() => loadDone(game?.id, uid))
  // Auth can settle after the game mounts, and a shared phone changes hands.
  useEffect(() => { setDone(loadDone(game?.id, uid)) }, [game?.id, uid])
  const startedAt = useRef(Date.now())
  const { saveResult, newBadges, streakResult, finish, reset } = useGameFinish()

  const diagram = diagrams.find((d) => d.id === diagramId) || null

  useEffect(() => {
    primeSounds()
    reportGameStart(game)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const pick = (id) => {
    reset()
    setDiagramId(id)
    setLabelsRight(0)
    setOutcome(null)
    startedAt.current = Date.now()
    setScreen('label')
  }

  const endRound = ({ labels, questionsRight = 0, bestStreak = 0, missed = [] }) => {
    const result = roundResult({
      game,
      labelsRight: labels,
      labelsTotal: diagram.items.length,
      questionsRight,
      questionsTotal: diagram.questions?.length || 0,
      bestStreak,
      timeSpent: Math.round((Date.now() - startedAt.current) / 1000),
    })
    const total = result.correct + result.wrong
    const stars = starsFor(result.correct, total)
    setOutcome({ ...result, total, stars, missed })
    const kept = { ...done, [diagram.id]: Math.max(done[diagram.id] || 0, stars) }
    setDone(kept)
    saveDone(game?.id, uid, kept)
    if (result.correct > 0) playWin()
    setScreen('win')
    finish(result)
  }

  const labelled = (right) => {
    setLabelsRight(right)
    if (diagram.questions?.length) setScreen('questions')
    else endRound({ labels: right })
  }

  const backToChoose = () => {
    setDiagramId(null)
    setScreen('choose')
  }

  // The phone's Back leaves a picture for the list, as its ✕ does. A round with
  // something to lose asks first (its own handler is newer).
  useBackHandler(screen === 'label' || screen === 'questions', backToChoose)

  return (
    <div className="lhx lhx-bare">
      <div className="lhx-page">
        {screen === 'choose' && (
          <ChooseScreen diagrams={diagrams} done={done} onPick={pick} onExit={goUp} />
        )}
        {screen === 'label' && diagram && (
          <LabelScreen key={diagram.id} diagram={diagram} mapData={mapData} onExit={backToChoose} onDone={labelled} />
        )}
        {screen === 'questions' && diagram && (
          <QuestionScreen
            gameId={game?.id}
            diagram={diagram}
            mapData={mapData}
            onExit={backToChoose}
            scoreSoFar={labelsRight * POINTS_PER_ANSWER}
            onEnd={(answers) => endRound({ labels: labelsRight, ...answers })}
          />
        )}
        {screen === 'win' && outcome && diagram && (
          <WinScreen
            saved={!!saveResult?.ok}
            stars={outcome.stars}
            title={`${diagram.title} done!`}
            sub={`You got ${outcome.correct} of ${outcome.total} right first time.`}
            score={outcome.score}
            saveNote={buildSaveNote({ signedIn: !!currentUser, saveResult, streakResult })}
            percent={(outcome.correct / outcome.total) * 100}
            continueLabel="Label another picture"
            onContinue={backToChoose}
            onPlayAgain={() => pick(diagram.id)}
            nothingRight={outcome.correct === 0}
            missed={outcome.missed}
            study={gameStudyLink({ ...game, subject: diagram.subject || game?.subject })}
            onExit={goUp}
          />
        )}
      </div>
      <BadgePop badges={newBadges} />
    </div>
  )
}
