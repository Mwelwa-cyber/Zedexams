// Single source of truth for how a quiz is classified when it becomes
// published. Both the admin Content Library's Publish and Unassign
// (features/adminContent, through lib/contentQuizClassification.js) and the
// in-editor Publish button (features/quizEditor/pages/EditQuizV2.jsx) MUST use
// this so the two paths cannot
// drift apart — the drift produced "orphan" quizzes that were
// isPublished:true but had no quizType, so getQuizzes (which filters on
// quizType == 'practice') silently hid them from every learner.

export const EXAM_ONLY_QUESTION_THRESHOLD = 50

export function isExamOnly(quiz) {
  if (typeof quiz?.examOnly === 'boolean') return quiz.examOnly
  return Number(quiz?.questionCount) >= EXAM_ONLY_QUESTION_THRESHOLD
}

// The type the Past Paper Studio gives a paper's quiz. Learner results copy
// it, and it is the only thing that tells a paper attempt from any other quiz.
export const PAST_PAPER_QUIZ_TYPE = 'past_paper'

// Types another flow sets on purpose. Publishing keeps them: re-deriving a
// type from the question count would turn a pinned Daily Exam or a paper's
// quiz into an ordinary practice or exam-only quiz.
const KEPT_ON_PUBLISH = new Set(['daily_exam', PAST_PAPER_QUIZ_TYPE])

// The patch to merge into a quiz doc when it transitions to published.
// Short quizzes (< threshold) go straight into the practice library;
// long quizzes become exam-only and wait to be pinned as a Daily Exam.
// A quiz already pinned as a daily exam keeps its pin, and a past paper's
// quiz stays a past paper's quiz.
export function classifyOnPublish({ currentQuizType, examOnly, questionCount }) {
  if (KEPT_ON_PUBLISH.has(currentQuizType)) {
    return { quizType: currentQuizType }
  }
  const long = isExamOnly({ examOnly, questionCount })
  return {
    examOnly: long,
    quizType: long ? null : 'practice',
    isDailyExam: false,
    dailyExamDate: null,
  }
}

// The patch for a quiz the editor saves as anything but published (Save
// draft, Submit for review, Unpublish). A practice or Daily Exam assignment is
// cleared, so no quiz sits in the (quizType:'practice', isPublished:false)
// orphan state that trips firestore rules-as-filters in getQuizzes. A past
// paper's quiz keeps its type, as the Studio's own Unpublish leaves it, so
// publishing it again still lands it as the paper's quiz.
export function classifyOnUnpublish({ currentQuizType }) {
  return {
    quizType: currentQuizType === PAST_PAPER_QUIZ_TYPE ? PAST_PAPER_QUIZ_TYPE : null,
    isDailyExam: false,
    dailyExamDate: null,
  }
}

// The classification a brand-new quiz is created with. Publishing straight from
// Create quiz must land the quiz in the same state as publishing it later from
// the editor or Manage content; a draft or a submission carries no assignment.
export function createQuizAssignment({ publish, questionCount }) {
  if (!publish) return {}
  return classifyOnPublish({ currentQuizType: null, examOnly: undefined, questionCount })
}
