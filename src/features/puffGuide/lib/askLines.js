/**
 * What Puff says round a question. None of these is recorded yet, so they are
 * only written on the screen, never read by another voice. Once a line stands
 * in voices/welcome.js with its recording, Puff says it: nothing to change here.
 * The list to record, with its size: docs/puff-answers.md (test:puff-pages).
 */
export const ASK = {
  think: 'Let me think…',
  welcome: 'You’re welcome. Ask me anything else about ZedExams.',
  whoIAm: 'Hello, I’m Puff. Ask me anything about ZedExams, or tell me which page to open.',
  limit: 'That’s my questions for today. See you tomorrow!',
  limitPages: 'I can still open any page for you.',
  limitPro: 'With Pro, you can ask me more every day.',
  busy: 'I’m still busy with your last question. Give me a moment.',
  off: 'I only know about ZedExams, so I can’t help with that one. Ask me about your lessons, your papers or your class.',
  unsure: 'I’m not sure about that one, and I don’t want to tell you something wrong. Try other words, or ask a person in Help & Support.',
  noPage: 'I can’t find a page by that name. Look through the list, or try another word.',
  resting: 'I can’t take new questions just now. I can still open any page, and answer what teachers have asked before.',
  later: 'I couldn’t find the answer just now. Please ask me again in a moment.',
  offline: 'You are not on the internet now. Ask me again when you are.',
}
/** Only written, under the box. */
export const NOTES = {
  coming: 'Puff’s voice is on its way. You can read the words here.',
  none: 'Puff’s voice did not come through. You can read the words here.',
  resting: 'Puff’s voice is resting. You can read the words here.',
}
export const MIC = {
  starting: 'One moment…',
  listening: 'I’m listening. Press the microphone when you are done.',
  ready: 'Read your words, then press the arrow to ask.',
  nothing: 'I didn’t hear anything. Press the microphone and try again, or type.',
  refused: 'The microphone is not allowed. Allow it in your browser’s settings, or type.',
  missing: 'I can’t find a microphone here. Please type.',
  network: 'I need the internet to hear you. Please type, or try again.',
  failed: 'The microphone did not work this time. Please type, or try again.',
}
export const leftToday = (left) => (left === 0 ? 'No questions left today' : `${left} question${left === 1 ? '' : 's'} left today`)
