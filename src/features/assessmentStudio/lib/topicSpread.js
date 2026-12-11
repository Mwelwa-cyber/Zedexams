/**
 * topicSpread — do neighbouring questions keep landing on the same topic, and
 * if they do, how can the standalone questions be re-ordered so they don't?
 *
 * A paper that runs five Fractions questions back to back tests whether the
 * learner is warmed up on Fractions, and a learner who is lost on question 4 is
 * lost on 5, 6, 7 and 8 too. Mixing them is a rule many Zambian schools set for
 * their own papers. The studio tags each question's topic (the generator does it,
 * the teacher can), so it can check this — and it never did.
 *
 * What the fix will and will not move:
 *
 * - **Only standalone questions, and only among their own kind.** A run of
 *   questions is re-ordered only inside a block of consecutive standalone
 *   questions that share a section (Part) and a question type. Section A's
 *   multiple choice never trades places with Section B's structured questions.
 * - **Passages, page breaks and locked questions are fixed points.** A
 *   comprehension passage is ONE topic by design; a page break was placed
 *   by hand; a locked question was marked "leave this alone".
 * - **A block with no neighbours on the same topic is not touched at all**,
 *   so running the fix on a mostly-mixed paper moves only the clusters.
 *
 * Pure: no React, no Firebase.
 */

import { getQuestionKey } from '../../../utils/quizSections.js'

export function normalizeTopic(value) {
  return String(value ?? '').replace(/\s+/g, ' ').trim().toLowerCase()
}

function sectionPart(section) {
  if (section.kind === 'passage') return section.partId ?? section.passage?.partId ?? null
  return section.question?.partId ?? null
}

/**
 * The paper as a printed sequence of topic slots: one per question, in
 * numbering order, with enough context to tell whether two neighbours really
 * are neighbours (same Part) and whether they can move (standalone, unlocked).
 */
function topicSequence(sections = []) {
  const out = []
  let number = 0
  for (const section of Array.isArray(sections) ? sections : []) {
    if (!section || section.kind === 'pagebreak') continue
    const part = sectionPart(section)
    if (section.kind === 'passage') {
      const passageKey = section.passage?.id || section.id
      for (const question of section.passage?.questions || []) {
        number += 1
        out.push({
          number, part, passageKey,
          topic: normalizeTopic(question.topic),
          label: String(question.topic || '').trim(),
        })
      }
      continue
    }
    if (!section.question) continue
    number += 1
    out.push({
      number, part, passageKey: null,
      topic: normalizeTopic(section.question.topic),
      label: String(section.question.topic || '').trim(),
    })
  }
  return out
}

/**
 * Find every run of neighbouring questions on one topic.
 *
 * Questions inside one passage are never a "run" — they share the passage's
 * topic on purpose — and neighbours in different Parts are not neighbours a
 * learner reads one after the other as a block of the same work.
 */
export function analyseTopicSpread(sections) {
  const sequence = topicSequence(sections)
  const tagged = sequence.filter((s) => s.topic).length
  const runs = []
  let i = 0
  while (i < sequence.length) {
    const head = sequence[i]
    let j = i + 1
    if (head.topic && !head.passageKey) {
      while (
        j < sequence.length
        && sequence[j].topic === head.topic
        && sequence[j].part === head.part
        && !sequence[j].passageKey
      ) j += 1
    }
    if (j - i >= 2) {
      runs.push({ topic: head.label || head.topic, numbers: sequence.slice(i, j).map((s) => s.number) })
    }
    i = Math.max(j, i + 1)
  }
  return {
    total: sequence.length,
    tagged,
    runs,
    // Fewer than two tagged questions cannot cluster; saying "well mixed" about
    // an untagged paper would be a claim about nothing.
    checkable: tagged >= 2,
    mixed: runs.length === 0,
  }
}

function joinNumbers(numbers) {
  const contiguous = numbers.every((n, i) => i === 0 || n === numbers[i - 1] + 1)
  if (contiguous && numbers.length > 2) return `${numbers[0]}–${numbers[numbers.length - 1]}`
  return `${numbers.slice(0, -1).join(', ')} and ${numbers[numbers.length - 1]}`
}

export function topicSpreadWarnings(analysis) {
  if (!analysis || !analysis.checkable || analysis.mixed) return []
  const longest = analysis.runs.reduce((a, b) => (b.numbers.length > a.numbers.length ? b : a))
  const others = analysis.runs.length - 1
  return [{
    key: 'topic-runs',
    severity: 'info',
    message: `Questions ${joinNumbers(longest.numbers)} are all on ${longest.topic}`
      + (others > 0 ? ` (and ${others} more place${others === 1 ? '' : 's'} where neighbours share a topic)` : '')
      + ' — mixing topics stops one gap costing a run of marks.',
  }]
}

function typeFamily(question) {
  return String(question?.type || 'mcq')
}

/**
 * Re-order one block so that, as far as the topics allow, no two neighbours
 * share one. Greedy: at each step take the topic with the most questions still
 * waiting that differs from the one just placed — the standard way to avoid
 * stranding a big topic at the end. Ties keep the teacher's original order.
 *
 * An untagged question has no topic to separate, so it keeps its exact slot;
 * only tagged questions trade places, among the tagged slots.
 */
function interleave(block, prevTopic) {
  const slots = []
  const remaining = []
  block.forEach((section, index) => {
    const topic = normalizeTopic(section.question.topic)
    if (topic) {
      slots.push(index)
      remaining.push({ section, index, topic })
    }
  })
  const ordered = []
  let prev = prevTopic
  while (remaining.length) {
    const waiting = new Map()
    for (const r of remaining) waiting.set(r.topic, (waiting.get(r.topic) || 0) + 1)
    const allowed = remaining.filter((r) => r.topic !== prev)
    const pool = allowed.length ? allowed : remaining
    pool.sort((a, b) => (waiting.get(b.topic) - waiting.get(a.topic)) || (a.index - b.index))
    const pick = pool[0]
    ordered.push(pick.section)
    remaining.splice(remaining.indexOf(pick), 1)
    prev = pick.topic
  }
  const out = block.slice()
  slots.forEach((slot, k) => { out[slot] = ordered[k] })
  return out
}

function hasAdjacentRepeat(block) {
  for (let i = 1; i < block.length; i += 1) {
    const a = normalizeTopic(block[i - 1].question.topic)
    if (a && a === normalizeTopic(block[i].question.topic)) return true
  }
  return false
}

/**
 * Plan — and apply — the re-ordering.
 *
 * @returns {{ sections: object[], moved: Array<{key, from, to}>, before, after }}
 *          `sections` is the ORIGINAL array when nothing moved.
 */
export function planTopicMix(sections) {
  const list = Array.isArray(sections) ? sections : []
  const before = analyseTopicSpread(list)
  if (!before.checkable || before.mixed) return { sections: list, moved: [], before, after: before }

  const next = list.slice()
  let i = 0
  while (i < list.length) {
    const head = list[i]
    const movable = (s) => s && s.kind !== 'passage' && s.kind !== 'pagebreak' && s.question && !s.question.locked
    if (!movable(head)) { i += 1; continue }
    let j = i + 1
    while (
      j < list.length
      && movable(list[j])
      && sectionPart(list[j]) === sectionPart(head)
      && typeFamily(list[j].question) === typeFamily(head.question)
    ) j += 1
    const block = list.slice(i, j)
    if (block.length >= 3 && hasAdjacentRepeat(block)) {
      const prevSection = i > 0 ? list[i - 1] : null
      const prevTopic = prevSection && prevSection.question && sectionPart(prevSection) === sectionPart(head)
        ? normalizeTopic(prevSection.question.topic)
        : null
      interleave(block, prevTopic).forEach((section, k) => { next[i + k] = section })
    }
    i = j
  }

  const numbersBefore = new Map()
  const numbersAfter = new Map()
  const number = (arr, map) => {
    let n = 0
    for (const s of arr) {
      if (!s || s.kind === 'pagebreak') continue
      if (s.kind === 'passage') { n += (s.passage?.questions || []).length; continue }
      if (s.question) { n += 1; map.set(getQuestionKey(s.question), n) }
    }
  }
  number(list, numbersBefore)
  number(next, numbersAfter)
  const moved = []
  for (const [key, from] of numbersBefore) {
    const to = numbersAfter.get(key)
    if (to !== from) moved.push({ key, from, to })
  }
  if (moved.length === 0) return { sections: list, moved, before, after: before }
  return { sections: next, moved, before, after: analyseTopicSpread(next) }
}

export function describeTopicMixResult(result) {
  if (!result) return ''
  if (!result.before.checkable) return 'Tag each question’s topic first, then topics can be mixed.'
  if (result.moved.length === 0) {
    return result.before.mixed
      ? 'Topics are already mixed.'
      : 'Nothing could be moved — the repeats are inside passages, across locked questions or in blocks too small to re-order.'
  }
  let sentence = `Re-ordered ${result.moved.length} question${result.moved.length === 1 ? '' : 's'} so neighbours are on different topics.`
  if (!result.after.mixed) sentence += ' A few repeats are left where one topic has more questions than the others can separate.'
  return `${sentence} Undo puts the old order back.`
}
