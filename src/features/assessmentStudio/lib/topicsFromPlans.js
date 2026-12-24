/**
 * The topics a class has done, from the teacher's own scheme of work and
 * record of work, for the "Create with AI" window (T3-27).
 *
 * The newest scheme and the newest record for the SAME class, subject and term
 * are read; another class, subject or term is never used in their place. Only
 * topics on the syllabus list the window is showing can be ticked. The rest are
 * named, so the teacher knows why they are missing.
 *
 * Pure: pass in the saved documents. Tested under plain `node`.
 */

import {
  formatSavedStamp, schemeGradeOf, schemeSavedMs, schemeSubjectKeyOf,
} from '../../../shared/utils/schemePicker.js'
import { genTerm } from '../../../utils/prepareThisWeek.js'
import { studioGradeToKbGrade, toKbSubjectKey } from '../../../shared/utils/paperTaxonomy.js'

/** "5.1 The Human Body" and "the human body" are one topic. */
export function topicNameKey(value) {
  return String(value || '').toLowerCase()
    .replace(/^\s*(?:topic\s*)?\d+(?:\.\d+)*[.):]?\s+/, '')
    .replace(/\((?:cont|continued)\.?\)/g, '')
    .replace(/&/g, 'and')
    .replace(/[^a-z0-9]/g, '')
}

// Weeks a scheme fills with something other than a topic.
const NOT_A_TOPIC = /^(?:revision|test|tests|mid[- ]?term|end[- ]?of[- ]?term|exam|examination|assessment|holiday|break|orientation|opening|closing|marking)\b/i

/** One saved row may name several topics: "Sets; Integers". */
const topicsInCell = (value) => String(value || '').split(/[;\n]/)
  .map((t) => t.replace(/\s+/g, ' ').trim())
  .filter((t) => t && !NOT_A_TOPIC.test(t))

function newestFor(rows, { grade, subject, term }) {
  return (Array.isArray(rows) ? rows : [])
    .filter((row) => Array.isArray(row?.output?.weeks) && row.output.weeks.length > 0 &&
      studioGradeToKbGrade(schemeGradeOf(row)) === grade && schemeSubjectKeyOf(row) === subject &&
      genTerm(row) === term)
    .sort((a, b) => schemeSavedMs(b) - schemeSavedMs(a))[0] || null
}

/**
 * @param {object} input
 * @param {object[]} input.schemes  saved scheme_of_work documents
 * @param {object[]} input.records  saved record_of_work documents
 * @param {string} input.grade      the window's grade value ('5', 'G8', 'ECE_N')
 * @param {string} input.subject
 * @param {string|number} input.term
 * @param {string[]} input.topicOptions the syllabus topics on offer
 * @returns {{sources: Array<'scheme'|'record'>, savedOn: string,
 *   topics: string[], notOnSyllabus: string[]}}
 */
export function topicsFromPlans({
  schemes = [], records = [], grade, subject, term, topicOptions = [],
} = {}) {
  const want = {
    grade: studioGradeToKbGrade(grade), subject: toKbSubjectKey(subject), term: Number(term),
  }
  const empty = { sources: [], savedOn: '', topics: [], notOnSyllabus: [] }
  if (!want.grade || !want.subject || !want.term) return empty

  const byKey = new Map(topicOptions.map((t) => [topicNameKey(t), t]))
  const topics = []
  const missing = new Map()
  const sources = []
  let savedOn = ''
  const read = (source, rows) => {
    const doc = newestFor(rows, want)
    const names = (doc?.output.weeks || []).flatMap((w) => topicsInCell(w?.topic))
    if (names.length === 0) return
    sources.push(source)
    savedOn = savedOn || formatSavedStamp(schemeSavedMs(doc))
    for (const name of names) {
      const key = topicNameKey(name)
      const onSyllabus = byKey.get(key)
      if (onSyllabus) {
        if (!topics.includes(onSyllabus)) topics.push(onSyllabus)
      } else if (key && !missing.has(key)) missing.set(key, name)
    }
  }
  read('scheme', schemes)
  read('record', records)
  return { sources, savedOn, topics, notOnSyllabus: [...missing.values()] }
}
