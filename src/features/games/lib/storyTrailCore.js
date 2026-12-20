/**
 * Pure logic for the `story_trail` engine — Story Trail, the reading game
 * built from the comprehension part of the Grade 7 English papers.
 *
 * One STAGE is one exam text and its five questions, played the way the
 * paper sets them: read the text first, with no clock, then answer the five
 * questions with the text still to hand. Stages are grouped into chapters by
 * length and open one after another, like the Number Path levels.
 *
 * Scoring and the leaderboard follow the rule Number Path already uses:
 *   - a question answered right first time pays 20 points, a miss pays
 *     nothing (the owner's rule: 20 points per right answer, so a perfect
 *     stage is 100 — no streak multiplier);
 *   - stars come from right-first-time answers: 5 of 5 = 3, 3 or 4 = 2,
 *     fewer = 1;
 *   - only the FIRST play of a stage is saved, so only it adds points to the
 *     weekly games leaderboard. Playing a cleared stage again can raise its
 *     stars and nothing else — otherwise one easy stage could be replayed up
 *     the board.
 *
 * A missed question is kept for the "Second look" stop, a practice round of
 * the questions the learner got wrong, each with its own text. Answering one
 * right there takes it off the list. Second look is never saved either.
 *
 * Progress lives on the device (localStorage, by the engine), exactly as the
 * Number Path and Fraction Ladder paths do; there is no server-side per-game
 * level model. No React, no DOM.
 */

/** Points for each right-first-time answer: a flat 20, whatever the streak. */
export const POINTS_PER_RIGHT = 20

/**
 * Points for a right-first-time answer. Always POINTS_PER_RIGHT: the streak
 * is still counted for the result's best streak, but it does not multiply
 * the points (20 per right answer, 100 for a perfect stage).
 */
export function pickGain() {
  return POINTS_PER_RIGHT
}

/** Stars for one stage: 5 of 5 right first time = 3, 3 or 4 = 2, else 1. */
export function starsForStage(rightFirstTime, total = 5) {
  const all = Math.max(1, Math.floor(Number(total) || 0))
  const right = Math.min(all, Math.max(0, Math.floor(Number(rightFirstTime) || 0)))
  if (right >= all) return 3
  return right >= all - 2 ? 2 : 1
}

/** A / B / C / D, as the paper letters its options. */
export function optionLetter(index) {
  return String.fromCharCode(65 + Math.max(0, Math.floor(Number(index) || 0)))
}

/**
 * Split a line of pack text into runs, reading the pack's two marks:
 * `__word__` (underlined on the paper) and `**word**` (bold on the paper).
 * Returns [{ text, underline, bold }]. An unmatched mark is kept as text, so
 * a typing slip in the source can never swallow the rest of a paragraph.
 */
export function textRuns(line) {
  const src = String(line ?? '')
  const runs = []
  const re = /(\*\*([^*]+)\*\*|__([^_]+)__)/g
  let at = 0
  let m
  while ((m = re.exec(src))) {
    if (m.index > at) runs.push({ text: src.slice(at, m.index), underline: false, bold: false })
    if (m[2] !== undefined) runs.push(...textRuns(m[2]).map((r) => ({ ...r, bold: true })))
    else runs.push(...textRuns(m[3]).map((r) => ({ ...r, underline: true })))
    at = m.index + m[0].length
  }
  if (at < src.length) runs.push({ text: src.slice(at), underline: false, bold: false })
  return runs.filter((r) => r.text)
}

/**
 * A line of pack text as runs (see textRuns), with `hit: true` on the part
 * that is one of `proofs`: the words that show a question's right answer.
 * This is what the text shows in yellow once a question is answered.
 *
 * A proof is looked for in THIS line only, by its words: spaces are compared
 * loosely (a pack line may be wrapped or double-spaced), and the paper's
 * underline and bold marks are ignored, so a proof that runs across an
 * underlined word is still found. A proof that is not in this line marks
 * nothing here.
 */
export function highlightedRuns(line, proofs = []) {
  const runs = textRuns(line)
  const plain = runs.map((r) => r.text).join('')
  // The line with each run of spaces as one space, and where each of its
  // characters sits in `plain`.
  const at = []
  let flat = ''
  let gap = true
  for (let i = 0; i < plain.length; i += 1) {
    if (/\s/.test(plain[i])) {
      if (!gap) { flat += ' '; at.push(i); gap = true }
    } else {
      flat += plain[i]; at.push(i); gap = false
    }
  }
  const hit = new Array(plain.length).fill(false)
  for (const proof of Array.isArray(proofs) ? proofs : []) {
    const needle = String(proof ?? '').replace(/\s+/g, ' ').trim()
    if (!needle) continue
    const found = flat.indexOf(needle)
    if (found < 0) continue
    const end = at[found + needle.length - 1] + 1
    for (let i = at[found]; i < end; i += 1) hit[i] = true
  }
  const out = []
  let pos = 0
  for (const run of runs) {
    let text = ''
    let on = hit[pos]
    for (let k = 0; k < run.text.length; k += 1) {
      if (hit[pos + k] !== on) {
        if (text) out.push({ ...run, text, hit: on })
        text = ''
        on = hit[pos + k]
      }
      text += run.text[k]
    }
    if (text) out.push({ ...run, text, hit: on })
    pos += run.text.length
  }
  return out
}

/** The same line with its marks taken off — for word counts and screen readers. */
export function plainText(line) {
  return textRuns(line).map((r) => r.text).join('')
}

/**
 * The proof lines for a question: the words from the text that show its right
 * answer (`says` in the pack), as a list. Empty when the question asks what the
 * learner already knows rather than what the text says (`says: null`).
 */
export function proofLines(question) {
  const says = question?.says
  if (typeof says === 'string') return says.trim() ? [says.trim()] : []
  if (Array.isArray(says)) return says.map((s) => String(s ?? '').trim()).filter(Boolean)
  return []
}

const squash = (s) => String(s ?? '').replace(/\s+/g, ' ').trim()

/** How many words a stage's text runs to. */
export function wordCount(stage) {
  return (stage?.paragraphs || [])
    .map((p) => plainText(p).split(/\s+/).filter(Boolean).length)
    .reduce((a, b) => a + b, 0)
}

/** Stages in play order, numbered from 1, each carrying its chapter. */
export function numberedStages(stages = [], chapters = []) {
  const known = new Set(chapters.map((c) => c.id))
  const out = []
  for (const chapter of chapters) {
    for (const stage of stages) {
      if (stage?.chapter === chapter.id) out.push({ ...stage, number: out.length + 1 })
    }
  }
  // A stage naming no known chapter is still played, last, rather than lost.
  for (const stage of stages) {
    if (!known.has(stage?.chapter)) out.push({ ...stage, number: out.length + 1 })
  }
  return out
}

/* ── Progress (persisted per game id by the engine) ─────────────── */

const MISSED_KEY = /^[\w-]+#\d+$/

/** The key a missed question is saved under: `<stage id>#<question index>`. */
export function missedKey(stageId, questionIndex) {
  return `${stageId}#${Math.max(0, Math.floor(Number(questionIndex) || 0))}`
}

/**
 * Coerce anything (bad JSON, an older shape, nothing at all) into a valid
 * progress object: { completed, best, stars: { [stage]: 1..3 }, missed: [key] }.
 */
export function normalizeProgress(raw, stageCount = Infinity) {
  const src = raw && typeof raw === 'object' ? raw : {}
  const top = Number.isFinite(stageCount) ? stageCount : Number.MAX_SAFE_INTEGER
  const completed = Math.min(top, Math.max(0, Math.floor(Number(src.completed) || 0)))
  const best = Math.max(0, Math.floor(Number(src.best) || 0))
  const stars = {}
  if (src.stars && typeof src.stars === 'object') {
    for (const [key, value] of Object.entries(src.stars)) {
      const stage = Math.floor(Number(key))
      const s = Math.floor(Number(value))
      if (stage >= 1 && stage <= top && s >= 1) stars[stage] = Math.min(3, s)
    }
  }
  const missed = Array.isArray(src.missed)
    ? [...new Set(src.missed.filter((k) => typeof k === 'string' && MISSED_KEY.test(k)))]
    : []
  return { completed, best, stars, missed }
}

/** The stage the trail opens on — the first one not yet cleared. */
export function currentStage(progress, stageCount) {
  const p = normalizeProgress(progress, stageCount)
  return Math.min(stageCount, p.completed + 1)
}

/** A stage the learner has already cleared: playing it again is practice. */
export function isReplay(progress, stage) {
  return Math.floor(Number(stage) || 0) <= normalizeProgress(progress).completed
}

/**
 * Whether leaving a stage now uses up its first play. Once a first-play stage
 * has shown one answer, the learner has seen right answers revealed: opening
 * it again as a fresh first play would let them answer from memory for full
 * points. So leaving then ends the round and saves what was answered. Before
 * any answer (only the text read), leaving costs nothing. A replay and the
 * Second look round are practice and never need this.
 */
export function leavingEndsFirstPlay({ mode, answered }) {
  return mode === 'stage' && Math.floor(Number(answered) || 0) > 0
}

/**
 * Fold a finished stage into the saved progress. Clearing the current stage
 * opens the next; a replay can only raise its stars. `answers` is one entry
 * per question, in order: { index, rightFirstTime }. A miss is saved for
 * Second look; a question answered right first time on a replay is taken off.
 * `total` is how many questions the stage has: a round left early holds fewer
 * answers, and its stars are still out of the whole stage.
 */
export function applyStageRound(progress, { stage, stageId, score, answers = [], total }, stageCount) {
  const p = normalizeProgress(progress, stageCount)
  const number = Math.max(1, Math.floor(Number(stage) || 1))
  const right = answers.filter((a) => a?.rightFirstTime).length
  const earned = starsForStage(right, total || answers.length || 5)
  const missed = new Set(p.missed)
  for (const a of answers) {
    const key = missedKey(stageId, a?.index)
    if (a?.rightFirstTime) missed.delete(key)
    else missed.add(key)
  }
  return {
    completed: number === p.completed + 1 ? number : p.completed,
    best: Math.max(p.best, Math.max(0, Math.floor(Number(score) || 0))),
    stars: { ...p.stars, [number]: Math.max(p.stars[number] || 0, earned) },
    missed: [...missed],
  }
}

/** Second look: a question answered right comes off the list; a miss stays. */
export function applySecondLook(progress, answers = [], stageCount) {
  const p = normalizeProgress(progress, stageCount)
  const cleared = new Set(answers.filter((a) => a?.rightFirstTime).map((a) => a.key))
  return { ...p, missed: p.missed.filter((k) => !cleared.has(k)) }
}

/**
 * The Second look round: every saved miss that still points at a real
 * question, in trail order, as { key, stage, index }. A key left behind by a
 * text that has since been taken out of the pack is skipped, not shown broken.
 */
export function secondLookItems(progress, stages = []) {
  const p = normalizeProgress(progress)
  const saved = new Set(p.missed)
  const out = []
  for (const stage of stages) {
    ;(stage.questions || []).forEach((_, index) => {
      const key = missedKey(stage.id, index)
      if (saved.has(key)) out.push({ key, stage, index })
    })
  }
  return out
}

export function totalStars(progress) {
  return Object.values(normalizeProgress(progress).stars).reduce((sum, s) => sum + s, 0)
}

/**
 * The trail as the shared stage-map component draws it (SpellingStageMap):
 * chapters, each with its stage nodes; the Second look stop rides at the end
 * of the current chapter while anything is saved for it.
 */
export function buildTrailMap(progress, stages = [], chapters = []) {
  const p = normalizeProgress(progress, stages.length)
  const current = currentStage(p, stages.length)
  const review = secondLookItems(p, stages).length
  const groups = chapters
    .map((chapter) => ({ chapter, stages: stages.filter((s) => s.chapter === chapter.id) }))
    .filter((g) => g.stages.length)
  let currentChapter = null
  const built = groups.map(({ chapter, stages: inChapter }, i) => {
    const nodes = inChapter.map((s) => ({
      kind: 'stage',
      id: s.id,
      stage: s.number,
      // The stop's short name, when the engine gave the stage one.
      title: s.title || '',
      state: s.number <= p.completed ? 'done' : s.number === current ? 'current' : 'locked',
      stars: p.stars[s.number] || 0,
    }))
    const cleared = nodes.filter((n) => n.state === 'done').length
    const entry = {
      id: chapter.id,
      index: i + 1,
      total: groups.length,
      title: chapter.title,
      blurb: chapter.blurb,
      locked: nodes[0].state === 'locked',
      progressPct: Math.round((cleared / nodes.length) * 100),
      nodes,
    }
    if (!currentChapter && nodes.some((n) => n.state === 'current')) currentChapter = entry
    return entry
  })
  // A finished trail has no current stage; its last chapter is the one to show.
  if (!currentChapter) currentChapter = built[built.length - 1] || null
  if (review && currentChapter) {
    currentChapter.nodes = [
      ...currentChapter.nodes,
      {
        kind: 'tricky',
        id: 'second-look',
        words: review,
        icon: '🔁',
        label: 'Second look',
        ariaLabel: `Second look: ${review} ${review === 1 ? 'question' : 'questions'} to try again`,
      },
    ]
  }
  return {
    chapters: built,
    currentStage: p.completed >= stages.length ? null : current,
    currentChapter,
    totalStars: totalStars(p),
  }
}

/**
 * Map a finished stage onto the shared `useGameFinish` result shape. Right
 * first time counts as correct, a miss as wrong; the peak combo is the best
 * streak. `timeSpent` is measured, a record and never a score.
 */
export function roundResult({ game, score, rightFirstTime, misses, peakCombo, timeSpent }) {
  const correct = Math.max(0, Math.floor(Number(rightFirstTime) || 0))
  const wrong = Math.max(0, Math.floor(Number(misses) || 0))
  const attempts = correct + wrong
  return {
    game,
    score: Math.max(0, Math.floor(Number(score) || 0)),
    correct,
    wrong,
    accuracy: attempts ? Math.round((correct / attempts) * 100) : 0,
    bestStreak: Math.max(0, Math.floor(Number(peakCombo) || 0)),
    timeSpent: Math.max(0, Math.floor(Number(timeSpent) || 0)),
  }
}

/**
 * Everything wrong with a pack, as readable lines (empty when it is sound).
 * The engine trusts the pack, so this is what scripts/test-story-trail.mjs
 * runs on the bundled one: a stage the game would choke on, or a question
 * with no reachable answer, fails the build instead of reaching a child.
 */
export function packProblems({ stages = [], chapters = [] } = {}, { minWords = 120 } = {}) {
  const problems = []
  const chapterIds = new Set(chapters.map((c) => c.id))
  const ids = new Set()
  if (!stages.length) problems.push('the pack has no stages')
  for (const stage of stages) {
    const name = stage?.id || '(no id)'
    if (!stage?.id || !/^[\w-]+$/.test(stage.id)) problems.push(`${name}: id must be letters, digits and dashes`)
    if (ids.has(stage?.id)) problems.push(`${name}: id is used twice`)
    ids.add(stage?.id)
    if (!chapterIds.has(stage?.chapter)) problems.push(`${name}: chapter "${stage?.chapter}" is not a known chapter`)
    if (!String(stage?.tip || '').trim()) problems.push(`${name}: no study tip`)
    if (!String(stage?.source || '').trim()) problems.push(`${name}: no source paper`)
    const words = wordCount(stage)
    if (words < minWords) problems.push(`${name}: the text is ${words} words, shorter than an exam text (${minWords})`)
    const questions = stage?.questions || []
    if (questions.length !== 5) problems.push(`${name}: ${questions.length} questions, the paper sets 5 per text`)
    questions.forEach((q, i) => {
      const where = `${name} question ${q?.n ?? i + 1}`
      if (!plainText(q?.question).trim()) problems.push(`${where}: no question text`)
      const options = (q?.options || []).map((o) => plainText(o).trim())
      if (options.length !== 4) problems.push(`${where}: ${options.length} options, the paper gives 4`)
      if (options.some((o) => !o)) problems.push(`${where}: an empty option`)
      if (new Set(options).size !== options.length) problems.push(`${where}: an option is repeated`)
      const a = q?.answer
      if (!Number.isInteger(a) || a < 0 || a >= options.length) problems.push(`${where}: answer ${a} is not one of its options`)
      // Every question decides its proof line: words from the text, or null
      // for one the text does not answer. A line must be the text's own words,
      // or the game would show a learner a quotation that is not there.
      if (q?.says === undefined) problems.push(`${where}: no proof line (says), not even null`)
      const text = squash((stage?.paragraphs || []).map(plainText).join(' '))
      for (const line of proofLines(q)) {
        if (!text.includes(squash(line))) problems.push(`${where}: the proof line "${line}" is not in the text`)
      }
    })
  }
  return problems
}
