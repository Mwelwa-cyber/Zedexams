/**
 * Puff's recordings. The few words of its own and the welcome are listed with
 * the page; the list of the rest comes once Puff is asked something, and the
 * sound of a part only when that part is asked about, then kept on the device.
 */
import { createVoices } from '../../../services/friendVoices.js'
import { keyOf, sentencesOf } from '../../../shared/characters/voice/linesCore.js'
import { trackOf } from '../../../shared/characters/voice/mouths.js'
import { GUIDE, WELCOME } from './voices/welcome.js'

const MOST_KEPT = 12

/**
 * @param {() => Promise<Record<string, {packs: string[], lines: object}>>} [load] the list of the parts' recordings
 * @param {(sets: object[]) => ReturnType<typeof createVoices>} [make]
 */
export function createPuffVoices(load = () => import('./voices/parts.js').then((m) => m.default), make = createVoices) {
  const sets = { guide: GUIDE, welcome: WELCOME }
  const made = new Map()
  const kept = new Map() // the answers that were just heard (lib/asking.js), by their words
  let last = null // the part that was asked about: a line that two parts share is taken from its sound
  let listed = null
  let here = false
  const voicesOf = (id) => {
    if (!sets[id]) return null
    if (!made.has(id)) made.set(id, make([sets[id]]))
    return made.get(id)
  }
  const bringList = () => {
    listed ??= load().then((parts) => { Object.assign(sets, parts); here = true }).catch(() => { listed = null })
    return listed
  }
  /** Fetches some of them one after another, those that are said first first. */
  const bring = async (...ids) => {
    for (const id of ids) {
      if (!sets[id]) await bringList()
      await voicesOf(id)?.bring()
    }
  }
  return {
    /** Before anyone has pressed Puff: only the few words it says first, so that it can answer at once. */
    bringFirst: () => bring('guide'),
    bringWelcome: () => bring('welcome', 'guide'),
    /** Puff was pressed: its own words, and the part of this page, which is what most ask about. */
    async bringGuide(part) { await Promise.all([bring('guide'), bringList()]); if (part) await bring(part, 'shared') },
    bringPart(part) { last = part; return bring(part, 'shared') },
    /** The list of the parts' lines is still on its way: a line that is not found yet may be in it. */
    coming: () => Boolean(listed) && !here,
    /** An answer to a teacher's question, whose recording came from the server. The last few are kept. */
    keep(words, audio, seconds) {
      const url = URL.createObjectURL(audio)
      kept.set(keyOf(words), { mouth: trackOf(sentencesOf(words), seconds), coming: false, url: () => url })
      if (kept.size > MOST_KEPT) { const [first] = kept.keys(); URL.revokeObjectURL(kept.get(first).url()); kept.delete(first) }
    },
    /** Looking for a line also brings its sound, and brings it again when it did not come before. */
    find(who, key) {
      if (kept.has(key)) return kept.get(key)
      const has = (id) => Boolean(sets[id]?.lines[who]?.[key])
      const id = [last, 'guide', 'welcome', ...Object.keys(sets)].find((s) => s && has(s))
      if (id) voicesOf(id).bring()
      else if (!here) bringList()
      return id ? voicesOf(id).find(who, key) : null
    },
  }
}
