/**
 * Applies the admin CBC KB editor's saved overrides to the raw syllabi.
 *
 * Twin of functions/teacherTools/syllabusOverrideMerge.js, which feeds the AI
 * generators. Change both; `npm run test:syllabus-override-merge` compares
 * them. This side also marks each row for the admin page: `__override` (kind +
 * document id) and `__base` (who the row was before any change).
 */

const COLUMNS = [
  'TOPIC', 'SUB-TOPIC', 'SPECIFIC COMPETENCES',
  'LEARNING ACTIVITIES', 'EXPECTED STANDARD',
]

const text = (v) => String(v == null ? '' : v).trim()
const same = (a, b) => text(a).toLowerCase() === text(b).toLowerCase()

function topicCell(row) {
  return text(row && row.cells && row.cells.TOPIC)
}

function subtopicCell(row) {
  const cells = (row && row.cells) || {}
  return text(cells['SUB-TOPIC'] || cells.SUBTOPIC)
}

/**
 * Who each data row IS: its topic (carried down onto rows with a blank TOPIC
 * cell), its sub-topic, and its position among rows sharing both. Read from a
 * sheet BEFORE any override is applied, this is the name an override is saved
 * against, so it stays valid after the row is renamed. Returns a Map of
 * row -> { topic, subtopic, occurrence }.
 */
export function syllabusRowIdentities(rows) {
  const out = new Map()
  const seen = new Map()
  let topic = ''
  for (const row of rows || []) {
    if (!row || row.type !== 'data') continue
    topic = topicCell(row) || topic
    const subtopic = subtopicCell(row)
    const key = JSON.stringify([topic.toLowerCase(), subtopic.toLowerCase()])
    const occurrence = seen.get(key) || 0
    seen.set(key, occurrence + 1)
    out.set(row, { topic, subtopic, occurrence })
  }
  return out
}

/** The base-syllabus row an override was saved against, or null. */
function findBaseRow(identities, ov) {
  const wanted = Number(ov.occurrence) || 0
  const bySubtopic = []
  for (const [row, id] of identities) {
    if (!same(id.subtopic, ov.subtopic)) continue
    if (same(id.topic, ov.topic) && id.occurrence === wanted) return row
    if (!topicCell(row)) bySubtopic.push(row)
  }
  // The editor used to save a row with a blank TOPIC cell under topic "". Such
  // an override still belongs to its row when the sub-topic names only one.
  if (!text(ov.topic) && text(ov.subtopic) && bySubtopic.length === 1) {
    return bySubtopic[0]
  }
  return null
}

/** A row matching the override by what the sheet reads NOW (renames included). */
function findCurrentRow(rows, ov) {
  let topic = ''
  for (const row of rows) {
    if (!row || row.type !== 'data') continue
    topic = topicCell(row) || topic
    if (same(topic, ov.topic) && same(subtopicCell(row), ov.subtopic)) return row
  }
  return null
}

/**
 * Drop removed rows. The first row of a topic is the only one carrying its
 * name, so removing it hands the name to the next row; without that the rest of
 * the topic would read as part of the topic above.
 */
function withoutRemovedRows(rows, removed) {
  const out = []
  let carried = ''
  for (const row of rows) {
    if (removed.has(row)) {
      const own = topicCell(row)
      // A repeated column heading ("TOPIC") is not a topic name.
      if (own && !/^(sub\s*-?\s*)?topics?$/i.test(own)) carried = own
      continue
    }
    if (row && row.type === 'data') {
      if (carried && !topicCell(row)) row.cells = { ...row.cells, TOPIC: carried }
      carried = ''
    }
    out.push(row)
  }
  return out
}

/**
 * Apply saved overrides to the raw syllabi (subject -> sheet -> rows). Returns
 * the input itself when there is nothing to apply, otherwise a changed copy.
 *
 * Overrides that name a base row go first, so an edit saved against a renamed
 * row lands whatever order the documents arrive in.
 */
export function applySyllabusOverrides(raw, overrides) {
  if (!overrides || overrides.length === 0) return raw
  const clone = JSON.parse(JSON.stringify(raw))

  const bySheet = new Map()
  for (const ov of overrides) {
    if (!ov || typeof ov !== 'object' || !ov.studioSubject || !ov.sheet) continue
    if (!clone[ov.studioSubject]) clone[ov.studioSubject] = {}
    if (!clone[ov.studioSubject][ov.sheet]) {
      clone[ov.studioSubject][ov.sheet] = {
        title: ov.sheet, columns: [...COLUMNS], rows: [],
      }
    }
    const sheet = clone[ov.studioSubject][ov.sheet]
    if (!bySheet.has(sheet)) bySheet.set(sheet, [])
    bySheet.get(sheet).push(ov)
  }

  for (const [sheet, list] of bySheet) {
    const rows = Array.isArray(sheet.rows) ? sheet.rows : []
    const identities = syllabusRowIdentities(rows)
    const removed = new Set()
    const change = (row, ov) => {
      if (ov.deleted) removed.add(row)
      else if (ov.cells) row.cells = { ...row.cells, ...ov.cells }
      row.__override = { kind: ov.deleted ? 'deleted' : 'edited', id: ov.id }
    }
    const append = (ov) => {
      const row = { type: 'data', cells: ov.cells || {} }
      row.__override = { kind: 'inserted', id: ov.id }
      rows.push(row)
    }
    for (const [row, identity] of identities) row.__base = identity
    const rest = []
    for (const ov of list) {
      if (ov.inserted) {
        if (!ov.deleted) append(ov)
        continue
      }
      const row = findBaseRow(identities, ov)
      if (row) change(row, ov)
      else rest.push(ov)
    }
    for (const ov of rest) {
      // A numbered duplicate the syllabus no longer has must not fall on the
      // first of its namesakes.
      const row = ov.occurrence ? null : findCurrentRow(rows, ov)
      if (row) change(row, ov)
      else if (ov.cells && !ov.deleted) append(ov)
    }
    sheet.rows = withoutRemovedRows(rows, removed)
  }
  return clone
}
