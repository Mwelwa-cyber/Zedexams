// Pupil names never leave the teacher's account on a public share link.
//
// A share link (/share/{token}) is readable by anyone who has the link, and
// teachers forward them on WhatsApp. Two tools carry one row per pupil with
// the pupil's NAME — the Mark Schedule and the SBA mark sheet — and before
// this a shared copy published every name, mark, position and comment to
// whoever the link reached.
//
// So a shared copy names each pupil by their row number instead ("Learner
// 3"), and the pupil's name is also taken out of their comment, because the
// suggested comments are written around the first name ("Mwila has worked
// hard…"). The marks, totals and positions stay: a colleague checking the
// schedule needs those, and they mean nothing without a name.
//
// Applied twice on purpose:
//   • publishShare strips BEFORE the snapshot is written, so a new share's
//     stored copy holds no names at all (the /shares doc is a public `get`).
//   • PublicShareView strips again on render, so links made before this
//     change stop SHOWING names too. Their stored copy still holds them until
//     the teacher revokes the link — that is the teacher's (or an admin's)
//     call, not something to delete silently.
//
// Pure and dependency-free so it runs in the plain-node test suite.

export const PUPIL_NAME_TOOLS = Object.freeze(['mark_schedule', 'sba_mark_sheet'])

export function hidesPupilNames(tool) {
  return PUPIL_NAME_TOOLS.includes(tool)
}

export function pupilLabel(pupil, index) {
  const sn = Number(pupil?.sn)
  const n = Number.isInteger(sn) && sn > 0 ? sn : index + 1
  return `Learner ${n}`
}

function escapeRegExp(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/**
 * Replace a pupil's name inside free text with their label. The full name is
 * replaced first, then each part of it ("Mwila", "Banda") on its own, as
 * whole words and in any case. One-letter parts are left alone so an initial
 * cannot eat every "a" in the comment.
 */
export function scrubName(text, name, label) {
  if (typeof text !== 'string' || !text) return text
  const full = String(name || '').trim()
  if (!full) return text
  const parts = [full, ...full.split(/\s+/)]
    .filter((part, i, all) => part.length > 1 && all.indexOf(part) === i)
  let out = text
  for (const part of parts) {
    const pattern = new RegExp(`(^|[^\\p{L}\\p{N}])${escapeRegExp(part)}(?=$|[^\\p{L}\\p{N}])`, 'giu')
    out = out.replace(pattern, (_m, lead) => `${lead}${label}`)
  }
  return out
}

// Only what the share views and exporters read. Anything else on a pupil row
// (an id, a future field that identifies the child) is left behind rather
// than published by default.
const KEPT_PUPIL_FIELDS = ['sn', 'marks', 'total', 'position', 'average', 'percent']

/**
 * The copy of a plan that may go on a public share link. Returns the plan
 * unchanged for every tool that carries no pupil names.
 */
export function withoutPupilNames(tool, plan) {
  if (!hidesPupilNames(tool) || !plan || typeof plan !== 'object' || !Array.isArray(plan.pupils)) {
    return plan
  }
  const pupils = plan.pupils.map((pupil, index) => {
    const label = pupilLabel(pupil, index)
    const row = { name: label }
    for (const key of KEPT_PUPIL_FIELDS) {
      if (pupil && pupil[key] !== undefined) row[key] = pupil[key]
    }
    if (typeof pupil?.comment === 'string') row.comment = scrubName(pupil.comment, pupil.name, label)
    return row
  })
  return { ...plan, pupils, pupilNamesHidden: true }
}
