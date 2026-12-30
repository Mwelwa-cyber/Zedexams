/**
 * The grade a question's TOPIC is taught in, which need not be the question's
 * own: a Grade 7 paper also asks Grade 4, 5 and 6 work, and the old and the new
 * syllabus teach the same thing in different grades.
 *
 * Kept on the bank row as `topicGrade: { old: 'G7', new: 'G6' }`, '' where nobody
 * has said. Worked out in functions/questionBankTopics/topicGradeCore.js.
 */

/** 'G5' as 'Grade 5', 'F2' as 'Form 2'. */
export function gradeName(code) {
  const m = /^([GF])(\d{1,2})$/.exec(String(code || ''))
  return m ? `${m[1] === 'F' ? 'Form' : 'Grade'} ${m[2]}` : ''
}

/** 'Grade 5', or 'Grade 7 old syllabus, Grade 6 new syllabus', or ''. */
export function topicGradeText(topicGrade) {
  const old = gradeName(topicGrade?.old)
  const now = gradeName(topicGrade?.new)
  if (old && old === now) return old
  return [old && `${old} old syllabus`, now && `${now} new syllabus`].filter(Boolean).join(', ')
}

/** 'Fractions, Grade 5', or the topic alone while its grade is not known. */
export function topicWithGrade(row) {
  return [row?.topic, topicGradeText(row?.topicGrade)].filter(Boolean).join(', ')
}

/** ['G6', 'G5', 'G4'] as 'Grade 4, 5 or 6'. */
export function gradeChoices(codes) {
  const names = [...(codes || [])].reverse().map(gradeName).filter(Boolean)
  if (names.length < 2) return names[0] || ''
  const short = names.map((n, i) => (i && n.split(' ')[0] === names[0].split(' ')[0] ? n.split(' ')[1] : n))
  return `${short.slice(0, -1).join(', ')} or ${short.at(-1)}`
}
