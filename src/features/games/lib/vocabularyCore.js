/**
 * Word Power — pure rules for the Grade 7 vocabulary game.
 *
 * The game (components/WordPowerGame.jsx) shows one word at a time: the
 * learner hears it, picks its meaning from three, and then sees it used in
 * a sentence. Ten words make a round. Missed words come back the next day.
 *
 * Everything that decides WHICH words, WHEN they come back and WHAT a round
 * scores lives here, with no React, DOM or Firebase, so scripts/test-word-power.mjs
 * can run it under plain node. Randomness is injectable (`rng`) for tests.
 *
 * Progress is kept on the device (localStorage), one record per learner:
 *
 *   { v: 1, words: { [word]: { seen, right, wrong, rightDays: [day…],
 *                             due: 'YYYY-MM-DD' | null, mastered, lastWrong } } }
 *
 * Days are plain 'YYYY-MM-DD' strings in the learner's local time.
 */

export const ROUND_SIZE = 10
export const POINTS_PER_WORD = 15
/** Right answers on separate days before a word counts as known. */
export const MASTERY_DAYS = 3
/** Days until a word answered right comes back, by how many right days it has. */
export const REVIEW_GAPS = [1, 3, 7]

const STORAGE_PREFIX = 'zedexams:vocab:g7:'

/* ── entries ──────────────────────────────────────────────────────── */

const clean = (s) => String(s ?? '').trim()

/** True when a bank entry can be played: word, meaning, sentence using the word, two different wrong meanings. */
export function isValidEntry(entry) {
  if (!entry || typeof entry !== 'object') return false
  const word = clean(entry.word)
  const meaning = clean(entry.meaning)
  const sentence = clean(entry.sentence)
  if (!word || !meaning || !sentence) return false
  if (!sentence.toLowerCase().includes(word.toLowerCase())) return false
  if (!Array.isArray(entry.wrong) || entry.wrong.length !== 2) return false
  const wrong = entry.wrong.map(clean)
  if (wrong.some((w) => !w)) return false
  const lower = [meaning, ...wrong].map((s) => s.toLowerCase())
  return new Set(lower).size === 3
}

/* ── days ─────────────────────────────────────────────────────────── */

export function dayKey(date = new Date()) {
  const d = date instanceof Date ? date : new Date(date)
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

export function addDays(day, n) {
  const [y, m, d] = String(day).split('-').map(Number)
  const date = new Date(y, m - 1, d)
  date.setDate(date.getDate() + n)
  return dayKey(date)
}

/* ── progress record ──────────────────────────────────────────────── */

export function emptyProgress() {
  return { v: 1, words: {} }
}

/** Accepts anything (a stored JSON blob, null, junk) and returns a usable record. */
export function normalizeProgress(raw) {
  if (!raw || typeof raw !== 'object' || typeof raw.words !== 'object' || !raw.words) {
    return emptyProgress()
  }
  const words = {}
  for (const [word, r] of Object.entries(raw.words)) {
    if (!r || typeof r !== 'object') continue
    words[word] = {
      seen: Math.max(0, Math.floor(Number(r.seen) || 0)),
      right: Math.max(0, Math.floor(Number(r.right) || 0)),
      wrong: Math.max(0, Math.floor(Number(r.wrong) || 0)),
      rightDays: Array.isArray(r.rightDays) ? r.rightDays.filter((d) => typeof d === 'string') : [],
      due: typeof r.due === 'string' ? r.due : null,
      mastered: r.mastered === true,
      lastWrong: r.lastWrong === true,
    }
  }
  return { v: 1, words }
}

export function storageKey(uid) {
  return `${STORAGE_PREFIX}${uid || 'guest'}`
}

/**
 * Record one answer. Returns a NEW progress record.
 *   - a miss makes the word due tomorrow and takes away "mastered"
 *   - a right answer counts once per day; the next review is spaced out
 *     by REVIEW_GAPS; after MASTERY_DAYS right days the word is mastered
 */
export function recordAnswer(progress, word, correct, today) {
  const base = normalizeProgress(progress)
  const prev = base.words[word] || { seen: 0, right: 0, wrong: 0, rightDays: [], due: null, mastered: false, lastWrong: false }
  const next = { ...prev, rightDays: [...prev.rightDays], seen: prev.seen + 1 }
  if (correct) {
    next.right += 1
    next.lastWrong = false
    if (!next.rightDays.includes(today)) next.rightDays.push(today)
    const days = next.rightDays.length
    next.mastered = days >= MASTERY_DAYS
    const gap = REVIEW_GAPS[Math.min(days, REVIEW_GAPS.length) - 1]
    next.due = next.mastered ? null : addDays(today, gap)
  } else {
    next.wrong += 1
    next.lastWrong = true
    next.mastered = false
    next.due = addDays(today, 1)
  }
  return { v: 1, words: { ...base.words, [word]: next } }
}

/* ── choosing words ───────────────────────────────────────────────── */

export function shuffle(list, rng = Math.random) {
  const out = [...list]
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1))
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}

/**
 * The words for today's round:
 *   1. words due for review that were MISSED last time, oldest due first
 *   2. other words due for review, up to half the round, so a learner who
 *      plays every day still meets new words
 *   3. words never seen, in bank order
 *   4. any due words left over from step 2
 *   5. if the bank runs out, words seen but not due, least-known first
 * Mastered words are not repeated until everything else is used up.
 */
export function buildDailySet(bank, progress, today, size = ROUND_SIZE) {
  const entries = (bank || []).filter(isValidEntry)
  const words = normalizeProgress(progress).words
  const dueMissed = []
  const dueRight = []
  const fresh = []
  const rest = []
  const mastered = []
  for (const entry of entries) {
    const r = words[entry.word]
    if (!r) fresh.push(entry)
    else if (r.mastered) mastered.push(entry)
    else if (r.due && r.due <= today) (r.lastWrong ? dueMissed : dueRight).push(entry)
    else rest.push(entry)
  }
  const byDue = (a, b) => (words[a.word].due < words[b.word].due ? -1 : words[a.word].due > words[b.word].due ? 1 : 0)
  dueMissed.sort(byDue)
  dueRight.sort(byDue)
  rest.sort((a, b) => words[a.word].rightDays.length - words[b.word].rightDays.length)
  const reviewSlots = Math.ceil(size / 2)
  return [
    ...dueMissed,
    ...dueRight.slice(0, reviewSlots),
    ...fresh,
    ...dueRight.slice(reviewSlots),
    ...rest,
    ...mastered,
  ].slice(0, size)
}

/** The three choices for one word, shuffled. `correct` marks the right one. */
export function choicesFor(entry, rng = Math.random) {
  return shuffle(
    [
      { text: clean(entry.meaning), correct: true },
      ...entry.wrong.map((w) => ({ text: clean(w), correct: false })),
    ],
    rng,
  )
}

/**
 * The letter shown on a choice, by its place on screen: A, B, C. The letter
 * belongs to the PLACE, not the meaning, so after the shuffle the right
 * meaning is not always "A". Learners use it to say which one they mean
 * ("I think it is B"), the way the exam paper letters its answers.
 */
export const CHOICE_LETTERS = 'ABC'
export function choiceLetter(index) {
  return CHOICE_LETTERS[index] || ''
}

/* ── scoring ──────────────────────────────────────────────────────── */

/** Stars are accuracy only: 9–10 right = 3, 6–8 = 2, otherwise 1. */
export function starsForScore(correct, total = ROUND_SIZE) {
  if (!total) return 1
  const share = correct / total
  if (share >= 0.9) return 3
  if (share >= 0.6) return 2
  return 1
}

export function countMastered(progress) {
  return Object.values(normalizeProgress(progress).words).filter((r) => r.mastered).length
}

/** The round summary handed to useGameFinish, same shape as Meaning Match's. */
export function roundResult({ game, correct, wrong, bestStreak, timeSpent }) {
  const c = Math.max(0, Math.floor(Number(correct) || 0))
  const w = Math.max(0, Math.floor(Number(wrong) || 0))
  const total = c + w
  return {
    game,
    score: c * POINTS_PER_WORD,
    correct: c,
    wrong: w,
    accuracy: total ? Math.round((c / total) * 100) : 0,
    bestStreak: Math.max(0, Math.floor(Number(bestStreak) || 0)),
    timeSpent: Math.max(0, Math.floor(Number(timeSpent) || 0)),
  }
}
