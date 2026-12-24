/**
 * One row shape for everything a teacher has saved: generated documents
 * (aiGenerations) and assessment papers (assessments), newest first. Used by
 * the dashboard and the teacher search, so the same document has the same name
 * and address in both.
 */
import { isExamPaperType, assessmentEditPath } from '../shared/utils/paperTaxonomy'
import { titleForGeneration } from './teacherLibraryService'

function toMs(t) {
  if (!t) return 0
  if (typeof t.toDate === 'function') return t.toDate().getTime()
  return new Date(t).getTime() || 0
}

/** My Library, showing the document of this name. */
function libraryLink(title) {
  return `/teacher/library?q=${encodeURIComponent(title)}`
}

export function resourcesFromLists(generations = [], assessments = []) {
  const fromGens = generations.map((g) => {
    const title = titleForGeneration(g)
    return {
      id: g.id,
      tool: g.tool,
      subject: g.inputs?.subject || g.output?.header?.subject || '',
      grade: g.inputs?.grade || g.output?.header?.grade || '',
      createdAt: toMs(g.createdAt),
      modifiedAt: 0,
      title,
      to: `/teacher/library/${g.id}`,
      libraryTo: libraryLink(title),
      status: 'ready',
      questionCount: 0,
    }
  })
  const fromAssessments = assessments.map((a) => {
    const title = a.title || a.topic || `Untitled ${isExamPaperType(a.assessmentType) ? 'exam' : 'test'} paper`
    return {
      id: a.id,
      tool: 'assessment',
      subject: a.subject || '',
      grade: a.grade || a.targetGrade || '',
      createdAt: toMs(a.createdAt),
      modifiedAt: toMs(a.updatedAt),
      title,
      to: assessmentEditPath(a),
      libraryTo: libraryLink(title),
      status: (typeof a.questionCount === 'number' && a.questionCount > 0) ? 'ready' : 'draft',
      questionCount: typeof a.questionCount === 'number' ? a.questionCount : 0,
    }
  })
  return [...fromGens, ...fromAssessments].sort((a, b) => b.createdAt - a.createdAt)
}
