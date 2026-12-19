/**
 * Focus room (Z-Study, 2026-12) — the pure rules behind the study timer.
 *
 * The mockup's rhythm is the learner timetable's: 45 minutes of study, then a
 * 15 minute break. Each phase ends on its own and waits for the learner to
 * press Start again, with a sound cue: one chime when study starts, two when
 * the break starts, three when it is time to study again.
 *
 * Time is kept as an END timestamp, not a counter that ticks down: a browser
 * slows timers in a background tab, and a counter would fall behind the
 * clock. The remaining time is always worked out from `endsAt - now`.
 *
 * Nothing here is saved to the server. The sound choice and today's count of
 * finished study sessions live in the device's own storage.
 */

export const STUDY_SECONDS = 45 * 60
export const BREAK_SECONDS = 15 * 60

export const TONES = Object.freeze(['Bell', 'Soft chime', 'Drum'])

/** How many times the cue plays: study starts 1, break starts 2, study again 3. */
export function cueRepeats(cue) {
  if (cue === 'break') return 2
  if (cue === 'again') return 3
  return 1
}

/** The words shown with each cue. */
export const CUE_TEXT = Object.freeze({
  study: 'Study time started',
  break: 'Break time. Stand up and stretch.',
  again: 'Time to study again',
  test: 'This is your sound',
})

export function phaseSeconds(mode) {
  return mode === 'break' ? BREAK_SECONDS : STUDY_SECONDS
}

/** "45:00". Never negative; minutes may pass 59 (no hours on this clock). */
export function formatClock(seconds) {
  const s = Math.max(0, Math.round(Number(seconds) || 0))
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`
}

/** Spoken form: "44 minutes 30 seconds left". */
export function clockLabel(seconds) {
  const s = Math.max(0, Math.round(Number(seconds) || 0))
  const m = Math.floor(s / 60)
  const r = s % 60
  return `${m} ${m === 1 ? 'minute' : 'minutes'} ${r} ${r === 1 ? 'second' : 'seconds'} left`
}

/** Whole seconds left until `endsAt`, rounded up so 0 means the time is over. */
export function secondsLeft(endsAt, now = Date.now()) {
  const ms = Number(endsAt) - Number(now)
  if (!Number.isFinite(ms) || ms <= 0) return 0
  return Math.ceil(ms / 1000)
}

/** What follows a phase that has run out: the other phase, paused, and its cue. */
export function nextPhase(mode) {
  return mode === 'break'
    ? { mode: 'study', left: STUDY_SECONDS, cue: 'again', finishedStudy: false }
    : { mode: 'break', left: BREAK_SECONDS, cue: 'break', finishedStudy: true }
}

/** The Start button's words. */
export function startLabel({ running, left, mode }) {
  if (running) return 'Pause'
  const total = phaseSeconds(mode)
  return left > 0 && left < total ? 'Keep going' : 'Start'
}

/**
 * Today's count of finished study sessions, from the stored `{ day, count }`.
 * A count from another day reads 0.
 */
export function sessionsToday(stored, dayKey) {
  if (!stored || typeof stored !== 'object' || stored.day !== dayKey) return 0
  const n = Number(stored.count)
  return Number.isInteger(n) && n > 0 ? n : 0
}

export function sessionsLine(count) {
  if (!count) return 'No study session finished yet today'
  return `${count} study ${count === 1 ? 'session' : 'sessions'} finished today`
}

/**
 * What the learner can say they are studying, best first: what they were last
 * reading, the topic their quizzes say to work on, then each of their
 * subjects. Each choice has a stable `id`.
 */
export function focusChoices({ resume = null, weakTopic = null, subjects = [] } = {}) {
  const out = []
  if (resume && resume.kind !== 'quiz' && resume.title) {
    out.push({ id: `resume:${resume.id || resume.title}`, title: String(resume.title).trim(), sub: resume.subjectLabel ? `${resume.subjectLabel} · carry on reading` : 'Carry on reading' })
  }
  if (weakTopic && weakTopic.topic) {
    const name = weakTopic.untagged ? 'Mixed questions' : (weakTopic.displayTopic || weakTopic.topic)
    out.push({ id: `topic:${weakTopic.subjectLabel || ''}|${weakTopic.topic}`, title: String(name).trim(), sub: weakTopic.subjectLabel ? `${weakTopic.subjectLabel} · a topic to work on` : 'A topic to work on' })
  }
  for (const s of Array.isArray(subjects) ? subjects : []) {
    if (!s || !s.id || !s.label) continue
    out.push({ id: `subject:${s.id}`, title: s.label, sub: 'Any topic' })
  }
  return out
}
