/**
 * One spelling for a question's thinking level.
 *
 * A saved question may carry only these six keys. The generator and
 * British-English teachers write "analyse" for `analyze`; written as it came,
 * that one word made the whole question refuse to save.
 */

// Revised Bloom's taxonomy, lower-order → higher-order.
export const BLOOM_LEVELS = ['remember', 'understand', 'apply', 'analyze', 'evaluate', 'create']

const BLOOM_ALIASES = {
  analyse: 'analyze',
  analysing: 'analyze',
  analyzing: 'analyze',
  evaluating: 'evaluate',
  remembering: 'remember',
  understanding: 'understand',
  applying: 'apply',
  creating: 'create',
}

/** Canonical Bloom key for any accepted spelling, or '' when unrecognised. */
export function normalizeBloomLevel(value) {
  const raw = String(value || '').trim().toLowerCase()
  if (!raw) return ''
  const folded = BLOOM_ALIASES[raw] || raw
  return BLOOM_LEVELS.includes(folded) ? folded : ''
}
