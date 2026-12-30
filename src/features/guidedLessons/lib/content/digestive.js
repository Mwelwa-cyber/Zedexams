/**
 * The parts of the food tube. Integrated Science, Grade 7: the first stage of
 * The Digestive System.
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
  { kind: 'tell', act: 'ponder', say: 'In today’s lesson, we’re going to follow your food through the body.', plan: ['Meet the 6 parts of the food tube', 'Put them in order', 'Label them on the picture'], go: 'Let’s start' },
  {
    kind: 'guess', act: 'ponder', say: 'Have a guess first. There are no marks for this one.', q: 'You swallow some nshima. Where does it go after your mouth?',
    options: [
      { text: 'Straight into the stomach', reply: 'Nearly! It goes down a tube first. Let’s follow it.' },
      { text: 'Down a tube', reply: 'Good thinking! Let’s follow it down.', right: true },
      { text: 'Into the liver', reply: 'Good guess, but food never goes into the liver. Let’s follow it.' },
    ],
  },
  {
    kind: 'tour', act: 'check', stops: [
      { part: 'mouth', say: 'Digestion starts in the **mouth**. Your teeth mash the food.' },
      { part: 'oesophagus', say: 'The **oesophagus**, or gullet, pushes the food down to the stomach.' },
      { part: 'stomach', say: 'The **stomach** mixes the food with its juices.' },
    ],
  },
  {
    kind: 'touch', q: 'Tap the stomach.', right: 'stomach',
    yes: 'Yes! That is the stomach.', hint: 'It is at the bottom of the oesophagus.', why: 'This is the stomach. The oesophagus leads into it.',
    again: { kind: 'part', q: 'What is this part called?', part: 'stomach', options: [c('Liver'), c('Stomach', true), c('Mouth')], yes: 'Yes! The stomach.', hint: 'The oesophagus pushes food down into it.', why: 'It is the stomach.' },
  },
  {
    kind: 'part', q: 'What is this part called?', part: 'oesophagus', options: [c('Oesophagus', true), c('Small intestine'), c('Stomach')],
    yes: 'Yes! Oesophagus, or gullet.', hint: 'It joins the mouth to the stomach.', why: 'It is the oesophagus. It joins the mouth to the stomach.',
    again: { kind: 'touch', q: 'Tap the oesophagus.', right: 'oesophagus', yes: 'Yes! That is the oesophagus.', hint: 'It is the long tube below the mouth.', why: 'This is the oesophagus, the tube from the mouth to the stomach.' },
  },
  {
    kind: 'tour', act: 'check', stops: [
      { part: 'small', say: 'In the **small intestine**, the goodness in the food goes into your blood.' },
      { part: 'large', say: 'The **large intestine** goes round the outside. It takes back water.' },
      { part: 'anus', say: 'The waste leaves the body through the **anus**.' },
    ],
  },
  {
    kind: 'touch', q: 'Tap the small intestine.', right: 'small',
    yes: 'Yes! The long, coiled tube in the middle.', hint: 'It is the long, coiled tube in the middle.', why: 'This is the small intestine. The large intestine goes round it.',
    again: { kind: 'part', q: 'What is this part called?', part: 'small', options: [c('Large intestine'), c('Oesophagus'), c('Small intestine', true)], yes: 'Yes! The small intestine.', hint: 'It is coiled up inside the other one.', why: 'It is the small intestine.' },
  },
  {
    kind: 'steps', q: 'Tap the parts in the order food goes through them.', tiles: ['Stomach', 'Mouth', 'Large intestine', 'Oesophagus', 'Small intestine'], right: ['Mouth', 'Oesophagus', 'Stomach', 'Small intestine', 'Large intestine'],
    yes: 'Yes! That is the whole journey.', hint: 'Follow the food down from the mouth.', why: 'Mouth, oesophagus, stomach, small intestine, large intestine.',
    again: { kind: 'pick', q: 'Where does food go after the stomach?', options: [c('Oesophagus'), c('Small intestine', true), c('Mouth')], yes: 'Yes! The small intestine is next.', hint: 'The small one comes before the large one.', why: 'After the stomach, food goes into the small intestine.' },
  },
  {
    kind: 'label', q: 'Tap a name, then tap its box.', names: ['Stomach', 'Anus', 'Mouth', 'Large intestine', 'Oesophagus', 'Small intestine'],
    parts: ['mouth', 'small', 'oesophagus', 'stomach', 'large', 'anus'],
    yes: 'You labelled all 6. Just like in the exam!', hint: 'The green ones are right.', why: 'Here is where they all go. Have a good look.',
  },
]
