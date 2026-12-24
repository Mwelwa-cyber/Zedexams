// What the Picture bank page decides, apart from React so it can be tested.
import { STARTER_PACK } from './pictureBankStarterPack.js'

// The published figure behind the "rough cost" (US cents for one picture).
export const CENTS_LOW = 4
export const CENTS_HIGH = 6

/** "about $1.60 to $2.40" for a number of pictures. */
export function roughCost(count) {
  const usd = (cents) => `$${((count * cents) / 100).toFixed(2)}`
  return `about ${usd(CENTS_LOW)} to ${usd(CENTS_HIGH)}`
}

/** Starter pictures that are nowhere in the bank, waiting ones included. */
export function missingStarters(pictures) {
  const have = new Set((pictures || []).map((p) => p.nameLower || String(p.name || '').toLowerCase()))
  return STARTER_PACK.filter((item) => !have.has(item.name.toLowerCase()))
}

/**
 * What to fill in for a waiting picture: what the AI suggested, else the name it
 * came with. An uploaded or cut-out picture has only its file name and no search
 * words yet, which is not a name worth keeping, so its box starts empty.
 */
export function startingDetails(pic) {
  const named = Boolean(pic.keywords?.length)
  return {
    name: pic.aiSuggestedName || (named ? pic.name : '') || '',
    keywords: (pic.aiSuggestedKeywords?.length ? pic.aiSuggestedKeywords : pic.keywords || []).join(', '),
    subject: pic.aiSuggestedSubject || pic.subject || '_generic',
  }
}

export const detailsReady = (d) => Boolean(d.name.trim() && d.keywords.trim())

/** Where a waiting picture came from, in words. */
export function cameFrom(pic) {
  if (pic.source === 'ai') return 'Made with AI'
  if (pic.source === 'teacher') return 'Sent in by a teacher'
  return String(pic.sourceNote || '').replace(/^Bulk upload:\s*/, 'File: ') || 'From a sample paper'
}

/** Pictures teachers can find, narrowed by subject and by words (all of them must match). */
export function findPictures(pictures, { subject = 'all', words = '' } = {}) {
  const asked = words.toLowerCase().split(/\s+/).filter(Boolean)
  return (pictures || [])
    .filter((p) => p.status === 'active' && (subject === 'all' || p.subject === subject))
    .filter((p) => {
      const hay = [p.name, ...(p.keywords || [])].join(' ').toLowerCase()
      return asked.every((w) => hay.includes(w))
    })
    .sort((a, b) => String(a.name).localeCompare(String(b.name)))
}
