/**
 * What a question shares with its neighbours in a paper: the passage, map or
 * picture that sits above a group of questions. It lives on the paper, not on
 * the question, so the question bank used to lose it and "Which town is north
 * of the river?" arrived without its map.
 *
 * On a bank question it is `passage`:
 *   an object   the shared part, all of it
 *   null        known to have none
 *   (no key)    saved before 30 December 2026, or not known. Such a question is
 *               never taken for a copy of another one.
 *
 * Pure, no imports. functions/questionBankImages/sharedPartsCore.js holds the
 * same rule for the server, and its test compares the two.
 */

/** Does this document hold anything a learner can see? */
function docHolds(node) {
  if (!node || typeof node !== 'object') return false
  if (node.type === 'text') return Boolean(String(node.text || '').trim())
  if (!['doc', 'paragraph', 'hardBreak'].includes(node.type)) return true
  return (node.content || []).some(docHolds)
}

function filled(value) {
  if (value == null || value === '') return false
  if (typeof value === 'object') return docHolds(value)
  const text = String(value)
  if (text.trim().startsWith('{')) {
    try {
      return docHolds(JSON.parse(text))
    } catch {
      return true
    }
  }
  // A picture, or a word outside the tags.
  return /<img\b/i.test(text) || /(?:^|>)[^<>]*[^\s<>]/.test(text.replace(/&nbsp;/g, ' '))
}

/** A paper's passage as the bank keeps it. Null when it holds nothing, undefined when its picture is not uploaded. */
export function sharedPartOf(passage) {
  if (!passage || typeof passage !== 'object') return null
  const imageUrl = typeof passage.imageUrl === 'string' ? passage.imageUrl : ''
  if (imageUrl.startsWith('blob:') || imageUrl.startsWith('data:')) return undefined
  const diagram = passage.imageDiagram && passage.imageDiagram.libraryKey
    ? { libraryKey: String(passage.imageDiagram.libraryKey), params: passage.imageDiagram.params || {} }
    : null
  const part = {
    ...(filled(passage.instructions) ? { instructions: passage.instructions } : {}),
    ...(filled(passage.passageText) ? { text: passage.passageText } : {}),
    ...(imageUrl ? { imageUrl } : {}),
    ...(diagram ? { imageDiagram: diagram } : {}),
  }
  if (!Object.keys(part).length) return null
  const title = String(passage.title || '').trim()
  const alt = String(passage.imageAlt || '').trim()
  return {
    ...part,
    ...(title ? { title } : {}),
    ...(imageUrl && alt ? { imageAlt: alt } : {}),
    ...(passage.passageKind ? { kind: String(passage.passageKind) } : {}),
  }
}

/** The questions of a paper, each with what it shares with its neighbours. */
export function withSharedParts(questions, passages) {
  const parts = new Map((passages || []).filter((p) => p?.id).map((p) => [p.id, sharedPartOf(p)]))
  return (questions || []).map((question) => {
    if (!question || typeof question !== 'object') return question
    const { passage: _old, ...own } = question
    const part = own.passageId ? parts.get(own.passageId) : null
    return part === undefined ? own : { ...own, passage: part }
  })
}
