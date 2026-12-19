/**
 * livePaperQuiz — keeps the Quiz Editor from quietly taking a past paper's
 * quiz offline.
 *
 * What went wrong. The Past Paper Studio publishes a paper's quiz by setting
 * `isPublished` + `publicAccess`; it did not touch the quiz's `status` label,
 * which stayed `'draft'` from the day the quiz was created. The Quiz Editor
 * then opened that live quiz, read the label, and treated it as a draft:
 * autosave was on, and autosave always writes `isPublished: false`. One edit
 * later the paper still advertised its quiz, and every learner who opened it
 * was refused by the Firestore rules ("Quiz not available"). The admin saw
 * nothing wrong, because an admin can read an unpublished quiz.
 *
 * Two rules live here so they can be tested without React or Firebase:
 *
 *   1. `editorStatusOf` — `isPublished === true` is what makes a quiz live for
 *      learners (both read clauses on `quizzes/{id}` require it), so it is
 *      what makes a quiz "published" for the editor. A stale `status` label
 *      never outranks it.
 *   2. `wouldTakePaperQuizOffline` — the explicit ways of demoting a live quiz
 *      (Save draft, Submit for review, Unpublish) are still allowed, but when
 *      the quiz belongs to a past paper the editor asks first, the same way
 *      the Content Library's Unassign does (adminContent/lib/quizPaperLink.js).
 *
 * The link fields are repeated here rather than imported: features may only
 * import each other through their index, and this needs two field names.
 *
 * Pure — no React, no Firebase.
 */

/** Fields a quiz may carry naming the past paper it was built for. */
const PAPER_LINK_FIELDS = ['linkedPaperId', 'sourcePastPaperId']

function trimmedString(value) {
  return typeof value === 'string' && value.trim() ? value.trim() : null
}

/** The past paper a quiz (or the editor's form) says it belongs to, or null. */
export function linkedPaperIdOf(quiz) {
  if (!quiz || typeof quiz !== 'object') return null
  for (const field of PAPER_LINK_FIELDS) {
    const id = trimmedString(quiz[field])
    if (id) return id
  }
  return null
}

/**
 * The status the Quiz Editor should open a quiz in.
 *
 * A live quiz opens as published whatever its label says. Everything else
 * keeps the editor's long-standing reading: the stored status, else a guess
 * from `isPublished`.
 *
 * @param {{status?: string, isPublished?: boolean} | null | undefined} quiz
 * @returns {string}
 */
export function editorStatusOf(quiz) {
  if (!quiz || typeof quiz !== 'object') return 'draft'
  if (quiz.isPublished === true) return 'published'
  return quiz.status ?? (quiz.isPublished ? 'published' : 'draft')
}

/**
 * Would this write take a past paper's live quiz away from learners?
 *
 * True only when all three hold: the quiz is live now, the write leaves it
 * anything other than published, and it belongs to a past paper. An ordinary
 * practice quiz is never held up — unpublishing one hides it everywhere at
 * once, so there is no half-broken state to warn about.
 *
 * @param {{quizStatus: string, nextStatus: string, quiz: object}} args
 */
export function wouldTakePaperQuizOffline({ quizStatus, nextStatus, quiz } = {}) {
  if (quizStatus !== 'published') return false
  if (nextStatus === 'published') return false
  return Boolean(linkedPaperIdOf(quiz))
}

/**
 * The confirmation copy. Declared here so the test can hold it to the two
 * things the warning has to say: the PAPER stays visible (which is why the
 * outage is invisible from the admin's side), and the safe alternative is
 * named.
 *
 * @param {'draft' | 'pending' | 'unpublish'} action what the admin pressed
 */
export function offlineWarning(action) {
  const lead = action === 'pending'
    ? 'Submitting it for review un-publishes the quiz.'
    : action === 'unpublish'
      ? 'Unpublishing it takes the quiz away from learners.'
      : 'Saving it as a draft un-publishes the quiz.'
  const wayOut = action === 'unpublish'
    ? 'To hide the paper and its quiz together, cancel and unpublish the paper in the Past Paper Studio instead.'
    : 'To keep it live, cancel and use Update instead.'
  return {
    title: 'This quiz is live on a past paper',
    message: `${lead} The paper stays visible with its Start Quiz button, and every learner who presses it gets "Quiz not available" until the quiz is published again. ${wayOut}`,
    confirmLabel: 'Take the quiz offline',
    cancelLabel: 'Keep it live',
  }
}
