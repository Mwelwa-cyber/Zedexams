/**
 * An empty lesson plan for a teacher who writes it, not the AI.
 *
 * It has the same parts as a written plan (studioSystemPrompt.js), so the
 * editor, the preview and the Word file treat it alike. What the syllabus
 * already says is filled in; everything else is left for the teacher.
 *
 * Pure: no React, no Firebase. Tested in planShape.test.js.
 */
import { CLASS_EXERCISE_STAGE_NAME } from './classExercise.js'
import { fitStageMinutes, normalizePlanShape } from './planShape.js'

const CBC_STAGES = [
  ['INTRODUCTION', 5], ['LESSON DEVELOPMENT', 20], ['EXERCISE / ASSESSMENT', 8],
  ['HOMEWORK', 2], ['CONCLUSION', 5],
]
const PREVIOUS_STAGES = [['INTRODUCTION', 5], ['DEVELOPMENT', 25], ['CONCLUSION', 5]]

export function blankPlan({
  curriculumMode, subtopicRow = null, outcomes = [], classExercise = false, duration = 40,
} = {}) {
  const previous = curriculumMode === 'previous'
  let stages = CBC_STAGES
  if (previous) {
    stages = classExercise
      ? [PREVIOUS_STAGES[0], PREVIOUS_STAGES[1], [CLASS_EXERCISE_STAGE_NAME, 8], PREVIOUS_STAGES[2]]
      : PREVIOUS_STAGES
  }
  const body = previous
    ? {
        specificOutcomes: [...outcomes],
        lessonGoal: '',
        prerequisiteKnowledge: '',
        references: [],
        materials: [],
        rationale: '',
        homework: '',
      }
    : {
        generalCompetences: [],
        specificCompetence: subtopicRow?.specificCompetence || '',
        lessonGoal: '',
        rationale: '',
        priorKnowledge: '',
        references: [],
        learningEnvironment: { natural: '', artificial: '', technological: '' },
        materials: [],
        expectedStandard: subtopicRow?.expectedStandard || '',
        remedialWork: '',
        extensionActivity: '',
      }
  return fitStageMinutes(normalizePlanShape({
    ...body,
    stages: stages.map(([name, durationMinutes]) => ({ name, durationMinutes })),
  }), duration)
}
