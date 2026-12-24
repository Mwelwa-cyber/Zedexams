import { titleForGeneration } from './teacherLibraryService'
import { isToolAvailable } from '../config/studioAvailability'

export function toMs(t) {
  if (!t) return 0
  if (typeof t.toDate === 'function') return t.toDate().getTime()
  return new Date(t).getTime() || 0
}

// A reminder must lead somewhere the reader can do what it asks: `isAvailable`
// answers whether a studio is offered, and only an admin (`isAdmin`) can open
// the Quiz Editor that finishes a draft quiz.
//
// Give it only lists that really loaded: an unread library looks like an empty
// one, and would tell a teacher with fifty plans to make a first one.
export function buildReminders({
  generations = [], papers = [], quizzes = [], isAvailable = isToolAvailable, isAdmin = false,
}) {
  const now = Date.now()
  const DAY = 24 * 60 * 60 * 1000
  const out = []

  const lastPlan = generations.find((g) => g.tool === 'lesson_plan')
  const daysSincePlan = lastPlan ? Math.floor((now - toMs(lastPlan.createdAt)) / DAY) : null

  if (lastPlan && daysSincePlan >= 7) {
    out.push({
      id: 'inactive',
      tone: 'warn',
      title: 'Plan your next lesson',
      body: `You last made a lesson plan ${daysSincePlan} days ago.`,
      to: '/teacher/lesson-plans/new',
      cta: 'Plan a lesson',
    })
  }

  if (generations.length === 0 && papers.length === 0 && quizzes.length === 0) {
    out.push({
      id: 'getting-started',
      tone: 'info',
      title: 'Get started',
      body: 'Make your first lesson plan. It takes a few minutes.',
      to: '/teacher/lesson-plans/new',
      cta: 'Start',
    })
  }

  const lessonPlans = generations.filter(g => g.tool === 'lesson_plan')
  const notesByLesson = new Set(
    generations
      .filter(g => g.tool === 'notes')
      .map(g => g.inputs?.lessonPlanId || g.inputs?.sourceLessonId)
      .filter(Boolean),
  )
  const planWithoutNotes = isAvailable('notes')
    ? lessonPlans.find(g => !notesByLesson.has(g.id))
    : null
  if (planWithoutNotes) {
    out.push({
      id: `notes-${planWithoutNotes.id}`,
      tone: 'info',
      title: 'Make matching notes',
      body: `Turn “${titleForGeneration(planWithoutNotes)}” into delivery notes for class.`,
      to: `/teacher/library/${planWithoutNotes.id}`,
      cta: 'Open plan',
    })
  }

  const draftQuiz = isAdmin
    ? (quizzes || []).find(q => q.status === 'draft' || q.published === false)
    : null
  if (draftQuiz) {
    out.push({
      id: `draft-${draftQuiz.id}`,
      tone: 'warn',
      title: 'Draft quiz ready to publish',
      body: `“${draftQuiz.title || draftQuiz.topic || 'Untitled quiz'}” is still a draft.`,
      to: `/admin/quizzes/${draftQuiz.id}/edit`,
      cta: 'Finish it',
    })
  }

  const recent = generations.filter(g => (now - toMs(g.createdAt)) <= 3 * DAY)
  if (recent.length >= 3) {
    out.push({
      id: 'streak',
      tone: 'good',
      title: `${recent.length} documents in 3 days`,
      body: 'Good work. They are all in My Library.',
      to: '/teacher/library',
      cta: 'Open My Library',
    })
  }

  return out.slice(0, 5)
}
