/**
 * A question to Puff, from the press to the voice.
 *
 * Opening a page and a greeting never leave the browser. Anything else goes to
 * the server (functions/puffAsk), which gives a saved answer or makes a new one:
 *   a new answer    the words at once, the voice as soon as it is recorded
 *   a saved answer  both together. A voice that takes too long does not keep the words waiting.
 * With the sound off no voice is fetched, and so none is recorded either.
 *
 * Outside React, like the guide: the teacher may go to another page meanwhile.
 */
import { ASK } from './askLines.js'
import { pageAskedFor, smallTalk } from './pageNames.js'

const VOICE_WAITS = 3500 // how long the words of a saved answer wait for its voice
const STILL_FRESH = 5 * 60 * 1000 // the number of questions left is asked for again after this

/**
 * @param {object} o
 * @param {ReturnType<import('./guide.js').createGuide>} o.guide
 * @param {(data: object) => Promise<object>} o.server
 * @param {(words: string, reply: object) => void} o.keep  keeps the recording in a reply, so that it can be played
 * @param {() => boolean} o.silent  the sound is off
 * @param {() => void} [o.ready]  lets a recording play that comes later than the press
 */
export function createAsking({ guide, server, keep, silent, ready = () => {}, offline = () => typeof navigator !== 'undefined' && navigator.onLine === false, now = Date.now }) {
  let state = { left: null, plan: null, voice: '' } // voice: the name of a line in NOTES, or ''
  let turn = 0 // a new question makes the old one forget what it was going to do
  let readAt = 0
  let who = null
  const voices = new Map() // id → whether its voice came
  const listeners = new Set()
  const set = (next) => { state = { ...state, ...next }; listeners.forEach((tell) => tell()) }
  const counted = (reply) => { if (Number.isFinite(reply?.left)) { readAt = now(); set({ left: reply.left, ...(reply.plan ? { plan: reply.plan } : {}) }) } }

  /** '' when the voice is here, or why it is not. */
  function voiceOf(id, words) {
    if (!voices.has(id)) {
      voices.set(id, server({ do: 'voice', id }).then((reply) => {
        if (reply?.status !== 'ready') return ['day', 'month', 'resting'].includes(reply?.why) ? 'resting' : 'none'
        keep(words, reply)
        return ''
      }).catch(() => 'none').then((why) => { if (why) voices.delete(id); return why }))
    }
    return voices.get(id)
  }
  const isUp = (id) => { const s = guide.getState(); return s.mode === 'answer' && s.reply?.id === id }

  async function sayWhenReady(id, words, asked = false) {
    const mine = turn
    set({ voice: 'coming' })
    const why = await voiceOf(id, words)
    if (mine !== turn) return
    set({ voice: why })
    // The teacher has closed Puff, put the phone away or begun to speak: no voice comes out of nowhere.
    if (!why && isUp(id) && !silent() && (asked || !guide.getState().paused)) guide.aloud()
  }

  const asking = {
    getState: () => state,
    subscribe(tell) { listeners.add(tell); return () => listeners.delete(tell) },
    /** Another person on this device: nothing of the last one stays. */
    use(uid) { if (who === uid) return; who = uid; turn++; readAt = 0; set({ left: null, plan: null, voice: '' }) },
    /** Puff was opened: how many questions are left. */
    async look({ again = false } = {}) {
      if (!again && now() - readAt < STILL_FRESH) return
      const mine = who
      try { const reply = await server({ do: 'left' }); if (mine === who) counted(reply) } catch { /* the number is not shown */ }
    },

    async ask(text, page = null) {
      const asked = text.replace(/\s+/g, ' ').trim()
      if (!asked) return
      const mine = ++turn
      set({ voice: '' })
      const say = (words, act, reply = {}) => guide.answer({ asked, words, act, reply })
      const kind = smallTalk(asked)
      if (kind) { say(ASK[kind], 'done'); return }
      const wanted = pageAskedFor(asked)
      if (wanted?.page) { guide.openPage(wanted.page.id, asked); return }
      if (wanted) { say(ASK.noPage, 'ponder', { list: true }); return }
      if (offline()) { say(ASK.offline, 'remember'); return }

      guide.think(asked)
      if (!silent()) ready() // while the press still counts: a phone plays nothing later without it
      const got = await server({ do: 'ask', question: asked, page }).catch(() => ({ status: 'later' }))
      counted(got)
      // Closed, or gone on to something else: an answer that was made is saved, and asking again is free.
      if (mine !== turn || !guide.getState().thinking) return
      if (got.status === 'answer') {
        const { id, words, part, fresh } = got
        const speaks = Boolean(id) && !silent()
        let here = null
        if (speaks && !fresh) {
          here = await Promise.race([voiceOf(id, words), new Promise((done) => setTimeout(done, VOICE_WAITS, null))])
          if (mine !== turn || !guide.getState().thinking) return
        }
        guide.answer({ asked, words, act: 'check', reply: { id, part }, aloud: here === '' })
        if (speaks && here !== '') await sayWhenReady(id, words)
      } else if (got.status === 'limit') {
        const free = got.plan === 'free'
        say([ASK.limit, ASK.limitPages, ...(free ? [ASK.limitPro] : [])].join(' '), 'remember', { plans: free })
      } else if (got.status === 'unsure') say(ASK.unsure, 'ponder', { part: 'help', near: got.part && got.part !== 'help' ? got.part : null })
      else if (got.status === 'resting') say(ASK.resting, 'remember', { until: got.until })
      else say(ASK[got.status] ?? ASK.later, 'remember', { again: asked })
    },
    /** "Hear it", and the sound switched on while an answer is on the screen. */
    hear() {
      const { mode, reply, words } = guide.getState()
      if (mode !== 'answer' || !reply?.id) return undefined
      turn++
      return sayWhenReady(reply.id, words, true)
    },
  }
  return asking
}
