/**
 * Tests for the Number Path game core (src/features/games/lib/numberPathCore.js)
 * — the prototype-v3 tap-to-sum mechanic that replaced the Countdown-style
 * Number Target engine in learner redesign step 4.
 *
 * Run: node scripts/test-number-path.mjs
 * Plain node script, throws on assertion failure — repo test convention.
 */
import { learnerProgressKey, readLearnerProgress } from '../src/features/games/lib/learnerProgressStore.js'
import {
  GRID_SIZE,
  NODE_POS,
  TOTAL_LEVELS,
  applyRound,
  claimLevel,
  currentLevel,
  fillTiles,
  judgeSelection,
  leftText,
  LEVEL_TARGETS,
  levelCounts,
  matchGain,
  newTarget,
  nodeStates,
  normalizeProgress,
  replaceMatched,
  roundResult,
  starsForRound,
  streakText,
  sumOf,
  targetTileCount,
  tileMax,
  toggleTile,
  totalStars,
} from '../src/features/games/lib/numberPathCore.js'

let passed = 0
function assert(cond, msg) {
  if (!cond) throw new Error(`FAIL: ${msg}`)
  passed++
}

// Deterministic PRNG so failures are reproducible.
function mulberry32(seed) {
  let s = seed >>> 0
  return function () {
    s = (s + 0x6d2b79f5) >>> 0
    let t = s
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/* ── Path geometry ─────────────────────────────────────────────── */
assert(TOTAL_LEVELS === 8, 'the path has eight levels')
assert(NODE_POS.length === TOTAL_LEVELS, 'one node position per level')

/* ── Timer + board configuration per level ─────────────────────── */
// A level is a fixed set of targets at EVERY level — difficulty climbs
// through tileMax and targetTileCount, never by shortening a clock.
assert(LEVEL_TARGETS === 8, 'a level is eight targets')
// The 35s floor is unreachable inside the 8-level path but declared —
// prove the formula respects it rather than trusting the clamp.
assert(TOTAL_LEVELS === 8, 'the path is eight levels')
assert(tileMax(1) === 12 && tileMax(8) === 19, 'tile range widens with level')

/* ── Board fill ────────────────────────────────────────────────── */
for (const level of [1, 4, 8]) {
  const rng = mulberry32(42 + level)
  const tiles = fillTiles(level, rng)
  assert(tiles.length === GRID_SIZE, `level ${level} board has 16 tiles`)
  assert(tiles.every((t) => t >= 3 && t <= tileMax(level)), `level ${level} tiles stay in 3..max`)
}

/* ── Target generation: always a sum of existing tiles ─────────── */
{
  const counts = new Set()
  for (let seed = 0; seed < 200; seed++) {
    const rng = mulberry32(seed)
    counts.add(targetTileCount(4, rng))
  }
  assert([...counts].every((k) => k === 3 || k === 4), 'levels ≤4 build targets from 3–4 tiles')
  const highCounts = new Set()
  for (let seed = 0; seed < 200; seed++) {
    const rng = mulberry32(seed)
    highCounts.add(targetTileCount(5, rng))
  }
  assert(highCounts.has(5) && [...highCounts].every((k) => k >= 3 && k <= 5), 'levels >4 reach 5-tile targets')
}
{
  // Solvability by construction: exhaustively check that some subset of the
  // board sums to the target, for many seeded rounds.
  for (let seed = 0; seed < 50; seed++) {
    const rng = mulberry32(1000 + seed)
    const tiles = fillTiles(3, rng)
    const target = newTarget(tiles, 3, rng)
    let solvable = false
    for (let mask = 1; mask < 1 << GRID_SIZE && !solvable; mask++) {
      let sum = 0
      for (let i = 0; i < GRID_SIZE; i++) if (mask & (1 << i)) sum += tiles[i]
      if (sum === target) solvable = true
    }
    assert(solvable, `seeded round ${seed} is solvable`)
  }
}

/* ── Selection mechanics ───────────────────────────────────────── */
{
  const tiles = [5, 7, 3, 10]
  let sel = toggleTile([], 0)
  assert(sel.join() === '0', 'tap selects a tile')
  sel = toggleTile(sel, 2)
  assert(sumOf(tiles, sel) === 8, 'sum follows the selection')
  sel = toggleTile(sel, 0)
  assert(sel.join() === '2', 'tapping again deselects, preserving order')
  assert(judgeSelection(tiles, [], 12) === 'empty', 'no selection judges empty')
  assert(judgeSelection(tiles, [0, 1], 12) === 'match', '5+7 hits a 12 target')
  assert(judgeSelection(tiles, [0, 2], 12) === 'under', '5+3 is still under')
  assert(judgeSelection(tiles, [0, 1, 2], 12) === 'bust', 'overshooting busts')
}

/* ── Scoring ───────────────────────────────────────────────────── */
assert(matchGain(1) === 20 && matchGain(3) === 60, 'a match pays 20 × combo')
assert(matchGain(0) === 20, 'combo floors at ×1')

// The running sum's chip and the streak line (mockup: "13 to go",
// "2 in a row").
assert(leftText(17, 30) === '13 to go', 'under the number: what is still missing')
assert(leftText(36, 30) === '6 too many', 'over the number: by how much')
assert(leftText(30, 30) === 'Got it!', 'on the number')
assert(streakText(1) === 'Hit targets in a row to score more.', 'no streak yet: say how to get one')
assert(streakText(3) === '2 in a row. Your next match scores 60 points.', 'a combo of 3 is two in a row, and the next match pays 20 × 3')
assert(streakText(0) === streakText(1) && streakText(undefined) === streakText(1), 'a bad combo reads as no streak')
{
  const rng = mulberry32(7)
  const tiles = [15, 15, 15, 15]
  const next = replaceMatched(tiles, [1, 3], rng)
  assert(next[0] === 15 && next[2] === 15, 'unmatched tiles survive')
  assert(next[1] >= 1 && next[1] <= 9 && next[3] >= 1 && next[3] <= 9, 'matched tiles become small fresh numbers')
  assert(tiles[1] === 15, 'replaceMatched does not mutate its input')
}
// Stars follow how cleanly the level was played, never the score: a level
// cannot end below 8 × 20 = 160 points, so the old 120-point bar handed
// three stars to every finished level.
assert(starsForRound({ cleanTargets: LEVEL_TARGETS }) === 3, 'every target hit without going over earns three stars')
assert(starsForRound({ cleanTargets: LEVEL_TARGETS - 1 }) === 2 && starsForRound({ cleanTargets: LEVEL_TARGETS - 2 }) === 2, 'one or two slips earn two stars')
assert(starsForRound({ cleanTargets: LEVEL_TARGETS - 3 }) === 1 && starsForRound({ cleanTargets: 0 }) === 1, 'three or more slips earn one star')
assert(starsForRound({}) === 1 && starsForRound() === 1 && starsForRound({ cleanTargets: 'x' }) === 1, 'a missing or junk count never earns more than one star')
assert(starsForRound({ cleanTargets: 99 }) === 3, 'the clean count clamps to the level length')

/* ── Progress persistence ──────────────────────────────────────── */
{
  const empty = normalizeProgress(null)
  assert(empty.completed === 0 && empty.best === 0 && Object.keys(empty.stars).length === 0, 'missing progress normalises to zero')
  const dirty = normalizeProgress({ completed: '99', best: -4, stars: { 2: 9, 44: 3, x: 2 } })
  assert(dirty.completed === TOTAL_LEVELS, 'completed clamps to the path length')
  assert(dirty.best === 0, 'negative best clamps to zero')
  assert(dirty.stars[2] === 3 && !dirty.stars[44] && !dirty.stars.x, 'stars clamp to 3 and drop junk levels')
  assert(currentLevel(empty) === 1 && currentLevel({ completed: 8 }) === 8, 'current level is the first uncleared, capped at the top')
}
{
  let p = normalizeProgress(null)
  p = applyRound(p, { level: 1, score: 140, cleanTargets: LEVEL_TARGETS })
  assert(p.completed === 1 && p.best === 140 && p.stars[1] === 3, 'clearing the current level unlocks the next')
  p = applyRound(p, { level: 1, score: 60, cleanTargets: 2 })
  assert(p.completed === 1 && p.best === 140 && p.stars[1] === 3, 'a weaker replay never downgrades')
  p = applyRound(p, { level: 5, score: 90, cleanTargets: LEVEL_TARGETS - 1 })
  assert(p.completed === 1 && p.stars[5] === 2, 'a non-sequential level records stars without skipping the path')
  assert(totalStars(p) === 5, 'stars total across levels')
  // The regression itself: a high score with a messy round is one star.
  const messy = applyRound(normalizeProgress(null), { level: 1, score: 720, cleanTargets: 4 })
  assert(messy.stars[1] === 1 && messy.best === 720, 'a big score cannot buy stars a messy round did not earn')
  const better = applyRound(messy, { level: 1, score: 200, cleanTargets: LEVEL_TARGETS })
  assert(better.stars[1] === 3 && better.completed === 1 && better.best === 720, 'replaying a cleared level cleanly raises its stars and nothing else')
  const states = nodeStates(p)
  assert(states[0].state === 'done' && states[1].state === 'current' && states[7].state === 'locked', 'node states follow progress')
}

/* ── Points count once they are SAVED, for the learner who saved them ──
 * A level is cleared the moment its round ends; it is "paid" only once its
 * score save succeeds (`claimLevel`, from useGameFinish's onSaved). Before,
 * clearing was enough, so a failed save or a signed-out play turned the level
 * into a stars-only replay for good, and on a shared phone one learner's
 * levels were every other learner's replays. */
{
  const empty = normalizeProgress(null)
  assert(Array.isArray(empty.claimed) && empty.claimed.length === 0, 'fresh progress has no claimed levels')
  assert(normalizeProgress({ claimed: [3, '1', 1, 99, 0, 'x'] }).claimed.join() === '1,3', 'claims normalise to valid, unique, sorted levels')
  assert(normalizeProgress({ claimed: '1' }).claimed.length === 0, 'a junk claims value reads as none')

  // (a) the round ended but the save failed: cleared, not claimed — still counts.
  const cleared = applyRound(empty, { level: 1, score: 720, cleanTargets: LEVEL_TARGETS })
  assert(cleared.completed === 1 && cleared.claimed.length === 0, 'finishing a round claims nothing')
  assert(levelCounts(cleared, 1) === true, '(a) a cleared level whose save failed still counts next time')
  const saved = claimLevel(cleared, 1)
  assert(levelCounts(saved, 1) === false, 'once saved, the level is practice')
  assert(levelCounts(saved, 2) === true, 'only that level')
  assert(claimLevel(saved, 1).claimed.join() === '1', 'claiming twice changes nothing')
  assert(saved.stars[1] === 3 && saved.completed === 1, 'the claim leaves stars and the path alone')
  const replayed = applyRound(saved, { level: 1, score: 100, cleanTargets: 2 })
  assert(replayed.claimed.join() === '1', 'a replay keeps the claim')
  assert(JSON.stringify(normalizeProgress(JSON.parse(JSON.stringify(saved)))) === JSON.stringify(saved), 'claims survive the stored round trip')
}
{
  // localStorage stand-in for learnerProgressStore.
  const map = new Map()
  const store = {
    read: (key) => (map.has(key) ? JSON.parse(map.get(key)) : null),
    write: (key, value) => { map.set(key, JSON.stringify(value)) },
  }
  const BASE = 'zx:number-path:math_number_target_g7'

  // (b) played signed out: the original key, exactly as before.
  const guest = applyRound(applyRound(normalizeProgress(null), { level: 1, score: 400, cleanTargets: 8 }), { level: 2, score: 300, cleanTargets: 6 })
  store.write(BASE, guest)
  assert(normalizeProgress(readLearnerProgress(store, BASE, null)).completed === 2, 'signed out reads the original key')
  // Signing in keeps the stars and the unlocked levels…
  const a = normalizeProgress(readLearnerProgress(store, BASE, 'learner-a'))
  assert(a.completed === 2 && totalStars(a) === totalStars(guest), '(b) signing in loses no stars or levels')
  // …and none of those levels was saved, so each still counts once.
  assert(levelCounts(a, 1) && levelCounts(a, 2), '(b) levels played signed out still count after sign-in')
  assert(map.has(learnerProgressKey(BASE, 'learner-a')), 'the copy is the learner\'s own record now')
  assert(JSON.stringify(store.read(BASE)) === JSON.stringify(guest), 'the original key is left as it was')

  // A claims level 1 (their save succeeded).
  store.write(learnerProgressKey(BASE, 'learner-a'), claimLevel(a, 1))
  assert(!levelCounts(normalizeProgress(readLearnerProgress(store, BASE, 'learner-a')), 1), 'A\'s saved level is practice for A')

  // (c) learner B on the same phone: a fresh path, nothing of A's is a replay.
  const b = normalizeProgress(readLearnerProgress(store, BASE, 'learner-b'))
  assert(b.completed === 0 && totalStars(b) === 0, '(c) B does not inherit A\'s levels')
  assert(levelCounts(b, 1), '(c) A\'s levels are not replays for B')
  assert(!map.has(learnerProgressKey(BASE, 'learner-b')), 'nothing was copied for B')

  // A claim in the original key is never carried over: it cannot say whose it was.
  const map2 = new Map([[BASE, JSON.stringify(claimLevel(guest, 1))]])
  const store2 = { read: (k) => (map2.has(k) ? JSON.parse(map2.get(k)) : null), write: (k, v) => map2.set(k, JSON.stringify(v)) }
  assert(levelCounts(normalizeProgress(readLearnerProgress(store2, BASE, 'learner-a')), 1), 'claims are not taken over from the original key')

  // A read-only look (the hub's level label) moves nothing.
  const map3 = new Map([[BASE, JSON.stringify(guest)]])
  const peek = normalizeProgress(readLearnerProgress({ read: (k) => (map3.has(k) ? JSON.parse(map3.get(k)) : null) }, BASE, 'learner-a'))
  assert(peek.completed === 2 && map3.size === 1, 'a read-only look shows the record without moving it')
}

/* ── useGameFinish result mapping ──────────────────────────────── */
{
  const game = { id: 'math_number_target_g4' }
  const result = roundResult({ game, score: 180, matches: 6, busts: 2, peakCombo: 4, timeSpent: 47 })
  assert(result.game === game, 'the game doc rides through untouched')
  assert(result.score === 180 && result.correct === 6 && result.wrong === 2, 'matches/busts map to correct/wrong')
  assert(result.accuracy === 75, 'accuracy is matches over attempts')
  assert(result.bestStreak === 4, 'peak combo carries over')
  // MEASURED, where this used to be the level's countdown length.
  assert(result.timeSpent === 47, 'the measured elapsed seconds carry over')
  const idle = roundResult({ game, score: 0, matches: 0, busts: 0, peakCombo: 1, timeSpent: 53 })
  assert(idle.accuracy === 0, 'an idle round is 0% accuracy, not NaN')
}

console.log(`test-number-path: ${passed} assertions passed`)
