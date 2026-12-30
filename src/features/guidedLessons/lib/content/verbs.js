/**
 * What is a verb? English, Grade 7: the first stage of Verbs.
 *
 * A lesson is a list of steps: only words and choices. The screens that show
 * them are in player/steps.js. "tell", "guess", "act", "show" and "tour" teach.
 * The rest ask: pick, word, all, gap, order, steps, touch, part, label. Each of
 * those has
 *   hint   said after a first wrong try
 *   why    said with the right answer after a second wrong try
 *   yes    said when it is right
 *   again  a fresh question on the same thing, for the end of the lesson
 *
 * Every line is recorded (lib/voices/). A line that is changed here is read by
 * the device's own voice until it is recorded again: test:guided-lessons fails.
 */
const c = (text, right) => ({ text, right: Boolean(right) })

export default [
  { kind: 'tell', act: 'ponder', say: 'In today’s lesson, we’re going to learn about verbs.', plan: ['What a verb is', 'How to find one in a sentence', 'How to use one yourself'], go: 'Let’s start' },
  {
    kind: 'guess', act: 'ponder', say: 'Before I tell you, have a guess. There are no marks for this one.', q: 'What do you think a verb is?',
    options: [
      { text: 'The name of a person or place', reply: 'Good guess, but a name is a noun. Let’s see what a verb is.' },
      { text: 'An action word', reply: 'Good thinking! Let’s look at it more closely.', right: true },
      { text: 'A word that describes something', reply: 'Good guess, but a describing word is an adjective. Let’s see what a verb is.' },
    ],
  },
  { kind: 'act', act: 'key', say: 'A **verb** is an action word. It tells us what someone does. Tap each one to see it.', keep: 'A **verb** is an action word.', words: ['jump', 'run', 'dance', 'write', 'cry'] },
  {
    kind: 'pick', q: 'Which word is a verb?', options: [c('mango'), c('sing', true), c('yellow')],
    yes: 'Yes! You can sing. It is something you do.', hint: 'Look for something you can do.', why: 'Sing is the verb, because it is something you do.',
    again: { kind: 'pick', q: 'Which word is a verb?', options: [c('write', true), c('Lusaka'), c('happy')], yes: 'Yes! Write is something you do.', hint: 'Which one can you do?', why: 'Write is the verb. Lusaka is a place, and happy describes someone.' },
  },
  { kind: 'show', act: 'example', say: 'To find the verb in a sentence, ask **what someone does**.', words: ['The', 'children', 'sing', 'in', 'the', 'choir.'], verb: 2, ask: 'What do the children do?', answer: 'They **sing**. So sing is the verb.' },
  {
    kind: 'word', q: 'Tap the verb in this sentence.', words: ['Mutale', 'kicked', 'the', 'ball.'], right: 1,
    yes: 'Yes! Mutale did something: kicked.', hint: 'What did Mutale do to the ball?', why: 'Mutale kicked the ball. Kicked is what Mutale did, so it is the verb.',
    again: { kind: 'word', q: 'Tap the verb in this sentence.', words: ['Grandmother', 'bought', 'tomatoes', 'at', 'the', 'market.'], right: 1, yes: 'Yes! Bought is what Grandmother did.', hint: 'What did Grandmother do at the market?', why: 'Grandmother bought tomatoes. Bought is the verb.' },
  },
  {
    kind: 'all', q: 'Tap all the verbs. There are 3.', options: [c('eat', true), c('river'), c('swim', true), c('happy'), c('teacher'), c('read', true)],
    yes: 'All three! You can eat, swim and read.', hint: 'Can you say “I can …” before it?', why: 'The verbs are eat, swim and read. You can do all three.',
    again: { kind: 'all', q: 'Tap both verbs. There are 2.', options: [c('Ndola'), c('bring', true), c('tall'), c('sweep', true)], yes: 'Yes! You can bring and you can sweep.', hint: 'Can you say “I can …” before it?', why: 'The verbs are bring and sweep.' },
  },
  {
    kind: 'gap', q: 'Which verb fits the gap?', line: ['Every morning, Chanda', 'to school.'], options: [c('tall'), c('walks', true), c('teacher')],
    yes: 'Yes! Chanda walks to school.', hint: 'What does Chanda do every morning?', why: 'Chanda walks to school. Walks tells us what Chanda does.',
    again: { kind: 'gap', q: 'Which verb fits the gap?', line: ['Mother', 'nshima for supper.'], options: [c('cooks', true), c('hot'), c('kitchen')], yes: 'Yes! Mother cooks nshima.', hint: 'What does Mother do?', why: 'Mother cooks nshima. Cooks is the verb.' },
  },
  {
    kind: 'order', q: 'Put the words in order to make a sentence.', tiles: ['letter', 'wrote', 'Bwalya', 'a'], right: ['Bwalya', 'wrote', 'a', 'letter'], end: '.',
    yes: 'Yes! And wrote is the verb.', hint: 'Start with the person. Then say what they did.', why: 'Bwalya wrote a letter. The person comes first, then the verb.',
    again: { kind: 'order', q: 'Put the words in order to make a sentence.', tiles: ['the', 'washed', 'plates', 'Chipo'], right: ['Chipo', 'washed', 'the', 'plates'], end: '.', yes: 'Yes! And washed is the verb.', hint: 'Who is it? Then, what did they do?', why: 'Chipo washed the plates. The person comes first, then the verb.' },
  },
]
