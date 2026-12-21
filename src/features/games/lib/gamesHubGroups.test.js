/**
 * The Games hub's subject groups, under plain `node`.
 *
 * Two things matter more than the rest. Grouping must not add or lose a
 * row (the catalogue already decided what a grade can play), and the first
 * three rows a group shows must be games a learner can open, not "Soon".
 */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {
  GAME_GROUPS,
  GROUP_PREVIEW_ROWS,
  MAP_COLLECTION_KEY,
  MAP_MENU_MODES,
  MAP_MENU_PATH,
  OTHER_GAME_GROUP,
  buildCatalogue,
  collectMapGames,
  gameGroupKey,
  gameIconKey,
  groupIconKey,
  groupCatalogue,
  groupCountLabel,
  mapGamesOf,
  mapMenuItems,
  mapMenuLead,
} from './gamesHubCore.js'
import { MAP_MODES } from './knowZambiaCore.js'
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
    ['Spelling', 'Word Power', 'Meaning Match', 'Punctuation Pro', 'Grammar'],
    'Spelling and Word Power lead, the rest keep catalogue order')
  assert.equal(words.count, 5)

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

/* ── One card for the map games ────────────────────────────────────── */

const mapRow = (id, mode, extra = {}) => ({
  key: id,
  type: 'map_place',
  name: id,
  game: { id, type: 'map_place', subject: 'social studies', title: id, ...(mode ? { mode } : {}), ...extra },
})

// The menu's modes are the engine's modes, in the engine's order. A mode
// the engine gained and this list did not would play as "Provinces".
assert.deepEqual(MAP_MENU_MODES.map((m) => m.mode), MAP_MODES)
for (const m of MAP_MENU_MODES) {
  assert.ok(m.name && m.blurb && m.emoji, `mode ${m.mode} has a name, a line and an icon`)
}
assert.equal(new Set(MAP_MENU_MODES.map((m) => m.name)).size, MAP_MENU_MODES.length, 'no two modes share a name')

{
  const rows = [
    row('Number Path', 'number_target', 'mathematics'),
    mapRow('kz-journey', 'journey'),
    mapRow('kz-place'), // no mode: the original round
    mapRow('kz-capital', 'capital'),
    row('Land quiz', 'timed_quiz', 'social studies'),
    { key: 'teaser:map-quest', type: 'map_place', name: 'Map Quest', game: null, teaser: true, group: 'social' },
  ]

  // Menu order is the modes' order, whatever order the catalogue had.
  assert.deepEqual(mapGamesOf(rows).map((g) => g.id), ['kz-place', 'kz-capital', 'kz-journey'])

  const collected = collectMapGames(rows)
  assert.deepEqual(collected.map((r) => r.key),
    ['Number Path', MAP_COLLECTION_KEY, 'Land quiz', 'teaser:map-quest'],
    'the map games fold into one row where the first of them stood; nothing else moves')
  const card = collected.find((r) => r.key === MAP_COLLECTION_KEY)
  assert.equal(card.name, 'Know Zambia')
  assert.equal(card.game, null, 'the card is not a game: it has no id to play')
  assert.equal(card.collection.to, MAP_MENU_PATH)
  assert.equal(MAP_MENU_PATH, '/games/know-zambia')
  assert.deepEqual(card.collection.games.map((g) => g.id), ['kz-place', 'kz-capital', 'kz-journey'],
    'every map game is behind the card — none is lost by folding')
  assert.equal(gameGroupKey(card), 'social')
  assert.equal(rows.length, 6, 'the catalogue rows passed in are not changed')

  // A teaser with the same type is not a game and is not folded in.
  assert.ok(collected.some((r) => r.teaser), 'Map Quest keeps its own row')

  // Grouping: the card opens, so it ranks with the games (not with "Soon"
  // rows), and it counts as the games behind it.
  const social = groupCatalogue(collected).find((g) => g.key === 'social')
  assert.deepEqual(social.rows.map((r) => r.name), ['Know Zambia', 'Land quiz', 'Map Quest'])
  assert.equal(social.count, 4, 'three map games and a quiz: four games a learner can open')
}

// One map game, or none: the rows come back as they were.
{
  const one = [row('Number Path', 'number_target', 'mathematics'), mapRow('kz-place')]
  assert.equal(collectMapGames(one), one, 'a menu of one is no menu')
  const none = [row('Number Path', 'number_target', 'mathematics')]
  assert.equal(collectMapGames(none), none)
  assert.deepEqual(collectMapGames(undefined), [])
  assert.deepEqual(mapGamesOf(undefined), [])
  // A row waiting for a pack (`game: null`) is not a map game.
  const waiting = [{ key: 'mechanic:map_place', type: 'map_place', name: 'Know Zambia', game: null }, mapRow('kz-place')]
  assert.equal(collectMapGames(waiting), waiting)
}

// The menu's cards.
{
  const games = mapGamesOf([mapRow('kz-place'), mapRow('kz-capital', 'capital'), mapRow('kz-odd', 'odd')])
  const items = mapMenuItems(games, { bestByGame: new Map([['kz-capital', 45]]), now: 1_000 })
  assert.deepEqual(items.map((i) => i.name), ['Provinces', 'Capitals', 'Odd one out'],
    'one pack per mode: each card is named for its mode')
  assert.deepEqual(items.map((i) => i.to),
    ['/games/play/kz-place', '/games/play/kz-capital', '/games/play/kz-odd'],
    'each card opens its own game, by its own id')
  assert.deepEqual(items.map((i) => i.status.label), ['Play', 'Best 45', 'Play'],
    'a best score belongs to the one game it was scored in')
  assert.ok(items.every((i) => i.blurb && i.emoji))

  // An unknown mode plays as the original round, as the engine does.
  assert.equal(mapMenuItems([{ id: 'x', mode: 'nonsense' }])[0].mode, 'place')

  // Two packs of one mode: the mode's name would identify neither.
  const twins = mapMenuItems([
    { id: 'a', mode: 'capital', title: 'Capitals of the north', description: 'Five northern towns.' },
    { id: 'b', mode: 'capital', title: 'Capitals of the south' },
    { id: 'c', mode: 'journey', title: 'Zambia: Journey' },
  ])
  assert.deepEqual(twins.map((i) => i.name), ['Capitals of the north', 'Capitals of the south', 'Journey'])
  assert.equal(twins[0].blurb, 'Five northern towns.')
  assert.equal(twins[1].blurb, 'Match each town to its province', 'no description: the mode\'s own line')

  // A recent game with no score is New; no clock, no New.
  const fresh = [{ id: 'n', mode: 'odd', createdAt: 900 }]
  assert.equal(mapMenuItems(fresh, { now: 1_000 })[0].status.label, 'New')
  assert.equal(mapMenuItems(fresh)[0].status.label, 'Play')
  assert.deepEqual(mapMenuItems(undefined), [])
}

assert.equal(mapMenuLead(6), '6 ways to play, one map')
assert.equal(mapMenuLead(1), 'One way to play, one map')
assert.equal(mapMenuLead(0), 'No map games for your grade yet')

// The shipped catalogue: every bundled map game of a grade is behind that
// grade's card (or is still its own row), under its own play link — the
// card must never be the reason a game cannot be reached.
{
  const grades = [...new Set(getFallbackGames({}).map((g) => Number(g.grade)))]
  let cards = 0
  for (const grade of grades) {
    const seeded = getFallbackGames({ grade })
    const catalogue = buildCatalogue({
      mechanics: CATALOGUE_MECHANICS,
      playableTypes: PLAYABLE_GAME_TYPES,
      games: [],
      seeded,
      grade,
    })
    const collected = collectMapGames(catalogue)
    const mapIds = seeded.filter((g) => g.type === 'map_place').map((g) => g.id).sort()
    const card = collected.find((r) => r.collection)
    const reachable = [
      ...(card ? card.collection.games.map((g) => g.id) : []),
      ...collected.filter((r) => r.game && r.type === 'map_place').map((r) => r.game.id),
    ].sort()
    assert.deepEqual(reachable, mapIds, `grade ${grade}: every map game is still reachable`)
    assert.equal(collected.filter((r) => r.collection).length, mapIds.length > 1 ? 1 : 0,
      `grade ${grade}: one card when there is more than one map game`)
    if (card) {
      cards += 1
      const items = mapMenuItems(card.collection.games)
      assert.deepEqual(items.map((i) => i.to).sort(), mapIds.map((id) => `/games/play/${id}`),
        `grade ${grade}: the menu links each game by its own id`)
      assert.equal(new Set(items.map((i) => i.name)).size, items.length,
        `grade ${grade}: no two cards on the menu share a name`)
      const total = groupCatalogue(collected).reduce((n, g) => n + g.count, 0)
      const before = groupCatalogue(catalogue).reduce((n, g) => n + g.count, 0)
      assert.equal(total, before, `grade ${grade}: folding did not change how many games the groups count`)
    }
  }
  assert.ok(cards > 0, 'the seed has a grade with a Know Zambia card')
}

// ── The small pictures ──────────────────────────────────────────
// Each row's picture follows its game: the owner picked them from a
// screenshot on 2026-12-21, so a quiz pack must not fall back to the
// controller when its title says what it is.
{
  assert.equal(gameIconKey({ type: 'word_builder', game: { title: 'Spell It' } }), 'spell')
  assert.equal(gameIconKey({ type: 'fraction_ladder', game: {} }), 'ladder')
  assert.equal(gameIconKey({ type: 'timed_quiz', game: { title: 'Ratio & Percentage' } }), 'percent')
  assert.equal(gameIconKey({ type: 'timed_quiz', game: { title: 'Zambia: Land & Government' } }), 'government')
  assert.equal(gameIconKey({ type: 'timed_quiz', game: { title: 'Body Systems & Energy' } }), 'controller',
    'a quiz nothing recognises keeps the controller it had before')
  assert.equal(gameIconKey({ type: 'map_place', collection: { games: [] } }), 'zambia')
  assert.equal(gameIconKey({ teaser: true, name: 'Map Quest' }), 'map')
  assert.equal(groupIconKey('words'), 'group-words')
  assert.equal(groupIconKey('other'), 'controller')
  // Every name the rule can return is one the component draws.
  const drawn = fs.readFileSync(new URL('../components/GameIcon.jsx', import.meta.url), 'utf8')
  const names = ['spell', 'book', 'brain', 'punctuation', 'story', 'path', 'ladder', 'label', 'zambia', 'percent',
    'government', 'map', 'controller', 'group-words', 'group-maths', 'group-science', 'group-social']
  for (const name of names) {
    assert.ok(new RegExp(`(^|\\s)'?${name}'?: \\(`, 'm').test(drawn), `GameIcon draws "${name}"`)
  }
  for (const group of GAME_GROUPS) {
    assert.notEqual(groupIconKey(group.key), 'controller', `${group.key} has its own header picture`)
  }
}

console.log('✓ games hub groups — subject placement, lead order, teasers, counts, the shipped catalogue, the Know Zambia card and its menu')
