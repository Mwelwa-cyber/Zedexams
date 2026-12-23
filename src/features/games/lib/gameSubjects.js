/**
 * gameSubjects — the subject behind a game document's `subject` field.
 *
 * Game documents store it three ways ("mathematics", "integrated science",
 * "social studies"), so a lookup by slug alone missed Science and Social
 * Studies and their cards read "Game". `id` is the subject page's id
 * (/subjects/:id).
 */
const SUBJECTS = [
  { slug: 'mathematics', id: 'mathematics', label: 'Mathematics', match: /math/ },
  { slug: 'english', id: 'english', label: 'English', match: /english|literacy|language/ },
  { slug: 'science', id: 'science', label: 'Science', match: /science/ },
  { slug: 'social', id: 'social-studies', label: 'Social Studies', match: /social/ },
]

/** @returns {{slug: string, id: string, label: string}|null} */
export function gameSubjectMeta(subject) {
  const text = String(subject || '').toLowerCase()
  // Social before science: "social science" is Social Studies.
  return SUBJECTS.find((s) => s.slug === 'social' && s.match.test(text))
    || SUBJECTS.find((s) => s.match.test(text))
    || null
}
