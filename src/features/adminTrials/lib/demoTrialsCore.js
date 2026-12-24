/**
 * Demo-trial batch rules — pure, no React, no DOM, no Firebase.
 *
 * The two rules most worth keeping are the ones that guard money and identity:
 * the 50-account ceiling, and the day clamp below.
 */

import { passwordIssue } from '../../../utils/passwordPolicy.js'
import { csvCell } from '../../../utils/csvCell.js'

/** The plans a demo trial may be granted on. */
export const PLAN_OPTIONS = [
  { id: 'monthly', label: 'Monthly', days: 30 },
  { id: 'weekly', label: 'Weekly', days: 7 },
]

/** One batch may not exceed this many accounts — each one is a real Auth user. */
export const MAX_BATCH = 50

export const DEFAULT_DAYS = 30
export const MIN_DAYS = 1
export const MAX_DAYS = 365

export const DEFAULT_SCHOOL = 'Demo School'

/** The domain a generated address is minted under when none is supplied. */
export const DEMO_EMAIL_DOMAIN = 'zedexams.com'

/**
 * Mirrors `functions/index.js#bulkGrantDemoTrials` so the email preview the
 * operator sees matches what the server will actually use. Drifting from the
 * server here does not fail — it silently shows the operator an address that
 * is not the one created.
 */
export function slugify(name) {
  return String(name || '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9\s.-]/g, '')
    .trim()
    .replace(/\s+/g, '.')
    .replace(/\.+/g, '.')
    .replace(/^\.+|\.+$/g, '')
}

/**
 * Accept "Name" or "Name, email@domain" per line. Comments (#…) and blank
 * lines are ignored.
 */
export function parseNamesBlob(blob) {
  return String(blob || '')
    .split(/\r?\n/)
    .map(s => s.trim())
    .filter(s => s && !s.startsWith('#'))
    .map(line => {
      const [namePart, emailPart] = line.split(',').map(s => (s || '').trim())
      return { name: namePart, email: emailPart || '' }
    })
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/**
 * What the operator is shown before confirming: the address each learner will
 * actually get, and a `problem` on any line that cannot be used. The server
 * refuses the WHOLE batch for one bad or repeated email, so those lines are
 * marked here and left out of what is sent.
 */
export function buildPreviewRows(blob) {
  const usedBy = new Map()
  return parseNamesBlob(blob).map(({ name, email: typed }, i) => {
    const slug = slugify(name)
    const row = { name, email: typed || (slug ? `${slug}@${DEMO_EMAIL_DOMAIN}` : '(invalid name)') }
    const key = row.email.toLowerCase()
    if (!name) return { ...row, problem: 'There is no name on this line.' }
    if (!typed && !slug) return { ...row, problem: 'An email cannot be made from this name. Add one after a comma.' }
    if (!EMAIL_RE.test(key)) return { ...row, problem: 'This email is not written correctly.' }
    if (usedBy.has(key)) return { ...row, problem: `Same email as line ${usedBy.get(key)}. Add a different email after a comma.` }
    usedBy.set(key, i + 1)
    return row
  })
}

/**
 * Validate a batch before it is sent. Returns `{ error }` with the operator's
 * message, or `{ entries, daysNum }` ready for the callable.
 *
 * The day clamp is not cosmetic. The number input hands back a string, so an
 * emptied field arrives as `''` → `Number('') || 30`; without the fallback it
 * would send 0 days and grant a trial that expires the instant it is created.
 */
export function validateBatch({ namesBlob, password, days }) {
  const entries = parseNamesBlob(namesBlob)
  const rows = buildPreviewRows(namesBlob)
  if (entries.length === 0) {
    return { error: 'Add at least one name, one on each line.' }
  }
  if (entries.length > MAX_BATCH) {
    return { error: `Max ${MAX_BATCH} accounts at a time. Split the list in two.` }
  }
  // A blank shared password randomises one per account; a supplied one is
  // typed into every account in the batch, so the same policy every other
  // password-setting surface uses applies here too. Edge whitespace matters
  // MORE here, not less: an operator who pastes a padded password mints a
  // whole cohort of accounts nobody can sign into, and the credentials CSV
  // they hand out will not show them the space.
  if (password) {
    const policyIssue = passwordIssue(password)
    if (policyIssue) return { error: `The password: ${policyIssue}` }
  }
  const good = entries.filter((_, i) => !rows[i].problem)
  if (good.length === 0) return { error: 'None of these lines can be used. Look at the notes under the list.' }
  const daysNum = Math.max(MIN_DAYS, Math.min(MAX_DAYS, Number(days) || DEFAULT_DAYS))
  return { entries: good, daysNum }
}

/** The lines still to deal with after a run: the ones left out, and the ones that failed. */
export function linesLeft(blob, results) {
  const failed = new Set((results || []).filter((r) => r.status === 'error').map((r) => String(r.email).toLowerCase()))
  const entries = parseNamesBlob(blob)
  return buildPreviewRows(blob)
    .map((row, i) => (row.problem || failed.has(row.email.toLowerCase()) ? entries[i] : null))
    .filter(Boolean)
    .map((e) => (e.email ? `${e.name}, ${e.email}` : e.name))
    .join('\n')
}

/** What happened to one person, in words. */
export function resultWords(row) {
  if (row.status === 'created') return 'New account'
  if (row.status === 'reused') return 'Already had a demo account. Their plan has the new end date, password not changed.'
  if (/non-demo account/.test(row.error || '')) return 'Not done: another account already uses this email. Give this person a different one.'
  return 'Not done: the account could not be made. Try this one again.'
}

/** Every sign-in as one message, for the teacher who will hand them out. */
export function signInText(rows) {
  const people = (rows || []).filter((r) => r.status !== 'error').map((r) => (
    `${r.name}\nEmail: ${r.email}\nPassword: ${r.password || 'the one they already have'}`))
  return ['ZedExams sign-ins. Go to zedexams.com and press Log in.', ...people].join('\n\n')
}

/** The payload shape `bulkGrantDemoTrials` expects. */
export function buildGrantPayload({ entries, daysNum, grade, plan, school, password }) {
  const payload = {
    entries: entries.map(e => ({ name: e.name, email: e.email || undefined })),
    grade: Number(grade),
    days: daysNum,
    plan,
    school: String(school || '').trim() || DEFAULT_SCHOOL,
  }
  if (password) payload.password = password
  return payload
}

/** Counts under the results table. `reused` is a success: the account existed. */
export function summariseResults(rows) {
  const list = Array.isArray(rows) ? rows : []
  return {
    ok: list.filter(r => r.status === 'created' || r.status === 'reused').length,
    err: list.filter(r => r.status === 'error').length,
    total: list.length,
  }
}

export const CREDENTIALS_CSV_HEADER = ['name', 'email', 'password', 'uid', 'status', 'error']

// Names and errors here are typed by an admin; csvCell also writes a cell that
// starts like a spreadsheet formula as text.
const csvEscape = csvCell

/**
 * The credentials CSV, as text.
 *
 * Deliberately NOT routed through `src/utils/csvExport.js`: that helper derives
 * its headers from the keys of the first row, so a batch whose first row is a
 * success (no `error` key) would drop the error column for every failed row
 * under it. This writer states the six columns, so every row has all six
 * whatever the batch happened to contain.
 */
export function toCredentialsCsv(rows) {
  const list = Array.isArray(rows) ? rows : []
  const lines = [CREDENTIALS_CSV_HEADER.join(',')]
  for (const r of list) {
    lines.push(CREDENTIALS_CSV_HEADER.map(k => csvEscape(r[k])).join(','))
  }
  return lines.join('\n') + '\n'
}

/** `demo-trial-credentials-2026-08-12.csv` — dated, because passwords are one-shot. */
export function credentialsFilename(now = new Date()) {
  return `demo-trial-credentials-${now.toISOString().slice(0, 10)}.csv`
}
