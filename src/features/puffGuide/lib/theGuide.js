/** The one guide, with its voice. Made when Puff is first on a page. */
import { createTalk } from '../../../shared/characters/voice/talk.js'
import { askPuff, soundOf } from '../../../services/puffAsk.js'
import { createAsking } from './asking.js'
import { createGuide } from './guide.js'
import { createLearned } from './learned.js'
import { puffPrefs } from './puffPrefs.js'
import { createPuffVoices } from './voices.js'

const PATIENCE = 15000 // every line of Puff's is recorded, so on a slow network it is waited for

const listeners = new Set()
/**
 * What stands between the teacher and Puff's voice: 'late', it is still being fetched. 'lost', it did not
 * come. 'press', the browser wants a press first. '' as soon as anything is heard.
 */
export const onVoiceTrouble = (tell) => { listeners.add(tell); return () => listeners.delete(tell) }
const trouble = (what) => () => listeners.forEach((tell) => tell(what))

const voices = createPuffVoices()
export const talk = createTalk(voices, {
  muted: () => !puffPrefs().aloud,
  patience: PATIENCE,
  late: trouble('late'),
  noVoice: trouble('lost'),
  blocked: trouble('press'),
  heard: () => { trouble('')(); theGuide.heard() },
  unheard: () => theGuide.unheard(),
})
export const learned = createLearned()
export const theGuide = createGuide({ talk, learned, silent: () => !puffPrefs().aloud })
export const theAsking = createAsking({
  guide: theGuide, server: askPuff, silent: () => !puffPrefs().aloud, ready: () => talk.ready?.(),
  keep: (words, reply) => voices.keep(words, soundOf(reply), reply.seconds),
})
/** Fetches the recordings, only for someone who is about to hear them. */
export function bringVoices({ mode, part }) {
  if (mode === 'corner') voices.bringFirst()
  else if (['welcome', 'setup', 'look'].includes(mode)) voices.bringWelcome()
  else if (part && mode !== 'help') voices.bringPart(part.id)
  else voices.bringGuide(part?.id)
}
