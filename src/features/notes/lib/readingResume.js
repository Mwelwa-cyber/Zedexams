// src/features/notes/lib/readingResume.js
//
// "Carry on where you stopped, or start over?" — the reader's resume point.
//
// A note's Learn pass reveals one section at a time (readerCore's reveal
// steps: step 0 is the opening before the first section heading, step k is
// section k, `maxStep` is the number of sections). How far a learner got is
// the furthest step they revealed.
//
// That step is kept in TWO places, on purpose:
//   • this device (lib/learnStep.js, localStorage) — instant, and works
//     offline and signed out;
//   • the learner's account (noteProgress.step) — so a learner who starts a
//     note on a phone and opens it on a tablet or the Android app is asked
//     the same question there.
// The resume point is the further of the two, clamped to the note as it is
// now (an admin may have removed sections since).
//
// Pure: no DOM, no React, no Firebase.

const asStep = (value) => {
  const n = Number(value)
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0
}

/**
 * The step to resume at, and whether to ask.
 *
 * @param {object} args
 * @param {number} args.localStep  furthest step on this device
 * @param {object|null} args.remote the noteProgress record, if any
 * @param {number} args.maxStep    the note's section count now
 * @returns {{ step: number, ask: boolean }}
 *   `ask` is true only for a note part-read: past the opening, short of
 *   the last section, and not already finished. A finished note opened in
 *   Learn again is a deliberate re-read, so it starts from the top.
 */
export function resolveResume({ localStep = 0, remote = null, maxStep = 0 } = {}) {
  const max = asStep(maxStep)
  if (remote?.status === 'completed') return { step: 0, ask: false }
  const step = Math.min(Math.max(asStep(localStep), asStep(remote?.step)), max)
  return { step, ask: step > 0 && step < max }
}

/** The progress record for reaching `step` of `maxStep`. Never completes:
 * finishing is the reader's own call, once the last section is read. */
export function stepProgress(step, maxStep) {
  const max = asStep(maxStep)
  const s = Math.min(asStep(step), max)
  const percent = max > 0 ? Math.min(99, Math.round((s / max) * 100)) : 0
  return { step: s, maxStep: max, percent }
}

const sentenceCut = (text, limit) => {
  const clean = String(text || '').replace(/\[\[|\]\]/g, '').replace(/\*\*/g, '').replace(/\s+/g, ' ').trim()
  if (clean.length <= limit) return clean
  const cut = clean.slice(0, limit)
  const stop = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('? '), cut.lastIndexOf('! '))
  if (stop > limit * 0.4) return cut.slice(0, stop + 1)
  return `${cut.slice(0, cut.lastIndexOf(' ') > 0 ? cut.lastIndexOf(' ') : limit).trim()}…`
}

/**
 * A short recap of the last section the learner read: its heading and the
 * opening of its first paragraph. Null when the step is not a section
 * (nothing read yet) or the section has no heading.
 *
 * @param {Array<object>} blocks the note's study blocks
 * @param {number} step          the section to recap (1-based, a reveal step)
 * @returns {{ section: number, heading: string, text: string }|null}
 */
export function sectionRecap(blocks, step, { limit = 170 } = {}) {
  const target = asStep(step)
  if (target < 1) return null
  let section = 0
  let heading = ''
  let text = ''
  for (const b of Array.isArray(blocks) ? blocks : []) {
    if (!b) continue
    const isSection = b.type === 'heading' && (b.level ?? 2) === 2
    if (isSection) {
      section += 1
      if (section > target) break
      if (section === target) heading = String(b.text || '').trim()
      continue
    }
    if (section === target && !text) {
      const candidate = typeof b.text === 'string' ? b.text
        : Array.isArray(b.items) && typeof b.items[0] === 'string' ? b.items[0]
          : ''
      if (candidate.trim()) text = sentenceCut(candidate, limit)
    }
  }
  if (!heading) return null
  return { section: target, heading, text }
}

/** The note's end-of-topic quiz, if it links one: `{ quizId, quizTitle }`. */
export function endQuizOf(blocks) {
  const list = Array.isArray(blocks) ? blocks : []
  for (let i = list.length - 1; i >= 0; i -= 1) {
    const b = list[i]
    if (b && b.type === 'quiz' && typeof b.quizId === 'string' && b.quizId) {
      return { quizId: b.quizId, quizTitle: typeof b.quizTitle === 'string' ? b.quizTitle : '' }
    }
  }
  return null
}
