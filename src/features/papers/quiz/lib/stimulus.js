/**
 * Re-export only. How a question's passage/map attaches as `stimulus` lives in
 * the shared past-paper quiz package, so the server's start and submit calls
 * and the browser's practice fallback attach it the same way.
 *
 * @see functions/shared/paperQuiz/stimulus.js
 *
 * DO NOT ADD A RULE HERE.
 */
export {
  attachStimuli,
  carryStimuli,
  toStimulus,
} from '../../../../../functions/shared/paperQuiz/stimulus.js'
