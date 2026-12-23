import { STAGES, lessonFor, stageOf } from '../zedphonicsContent.js'
import { PICKER, cardFor } from './soundCards.js'

/** The lesson a teacher shows for a card, or null where there is none yet. */
export const lessonOf = (card) => lessonFor(card.lesson || card.id)?.sound || null

/** A tile of stage 2 is a word: it opens the lesson of its own ending. */
const lessonOfTile = (shown, card) => (card.stage === 2 && lessonFor(shown.slice(1))?.sound) || lessonOf(card)

/** Every stage with its sounds, for a teacher. Nothing here is ever locked. */
export const TEACHER_STAGES = Object.freeze(STAGES.map((stage, i) => ({
  ...stage,
  lists: PICKER[i].map(({ name, tiles }) => ({
    name,
    tiles: tiles.map(([shown, id, like, lesson]) => {
      const card = cardFor(id)
      return { key: `${shown}-${id}-${like || ''}`, shown, like, card: id, lesson: lesson || lessonOfTile(shown, card) }
    }),
  })),
})))

/** The stage a sound's lesson or card belongs to, to open the list where the teacher left it. */
export const stageFor = (sound) => cardFor(sound)?.stage || stageOf(sound)?.n || 1
