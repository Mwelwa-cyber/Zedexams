/**
 * The short stories: a few sentences about one thing, for a child who knows a
 * letter group. Every word is one the child can sound out by then, or an
 * everyday word (the content test checks that). `ends` are the two words to
 * choose from when a sentence comes back with its last word missing. `pics` are
 * what each sentence shows once it has been read (StoryPicture.jsx); a sentence
 * whose picture is not made yet has '' and shows its words alone.
 */
export const STORIES = Object.freeze([
  {
    id: 'sam', title: 'Sam the cat', group: 1, tint: 'peach', cover: 'A cat plays with a ball of wool.',
    lines: ['Sam sat in a tin.', 'The tin is on a mat.', 'Sam can nap.'],
    pics: ['tin', 'mat', ''],
    ends: [['tin', 'cap'], ['map', 'mat'], ['nap', 'tap']],
  },
  {
    id: 'ted', title: 'Ted and the dog', group: 2, tint: 'blue', cover: 'A boy meets a dog in a garden.',
    lines: ['Ted met a dog.', 'The dog is in a pit.', 'The dog can dig.'],
    pics: ['ted-cover', 'pit', 'pit'],
    ends: [['pig', 'dog'], ['pit', 'pot'], ['nap', 'dig']],
  },
])

export const storyFor = (id) => STORIES.find((s) => s.id === id) || null
/** The story that goes with a letter group of stage 1. */
export const storyAfter = (stage, group) => (stage === 1 ? STORIES.find((s) => s.group === group) : null) || null

/** The pages of a story: read each sentence and see its picture, read it all together, then finish each sentence. */
export const storySteps = ({ lines }) => [
  ...lines.map((text, i) => ({ kind: 'read', i, of: lines.length, text, where: `Sentence ${i + 1} of ${lines.length}` })),
  { kind: 'whole', where: 'The whole story' },
  ...lines.map((text, i) => ({ kind: 'finish', i, of: lines.length, text, where: `Finish ${i + 1} of ${lines.length}` })),
  { kind: 'end', where: 'The end' },
]

/** "Sam sat in a tin." as what is there and what is missing. */
export function withGap(text) {
  const at = text.lastIndexOf(' ')
  return { start: text.slice(0, at), end: text.slice(at + 1, -1), stop: text.slice(-1) }
}
