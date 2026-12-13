/**
 * The shared stimulus of a past-paper question — its reading passage, map,
 * table or diagram — attached as `question.stimulus`.
 *
 * A question inside a passage carries only a `passageId`. The passage itself
 * (its title, instructions, text and image) lives on `quizzes/{id}.passages[]`,
 * so any copy of the questions built from the `questions` subcollection alone
 * shows the questions and never the passage. That was true of three copies:
 *
 *   1. `startAttempt`'s payload — fixed in #2903, which attached the stimulus
 *      there and nowhere else;
 *   2. `submitAttempt`'s marked paper, which REPLACES the runner's questions
 *      once a learner submits — so the results review, and the "practise the
 *      ones I missed" set drawn from it, lost every passage again;
 *   3. the browser's own catalogue, which practice falls back to whenever the
 *      start call fails (offline, or any refusal) — so a learner answering a
 *      comprehension section saw "According to the passage…" with no passage.
 *
 * One rule, used by both runtimes, so the three cannot drift apart again.
 * Pure: no Firebase, no DOM (see neutrality.test.js).
 */

/** Passages as a Map keyed by id. Accepts an array (quiz doc) or a Map. */
export function passagesById(passages) {
  if (passages instanceof Map) return passages
  const byId = new Map()
  ;(Array.isArray(passages) ? passages : []).forEach((p) => {
    if (p && typeof p === 'object' && p.id) byId.set(String(p.id), p)
  })
  return byId
}

/** Learner-safe copy of a passage: what to show, never anything key-bearing. */
export function toStimulus(p) {
  return {
    id: String(p.id),
    kind: String(p.passageKind || 'comprehension'),
    title: String(p.title || ''),
    instructions: p.instructions ?? '',
    passageText: p.passageText ?? '',
    imageUrl: String(p.imageUrl || ''),
    imageAlt: String(p.imageAlt || ''),
    diagram: p.imageDiagram && p.imageDiagram.libraryKey ? p.imageDiagram : null,
  }
}

/** True when a stored passage value has something to read in it. */
function hasPassageText(value) {
  if (value == null) return false
  if (typeof value === 'string') return value.trim() !== ''
  return typeof value === 'object'
}

/**
 * Attach each question's passage as `stimulus`. Questions with no passage, or
 * whose passage is not on the quiz, pass through untouched. A question that
 * already carries a stimulus keeps it.
 *
 * The reading text is ALSO copied to `passageJSON` when the question has no
 * passage of its own. The Android app bundles its web code, so a phone on a
 * build older than #2903 has a QuestionCard that never reads `stimulus`: it
 * showed a comprehension section's questions with no story above them while
 * the web showed the story. Every build of the paper quiz has always drawn
 * `question.passageJSON`, so carrying the text there shows the story on those
 * phones with no new app. Builds that know `stimulus` skip its passage text
 * when `passageJSON` is set (QuestionStimulus in QuestionCard), so the story
 * is never drawn twice. The same idea as #2910's figure for tick questions.
 */
export function attachStimuli(questions, passages) {
  const list = Array.isArray(questions) ? questions : []
  const byId = passagesById(passages)
  if (!byId.size) return list
  return list.map((q) => {
    if (!q || typeof q !== 'object' || q.stimulus) return q
    const p = q.passageId ? byId.get(String(q.passageId)) : null
    if (!p) return q
    const stimulus = toStimulus(p)
    const ownPassage = hasPassageText(q.passage) || hasPassageText(q.passageJSON)
    return !ownPassage && hasPassageText(stimulus.passageText)
      ? { ...q, stimulus, passageJSON: stimulus.passageText }
      : { ...q, stimulus }
  })
}

/**
 * Carry the stimulus from an earlier copy of the same questions onto a newer
 * one, matched by question id. For a response from a server that does not
 * attach stimuli itself: the runner already holds them from the start call or
 * its own catalogue, and a submit must not take them away.
 */
export function carryStimuli(next, previous) {
  const list = Array.isArray(next) ? next : []
  const known = new Map()
  ;(Array.isArray(previous) ? previous : []).forEach((q) => {
    if (q && q.id != null && q.stimulus) known.set(String(q.id), q.stimulus)
  })
  if (!known.size) return list
  return list.map((q) => {
    if (!q || typeof q !== 'object' || q.stimulus || q.id == null) return q
    const s = known.get(String(q.id))
    return s ? { ...q, stimulus: s } : q
  })
}
