/**
 * What this teacher has learned from Puff, so that nothing is explained twice
 * unless it is asked for. Kept on the device, for each person that signs in on
 * it (a staff room computer has many): no names, only the parts and the days.
 *
 *   parts   { id: { what: its explanation was heard to the end, steps: gone through, or done alone } }
 *   said    { line: the day it was last spoken }: the small lines between the buttons are spoken once a day
 *   offers  { at: the last day, today: how many that day, parts: { id: the day | 'no' }, noes: how many in a row }
 */
const KEY = 'zedexams:puff-learned:'
const MOST_A_DAY = 3
const NOES = 3 // then Puff stops offering
const REST = 30 // for so many days

const dayOf = (time) => Math.floor(time / 86400000)

export function createLearned({ store = () => window.localStorage, now = () => Date.now() } = {}) {
  let who = null
  let all = null
  const blank = () => ({ parts: {}, said: {}, offers: { at: 0, today: 0, parts: {}, noes: 0 } })
  const read = () => {
    if (all) return all
    all = blank()
    try {
      const kept = JSON.parse(store().getItem(KEY + who) ?? 'null')
      if (kept?.parts) all = { ...all, ...kept, offers: { ...all.offers, ...kept.offers } }
    } catch { /* it is learned again */ }
    return all
  }
  const keep = () => { if (who) try { store().setItem(KEY + who, JSON.stringify(all)) } catch { /* until the page is closed */ } }
  const today = () => dayOf(now())

  return {
    /** Who is signed in. */
    use(uid) { if (uid !== who) { who = uid; all = null } },
    /** what: 'what' or 'steps'. */
    knows: (id, what = 'what') => Boolean(read().parts[id]?.[what]),
    learn(id, what) {
      if (!id || read().parts[id]?.[what]) return
      all.parts[id] = { ...all.parts[id], [what]: 1 }
      keep()
    },
    /** Whether a small line is due to be spoken today. Asking counts as saying it. */
    due(line) {
      if (read().said[line] === today()) return false
      all.said[line] = today()
      keep()
      return true
    },
    /** Whether Puff may offer its help with this part now. */
    mayOffer(id) {
      const { at, today: times, parts, noes } = read().offers
      if (all.parts[id]?.steps || parts[id] === 'no' || parts[id] === today()) return false
      if (noes >= NOES && today() - at < REST) return false
      return at !== today() || times < MOST_A_DAY
    },
    offered(id) {
      const { offers } = read()
      if (offers.noes >= NOES) offers.noes = 0
      offers.today = offers.at === today() ? offers.today + 1 : 1
      offers.at = today()
      offers.parts[id] = today()
      keep()
    },
    answered(id, yes) {
      const { offers } = read()
      offers.noes = yes ? 0 : offers.noes + 1
      if (!yes) offers.parts[id] = 'no'
      keep()
    },
  }
}
