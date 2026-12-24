/**
 * The learner's own study timetable (Z-Study, 2026-12) — pure rules.
 *
 * A timetable is a WEEKLY plan that repeats: study slots (a subject, an
 * optional topic from the curriculum list, a start time, a length, the days
 * it repeats on) and busy times (chores, sport, family time: a kind, a start,
 * an end, the days). A 15-minute break follows each study slot, as in the
 * mockup; it is worked out, never stored.
 *
 * Times are minutes after midnight (0–1439) and are shown in 24-hour form.
 * Days are 0 = Monday … 6 = Sunday, the ISO week the rest of Z-Study counts.
 *
 * What is stored is exactly what `toStoredTimetable` returns — the rules in
 * firestore.rules (`validStudyTimetableFields`) hold the same limits.
 */

export const MAX_SLOTS = 40
export const MAX_BUSY = 20
export const BREAK_MINUTES = 15
export const LENGTHS = Object.freeze([30, 45, 60])
export const MIN_LENGTH = 15
export const MAX_LENGTH = 180
export const DAY_SHORT = Object.freeze(['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'])
export const DAY_LONG = Object.freeze(['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'])
export const DAY_TWO = Object.freeze(['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'])

/** The kinds of busy time a learner can add. A fixed list: no free text is stored. */
export const BUSY_KINDS = Object.freeze([
  Object.freeze({ id: 'chores', name: 'Chores' }),
  Object.freeze({ id: 'sport', name: 'Sport' }),
  Object.freeze({ id: 'family', name: 'Family time' }),
  Object.freeze({ id: 'prayer', name: 'Church or prayer' }),
  Object.freeze({ id: 'lessons', name: 'Extra lessons' }),
  Object.freeze({ id: 'other', name: 'Busy' }),
])
const BUSY_IDS = new Set(BUSY_KINDS.map((k) => k.id))

export function busyName(kind) {
  return (BUSY_KINDS.find((k) => k.id === kind) || BUSY_KINDS[BUSY_KINDS.length - 1]).name
}

/** "16:00". */
export function formatTime(minutes) {
  const m = ((Math.round(Number(minutes) || 0) % 1440) + 1440) % 1440
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
}

const isInt = (n, lo, hi) => Number.isInteger(n) && n >= lo && n <= hi
const cleanDays = (days) => [...new Set((Array.isArray(days) ? days : []).filter((d) => isInt(d, 0, 6)))].sort((a, b) => a - b)
const cleanText = (s, max) => (typeof s === 'string' ? s.trim().slice(0, max) : '')

/** A slot as stored, or null when it cannot be one. */
export function normalizeSlot(raw) {
  if (!raw || typeof raw !== 'object') return null
  const id = cleanText(raw.id, 20)
  const subject = cleanText(raw.subject, 40)
  const start = Number(raw.start)
  const len = Number(raw.len)
  const days = cleanDays(raw.days)
  if (!id || !subject || !isInt(start, 0, 1439) || !isInt(len, MIN_LENGTH, MAX_LENGTH) || days.length === 0) return null
  if (start + len > 1440) return null
  return { id, subject, topic: cleanText(raw.topic, 80), start, len, days }
}

/** A busy time as stored, or null. */
export function normalizeBusy(raw) {
  if (!raw || typeof raw !== 'object') return null
  const id = cleanText(raw.id, 20)
  const kind = BUSY_IDS.has(raw.kind) ? raw.kind : null
  const start = Number(raw.start)
  const end = Number(raw.end)
  const days = cleanDays(raw.days)
  if (!id || !kind || !isInt(start, 0, 1439) || !isInt(end, 1, 1440) || end <= start || days.length === 0) return null
  return { id, kind, start, end, days }
}

/** Whatever was read (or nothing), as a clean timetable. */
export function normalizeTimetable(raw) {
  const slots = (Array.isArray(raw?.slots) ? raw.slots : []).map(normalizeSlot).filter(Boolean).slice(0, MAX_SLOTS)
  const busy = (Array.isArray(raw?.busy) ? raw.busy : []).map(normalizeBusy).filter(Boolean).slice(0, MAX_BUSY)
  return { slots, busy }
}

/** The fields written to the learner's document (the server adds `updatedAt`). */
export function toStoredTimetable(uid, timetable) {
  const t = normalizeTimetable(timetable)
  return { uid, slots: t.slots, busy: t.busy }
}

/** A short id for a new slot or busy time. */
export function newId(prefix = 's', rand = Math.random) {
  return `${prefix}${Math.floor(rand() * 36 ** 6).toString(36).padStart(6, '0')}`.slice(0, 20)
}

const overlaps = (a0, a1, b0, b1) => a0 < b1 && b0 < a1

/**
 * What the slot being edited runs into on the days it repeats: another study
 * slot or a busy time. Returns `[{ day, what, start, end }]`, first clash first.
 */
export function clashesFor(slot, timetable, { ignoreId = null } = {}) {
  const s = normalizeSlot(slot)
  if (!s) return []
  const t = normalizeTimetable(timetable)
  const out = []
  for (const day of s.days) {
    for (const o of t.slots) {
      if (o.id === ignoreId || o.id === s.id || !o.days.includes(day)) continue
      if (overlaps(s.start, s.start + s.len, o.start, o.start + o.len)) out.push({ day, what: 'study', start: o.start, end: o.start + o.len })
    }
    for (const b of t.busy) {
      if (!b.days.includes(day)) continue
      if (overlaps(s.start, s.start + s.len, b.start, b.end)) out.push({ day, what: busyName(b.kind), start: b.start, end: b.end })
    }
  }
  return out.sort((a, b) => a.day - b.day || a.start - b.start)
}

/** One line saying what the slot clashes with, or '' when it fits. */
export function clashText(clashes) {
  if (!clashes.length) return ''
  const c = clashes[0]
  const what = c.what === 'study' ? 'another study slot' : c.what
  return `This runs into ${what} on ${DAY_LONG[c.day]} (${formatTime(c.start)} to ${formatTime(c.end)}).`
}

/**
 * The rows of one day, in time order: each study slot, the break after it
 * (dropped where the next thing starts before the break would end), and the
 * busy times.
 */
export function dayRows(timetable, day) {
  const t = normalizeTimetable(timetable)
  const study = t.slots.filter((s) => s.days.includes(day))
    .map((s) => ({ type: 'study', id: s.id, slot: s, start: s.start, end: s.start + s.len }))
  const busy = t.busy.filter((b) => b.days.includes(day))
    .map((b) => ({ type: 'busy', id: b.id, busy: b, start: b.start, end: b.end }))
  const items = [...study, ...busy].sort((a, b) => a.start - b.start || a.end - b.end)
  const rows = []
  items.forEach((it, i) => {
    rows.push(it)
    if (it.type !== 'study') return
    const bStart = it.end
    const bEnd = Math.min(1440, bStart + BREAK_MINUTES)
    const next = items.slice(i + 1).find((n) => n.start >= it.start && n !== it)
    if (bEnd > bStart && (!next || next.start >= bEnd)) rows.push({ type: 'break', id: `${it.id}-break`, start: bStart, end: bEnd })
  })
  return rows
}

/** Study slots on `day`, in time order — for the Focus room and Home. */
export function studySlotsOn(timetable, day) {
  return dayRows(timetable, day).filter((r) => r.type === 'study').map((r) => r.slot)
}

/** "14 to 20 Dec" for the Monday `mondayKey` (YYYY-MM-DD). */
export function weekRangeLabel(mondayKey) {
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
  const [y, m, d] = String(mondayKey).split('-').map(Number)
  if (!y || !m || !d) return ''
  const start = new Date(Date.UTC(y, m - 1, d))
  const end = new Date(Date.UTC(y, m - 1, d + 6))
  const sm = months[start.getUTCMonth()]
  const em = months[end.getUTCMonth()]
  return sm === em
    ? `${start.getUTCDate()} to ${end.getUTCDate()} ${em}`
    : `${start.getUTCDate()} ${sm} to ${end.getUTCDate()} ${em}`
}

/** Add, replace (same id) or remove a slot; returns a new timetable. */
export function withSlot(timetable, slot) {
  const t = normalizeTimetable(timetable)
  const s = normalizeSlot(slot)
  if (!s) return t
  const at = t.slots.findIndex((x) => x.id === s.id)
  const slots = at >= 0 ? t.slots.map((x, i) => (i === at ? s : x)) : [...t.slots, s].slice(0, MAX_SLOTS)
  return { ...t, slots }
}
export function withoutSlot(timetable, id) {
  const t = normalizeTimetable(timetable)
  return { ...t, slots: t.slots.filter((x) => x.id !== id) }
}
/** Take a repeating slot off one day only; its last day takes the slot with it. */
export function withoutSlotDay(timetable, id, day) {
  const t = normalizeTimetable(timetable)
  return {
    ...t,
    slots: t.slots.flatMap((x) => {
      if (x.id !== id) return [x]
      const days = x.days.filter((d) => d !== day)
      return days.length > 0 ? [{ ...x, days }] : []
    }),
  }
}
export function withBusy(timetable, busy) {
  const t = normalizeTimetable(timetable)
  const b = normalizeBusy(busy)
  if (!b) return t
  const at = t.busy.findIndex((x) => x.id === b.id)
  return { ...t, busy: at >= 0 ? t.busy.map((x, i) => (i === at ? b : x)) : [...t.busy, b].slice(0, MAX_BUSY) }
}
export function withoutBusy(timetable, id) {
  const t = normalizeTimetable(timetable)
  return { ...t, busy: t.busy.filter((x) => x.id !== id) }
}

// ── What a new slot starts as ───────────────────────────────────────

const AFTER_SCHOOL = 16 * 60
const BEDTIME = 21 * 60

/**
 * The first time on `day` a `len`-minute slot fits, from 16:00 and done by
 * 21:00, keeping the break after each study slot and clear of busy times.
 * A full evening falls back to the latest free time earlier that day (from
 * 08:00), and a full day to 16:00, where the form names the clash.
 */
export function firstFreeStart(timetable, day, len = 45) {
  const t = normalizeTimetable(timetable)
  const taken = [
    ...t.slots.filter((s) => s.days.includes(day))
      .map((s) => [s.start - BREAK_MINUTES, s.start + s.len + BREAK_MINUTES]),
    ...t.busy.filter((b) => b.days.includes(day)).map((b) => [b.start, b.end]),
  ]
  const fits = (at) => !taken.some(([from, to]) => overlaps(at, at + len, from, to))
  for (let at = AFTER_SCHOOL; at + len <= BEDTIME; at += 15) if (fits(at)) return at
  for (let at = AFTER_SCHOOL - 15; at >= 8 * 60; at -= 15) if (fits(at)) return at
  return AFTER_SCHOOL
}

/** The first subject with no study slot yet; when all have one, the one with the fewest. */
export function nextSubjectFor(timetable, subjectIds = []) {
  const t = normalizeTimetable(timetable)
  const times = (id) => t.slots.filter((s) => s.subject === id).reduce((n, s) => n + s.days.length, 0)
  let best = null
  for (const id of subjectIds) if (best === null || times(id) < times(best)) best = id
  return best || ''
}

// ── "Make a week for me" ────────────────────────────────────────────
//
// One question ("When do you like to study?"), then Monday to Friday, one
// 45-minute slot a day. Nothing is saved until the learner says so.

/** The three answers: the first start time tried, and the time to be done by. */
export const WEEK_TIMES = Object.freeze([
  Object.freeze({ id: 'before', label: 'Before school', from: 5 * 60 + 30, until: 7 * 60 }),
  Object.freeze({ id: 'after', label: 'After school', from: 16 * 60, until: 18 * 60 }),
  Object.freeze({ id: 'evening', label: 'In the evening', from: 18 * 60 + 30, until: 21 * 60 }),
])
const WEEK_LENGTH = 45
/** Where a subject with no scores yet sits: after the weak ones, before the strong. */
const NO_SCORE = 70

/** Subject ids, lowest average score first. `scores` is `{ [subjectId]: 0–100 }`. */
export function weakestFirst(subjectIds, scores = {}) {
  const score = (id) => (Number.isFinite(scores?.[id]) ? scores[id] : NO_SCORE)
  return [...(subjectIds || [])].map((id, i) => ({ id, i }))
    .sort((a, b) => score(a.id) - score(b.id) || a.i - b.i)
    .map((x) => x.id)
}

/**
 * The learner's timetable with a study slot added on each weekday, one subject
 * a day in the order given, clear of busy times and of what is already there.
 * A day with no room in that part of the day gets nothing and is listed in
 * `skipped`.
 *
 * @param {{when: string, subjectIds: string[], makeId?: () => string}} choice
 * @returns {{timetable: object, added: number, skipped: number[]}}
 */
export function makeWeek(timetable, { when, subjectIds, makeId = () => newId('s') } = {}) {
  let next = normalizeTimetable(timetable)
  const time = WEEK_TIMES.find((t) => t.id === when)
  if (!time || !subjectIds?.length) return { timetable: next, added: 0, skipped: [] }
  const skipped = []
  let added = 0
  for (let day = 0; day < 5; day += 1) {
    let start = time.from
    const slot = () => ({ id: 'try', subject: subjectIds[added % subjectIds.length], topic: '', start, len: WEEK_LENGTH, days: [day] })
    while (start + WEEK_LENGTH <= time.until && clashesFor(slot(), next).length > 0) start += 15
    if (start + WEEK_LENGTH > time.until || next.slots.length >= MAX_SLOTS) { skipped.push(day); continue }
    next = withSlot(next, { ...slot(), id: makeId() })
    added += 1
  }
  return { timetable: next, added, skipped }
}

/** "Mon to Fri", "Sat, Sun", "Every day". */
export function daysLabel(days) {
  const d = cleanDays(days)
  if (d.length === 7) return 'Every day'
  if (d.length === 5 && d.join() === '0,1,2,3,4') return 'Mon to Fri'
  return d.map((i) => DAY_SHORT[i]).join(', ')
}

// ── Time picker (fix 2) ─────────────────────────────────────────────
//
// The picker lets the learner jump to an hour and a quarter directly, in
// 24-hour form, instead of pressing + once per 15 minutes.

/** The hours a picker offers between `min` and `max` minutes (both inclusive). */
export function hourChoices(min, max) {
  const out = []
  for (let h = Math.floor(min / 60); h <= Math.floor(max / 60); h += 1) out.push(h)
  return out
}

/** The quarter-hours (0, 15, 30, 45) allowed in hour `hour` between `min` and `max`. */
export function minuteChoices(hour, min, max) {
  return [0, 15, 30, 45].filter((m) => {
    const t = hour * 60 + m
    return t >= min && t <= max
  })
}

/**
 * The time when the learner picks hour `hour`, keeping the minutes they had
 * where that hour allows them, else the nearest allowed quarter.
 */
export function withHour(value, hour, min, max) {
  const wanted = hour * 60 + (((value % 60) + 60) % 60)
  const allowed = minuteChoices(hour, min, max).map((m) => hour * 60 + m)
  if (allowed.length === 0) return Math.min(max, Math.max(min, wanted))
  if (allowed.includes(wanted)) return wanted
  return allowed.reduce((best, t) => (Math.abs(t - wanted) < Math.abs(best - wanted) ? t : best), allowed[0])
}

// ── Reminders (fix 5) ───────────────────────────────────────────────
//
// While a ZedExams page is open, a study slot is announced once at its start
// time. A slot counts as due from its start for REMINDER_WINDOW minutes: a
// background tab's timers run as little as once a minute, so an exact-minute
// match would be missed. Nothing is sent from the server.

export const REMINDER_WINDOW = 5

/** The id one reminder is remembered under, so it fires once per slot per day. */
export function reminderKey(dayKey, slot) {
  return `${dayKey}:${slot.id}:${slot.start}`
}

/**
 * The study slots due now: on weekday `day` (0 = Monday), started at most
 * REMINDER_WINDOW minutes ago, and not already announced (`fired` holds the
 * keys of today's reminders).
 */
export function dueReminders(timetable, { day, minutes, dayKey }, fired = []) {
  const done = new Set(Array.isArray(fired) ? fired : [])
  return studySlotsOn(timetable, day).filter((s) => (
    minutes >= s.start && minutes < s.start + REMINDER_WINDOW && !done.has(reminderKey(dayKey, s))
  ))
}

/** "Time to study Mathematics, 16:00 to 16:45". */
export function reminderText(slot, subjectLabel) {
  const what = slot.topic ? `${subjectLabel}: ${slot.topic}` : subjectLabel
  return `Time to study ${what}, ${formatTime(slot.start)} to ${formatTime(slot.start + slot.len)}`
}

/**
 * Today's slots for Home's Today's plan, each with where it stands right now:
 * 'now' while it runs, 'next' for the first one still to come, else 'later'
 * or 'earlier'. A slot is a plan, not a record, so nothing here says done.
 */
export function slotsForToday(timetable, { day, minutes }) {
  const slots = studySlotsOn(timetable, day)
  let nextSeen = false
  return slots.map((s) => {
    const end = s.start + s.len
    let when = 'later'
    if (minutes >= end) when = 'earlier'
    else if (minutes >= s.start) when = 'now'
    else if (!nextSeen) { when = 'next'; nextSeen = true }
    return { ...s, end, when }
  })
}
