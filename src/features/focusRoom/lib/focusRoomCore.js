/**
 * Focus room (Z-Study, 2026-12) — the pure rules behind the study timer.
 *
 * The learner picks 25, 45 or 60 minutes of study (45 by default); the break
 * after it is 5 minutes after 25, else 15. Each phase ends on its own and
 * waits for the learner to press Start again, with a sound cue: one chime
 * when study starts, two when the break starts, three when it is time to
 * study again.
 *
 * Time is kept as an END timestamp, not a counter that ticks down: a browser
 * slows timers in a background tab, and a counter would fall behind the
 * clock. The remaining time is always worked out from `endsAt - now`.
 *
 * The timer lives in the device's storage (lib/focusTimerStore.js), so it
 * keeps running while the learner opens a note, refreshes, or locks the
 * phone; whichever screen notices that a phase has ended settles it, once.
 * A finished study session is saved to the learner's study history
 * (`studyHistory/{uid}/entries/{sessionId}`): the picked topic, the minutes,
 * the day and the time it ended — never words the learner typed.
 */

import { subjectSlug, topicKey } from '../../../shared/utils/topicQuizLinks.js'

export const STUDY_LENGTHS = Object.freeze([25, 45, 60])
export const DEFAULT_STUDY_MINUTES = 45

/** The break after a study length: 5 minutes after 25, else 15. */
export function breakMinutesFor(studyMinutes) {
  return Number(studyMinutes) === 25 ? 5 : 15
}

/** A stored length that is not one of the three reads as 45. */
export function normalizeLength(minutes) {
  const n = Number(minutes)
  return STUDY_LENGTHS.includes(n) ? n : DEFAULT_STUDY_MINUTES
}

export const STUDY_SECONDS = DEFAULT_STUDY_MINUTES * 60
export const BREAK_SECONDS = breakMinutesFor(DEFAULT_STUDY_MINUTES) * 60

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

export function phaseSeconds(mode, studyMinutes = DEFAULT_STUDY_MINUTES) {
  const m = normalizeLength(studyMinutes)
  return (mode === 'break' ? breakMinutesFor(m) : m) * 60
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
export function nextPhase(mode, studyMinutes = DEFAULT_STUDY_MINUTES) {
  return mode === 'break'
    ? { mode: 'study', left: phaseSeconds('study', studyMinutes), cue: 'again', finishedStudy: false }
    : { mode: 'break', left: phaseSeconds('break', studyMinutes), cue: 'break', finishedStudy: true }
}

/** The Start button's words. */
export function startLabel({ running, left, mode, minutes = DEFAULT_STUDY_MINUTES }) {
  if (running) return 'Pause'
  const total = phaseSeconds(mode, minutes)
  return left > 0 && left < total ? 'Keep going' : 'Start'
}

// ── The timer as data ─────────────────────────────────────────────────
//
// { mode, minutes, running, endsAt, left, sessionId, pick }
//   endsAt     ms timestamp while running, else null
//   left       seconds left while paused (and a copy while running)
//   sessionId  the study session under way (made when study starts fresh)
//   pick       { id, title, subject, to } — what the learner is studying

export function initialTimer(minutes = DEFAULT_STUDY_MINUTES) {
  const m = normalizeLength(minutes)
  return { mode: 'study', minutes: m, running: false, endsAt: null, left: phaseSeconds('study', m), sessionId: null, pick: null }
}

function cleanPick(pick) {
  if (!pick || typeof pick !== 'object' || !pick.id || !pick.title) return null
  return {
    id: String(pick.id).slice(0, 200),
    title: String(pick.title).trim().slice(0, 80),
    subject: pick.subject ? String(pick.subject).slice(0, 60) : null,
    to: typeof pick.to === 'string' && pick.to.startsWith('/') ? pick.to.slice(0, 300) : null,
  }
}

/** A stored timer, made safe: anything unreadable starts again from the top. */
export function normalizeTimer(raw) {
  if (!raw || typeof raw !== 'object') return initialTimer()
  const minutes = normalizeLength(raw.minutes)
  const mode = raw.mode === 'break' ? 'break' : 'study'
  const total = phaseSeconds(mode, minutes)
  const endsAt = Number(raw.endsAt)
  const running = raw.running === true && Number.isFinite(endsAt) && endsAt > 0
  const leftRaw = Math.round(Number(raw.left))
  const left = Number.isFinite(leftRaw) && leftRaw >= 0 && leftRaw <= total ? leftRaw : total
  return {
    mode,
    minutes,
    running,
    endsAt: running ? endsAt : null,
    left,
    sessionId: typeof raw.sessionId === 'string' && /^[A-Za-z0-9_-]{6,64}$/.test(raw.sessionId) ? raw.sessionId : null,
    pick: cleanPick(raw.pick),
  }
}

/** Press Start: run from what is left (or a full phase), cue only on a fresh phase. */
export function startTimer(state, now, newSessionId) {
  const total = phaseSeconds(state.mode, state.minutes)
  const from = state.left > 0 ? state.left : total
  const fresh = from === total
  const cue = fresh ? (state.mode === 'break' ? 'break' : 'study') : null
  const sessionId = state.mode === 'study'
    ? (fresh || !state.sessionId ? newSessionId : state.sessionId)
    : state.sessionId
  return {
    state: { ...state, running: true, endsAt: now + from * 1000, left: from, sessionId },
    cue,
  }
}

export function pauseTimer(state, now) {
  if (!state.running) return state
  return { ...state, running: false, endsAt: null, left: secondsLeft(state.endsAt, now) }
}

/** Switch to study or break: stops the clock and starts that phase from the top. */
export function chooseMode(state, mode) {
  const m = mode === 'break' ? 'break' : 'study'
  return { ...state, mode: m, running: false, endsAt: null, left: phaseSeconds(m, state.minutes), sessionId: null }
}

export function resetTimer(state) {
  return chooseMode(state, state.mode)
}

/** Choose 25, 45 or 60 minutes. Only while the clock is stopped. */
export function setLength(state, minutes) {
  if (state.running) return state
  const m = normalizeLength(minutes)
  return { ...state, minutes: m, left: phaseSeconds(state.mode, m), sessionId: state.mode === 'study' ? null : state.sessionId }
}

export function setPick(state, pick) {
  return { ...state, pick: cleanPick(pick) }
}

/** A cue that arrives this long after its phase ended plays no sound. */
export const LATE_CUE_MS = 10_000

/**
 * Settle a phase that has run out. Returns null while it is still running.
 * Otherwise the next phase (paused), its cue, whether the cue is late (the
 * app was closed when the phase ended), and the finished study session if
 * it was study that ended.
 */
export function settleTimer(state, now) {
  if (!state || !state.running || !state.endsAt) return null
  if (Number(state.endsAt) > now) return null
  const next = nextPhase(state.mode, state.minutes)
  const finished = next.finishedStudy && state.sessionId
    ? { sessionId: state.sessionId, minutes: state.minutes, pick: state.pick, endedAt: Number(state.endsAt) }
    : null
  return {
    state: { ...state, mode: next.mode, running: false, endsAt: null, left: next.left, sessionId: next.mode === 'study' ? null : state.sessionId },
    cue: next.cue,
    late: now - Number(state.endsAt) > LATE_CUE_MS,
    finished,
  }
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

// ── What the learner is studying ───────────────────────────────────────

function slotClock(minutes) {
  const m = Math.max(0, Math.round(Number(minutes) || 0))
  return `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
}

/**
 * What the learner can say they are studying, best first: the slots on
 * today's timetable that are on now or still to come ("My timetable"), what
 * they were last reading, the topic their quizzes say to work on, then each
 * of their subjects. Each choice has a stable `id`, a curriculum `subject` id where it
 * is known, and `to`, the page that opens the work. `pathFor({subject, topic})`
 * answers with the topic's own page when it has one; without an answer a slot
 * opens its subject.
 */
export function focusChoices({ resume = null, weakTopic = null, subjects = [], slots = [], pathFor = null } = {}) {
  const out = []
  const labelOf = new Map((Array.isArray(subjects) ? subjects : []).filter((s) => s && s.id).map((s) => [s.id, s.label]))
  for (const slot of Array.isArray(slots) ? slots : []) {
    if (!slot || !slot.id || !slot.subject || slot.when === 'earlier') continue
    const subjectLabel = labelOf.get(slot.subject) || slot.subject
    const end = Number.isFinite(slot.end) ? slot.end : Number(slot.start) + Number(slot.len)
    out.push({
      id: `slot:${slot.id}`,
      title: slot.topic ? String(slot.topic).trim() : subjectLabel,
      sub: `${slot.topic ? `${subjectLabel} · ` : ''}From today's timetable, ${slotClock(slot.start)} to ${slotClock(end)}`,
      subject: slot.subject,
      to: pathFor?.({ subject: slot.subject, topic: slot.topic }) || `/subjects/${encodeURIComponent(slot.subject)}`,
    })
  }
  if (resume && resume.kind !== 'quiz' && resume.title) {
    const to = resume.id
      ? (resume.kind === 'lesson' ? `/lessons/${encodeURIComponent(resume.id)}` : `/notes/${encodeURIComponent(resume.id)}`)
      : null
    out.push({
      id: `resume:${resume.id || resume.title}`,
      title: String(resume.title).trim(),
      sub: resume.subjectLabel ? `${resume.subjectLabel} · carry on reading` : 'Carry on reading',
      subject: resume.subject || null,
      to,
    })
  }
  if (weakTopic && weakTopic.topic) {
    const name = weakTopic.untagged ? 'Mixed questions' : (weakTopic.displayTopic || weakTopic.topic)
    const slug = subjectSlug(weakTopic.subjectLabel || weakTopic.subject)
    const key = topicKey(weakTopic.topic)
    const to = !weakTopic.untagged && slug && key
      ? `/study-topic?${new URLSearchParams({ subject: slug, topic: key }).toString()}`
      : null
    out.push({
      id: `topic:${weakTopic.subjectLabel || ''}|${weakTopic.topic}`,
      title: String(name).trim(),
      sub: weakTopic.subjectLabel ? `${weakTopic.subjectLabel} · a topic to work on` : 'A topic to work on',
      subject: weakTopic.subject || null,
      to,
    })
  }
  for (const s of Array.isArray(subjects) ? subjects : []) {
    if (!s || !s.id || !s.label) continue
    out.push({ id: `subject:${s.id}`, title: s.label, sub: 'Any topic', subject: s.id, to: `/subjects/${encodeURIComponent(s.id)}` })
  }
  return out
}

/**
 * The grade's topics, one choice each, for the search box. Each opens its own
 * page when `pathFor` has one (see focusChoices), else its subject's.
 * `topicsFor(subjectId)` returns topic names.
 */
export function topicChoices(subjects = [], topicsFor = () => [], pathFor = null) {
  const out = []
  const seen = new Set()
  for (const s of Array.isArray(subjects) ? subjects : []) {
    if (!s || !s.id || !s.label) continue
    for (const t of topicsFor(s.id) || []) {
      const title = String(t || '').trim()
      if (!title) continue
      const id = `curriculum:${s.id}|${title}`
      if (seen.has(id)) continue
      seen.add(id)
      out.push({ id, title, sub: `${s.label} · topic`, subject: s.id, to: pathFor?.({ subject: s.id, topic: title }) || `/subjects/${encodeURIComponent(s.id)}` })
    }
  }
  return out
}

/** Every choice whose words contain each word typed. An empty search lists none. */
export function searchChoices(choices, query, limit = 8) {
  const words = String(query || '').toLowerCase().split(/\s+/).filter(Boolean)
  if (!words.length) return []
  const out = []
  for (const c of Array.isArray(choices) ? choices : []) {
    const hay = `${c.title} ${c.sub || ''}`.toLowerCase()
    if (words.every((w) => hay.includes(w))) out.push(c)
    if (out.length >= limit) break
  }
  return out
}

// ── Study history ─────────────────────────────────────────────────────

/**
 * The history row saved for a finished session: topic, minutes, day and the
 * time it ended. No typed words. `endTime` is kept because the row's own
 * `endedAt` is when the SERVER got it, which for a session that ended while
 * the app was closed is whenever the app was next opened.
 */
export function historyEntry({ uid, finished, day }) {
  const pick = finished?.pick || null
  const minutes = normalizeLength(finished?.minutes)
  const endTime = clock24(finished?.endedAt)
  return {
    uid: String(uid),
    subject: pick?.subject ? String(pick.subject).slice(0, 60) : null,
    topic: (pick?.title ? String(pick.title).trim() : 'Your own work').slice(0, 80) || 'Your own work',
    minutes,
    day: String(day),
    ...(endTime ? { endTime } : {}),
  }
}

/**
 * When a session ended, "16:45". A row saved before `endTime` existed has only
 * the time it was saved: used when that is on the session's own day, else ''.
 */
export function sessionEndText(entry) {
  if (/^\d{2}:\d{2}$/.test(entry?.endTime || '')) return entry.endTime
  const ms = Number(entry?.endedAtMs)
  if (!Number.isFinite(ms) || ms <= 0) return ''
  const savedDay = new Date(ms + 2 * 3_600_000).toISOString().slice(0, 10)
  return savedDay === entry.day ? clock24(ms) : ''
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** "2026-12-20" → "Sun 20 Dec". */
export function dayLabel(dayKey) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dayKey || ''))
  if (!m) return ''
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])))
  return `${WEEKDAYS[d.getUTCDay()]} ${Number(m[3])} ${MONTHS[Number(m[2]) - 1]}`
}

function dayNumber(dayKey) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dayKey || ''))
  return m ? Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) / 86_400_000 : NaN
}

/** Sessions from the last `days` days (today included), newest first. */
export function recentHistory(entries, todayKey, days = 14) {
  const today = dayNumber(todayKey)
  return (Array.isArray(entries) ? entries : [])
    .filter((e) => e && Number.isFinite(dayNumber(e.day)) && today - dayNumber(e.day) >= 0 && today - dayNumber(e.day) < days)
    .slice()
    // By when each session ENDED: one that ended while the app was closed is
    // saved later, sometimes after a newer session.
    .sort((a, b) => String(b.day).localeCompare(String(a.day))
      || sessionEndText(b).localeCompare(sessionEndText(a))
      || (Number(b.endedAtMs) || 0) - (Number(a.endedAtMs) || 0))
}

/** Minutes studied this Monday-to-Sunday week. */
export function weekMinutes(entries, todayKey) {
  const today = dayNumber(todayKey)
  if (!Number.isFinite(today)) return 0
  const dow = (new Date(today * 86_400_000).getUTCDay() + 6) % 7 // Monday 0
  const monday = today - dow
  return (Array.isArray(entries) ? entries : []).reduce((sum, e) => {
    const n = dayNumber(e?.day)
    return n >= monday && n <= today ? sum + (Number(e.minutes) || 0) : sum
  }, 0)
}

/** "45 min" / "1 h 30 min". */
export function minutesText(total) {
  const m = Math.max(0, Math.round(Number(total) || 0))
  if (m < 60) return `${m} min`
  const h = Math.floor(m / 60)
  const r = m % 60
  return r ? `${h} h ${r} min` : `${h} h`
}

/** "16:45" from a ms timestamp, Lusaka time (UTC+2, no summer time). */
export function clock24(ms) {
  const n = Number(ms)
  if (!Number.isFinite(n) || n <= 0) return ''
  const d = new Date(n + 2 * 3_600_000)
  return `${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`
}
