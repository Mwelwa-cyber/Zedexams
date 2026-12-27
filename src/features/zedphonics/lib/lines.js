/**
 * What Zedphonics says in whole lines (2026-12-27): the instructions, questions
 * and cheers of the screens, and the story lines without their last word, in the
 * same made voice as the words. The reading sentences and story lines are found
 * in their own lists. A line that is not here is read by the device's own voice.
 *
 * A file is the line in small letters with a dash for everything that is not a
 * letter or a number, in `public/sounds/zedphonics/lines/`. A story line
 * without its last word ends in `-gap`.
 */
import { SENTENCES } from './sentences.js'
import { STORIES } from './stories.js'

const SAID = [
  'The last letter is quiet. It tells the other letter to say its long sound.',
  'See how the word changes',
  'Look at the letter that comes next. It changes the sound.',
  'It goes at the front',
  'It goes at the end',
  'One sound, two spellings',
  'One sound, three spellings',
  'A letter with another sound',
  'Two letters, one sound',
  'Three letters, one sound',
  'Four letters, one sound',
  'Say them close together',
  'Hear the long sound',
  'Tap the letter, and say its sound',
  'Your turn. Say the sound five times',
  'Trace it with your finger',
  'Which ones start with this sound?',
  'Which ones end with this sound?',
  'Listen to the parts',
  'Listen to the sounds',
  'Slide slowly',
  'Slide fast and say it',
  'Make the word',
  'Read them all',
  'Slide and read',
  'All finished',
  'Start at number 1',
  'Start at number 2',
  'Start at number 3',
  'Start at number 4',
  'Carry on from the arrow',
  'Tap on',
  'Tap on this one',
  'Let’s start again!',
  'Listen again',
  'Try again',
  'Pick a group',
  'Which group is next?',
  'Shall we go to group 2?',
  'Shall we go to group 3?',
  'Shall we go to group 4?',
  'Shall we go to group 5?',
  'Shall we go to group 6?',
  'Shall we go to group 7?',
  'Shall we go to group 8?',
  'Shall we go to group 9?',
  'Shall we go to group 10?',
  'Read the word. Then tap the picture.',
  'That’s great!',
  'Hooray!',
  'Wonderful!',
  'Well done!',
  'Super!',
  'You did it!',
  'What is the first sound in',
  'What is the next sound in',
  'What is the last sound in',
  'Listen. Tap the word',
  'Look, tap and say',
  'Everyday words',
  'What does it start with?',
  'Which sound is in it?',
  'What does it end with?',
  'Read it. Tap the picture.',
  'Learn my sounds',
  'Games',
  'Write it',
  'Stories',
  'All my sounds',
  'Coming soon',
  'Short stories',
  'Tap a book to read it!',
  'Sam the cat',
  'Ted and the dog',
]

const fileOf = (text) => text.toLowerCase().replace(/’/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 70).replace(/-$/, '')
const at = (name) => `/sounds/zedphonics/lines/${name}.mp3`
const whole = [...SAID, ...STORIES.flatMap((s) => s.lines), ...Object.values(SENTENCES).flat()]
const withoutEnd = STORIES.flatMap((s) => s.lines).map((line) => line.slice(0, line.lastIndexOf(' ')))

export const LINES = Object.freeze({
  ...Object.fromEntries(whole.map((text) => [text, at(fileOf(text))])),
  ...Object.fromEntries(withoutEnd.map((text) => [text, at(`${fileOf(text)}-gap`)])),
})

export const lineFor = (text) => LINES[text] || null

const ASKS = /^(What is the (?:first|next|last) sound in) (.+)\?$/
const CHEER = /^(.+)\. ([^.]+!)$/
const SENTENCE = /[^.!?]+[.!?]+/g

/**
 * The recordings that say a line, in order, or null when one is missing: the
 * line itself, a word alone, a question and its word, a word and its cheer, or sentence by
 * sentence. `wordFor` finds the recording of a word.
 */
export function spoken(text, wordFor) {
  if (LINES[text]) return [LINES[text]]
  if (wordFor(text)) return [wordFor(text)]
  const ask = text.match(ASKS)
  if (ask) return wordFor(ask[2]) && LINES[ask[1]] ? [LINES[ask[1]], wordFor(ask[2])] : null
  const cheer = text.match(CHEER)
  if (cheer && LINES[cheer[2]] && wordFor(cheer[1])) return [wordFor(cheer[1]), LINES[cheer[2]]]
  const parts = (text.match(SENTENCE) || []).map((s) => s.trim())
  return parts.length > 1 && parts.join(' ') === text && parts.every((s) => LINES[s]) ? parts.map((s) => LINES[s]) : null
}
