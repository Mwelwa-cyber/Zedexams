// The short name of each Story Trail stop, shown on the trail, on the read
// screen and beside "Next up".
//
// The papers give their texts no titles, so these are written for the game.
// Two rules, both pinned by scripts/test-story-trail.mjs:
//
//   • EVERY stage in the pack has a name here, and every name is a stage.
//   • A NAME GIVES NOTHING AWAY. Several questions ask for the best title of
//     a text, what it is mainly about, or a word from it. A stop's name never
//     contains the right answer to one of its own questions.
//
// Kept beside the engine rather than in the pack: the pack is the papers' own
// words, and these are not.
export const STORY_TRAIL_STOP_NAMES = Object.freeze({
  'prisca-2023-t3': 'Honey bees',
  'prisca-2023-t1': 'The national park',
  'ecz-2019-t3': 'Sipho and the cigarette',
  'ecz-2023-t2': 'The crocodile',
  'ecz-2021-t2': 'Long ago in China',
  'ecz-2018-t3': 'Moths',
  'ecz-2016-t3': 'The butterfly',
  'ecz-2019-t2': 'Growing up',
  'ecz-2025-t2': "Chipo's choice",
  'ecz-2016-t2': 'The stolen oranges',
  'ecz-2021-t3': "The lion's order",
  'ecz-2024-t2': 'The tigress',
  'ecz-2025-t3': 'A new disease',
  'ecz-2023-t1': "The headman's grandson",
  'ecz-2018-t2': 'Sipho starts school',
  'ecz-2024-t1': 'The osprey',
})

/** A stage's stop name, or '' for a stage that has none yet. */
export function stopName(stageId) {
  return STORY_TRAIL_STOP_NAMES[stageId] || ''
}
