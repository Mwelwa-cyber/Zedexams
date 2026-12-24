/**
 * Keep a topic quiz in progress when the learner leaves the page.
 *
 * Pure: no storage, no DOM, so it runs under plain `node`. The page reads and
 * writes localStorage; this module decides what is written and what may be
 * trusted when it is read back.
 *
 * WHAT WENT WRONG
 * The topic quiz kept its answers in memory only, and every visit drew a
 * fresh random ten. A learner who pressed Back (or the phone's back button),
 * or whose phone reloaded the page, came back to a different ten questions
 * with every answer gone. Now the picked questions and the answers so far are
 * saved per topic, and an unfinished run is picked up where it stopped.
 *
 * What is NOT restored:
 *   • a run older than a day: it is a quick go, not an attempt;
 *   • a run that names a question the learner may no longer draw on (premium
 *     lapsed, or the question was removed from the topic) — the free set
 *     holds, exactly as in `pickTopicQuestions`;
 *   • anything malformed. Bad data means a fresh ten, never a crash.
 */

import { TOPIC_RUN_PREFIX, TOPIC_VISITOR } from '../../../shared/utils/visitorWork.js'

export const TOPIC_RUN_MAX_AGE_MS = 24 * 60 * 60 * 1000
const VERSION = 1

/**
 * Where a run is kept. The learner is part of the key: a phone is often
 * shared, and one learner must never pick up another's answers. A visitor's run
 * goes to the account they make next, and only that one (visitorWork.js).
 */
export function topicRunKey({ uid, grade, subject, topic } = {}) {
  return `${TOPIC_RUN_PREFIX}${uid || TOPIC_VISITOR}:${grade}/${subject}/${topic}`
}

const refKey = (r) => `${r?.quizId}::${r?.id}`

/** The string to store for a run in progress. */
export function packTopicRun({ picked, answers, revealed, currentIndex, nowMs = Date.now() } = {}) {
  return JSON.stringify({
    v: VERSION,
    savedAt: nowMs,
    picked: Array.isArray(picked) ? picked : [],
    answers: answers && typeof answers === 'object' ? answers : {},
    revealed: revealed && typeof revealed === 'object' ? revealed : {},
    currentIndex: Number.isInteger(currentIndex) ? currentIndex : 0,
  })
}

/**
 * The run to pick up, or null for a fresh ten.
 *
 * `allowed` is the list of refs the learner may draw on now
 * (`availableRefs(entry.refs, { unlocked })`). Every saved ref must still be in
 * it, matched by paper and question id; the stored copy is not trusted for
 * anything else, so the allowed ref itself is returned.
 */
export function unpackTopicRun(raw, { allowed = [], nowMs = Date.now(), maxAgeMs = TOPIC_RUN_MAX_AGE_MS } = {}) {
  if (typeof raw !== 'string' || !raw) return null
  let data
  try { data = JSON.parse(raw) } catch { return null }
  if (!data || data.v !== VERSION) return null
  const savedAt = Number(data.savedAt)
  if (!Number.isFinite(savedAt) || savedAt > nowMs + 60_000 || nowMs - savedAt > maxAgeMs) return null
  if (!Array.isArray(data.picked) || !data.picked.length) return null

  const byKey = new Map((allowed || []).map((r) => [refKey(r), r]))
  const picked = []
  for (const saved of data.picked) {
    const ref = byKey.get(refKey(saved))
    if (!ref) return null
    picked.push(ref)
  }

  const answers = {}
  for (const [id, choice] of Object.entries(data.answers || {})) {
    if (Number.isInteger(choice) && choice >= 0) answers[id] = choice
  }
  // Nothing answered yet: nothing to lose, so a fresh ten is fine.
  if (!Object.keys(answers).length) return null

  const revealed = {}
  for (const [id, shown] of Object.entries(data.revealed || {})) {
    if (shown === true && id in answers) revealed[id] = true
  }
  const idx = Number.isInteger(data.currentIndex) ? data.currentIndex : 0
  const currentIndex = Math.min(Math.max(idx, 0), picked.length - 1)
  return { picked, answers, revealed, currentIndex }
}
