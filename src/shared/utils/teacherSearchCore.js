/**
 * The teacher search (header, every teacher page, Ctrl+K): what can be found
 * and in what order.
 *
 * Pure, no imports, so it tests under plain node (teacherSearchCore.test.js).
 * Same matching idea as the admin palette (features/adminShell/lib/
 * adminNavSearch.js): every typed word must be found somewhere in an entry,
 * a match in the name comes before a match in its other words, and equal
 * matches keep the order they were given in.
 *
 * An entry is { id, label, to, detail?, keywords?, group }.
 */

export const SEARCH_GROUPS = [
  { id: 'tools', label: 'Tools and pages' },
  { id: 'documents', label: 'My documents' },
  { id: 'classes', label: 'My classes' },
]

/** Most results shown for one group. */
export const GROUP_LIMIT = 6

const normalize = (value) =>
  String(value ?? '').toLowerCase().replace(/[_\-–—/,.()]+/g, ' ').replace(/\s+/g, ' ').trim()

export function searchTokens(query) {
  const text = normalize(query)
  return text ? text.split(' ') : []
}

/** 0 best … 4 (over 3: not by its name); null when the entry does not match. */
export function rankEntry(entry, tokens) {
  const label = normalize(entry?.label)
  const words = Array.isArray(entry?.keywords) ? entry.keywords.join(' ') : entry?.keywords
  const all = `${label} ${normalize(entry?.detail)} ${normalize(words)}`
  if (!tokens.length || !tokens.every((t) => all.includes(t))) return null
  const query = tokens.join(' ')
  if (label === query) return 0
  if (label.startsWith(query)) return 1
  const labelWords = label.split(' ')
  if (tokens.every((t) => labelWords.some((w) => w.startsWith(t)))) return 2
  if (tokens.every((t) => label.includes(t))) return 3
  // "mark register" is exactly what the Class Register is for.
  if (Array.isArray(entry?.keywords) && entry.keywords.some((w) => normalize(w) === query)) return 3.5
  return 4
}

/** Entries that match, best first. */
export function searchEntries(entries, query, limit = GROUP_LIMIT) {
  const tokens = searchTokens(query)
  return (entries || [])
    .map((entry, index) => ({ entry, index, rank: rankEntry(entry, tokens) }))
    .filter((x) => x.rank !== null)
    .sort((a, b) => a.rank - b.rank || a.index - b.index)
    .slice(0, limit)
    .map((x) => x.entry)
}

/**
 * Results in groups, empty groups left out. `sources` is { tools, documents,
 * classes }. A group whose best match is a name comes before one that matched
 * only on its other words, so typing a document's title shows the document
 * first.
 */
export function searchAll(sources, query) {
  const tokens = searchTokens(query)
  if (!tokens.length) return []
  return SEARCH_GROUPS
    .map((group, index) => {
      const items = searchEntries(sources?.[group.id], query)
      return { ...group, items, index, best: items.length ? rankEntry(items[0], tokens) : 9 }
    })
    .filter((g) => g.items.length)
    .sort((a, b) => Number(a.best > 3) - Number(b.best > 3) || a.index - b.index)
    .map(({ id, label, items }) => ({ id, label, items }))
}

/** Move the highlight by one, wrapping at both ends. */
export function moveHighlight(current, delta, count) {
  if (!count) return 0
  return (((Number(current) || 0) + delta) % count + count) % count
}

/** Join entries that open the same address: first name wins, words add up. */
export function mergeByAddress(entries) {
  const byTo = new Map()
  for (const entry of entries || []) {
    if (!entry?.to || !entry.label) continue
    const seen = byTo.get(entry.to)
    const words = [].concat(entry.keywords || [])
    if (!seen) byTo.set(entry.to, { ...entry, keywords: words })
    else {
      seen.keywords = [...seen.keywords, entry.label, ...words]
      if (!seen.detail && entry.detail) seen.detail = entry.detail
    }
  }
  return [...byTo.values()]
}
