import { buildDownloadName } from '../../../utils/downloadFilename.js'
import { formatPlanDate } from '../../../shared/utils/lessonPlanText.js'
import { cleanSubjectName } from '../../../shared/utils/subjectName.js'
import { stripCode } from '../../../shared/utils/lessonMemory.js'

/**
 * The name of a file made from a lesson plan, without its ending, so ten plans
 * in a Downloads folder can be told apart:
 *   "Grade 5 Mathematics Lesson Plan - Equivalent Fractions 11 Jan 2027"
 */
export function planFileName(meta = {}) {
  return buildDownloadName({
    docType: 'Lesson Plan',
    grade: meta.klass || meta.grade,
    subject: cleanSubjectName(meta.subject || ''),
    topic: stripCode(meta.subtopic || meta.topic || ''),
    extra: formatPlanDate(meta.date, { short: true }),
    ext: '',
  }).replace(/\.$/, '')
}
