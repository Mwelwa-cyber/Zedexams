/**
 * gameStudyLinks.test.js — a study link must open a note that exists.
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { GAMES_SEED } from '../../../data/gamesSeed.js'
import { subjectsFromNotes } from '../../../shared/utils/notesTopics.js'
import { LEARNER_GRADES, SUBJECTS } from '../../../config/curriculum.js'
import { GAME_TOPICS, gameStudyLink } from './gameStudyLinks.js'

const seed = JSON.parse(readFileSync(new URL('../../notes/seed/grade7Seed.json', import.meta.url), 'utf8'))
const notes = Array.isArray(seed) ? seed : seed.notes || seed.lessons
const subjects = subjectsFromNotes(notes.map((n, i) => ({ ...n, id: n.seedKey || `n${i}` })))

for (const [id, { subject, topic, label }] of Object.entries(GAME_TOPICS)) {
  assert.ok(GAMES_SEED.some((g) => g.id === id), `${id} is not a game`)
  const row = subjects.find((s) => s.slug === subject)
  assert.ok(row, `${id}: no notes for ${subject}`)
  assert.ok(row.topics.some((t) => t.key === topic && t.label === label), `${id}: no note called "${label}"`)
}

const subjectIds = new Set(SUBJECTS.map((s) => s.id))
for (const game of GAMES_SEED.filter((g) => LEARNER_GRADES.includes(g.grade) && g.active !== false)) {
  const link = gameStudyLink(game)
  assert.ok(link, `${game.id} has no study link`)
  const id = /^\/subjects\/(.+)$/.exec(link.to)?.[1]
  if (id) assert.ok(subjectIds.has(id), `${game.id}: ${id} is not a subject page`)
}

// Another grade's game never opens a Grade 7 note.
assert.equal(gameStudyLink({ id: 'english_punctuation_g7', grade: 6, subject: 'english' }).to, '/subjects/english')
assert.equal(gameStudyLink({ id: 'x', subject: 'integrated science' }).to, '/subjects/science')
assert.equal(gameStudyLink({ id: 'x', subject: 'Social Studies' }).to, '/subjects/social-studies')
assert.equal(gameStudyLink({ id: 'x', subject: '' }), null)
assert.equal(gameStudyLink(null), null)

console.log('gameStudyLinks: ok')
