/**
 * Where a child is: the sound they are on and their reading level, 1 to 10, one
 * for each stage. Pure, so the moving up can be tested.
 *
 * Both move only two ways: the teacher sets them, or the child finishes the
 * lesson they are on (the sound goes on) or passes a quick check (the level
 * goes up, to the first sound of the next stage).
 */
import { cardFor } from '../teacher/soundCards.js'
import { STAGES, lessonFor, soundAfter, stageOf } from '../zedphonicsContent.js'

export const LEVELS = STAGES.length

export const soundsOf = (level) => STAGES[level - 1].groups.flatMap((g) => g.sounds)
export const startOf = (level) => ({ level, sound: soundsOf(level)[0] })

/** What was saved, made whole: nothing yet is Level 1 and s, and a sound is always one of its own level. */
export function placeOf(saved) {
  const own = stageOf(saved?.sound)?.n
  const level = Number.isInteger(saved?.level) && saved.level >= 1 && saved.level <= LEVELS ? saved.level : own || 1
  return own === level ? { level, sound: saved.sound } : startOf(level)
}

/** After a lesson, or null when nothing changes: an earlier sound was practised again, or a quick check is due. */
export function afterLesson(place, sound) {
  const next = place.sound === sound ? soundAfter(sound) : null
  return next ? { level: place.level, sound: next } : null
}

/** After passing the quick check of a stage, or null when the child is past it already. The last level is the end. */
export const afterCheck = (place, stage) => (stage >= place.level && stage < LEVELS ? startOf(stage + 1) : null)

/** A sound as a teacher reads it on the list: { big: 'sh', word: 'ship' }. */
export function faceOf(sound) {
  const { shown = sound, like, words } = lessonFor(sound)
  return { big: shown, word: like || cardFor(sound)?.like.replace(/^as in /, '') || words[0].text }
}
