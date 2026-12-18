// The saved details the on-screen header is drawn from.
const SAVED_DETAIL_KEYS = [
  'school', 'teacherName', 'date', 'time', 'klass', 'grade', 'duration', 'subject', 'topic', 'subtopic',
]

/**
 * The header block a studio lesson plan is exported with.
 *
 * A plan made in the Lesson Plan Studio keeps the teacher's own details (name,
 * date, class, time, duration, school, topic, sub-topic) in its `meta`, which
 * is what the on-screen plan is drawn from. The Word builder reads
 * `plan.header.*` instead, and the plan JSON the AI returns carries at most a
 * partial header of its own. Exporting the JSON as it stands is how a download
 * came out with the teacher, date, class, duration and sub-topic blank and the
 * school heading missing, while the same plan on screen showed all of them.
 *
 * Every Word export of a studio plan goes through here, so the studio's own
 * download and the library's download cannot drift apart again.
 *
 * The saved details decide, exactly as they do on screen (see renderMetaBlock
 * in renderPlanHtml.js): a field the teacher left blank stays blank instead of
 * showing whatever the AI happened to put in its own header. A plan with no
 * saved details at all keeps the header it already has.
 *
 * @param {object} plan  the lesson plan JSON
 * @param {object} [meta] the meta the plan was saved / rendered with
 * @returns {object} a copy of the plan with the header the screen shows
 */
export function planWithSavedHeader(plan, meta) {
  const p = plan && typeof plan === 'object' ? plan : {}
  const h = p.header && typeof p.header === 'object' ? p.header : {}
  const m = meta && typeof meta === 'object' ? meta : {}
  if (!SAVED_DETAIL_KEYS.some((key) => m[key] != null && m[key] !== '')) {
    return { ...p, header: { ...h } }
  }
  const text = (value) => (typeof value === 'string' ? value : '')
  return {
    ...p,
    header: {
      ...h,
      school: m.school || '',
      teacherName: m.teacherName || '',
      date: m.date || '',
      time: m.time || '',
      class: m.klass || m.grade || '',
      durationMinutes: parseInt(m.duration, 10) || undefined,
      subject: m.subject || '',
      topic: text(p.topic) || m.topic || '',
      subtopic: text(p.subtopic) || m.subtopic || '',
    },
  }
}
