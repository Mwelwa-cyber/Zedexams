/**
 * What one lesson of a series teaches, said outright.
 *
 * The prompt used to say only "Lesson 2 of 2". With the same sub-topic and the
 * same syllabus activities both times, the second plan taught the first lesson
 * again. Here the syllabus activities are shared over the lessons in order.
 *
 * Pure, so it is tested with plain `node`.
 */

const clean = (list) => (Array.isArray(list) ? list : []).map((v) => String(v || '').trim()).filter(Boolean)

/** Item numbers `from`…`to` that lesson `n` of `total` takes. */
function shareOf(list, n, total) {
  return list.slice(Math.floor(((n - 1) * list.length) / total), Math.floor((n * list.length) / total))
}

/**
 * @param {object} args
 * @param {number} args.lessonNumber
 * @param {number} args.totalLessons
 * @param {string[]} [args.activities]  the sub-topic's syllabus activities
 * @param {string} [args.focus]         the teacher's own focus for this lesson; it wins
 * @returns {string[]} prompt lines, none for a single lesson
 */
export function seriesPartPromptLines({ lessonNumber, totalLessons, activities, focus = '' }) {
  const n = Number(lessonNumber)
  const total = Number(totalLessons)
  if (!(total > 1) || !(n >= 1) || n > total) return []
  const list = clean(activities)
  const lines = []
  if (!String(focus).trim() && list.length >= total) {
    const own = shareOf(list, n, total)
    const others = list.filter((a) => !own.includes(a))
    lines.push(`This lesson teaches ONLY these syllabus activities: ${own.join(' | ')}`)
    lines.push(`Other lessons of the series teach these. Do NOT teach them here: ${others.join(' | ')}`)
  } else {
    lines.push(`Share the sub-topic over the ${total} lessons. This plan covers ONLY part ${n} of ${total}.`)
  }
  lines.push(n > 1
    ? `The class has already had lesson ${n === 2 ? '1' : `1 to ${n - 1}`}. Start with a short review of it, then go on to new content. Use a different hook, different examples, a different exercise and different homework from an ordinary first lesson on this sub-topic.`
    : 'Leave the rest for the lessons that follow.')
  return lines
}
