/**
 * earlyYearsBlocks — the ready-made items behind the block picker's
 * "Early years" group.
 *
 * Each one is the item as Baby Class, Nursery and Reception papers actually
 * print it: the instruction a teacher reads, the figure the child works on
 * (an 'Early Years' catalogue figure — see earlyYearsDiagramsCore.js), and how
 * it is answered. The figure carries the answer space, so none of them prints
 * ruled lines; the oral ones are ticked by the teacher instead.
 *
 * Every figure stays editable through the ordinary diagram picker — the preset
 * is a starting point, not a template the teacher is locked into.
 *
 * Pure.
 */

const fig = (libraryKey, params = {}) => ({ libraryKey, params })

export const EARLY_YEARS_BLOCKS = Object.freeze([
  { key: 'early_trace_lines', title: 'Trace the lines', hint: 'Dotted straight, zig-zag and wavy lines',
    question: { text: 'Trace the lines.', imageDiagram: fig('early_trace_lines', { kinds: 'straight, zigzag, wavy' }), marks: 3 } },
  { key: 'early_trace_letters', title: 'Trace letters', hint: 'Dotted letters on writing lines',
    question: { text: 'Sound out and trace the letters.', imageDiagram: fig('early_trace_text', { text: 'a b c d e' }), marks: 5 } },
  { key: 'early_trace_numbers', title: 'Trace numbers', hint: 'Dotted numbers 1–10',
    question: { text: 'Trace the numbers.', imageDiagram: fig('early_trace_text', { text: '1 2 3 4 5 6 7 8 9 10', size: 'medium' }), marks: 5 } },
  { key: 'early_count_chart', title: 'Count aloud (number chart)', hint: 'Oral — the teacher listens and ticks',
    question: { text: 'Count from 1 to 50.', imageDiagram: fig('early_number_chart', { from: '1', to: '50' }), marks: 2, oral: true } },
  { key: 'early_missing_numbers', title: 'Missing numbers', hint: 'Number chart with empty boxes to fill',
    question: { text: 'Write the missing numbers.', imageDiagram: fig('early_number_chart', { from: '1', to: '20', cols: '10', hide: '3, 7, 12, 16, 19' }), marks: 5 } },
  { key: 'early_how_many', title: 'How many?', hint: 'Count the pictures, write the number in the box',
    question: { text: 'How many stars are there? Write the number in the box.', imageDiagram: fig('early_count', { picture: 'star', count: '5' }), marks: 1 } },
  { key: 'early_picture_sum', title: 'Picture sum', hint: 'Pictures + pictures = box',
    question: { text: 'Add. Write the answer in the box.', imageDiagram: fig('early_picture_sum', { picture: 'apple', first: '3', sign: '+', second: '2' }), marks: 1 } },
  { key: 'early_pattern', title: 'What comes next?', hint: 'Repeating pattern with empty boxes',
    question: { text: 'What comes next? Draw it in the boxes.', imageDiagram: fig('early_pattern', { items: 'apple, banana', shown: '6', blanks: '3' }), marks: 3 } },
  { key: 'early_circle_picture', title: 'Circle the picture', hint: 'e.g. circle the small ball',
    question: { text: 'Circle the small ball.', imageDiagram: fig('early_picture_row', { pictures: 'ball:big, ball:small', letters: 'no' }), marks: 1 } },
  { key: 'early_draw_boxes', title: 'Draw in the boxes', hint: 'Labelled boxes — draw the shapes',
    question: { text: 'Draw the shapes in the boxes.', imageDiagram: fig('early_draw_boxes', { labels: 'Triangle, Circle, Square, Rectangle' }), marks: 4 } },
  { key: 'early_oral', title: 'Oral item', hint: 'Asked aloud; the teacher ticks',
    question: { text: 'Sound out the alphabet.', marks: 2, oral: true } },
])

const BY_KEY = new Map(EARLY_YEARS_BLOCKS.map((b) => [b.key, b]))

export function isEarlyYearsBlockKey(key) {
  return BY_KEY.has(key)
}

/**
 * The question fields a preset contributes. A fresh copy every time — the
 * caller hands it to the studio's own question builder, which mints the id.
 */
export function earlyYearsQuestion(key) {
  const block = BY_KEY.get(key)
  if (!block) return null
  const q = block.question
  // 'diagram' (the studio's Structured type) is the one whose card shows and
  // edits a figure on the question itself.
  return {
    type: 'diagram',
    options: [],
    correctAnswer: '',
    text: q.text,
    marks: q.marks,
    // The figure is the answer space (or the teacher ticks), so no ruled lines.
    answerFormat: 'none',
    ...(q.imageDiagram ? { imageDiagram: { libraryKey: q.imageDiagram.libraryKey, params: { ...q.imageDiagram.params } }, imageWidth: 'full' } : {}),
    ...(q.oral ? { oral: true } : {}),
  }
}
