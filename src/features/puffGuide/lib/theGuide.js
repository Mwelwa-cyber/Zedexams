/** The one guide, with its voice. Made when Puff is first on a page. */
import { createTalk } from '../../../shared/characters/voice/talk.js'
import { createGuide } from './guide.js'
import { puffPrefs } from './puffPrefs.js'
import { createPuffVoices } from './voices.js'

let noVoice = false
const listeners = new Set()
// Told when this device can say nothing aloud, or its browser wants a press first.
export const onVoiceTrouble = (tell) => { listeners.add(tell); return () => listeners.delete(tell) }

const voices = createPuffVoices()
export const talk = createTalk(voices, {
  muted: () => !puffPrefs().aloud,
  noVoice: () => { noVoice = true; listeners.forEach((tell) => tell('none')) },
  blocked: () => listeners.forEach((tell) => tell('press')),
})
export const theGuide = createGuide({ talk, silent: () => noVoice || !puffPrefs().aloud })
/** Fetches the recordings, only for someone who is about to hear them. */
export function bringVoices({ mode, part }) {
  if (['welcome', 'setup', 'look'].includes(mode)) voices.bringWelcome()
  else if (part && mode !== 'help') voices.bringPart(part.id)
  else voices.bringGuide(part?.id)
}
