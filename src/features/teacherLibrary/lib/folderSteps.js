/** The folder steps of My Library: what each holds, and which can be skipped. */

export function countLeaves(node) {
  if (!node) return 0
  if (Array.isArray(node)) return node.length
  let total = 0
  for (const k of Object.keys(node)) total += countLeaves(node[k])
  return total
}

/** The steps under a type, outermost first. */
export function stepsFor(section) {
  return ['syllabus', 'grade', section?.hasTerm && 'term', 'subject', section?.hasAssessmentType && 'assess'].filter(Boolean)
}

/**
 * The selection after the teacher's tap: a following step with only one folder
 * that holds anything is taken for them.
 */
export function skipSingleSteps(tree, sel, section) {
  if (!section) return sel
  const next = { ...sel }
  let branch = tree?.[section.id]
  for (const step of stepsFor(section)) {
    if (!next[step]) {
      const filled = Object.keys(branch || {}).filter((k) => countLeaves(branch[k]) > 0)
      if (filled.length !== 1) return next
      next[step] = filled[0]
    }
    branch = branch?.[next[step]]
  }
  return next
}
