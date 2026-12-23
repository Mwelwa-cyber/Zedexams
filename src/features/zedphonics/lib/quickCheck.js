/**
 * The quick check: a few questions that open the next stage. It covers every
 * stage up to the one the child says they know: one sound from each letter
 * group, one word to read from each later stage, and one sound from the last.
 *
 * Most sounds have no recording yet, so a sound is asked for through a picture:
 * the word is said and the child taps the letters. A word to read has pictures
 * to choose from. Nothing says right or wrong until the end.
 */
import { STAGES } from './zedphonicsContent.js'

/** Where in the word the sound is, and so what the child is asked. */
export const ASKS = {
  start: 'What does it start with?',
  inside: 'Which sound is in it?',
  end: 'What does it end with?',
  read: 'Read it. Tap the picture.',
}

const sound = (stage, pic, where, right, opts, group = 0) => ({ kind: where, stage, group, pic, right, opts: opts.split(' ') })
const read = (stage, right, opts) => ({ kind: 'read', stage, group: 0, right, opts: opts.split(' ') })

const LETTERS = [
  sound(1, 'pen', 'start', 'p', 't p c', 1),
  sound(1, 'goat', 'start', 'g', 'g k r', 2),
  sound(1, 'ball', 'start', 'b', 'f h b', 3),
  sound(1, 'well', 'start', 'w', 'v w y', 4),
]
const SOUNDS = [
  sound(3, 'shell', 'start', 'sh', 'ch sh th'),
  sound(4, 'fly', 'start', 'fl', 'fl st br'),
  sound(5, 'gate', 'inside', 'a_e', 'i_e o_e a_e'),
  sound(6, 'boat', 'inside', 'oa', 'ai oa ee'),
  sound(7, 'star', 'end', 'ar', 'ar or er'),
  sound(8, 'chair', 'end', 'air', 'igh ore air'),
  sound(9, 'lamb', 'end', 'mb', 'kn tion mb'),
  sound(10, 'grapes', 'end', 's', 'est ing s'),
]
const WORDS = [
  read(2, 'cat', 'pot cat sun'),
  read(3, 'ship', 'ship fish pot'),
  read(4, 'flag', 'nest mat flag'),
  read(5, 'cake', 'cat cake flag'),
  read(6, 'rain', 'rain sun ship'),
  read(7, 'car', 'cat cake car'),
  read(8, 'light', 'flag light rain'),
  read(9, 'key', 'key car cake'),
  read(10, 'rainbow', 'rain rainbow boat'),
]

export const questionsFor = (stage) => [
  ...LETTERS,
  ...STAGES.slice(1, stage).flatMap(({ n }) => [
    ...(n === stage ? SOUNDS.filter((q) => q.stage === n) : []),
    ...WORDS.filter((q) => q.stage === n),
  ]),
]

/** Up to one miss in a short check, two in a longer one. */
export const passes = (questions, missed) => missed.length <= (questions.length > 6 ? 2 : 1)

/** What to practise first after a check that did not pass: { stage, group, name }. */
export function practiseFirst(questions, missed) {
  const { stage, group } = questions[missed[0]]
  return { stage, group, name: group ? `letter group ${group}` : STAGES[stage - 1].name }
}
