/**
 * nextQuestion — what "Add another question" adds, and where.
 *
 * A new paper starts with ONE blank question. The button under the last
 * question adds the next one in the same shape, in the same section, so a
 * teacher writing twenty multiple-choice questions is not sent through the
 * block picker twenty times. The picker is still one tap away for anything
 * else, and it is what the button opens when "the same again" has no obvious
 * meaning (after a diagram question, a matching table, a word-bank block).
 *
 * Pure: reads the sections, returns a description. The page performs the
 * insert with `insertStandaloneSection`, which also gives the new question its
 * ids.
 */

const TEXT_DEFAULT_MARKS = { short_answer: 2, essay: 6 }

function sectionPartId(section) {
  if (!section) return null
  if (section.kind === 'passage') return section.partId ?? null
  return section.question?.partId ?? null
}

function isTrueFalse(options) {
  const filled = (options || []).map(o => String(o ?? '').trim()).filter(Boolean)
  return filled.length === 2 && filled[0] === 'True' && filled[1] === 'False'
}

/**
 * @param {Array} sections   the studio's sections, in paper order
 * @param {number|null} afterIndex  index of the block the new question follows;
 *                                  null/out of range means "after the last one"
 * @returns {{ anchorId: string|null, mode: 'after', partId: string|null, overrides: object } | null}
 *          null when the block picker should open instead.
 */
export function nextQuestionSpec(sections = [], afterIndex = null) {
  const list = Array.isArray(sections) ? sections : []
  if (list.length === 0) {
    return { anchorId: null, mode: 'after', partId: null, overrides: mcqOverrides(4, 1) }
  }
  const index = Number.isInteger(afterIndex) && afterIndex >= 0 && afterIndex < list.length
    ? afterIndex
    : list.length - 1
  const anchor = list[index]
  const partId = sectionPartId(anchor)

  // The nearest question before the insertion point, in the same section. A
  // question in another section is not "the one before" as the teacher sees it.
  let reference = null
  for (let i = index; i >= 0; i -= 1) {
    const section = list[i]
    if (section?.kind !== 'standalone' || !section.question) continue
    if (sectionPartId(section) !== partId) continue
    reference = section.question
    break
  }

  const base = { anchorId: anchor?.id ?? null, mode: 'after', partId }
  if (!reference) return { ...base, overrides: mcqOverrides(4, 1) }

  const type = reference.type ?? 'mcq'
  const marks = Number.isFinite(Number(reference.marks)) && Number(reference.marks) > 0 ? Number(reference.marks) : null

  if (type === 'mcq') {
    if (isTrueFalse(reference.options)) {
      return { ...base, overrides: { ...mcqOverrides(4, marks ?? 1), options: ['True', 'False', '', ''] } }
    }
    const count = Array.isArray(reference.options) && reference.options.length >= 2 ? reference.options.length : 4
    return { ...base, overrides: mcqOverrides(count, marks ?? 1) }
  }
  if (type === 'short_answer' || type === 'essay') {
    return {
      ...base,
      overrides: { type, detectedType: type, options: [], correctAnswer: '', marks: marks ?? TEXT_DEFAULT_MARKS[type] },
    }
  }
  // Diagram, matching, numeric, sequence, word-bank… "the same again" would
  // copy a structure, not a shape. Let the teacher choose.
  return null
}

function mcqOverrides(optionCount, marks) {
  return {
    type: 'mcq',
    detectedType: 'mcq',
    options: Array.from({ length: optionCount }, () => ''),
    correctAnswer: 0,
    marks,
  }
}
