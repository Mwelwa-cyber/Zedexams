/**
 * NumberTargetGame — the prototype-v3 "Number Path" engine for
 * `type: 'number_target'` games (learner redesign step 4, the first of
 * the four rebuilt mechanics).
 *
 * Three screens, exactly the prototype's flow:
 *   path — the 8-node level path under the indigo stats head. The
 *          current level and every cleared level start a round; a
 *          cleared node shows the stars it earned.
 *          Replaying a level whose points were already SAVED for this
 *          learner is PRACTICE: it can raise that level's stars, and
 *          nothing else. The round is not saved, so it adds no points to
 *          the weekly leaderboard — every saved round does, and a level
 *          that could be replayed for points would let one easy level be
 *          farmed up the board. The path says so before the learner taps,
 *          and the win screen says so again. A level cleared but never
 *          saved (signed out, a dropped connection) still counts next
 *          time: `levelCounts` reads the saved record, not `completed`.
 *   play — the tap-to-sum board: a 4×4 tile grid, a target that is by
 *          construction the sum of tiles on the board, 20 × combo per
 *          match, the yellow bar filling with the learner's progress
 *          through the level's fixed set of targets — no countdown
 *          (PROMPT 7b: difficulty climbs through `tileMax` and the
 *          target's tile span, never by giving a child less time).
 *   win  — stars, "Level N complete!", the XP + SCORE cards, confetti.
 *
 * The backend contract is UNCHANGED (locked scope): a round that counts
 * flows through useGameFinish → saveScore / badges / daily streak, the
 * same plumbing every engine shares, and reportGameStart keeps the
 * start/completion funnel intact. A practice replay calls neither — only
 * the daily-challenge check, through `finishPractice` — so the funnel
 * never counts a start that has no completion to match. What is new and
 * local is the level path itself — per-game progress lives in
 * localStorage, one record per learner on the device
 * (learnerProgressStore.js; there is no server-side per-game level model,
 * and building one is out of scope), so the path survives reloads while
 * score/XP/badges remain the server-backed truth.
 *
 * Renders full-screen in the learner design system: PlayGame mounts it
 * bare (no GamesShell chrome), and the ✕ / back controls navigate
 * path ↔ play ↔ /games like the prototype's views.
 */
import { useEffect, useRef, useState } from 'react'
import '../../../shared/styles/learnerTheme.css'
import '../gamesProto.css'
import { useAuth } from '../../../contexts/AuthContext'
import { useGoUp } from '../../../shared/hooks/useGoBack.js'
import useBackHandler from '../../../shared/hooks/useBackHandler'
import { gameStudyLink } from '../lib/gameStudyLinks'
import { useGameFinish } from '../hooks/useGameFinish'
import { reportGameStart } from '../services/gamesService'
import { playCorrect, playWrong, playWin, primeSounds } from '../lib/gameSounds'
import { BadgePop, GameTopBar, WinScreen, buildSaveNote } from './protoGameChrome'
import { showTop } from '../lib/showTop'
import GameStartSheet from './GameStartSheet'
import { readJson, writeJson } from '../../../shared/utils/safeStorage'
import { learnerProgressKey, readLearnerProgress } from '../lib/learnerProgressStore'
import {
  NODE_POS,
  PATH_VIEW_HEIGHT,
  TOTAL_LEVELS,
  applyRound,
  claimLevel,
  currentLevel,
  fillTiles,
  judgeSelection,
  LEVEL_TARGETS,
  levelCounts,
  matchGain,
  newTarget,
  nodeStates,
  normalizeProgress,
  replaceMatched,
  roundResult,
  starsForRound,
  sumOf,
  toggleTile,
  leftText,
  streakText,
  totalStars,
} from '../lib/numberPathCore'
import LearnerPageTop from '../../../shared/components/LearnerPageTop'
import GameMapFrame from './GameMapFrame'

// The path mascot is the prototype's ZED_GO — the "let's go" pose from
// the uploaded pose pack (step 8).
const ZED_ART = '/images/characters/poses/zed-lets-go.webp'

const progressKey = (gameId) => `zx:number-path:${gameId || 'default'}`
const STORE = { read: (key) => readJson(key, null), write: writeJson }
// Render-time reads never write; the effect that follows does any moving.
const PEEK = { read: STORE.read }

function loadProgress(gameId, uid, store = STORE) {
  return normalizeProgress(readLearnerProgress(store, progressKey(gameId), uid))
}

function saveProgress(gameId, uid, progress) {
  writeJson(learnerProgressKey(progressKey(gameId), uid), progress)
}

// Read back from storage, not React state: the save resolves after the round
// ended, possibly after the learner has left the game.
function saveClaim(gameId, uid, level) {
  const key = learnerProgressKey(progressKey(gameId), uid)
  writeJson(key, claimLevel(normalizeProgress(readJson(key, null)), level))
}

// Shown on the path, where a replay starts, and repeated on a replay's win
// screen: a learner should know before they tap that a replay is for stars.
const LEADERBOARD_NOTE = 'Your first play of each level counts for the leaderboard. Play a level again to win more stars.'
const PRACTICE_NOTE = 'Practice round: this one is for stars. Leaderboard points come from your first play of a level.'

// A practice round can still be today's daily challenge.
function practiceNote(streakResult) {
  const daily = buildSaveNote({ signedIn: true, saveResult: null, streakResult })
  return daily ? `${PRACTICE_NOTE} ${daily}` : PRACTICE_NOTE
}

/* ── The start sheet before a level ────────────────────────────── */

const HOW_TO_PLAY = [
  'Look at the number to make.',
  'Tap tiles that add up to it.',
  'Do not go over. Tap Clear to put your tiles back.',
]
const STAR_RULES = {
  3: `All ${LEVEL_TARGETS} numbers without going over`,
  2: `${LEVEL_TARGETS - 2} or ${LEVEL_TARGETS - 1} without going over`,
  1: 'Finish the level',
}
const Z_TIP = 'Start with the biggest tile that fits, then look for what is left.'

/* ── Level path screen ─────────────────────────────────────────── */

function PathScreen({ game, progress, onBack, onStart }) {
  const p = normalizeProgress(progress)
  const states = nodeStates(p)
  const current = currentLevel(p)
  const allDone = p.completed >= TOTAL_LEVELS
  const pathD = NODE_POS.map((pos, i) => `${i === 0 ? 'M' : 'L'} ${pos[0]} ${pos[1]}`).join(' ')
  // Zed cheers from beside the last cleared node once the path has begun.
  const mascotAt = p.completed > 0 && p.completed < TOTAL_LEVELS ? NODE_POS[p.completed - 1] : null

  return (
    <>
      <div className="lhx-path-head" ref={showTop}>
        <LearnerPageTop
          back={{ label: 'Back to Games', go: onBack }}
          title={game.title || 'Number Path'}
          sub={`Mathematics${game.grade ? ` · Grade ${game.grade}` : ''}`}
        />
        <div className="lhx-path-stats">
          <div className="lhx-stat-box"><div className="lhx-stat-num">{p.completed} of {TOTAL_LEVELS}</div><div className="lhx-stat-lab">LEVELS DONE</div></div>
          <div className="lhx-stat-box"><div className="lhx-stat-num">{p.best}</div><div className="lhx-stat-lab">BEST SCORE</div></div>
          <div className="lhx-stat-box"><div className="lhx-stat-num">⭐ {totalStars(p)} of {TOTAL_LEVELS * 3}</div><div className="lhx-stat-lab">STARS</div></div>
        </div>
      </div>

      <p className="lhx-path-note">{LEADERBOARD_NOTE}</p>

      <div className="lhx-path-wrap">
        <svg className="lhx-path-svg" viewBox={`0 0 100 ${PATH_VIEW_HEIGHT}`} preserveAspectRatio="none" aria-hidden="true">
          <path
            d={pathD}
            fill="none"
            stroke="#828ca1"
            strokeWidth="2.2"
            strokeDasharray="1.5 4"
            strokeLinecap="round"
            vectorEffect="non-scaling-stroke"
          />
        </svg>
        {states.map(({ level, state }) => {
          const [x, y] = NODE_POS[level - 1]
          const earned = p.stars[level] || 0
          const label =
            state === 'done' ? `Level ${level} done, ${earned} of 3 stars. Play again`
            : state === 'current' ? `Start level ${level}`
            : `Level ${level} locked — finish level ${current} first`
          // A cleared level must stay playable: its stars are a best-of, and
          // the only way to improve them is to play the level again.
          return (
            <button
              key={level}
              type="button"
              className={`lhx-node is-${state}`}
              style={{ left: `${x}%`, top: `${(y / PATH_VIEW_HEIGHT) * 100}%` }}
              aria-label={label}
              disabled={state === 'locked'}
              onClick={state === 'locked' ? undefined : () => onStart(level)}
            >
              {state === 'done' ? (
                <>
                  <span className="lhx-node-num">{level}</span>
                  <span className="lhx-node-stars" aria-hidden="true">
                    {'★'.repeat(earned)}{'☆'.repeat(3 - earned)}
                  </span>
                </>
              ) : state === 'current' ? level : '🔒'}
            </button>
          )
        })}
        {states.map(({ level, state }) =>
          state === 'current' ? (
            <div
              key={`bubble-${level}`}
              className="lhx-start-bubble"
              style={{
                left: `${NODE_POS[level - 1][0]}%`,
                top: `${(NODE_POS[level - 1][1] / PATH_VIEW_HEIGHT) * 100}%`,
              }}
              aria-hidden="true"
            >
              START ▸
            </div>
          ) : null,
        )}
        {mascotAt && (
          <div
            className="lhx-path-mascot"
            style={{
              left: `${mascotAt[0] + (mascotAt[0] < 50 ? 18 : -18)}%`,
              top: `${(mascotAt[1] / PATH_VIEW_HEIGHT) * 100}%`,
            }}
            aria-hidden="true"
          >
            <img src={ZED_ART} alt="" style={{ width: 48, height: 64, objectFit: 'contain' }} />
          </div>
        )}
      </div>

      <ul className="lhx-path-key" aria-label="Key">
        <li><span className="lhx-path-dot is-done" aria-hidden="true" />Done</li>
        <li><span className="lhx-path-dot is-current" aria-hidden="true" />Next</li>
        <li><span className="lhx-path-dot is-locked" aria-hidden="true" />Locked</li>
      </ul>

      <div className="lhx-path-next">
        <button type="button" className="lhx-btn lhx-btn-primary lhx-btn-block" onClick={() => onStart(current)}>
          {allDone ? `Play level ${current} again` : `Play level ${current}`} ▸
        </button>
      </div>
    </>
  )
}

/* ── Play screen ───────────────────────────────────────────────── */

function PlayScreen({ level, best, onExit, onEnd }) {
  const [{ tiles, target }, setBoard] = useState(() => {
    const board = fillTiles(level)
    return { tiles: board, target: newTarget(board, level) }
  })
  const [sel, setSel] = useState([])
  const [score, setScore] = useState(0)
  const [popped, setPopped] = useState([])
  const [combo, setCombo] = useState({ text: '', show: false })

  // Round tallies that outlive renders but never draw anything.
  // `clean` counts targets hit without going over; `slipped` marks the
  // target on the board as already gone over once. Stars come from these.
  const round = useRef({ combo: 1, peakCombo: 1, matches: 0, busts: 0, clean: 0, slipped: false })
  const startedAtRef = useRef(Date.now())
  const timeouts = useRef([])
  const later = (fn, ms) => { timeouts.current.push(setTimeout(fn, ms)) }
  useEffect(() => () => timeouts.current.forEach(clearTimeout), [])

  // Ending the level. `endedRef` is claimed SYNCHRONOUSLY so the last
  // target can only finish the round once, however many taps land inside
  // one React batch.
  const endedRef = useRef(false)
  const onEndRef = useRef(onEnd)
  useEffect(() => { onEndRef.current = onEnd }, [onEnd])
  const endRound = (finalScore) => {
    if (endedRef.current) return
    endedRef.current = true
    onEndRef.current({
      score: finalScore,
      matches: round.current.matches,
      busts: round.current.busts,
      cleanTargets: round.current.clean,
      peakCombo: round.current.peakCombo,
      timeSpent: Math.round((Date.now() - startedAtRef.current) / 1000),
    })
  }

  // Held from the moment a sum is judged until the board moves on. The matched
  // (or over-the-top) tiles are still selected while they animate, so a quick
  // tap for the NEXT number would be added to the sum just judged and count as
  // going over. A ref, because the tap can land before React has rendered.
  const judgingRef = useRef(false)

  const tap = (index) => {
    if (endedRef.current || judgingRef.current) return
    const nextSel = toggleTile(sel, index)
    setSel(nextSel)
    const verdict = judgeSelection(tiles, nextSel, target)
    if (verdict === 'match') {
      judgingRef.current = true
      const comboNow = round.current.combo
      const gained = matchGain(comboNow)
      round.current.matches += 1
      if (!round.current.slipped) round.current.clean += 1
      round.current.slipped = false
      round.current.peakCombo = Math.max(round.current.peakCombo, comboNow)
      playCorrect()
      setScore((s) => s + gained)
      setPopped(nextSel)
      setCombo({ text: `${comboNow > 1 ? `Combo ×${comboNow}! ` : 'Nice! '}+${gained}`, show: true })
      later(() => setCombo((c) => ({ ...c, show: false })), 700)
      // The score is read here, synchronously — `setScore` above is async and
      // the end-of-round callback must not close over a stale value.
      if (round.current.matches >= LEVEL_TARGETS) {
        later(() => endRound(score + gained), 320)
      } else {
        later(() => {
          const fresh = replaceMatched(tiles, nextSel)
          round.current.combo = comboNow + 1
          setBoard({ tiles: fresh, target: newTarget(fresh, level) })
          setSel([])
          setPopped([])
          judgingRef.current = false
        }, 320)
      }
    } else if (verdict === 'bust') {
      judgingRef.current = true
      round.current.busts += 1
      round.current.slipped = true
      playWrong()
      later(() => {
        round.current.combo = 1
        setSel([])
        judgingRef.current = false
      }, 250)
    }
  }

  const total = sumOf(tiles, sel)
  // The tiles in the order they were tapped, so the sum reads as it was built.
  const picked = sel.map((i) => tiles[i])
  // Clear only puts the tiles back. It is not a slip and scores nothing.
  const clear = () => {
    if (endedRef.current || popped.length) return
    setSel([])
  }

  return (
    <>
      <div className="lhx-nt-head">
        <GameTopBar
          onExit={onExit}
          askLeave={round.current.matches > 0}
          done={round.current.matches}
          total={LEVEL_TARGETS}
          score={score}
          label={`Target ${Math.min(LEVEL_TARGETS, round.current.matches + 1)} of ${LEVEL_TARGETS}`}
          tags={['Number Path', `Level ${level}`]}
        />
        <div className="lhx-nt-goal">
          <div className="lhx-nt-goal-lab">MAKE THIS NUMBER</div>
          <div className="lhx-nt-goal-num">{target}</div>
        </div>
        <div className="lhx-nt-best">your best: {best}</div>
      </div>
      <div className="lhx-nt-sum" aria-live="polite">
        {sel.length ? (
          <>
            <span className="lhx-nt-sum-eq">
              {picked.length > 1 ? `${picked.join(' + ')} = ` : 'Your total: '}<b>{total}</b>
            </span>
            <span className={`lhx-nt-sum-left ${total > target ? 'is-over' : ''}`}>{leftText(total, target)}</span>
          </>
        ) : <>Tap tiles to make <b>{target}</b></>}
      </div>
      <div className="lhx-nt-grid">
        {tiles.map((n, i) => (
          <button
            key={i}
            type="button"
            className={`lhx-nt-tile ${sel.includes(i) ? 'is-sel' : ''} ${popped.includes(i) ? 'is-pop' : ''}`}
            onClick={() => tap(i)}
          >
            {n}
          </button>
        ))}
      </div>
      <div className="lhx-nt-foot">
        <button type="button" className="lhx-nt-clear" onClick={clear} disabled={!sel.length || popped.length > 0}>
          Clear
        </button>
        <p className="lhx-nt-streak">{streakText(round.current.combo)}</p>
      </div>
      <div className={`lhx-nt-combo ${combo.show ? 'is-show' : ''}`} aria-hidden="true">{combo.text}</div>
    </>
  )
}

/* ── Win screen wording ────────────────────────────────────────── */

const STAR_TIP = `Hit all ${LEVEL_TARGETS} targets without going over the number to earn 3 stars.`

function winMessage({ level, isReplay, stars, bestStars }) {
  const tip = bestStars < 3 ? ` ${STAR_TIP}` : ''
  if (isReplay) {
    const best = `Your best for Level ${level} is ${bestStars} of 3 stars.`
    return stars >= 3 ? `A clean run! ${best}` : `${best}${tip}`
  }
  if (level < TOTAL_LEVELS) return `You've unlocked Level ${level + 1}. Keep going!${tip}`
  return `You finished the whole path! 🎉${tip}`
}

/* ── The engine ────────────────────────────────────────────────── */

export default function NumberTargetGame({ game }) {
  const goUp = useGoUp('/games')
  const { currentUser } = useAuth()
  const uid = currentUser?.uid || null
  const [screen, setScreen] = useState('path')
  // The phone's Back goes to the path too, as each screen's own way out does.
  // A round with something to lose asks first (its own handler is newer).
  useBackHandler(screen !== 'path', () => setScreen('path'))
  const [progress, setProgress] = useState(() => loadProgress(game?.id, uid, PEEK))
  // Auth can settle after the game mounts, and a learner can sign in or out
  // on a shared device: the path on screen is always the signed-in learner's.
  useEffect(() => { setProgress(loadProgress(game?.id, uid)) }, [game?.id, uid])
  const [playingLevel, setPlayingLevel] = useState(1)
  // The level whose start sheet is open on the path, if any. Opening the
  // sheet starts nothing: `start` below is what begins (and reports) a round.
  const [pendingLevel, setPendingLevel] = useState(null)
  const [finalScore, setFinalScore] = useState(0)
  const [finalStars, setFinalStars] = useState(1)
  // Whether the round on screen replays a level that was already cleared:
  // no unlock to announce.
  const [isReplay, setIsReplay] = useState(false)
  // Whether it is practice: this level's points were already saved for this
  // learner, so nothing is saved again.
  const [isPractice, setIsPractice] = useState(false)
  const { saveResult, newBadges, streakResult, finish, finishPractice, reset } = useGameFinish()

  const start = (level) => {
    const practice = !levelCounts(progress, level)
    reset()
    primeSounds()
    if (!practice) reportGameStart(game)
    setPendingLevel(null)
    setPlayingLevel(level)
    setIsReplay(level <= progress.completed)
    setIsPractice(practice)
    setScreen('play')
  }

  const endRound = (outcome) => {
    setFinalScore(outcome.score)
    setFinalStars(starsForRound({ cleanTargets: outcome.cleanTargets }))
    const next = applyRound(progress, {
      level: playingLevel,
      score: outcome.score,
      cleanTargets: outcome.cleanTargets,
    })
    setProgress(next)
    saveProgress(game?.id, uid, next)
    playWin()
    setScreen('win')
    // A practice replay saves nothing — saving the round is what puts its
    // points on the weekly leaderboard — but still counts for the daily
    // challenge.
    if (isPractice) {
      finishPractice(game)
      return
    }
    // The shared end-of-round plumbing: score save, badges, daily streak.
    // The level is marked as paid only once its score is saved, for the
    // learner who saved it.
    const level = playingLevel
    finish(roundResult({ game, ...outcome }), {
      onSaved: () => {
        if (!uid) return
        saveClaim(game?.id, uid, level)
        setProgress((p) => claimLevel(p, level))
      },
    })
  }

  return (
    <GameMapFrame menu={screen === 'path'}>
      <div className="lhx-page">
        {screen === 'path' && (
          <PathScreen
            game={game}
            progress={progress}
            onBack={goUp}
            onStart={setPendingLevel}
          />
        )}
        {screen === 'path' && pendingLevel !== null && (
          <GameStartSheet
            title={`Level ${pendingLevel}`}
            sub="Number Path · Mathematics"
            facts={[`${LEVEL_TARGETS} numbers to make`, 'About 3 min']}
            best={progress.stars[pendingLevel] || 0}
            steps={HOW_TO_PLAY}
            rules={STAR_RULES}
            tip={Z_TIP}
            note={levelCounts(progress, pendingLevel) ? LEADERBOARD_NOTE : PRACTICE_NOTE}
            startLabel={`Start level ${pendingLevel}`}
            onStart={() => start(pendingLevel)}
            onClose={() => setPendingLevel(null)}
          />
        )}
        {screen === 'play' && (
          <PlayScreen
            key={playingLevel}
            level={playingLevel}
            best={progress.best}
            onExit={() => setScreen('path')}
            onEnd={endRound}
          />
        )}
        {screen === 'win' && (
          <WinScreen
            saved={!!saveResult?.ok}
            stars={finalStars}
            title={`Level ${playingLevel} complete!`}
            sub={winMessage({
              level: playingLevel,
              isReplay,
              stars: finalStars,
              bestStars: progress.stars[playingLevel] || finalStars,
            })}
            score={finalScore}
            xp={isPractice ? 0 : finalScore}
            saveNote={isPractice ? practiceNote(streakResult) : buildSaveNote({ signedIn: !!currentUser, saveResult, streakResult })}
            onContinue={() => setScreen('path')}
            onPlayAgain={() => start(playingLevel)}
            study={gameStudyLink(game)}
          />
        )}
      </div>
      <BadgePop badges={newBadges} />
    </GameMapFrame>
  )
}
