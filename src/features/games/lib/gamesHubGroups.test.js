/**
 * The Games hub's subject groups, under plain `node`.
 *
 * Two things matter more than the rest. Grouping must not add or lose a
 * row (the catalogue already decided what a grade can play), and the first
 * three rows a group shows must be games a learner can open, not "Soon".
 */
import assert from 'node:assert/strict'
import {
  GAME_GROUPS,
  GROUP_PREVIEW_ROWS,
  OTHER_GAME_GROUP,
  buildCatalogue,
  gameGroupKey,
  groupCatalogue,
  groupCountLabel,
} from './gamesHubCore.js'
import {
  CATALOGUE_MECHANICS,
  PLAYABLE_GAME_TYPES,
  getFallbackGames,
} from '../../../data/gamesSeed.js'

const row = (key, type, subject, playable = true) => ({
  key,
  type,
  name: key,
  game: playable ? { id: key, type, subject } : null,
})

/* ── gameGroupKey ─────────────────────────────────────────────────── */

// The subject decides, in every spelling the data uses.
assert.equal(gameGroupKey(row('a', 'timed_quiz', 'english')), 'words')
assert.equal(gameGroupKey(row('a', 'timed_quiz', 'mathematics')), 'maths')
assert.equal(gameGroupKey(row('a', 'timed_quiz', 'integrated science')), 'science')
assert.equal(gameGroupKey(row('a', 'timed_quiz', 'science')), 'science')
assert.equal(gameGroupKey(row('a', 'timed_quiz', 'social studies')), 'social')
assert.equal(gameGroupKey(row('a', 'timed_quiz', 'Social Studies')), 'social')
assert.equal(gameGroupKey(row('a', 'timed_quiz', 'social')), 'social')

// A pack about another subject goes with its subject, not its mechanic.
assert.equal(gameGroupKey(row('caps', 'memory_match', 'social')), 'social',
  'a Meaning Match about Africa is a Social Studies game')

// No game (a mechanic waiting for a pack): the mechanic's group.
assert.equal(gameGroupKey(row('m', 'word_builder', null, false)), 'words')
assert.equal(gameGroupKey(row('m', 'number_target', null, false)), 'maths')
// Nothing to go on at all.
assert.equal(gameGroupKey(row('q', 'timed_quiz', 'music')), OTHER_GAME_GROUP.key)

/* ── groupCatalogue ───────────────────────────────────────────────── */

{
  const rows = [
    row('Number Path', 'number_target', 'mathematics'),
    row('Spelling', 'word_builder', 'english'),
    row('Spelling Ride', 'spelling_ride', 'english'),
    row('Meaning Match', 'memory_match', 'english'),
    row('Word Power', 'word_power', 'english'),
    row('Punctuation Pro', 'punctuation', 'english'),
    row('Grammar', 'timed_quiz', 'english'),
    row('Body Systems', 'timed_quiz', 'integrated science'),
    row('Know Zambia', 'map_place', 'social studies'),
    row('Music quiz', 'timed_quiz', 'music'),
  ]
  const teaser = { key: 'teaser:map-quest', type: null, name: 'Map Quest', game: null, group: 'social' }
  const groups = groupCatalogue(rows, { teasers: [teaser] })

  assert.deepEqual(groups.map((g) => g.key), ['words', 'maths', 'science', 'social', 'other'],
    'groups come in their declared order, "More games" last')

  const words = groups.find((g) => g.key === 'words')
  assert.deepEqual(words.rows.map((r) => r.name),
    ['Spelling', 'Word Power', 'Spelling Ride', 'Meaning Match', 'Punctuation Pro', 'Grammar'],
    'Spelling and Word Power lead, the rest keep catalogue order')
  assert.equal(words.count, 6)

  const social = groups.find((g) => g.key === 'social')
  assert.deepEqual(social.rows.map((r) => r.name), ['Know Zambia', 'Map Quest'],
    'a teaser joins the end of its group')
  assert.equal(social.count, 1, 'a teaser is not a game the learner can open')

  const total = groups.reduce((n, g) => n + g.rows.length, 0)
  assert.equal(total, rows.length + 1, 'no row is added or lost')
}

// Rows that cannot open sink below the ones that can, so the rows a group
// shows before "Show all" are games.
{
  const rows = [
    row('Spelling', 'word_builder', null, false),
    row('Grammar', 'timed_quiz', 'english'),
    row('Meaning Match', 'memory_match', 'english'),
    row('Vocabulary', 'timed_quiz', 'english'),
  ]
  const [words] = groupCatalogue(rows)
  assert.deepEqual(words.rows.map((r) => r.name), ['Grammar', 'Meaning Match', 'Vocabulary', 'Spelling'])
  assert.equal(words.count, 3)
}

// An empty group is not drawn; nor is "More games" with nothing in it.
{
  const groups = groupCatalogue([row('Number Path', 'number_target', 'mathematics')])
  assert.deepEqual(groups.map((g) => g.key), ['maths'])
  assert.deepEqual(groupCatalogue([]), [])
  assert.deepEqual(groupCatalogue(undefined), [])
}

assert.equal(groupCountLabel(0), 'Coming soon')
assert.equal(groupCountLabel(1), '1 game')
assert.equal(groupCountLabel(7), '7 games')
assert.equal(GROUP_PREVIEW_ROWS, 3)
assert.equal(new Set(GAME_GROUPS.map((g) => g.key)).size, GAME_GROUPS.length)

/* ── The shipped catalogue ─────────────────────────────────────────── */

// Every bundled game for every grade it exists in lands in a named group:
// a "More games" row on the real page would mean a subject spelling this
// file does not know.
{
  const grades = [...new Set(getFallbackGames({}).map((g) => Number(g.grade)))]
  assert.ok(grades.length > 0, 'the seed has games')
  for (const grade of grades) {
    const catalogue = buildCatalogue({
      mechanics: CATALOGUE_MECHANICS,
      playableTypes: PLAYABLE_GAME_TYPES,
      games: [],
      seeded: getFallbackGames({ grade }),
      grade,
    })
    const groups = groupCatalogue(catalogue)
    const placed = groups.reduce((n, g) => n + g.rows.length, 0)
    assert.equal(placed, catalogue.length, `grade ${grade}: grouping kept every row`)
    const other = groups.find((g) => g.key === OTHER_GAME_GROUP.key)
    assert.equal(other, undefined,
      `grade ${grade}: ${other?.rows.map((r) => r.name).join(', ')} fell into "More games"`)
  }
}

console.log('✓ games hub groups — subject placement, lead order, teasers, counts, the shipped catalogue')
