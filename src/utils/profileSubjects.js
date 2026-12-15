/**
 * The subjects a teacher said they teach when they signed up.
 *
 * Sign-up used to take ONE subject, stored as the string `users.subject`.
 * Many teachers teach several, so sign-up now takes a list (2026-12-15,
 * owner's request) and stores it as `users.subjects` — while still writing
 * `users.subject` as the FIRST pick, so every existing reader (the teacher
 * dashboard's week prep and recommendations) keeps working unchanged.
 *
 * Accounts made before the change carry only `subject`; profileSubjects()
 * reads both shapes so callers never have to care which one they got.
 */

// Generous but bounded: the canonical catalogue has ~35 subjects and nobody
// teaches all of them. The cap keeps a crafted write from bloating the doc.
export const MAX_PROFILE_SUBJECTS = 12
const MAX_SUBJECT_LENGTH = 80

/** Trim, drop blanks and non-strings, de-duplicate (case-insensitive), cap. */
export function cleanSubjectList(list) {
  if (!Array.isArray(list)) return []
  const seen = new Set()
  const out = []
  for (const raw of list) {
    if (typeof raw !== 'string') continue
    const s = raw.trim().slice(0, MAX_SUBJECT_LENGTH)
    if (!s) continue
    const key = s.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    out.push(s)
    if (out.length >= MAX_PROFILE_SUBJECTS) break
  }
  return out
}

/** Every subject on a profile, in the order picked; [] when none. */
export function profileSubjects(profile) {
  const list = cleanSubjectList(profile?.subjects)
  if (list.length > 0) return list
  return cleanSubjectList([profile?.subject])
}
