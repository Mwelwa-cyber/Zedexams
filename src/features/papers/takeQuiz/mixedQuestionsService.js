/**
 * The two reads behind "Take a quiz" on a topic with no tagged past-paper
 * questions: the topic's own practice quiz (`loadPracticeQuestions`), and
 * mixed questions from the subject's papers when it has none.
 *
 * Mixed questions — the read behind "Take a quiz" on a topic that no past
 * paper has been tagged with yet (2026-12).
 *
 * Topics now come from the grade's published notes, so a learner can pick
 * "Fractions" before any paper question carries that tag. Rather than say
 * "coming soon", the quiz draws mixed questions from that SUBJECT's published
 * past-paper quizzes for the grade, and the screen says so in plain words
 * (`mixedLine`). The moment the catalog has tagged questions for the topic,
 * `topicRows` stops marking it mixed and the tagged questions are used.
 *
 * Every read here is one the paper quiz already makes and the rules already
 * allow any visitor: the published-papers index, `pastPapers/{id}` (for the
 * paper's free set) and the questions of a quiz that is published and
 * publicAccess. A paper whose quiz is not public is skipped, not an error.
 * Nothing here writes.
 */
import { collection, getDocs, limit, orderBy, query } from 'firebase/firestore'
import { db } from '../../../firebase/config'
import { loadPublishedPapers } from '../../../utils/pastPapers'
import { getPaperById } from '../../../utils/pastPaperLookup.js'
import { resolveFreeSet } from '../../../services/entitlements/freeSet'
import { SUBJECT_MAP } from '../../../config/curriculum'
import { subjectSlug } from '../../../shared/utils/topicQuizLinks.js'
import { questionText } from '../quiz/lib/answerKey'
import { pickTopicQuestions, toRunnerQuestion } from '../topics/topicQuizCore'
import { mixedEligible, mixedPapers, needsMissingText, paperSourceLabel } from './takeQuizCore'

/** How many papers one quiz reads from. Enough to mix years, few enough to stay quick. */
const PAPERS_PER_QUIZ = 4
/** A whole paper's questions, for a learner with premium. */
const FULL_PAPER = 200

/**
 * A paper's subject is a curriculum id ("science"); a notes topic's subject is
 * its label ("Integrated Science"). Both become the same slug here.
 */
export function paperSubjectSlug(subject) {
  const id = String(subject ?? '').trim().toLowerCase()
  const known = SUBJECT_MAP[id]
  return subjectSlug(known ? known.label : subject)
}

function shuffled(list, rng) {
  const out = [...list]
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1))
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}

async function paperRefs(entry, { unlocked }) {
  try {
    const paper = (await getPaperById(entry.id)) || entry
    const quizId = paper.quizId || entry.quizId
    if (!quizId) return []
    const freeTo = resolveFreeSet(paper, 0).toQuestion
    const snap = await getDocs(query(
      collection(db, 'quizzes', quizId, 'questions'),
      orderBy('order', 'asc'),
      limit(unlocked ? FULL_PAPER : freeTo),
    ))
    const source = paperSourceLabel(paper)
    const refs = []
    snap.docs.forEach((d, i) => {
      const data = d.data()
      if (!mixedEligible(data) || needsMissingText(data)) return
      refs.push({ quizId, id: d.id, n: i + 1, free: true, source, data })
    })
    return refs
  } catch (err) {
    console.warn('take a quiz: paper skipped for mixed questions', entry?.id, err?.code || err)
    return []
  }
}

/**
 * The subjects with a past paper to draw mixed questions from, as a Set of
 * slugs. "Mix of everything" is offered only for these. Empty on failure.
 */
export async function loadMixedSubjects({ grade } = {}) {
  try {
    const index = await loadPublishedPapers()
    const slugs = new Set((Array.isArray(index) ? index : []).map((p) => paperSubjectSlug(p?.subject)))
    return new Set([...slugs].filter((slug) => mixedPapers(index, { grade, slug, slugOf: paperSubjectSlug }).length))
  } catch (err) {
    console.warn('take a quiz: papers list unreadable', err?.code || err)
    return new Set()
  }
}

/**
 * Up to `count` mixed questions from the subject's published past papers for
 * the grade, ready for the runner. Returns [] when there are none.
 */
export async function loadMixedQuestions({ grade, slug, count, unlocked = false, rng = Math.random } = {}) {
  const index = await loadPublishedPapers()
  const papers = shuffled(mixedPapers(index, { grade, slug, slugOf: paperSubjectSlug }), rng)
    .slice(0, PAPERS_PER_QUIZ)
  if (!papers.length) return []
  const pools = await Promise.all(papers.map((p) => paperRefs(p, { unlocked })))
  const picked = pickTopicQuestions(pools.flat(), { count, unlocked: true, rng })
  return picked.map((ref) => toRunnerQuestion(ref, ref.data))
}

/**
 * Up to `count` multiple-choice questions from one practice quiz, the topic's
 * own. Rejects when the quiz cannot be read; the page then draws mixed ones.
 */
export async function loadPracticeQuestions({ quizId, count, rng = Math.random } = {}) {
  const snap = await getDocs(query(
    collection(db, 'quizzes', quizId, 'questions'),
    orderBy('order', 'asc'),
    limit(FULL_PAPER),
  ))
  const refs = snap.docs
    .map((d) => ({ quizId, id: d.id, data: d.data() }))
    .filter((ref) => mixedEligible(ref.data) && !needsMissingText(ref.data))
  return pickTopicQuestions(refs, { count, unlocked: true, rng })
    // The practice quiz page shows this explanation to every learner who takes
    // it, so it is shown here too (`resolveCoaching` holds back paper drafts).
    .map((ref) => ({ ...toRunnerQuestion(ref, ref.data), practiceWhy: questionText({ text: ref.data.explanation }) }))
}
