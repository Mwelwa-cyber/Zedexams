import { describe, it, expect, afterEach } from 'vitest'
import { render, cleanup } from '@testing-library/react'
import { PaperBlock } from './PaperBlocks.jsx'
import { buildAssessmentDocument } from '../../utils/assessmentDocument.js'
import { buildPrintableHtml } from '../../utils/assessmentToPdf.js'

// Regression guard for the "test paper studio images too big" bug.
//
// Image-mode MCQ options used to lay out in a `repeat(4, 1fr)` grid, so each
// picture stretched to a quarter of the paper width. On a wide preview (or any
// render where `.sv-paper` isn't width-capped) that ballooned the option
// images to 300px+ and overflowed the page. The fix pins each option cell to a
// fixed 140px track — the SAME size the DOCX exporter uses (loadImageRun
// width:140 in assessmentToDocx.js) — so the preview and the download agree
// and the images can never scale with the container width again.

const imageMcqBlock = {
  kind: 'question',
  type: 'mcq',
  number: 11,
  marks: 1,
  text: 'Which shape below is a rectangle?',
  optionsMode: 'image',
  options: ['', '', '', ''],
  optionMedia: [
    { imageUrl: 'https://example.test/triangle.png', alt: 'triangle' },
    { imageUrl: 'https://example.test/rectangle.png', alt: 'rectangle' },
    { imageUrl: 'https://example.test/circle.png', alt: 'circle' },
    { imageUrl: 'https://example.test/pentagon.png', alt: 'pentagon' },
  ],
  correctAnswer: 1,
}

function findImageOptionGrid(container) {
  // The grid is the element that lays its option cells out as a CSS grid.
  return Array.from(container.querySelectorAll('div')).find(
    (el) => el.style.display === 'grid' && el.querySelector('img'),
  )
}

describe('PaperBlocks — image MCQ options', () => {
  afterEach(cleanup)

  it('lays image options out as the print stylesheet does: four equal columns, capped at A4 width', () => {
    const { container } = render(<PaperBlock block={imageMcqBlock} />)
    const grid = findImageOptionGrid(container)
    expect(grid).toBeTruthy()
    // The print renderer's `.options-image` is four equal columns, and the page
    // count is measured from print — a preview that wrapped 3 + 1 (the old
    // fixed 140px tracks on a narrow early-years sheet) overflowed its measured
    // page and clipped option d.
    expect(grid.style.gridTemplateColumns).toBe('repeat(4, minmax(0, 1fr))')
    // Never wider than an A4 content box, so a sheetless view cannot balloon.
    expect(grid.style.maxWidth).toBe('170mm')
  })

  it('renders one image per option', () => {
    const { container } = render(<PaperBlock block={imageMcqBlock} />)
    const imgs = container.querySelectorAll('img')
    expect(imgs.length).toBe(4)
    // Images stay contained within their (now bounded) cell.
    for (const img of imgs) {
      expect(img.style.maxWidth).toBe('100%')
      expect(img.style.maxHeight).toBe('100%')
    }
  })
})

// Figure labels (§4.2). The preview places labels through the same resolver as
// the print window and the Word export, so what a teacher separates on screen
// is what prints. Two things are worth pinning here because they are invisible
// in a passing render: two labels on one point must not stack, and a leader
// line must leave the pill rather than start underneath it.

const labelledDiagramBlock = (diagramLabels) => ({
  kind: 'question',
  type: 'diagram',
  number: 4,
  marks: 3,
  text: 'Name the parts of the heart.',
  imageUrl: 'https://example.test/heart.png',
  diagramMode: 'labeled',
  diagramLabels,
})

const labelPills = (container) => Array.from(container.querySelectorAll('span'))
  .filter((el) => el.style.position === 'absolute' && el.style.left)

describe('PaperBlocks — figure labels', () => {
  afterEach(cleanup)

  it('leaves well-separated labels exactly where the teacher put them', () => {
    const { container } = render(<PaperBlock block={labelledDiagramBlock([
      { x: 0.15, y: 0.2, text: 'Aorta' },
      { x: 0.8, y: 0.8, text: 'Apex' },
    ])} />)
    const pills = labelPills(container)
    expect(pills.map((p) => p.style.left)).toEqual(['15%', '80%'])
    expect(container.querySelector('svg')).toBeNull()
  })

  it('separates two labels dropped on the same point', () => {
    const { container } = render(<PaperBlock block={labelledDiagramBlock([
      { x: 0.5, y: 0.5, text: 'Atrium' },
      { x: 0.5, y: 0.5, text: 'Ventricle' },
    ])} />)
    const pills = labelPills(container)
    expect(pills).toHaveLength(2)
    const same = pills[0].style.left === pills[1].style.left
      && pills[0].style.top === pills[1].style.top
    expect(same).toBe(false)
  })

  it('draws the leader line from the pill\'s edge, not its centre', () => {
    const { container } = render(<PaperBlock block={labelledDiagramBlock([
      { x: 0.25, y: 0.5, tx: 0.85, ty: 0.5, text: 'Aorta' },
    ])} />)
    const line = container.querySelector('line')
    expect(line).toBeTruthy()
    // Target is to the right, so the line starts to the right of the centre.
    expect(parseFloat(line.getAttribute('x1'))).toBeGreaterThan(25)
    expect(parseFloat(line.getAttribute('x2'))).toBeCloseTo(85, 1)
    // And the dot sits on the part, at the line's far end.
    expect(parseFloat(container.querySelector('circle').getAttribute('cx'))).toBeCloseTo(85, 1)
  })

  it('numbers identify markers in the authored order', () => {
    const { container } = render(<PaperBlock block={{
      ...labelledDiagramBlock([
        { x: 0.5, y: 0.5, text: 'Atrium' },
        { x: 0.5, y: 0.5, text: 'Ventricle' },
      ]),
      diagramMode: 'identify',
    }} />)
    expect(labelPills(container).map((p) => p.textContent)).toEqual(['1', '2'])
  })
})

// The marking key's twin figure (§4.3). One source, two renderings: the learner
// gets numbers, the teacher gets the same numbers plus the names. The first
// test is the one that matters — an answer must never reach the learner.

const identifyBlock = (showAnswer) => ({
  kind: 'question',
  type: 'diagram',
  number: 4,
  marks: 2,
  text: 'Name the parts of the heart.',
  imageUrl: 'https://example.test/heart.png',
  diagramMode: 'identify',
  showAnswer,
  diagramLabels: [
    { x: 0.25, y: 0.3, text: 'Aorta' },
    { x: 0.6, y: 0.55, text: 'Left ventricle' },
  ],
})

describe('PaperBlocks — marking-key figure', () => {
  afterEach(cleanup)

  it('never shows an answer on the learner copy', () => {
    const { container } = render(<PaperBlock block={identifyBlock(false)} />)
    expect(container.textContent).not.toContain('Aorta')
    expect(container.textContent).not.toContain('Left ventricle')
    expect(labelPills(container).map((p) => p.textContent)).toEqual(['1', '2'])
  })

  it('names the parts on the marking key', () => {
    const { container } = render(<PaperBlock block={identifyBlock(true)} />)
    expect(container.textContent).toContain('Aorta')
    expect(container.textContent).toContain('Left ventricle')
    // The numbers are still there — they are what makes the copies correspond.
    const texts = labelPills(container).map((p) => p.textContent)
    expect(texts).toContain('1')
    expect(texts).toContain('2')
  })

  it('puts the numbers in identical places on both copies', () => {
    const at = (showAnswer) => {
      const { container } = render(<PaperBlock block={identifyBlock(showAnswer)} />)
      const spots = labelPills(container)
        .filter((p) => /^\d+$/.test(p.textContent))
        .map((p) => `${p.style.left},${p.style.top}`)
      cleanup()
      return spots
    }
    expect(at(false)).toEqual(at(true))
  })
})

/* ────────────────────────────────────────────────────────────────────────
 * Rich paper text
 *
 * The preview rendered the PLAIN mirror of a question stem and its options
 * while the PDF and Word rendered the rich HTML published beside it, so a bold
 * word, a superscript or a stacked fraction printed correctly and previewed as
 * flat text. A teacher proof-reading on screen could not see what they were
 * about to hand out.
 *
 * These go through the real `buildAssessmentDocument` rather than hand-written
 * blocks: the defect was that this renderer read a different FIELD of the block
 * than the exports did, so a test that hand-builds the block chooses the answer
 * it is meant to be checking.
 * ─────────────────────────────────────────────────────────────────────── */

const richStem = {
  type: 'doc',
  content: [{
    type: 'paragraph',
    content: [
      { type: 'text', text: 'The formula for water is ' },
      { type: 'text', marks: [{ type: 'bold' }], text: 'H' },
      { type: 'text', marks: [{ type: 'bold' }, { type: 'subscript' }], text: '2' },
      { type: 'text', marks: [{ type: 'bold' }], text: 'O' },
      { type: 'text', text: '. The area is 5cm' },
      { type: 'text', marks: [{ type: 'superscript' }], text: '2' },
    ],
  }],
}

const fractionOption = {
  type: 'doc',
  content: [{
    type: 'paragraph',
    content: [{ type: 'mathFraction', attrs: { whole: '', num: '3', den: '4' } }],
  }],
}

function renderPaper(question) {
  const model = buildAssessmentDocument(
    { title: 'T', subject: 'Integrated Science', grade: '6', questions: [] },
    [{ id: 'q1', order: 1, type: 'mcq', marks: 2, correctAnswer: 0, ...question }],
    { mode: 'paper' },
  )
  const block = model.blocks.find((b) => b.kind === 'question')
  return { block, ...render(<PaperBlock block={block} />) }
}

describe('PaperBlocks — rich paper text', () => {
  afterEach(cleanup)

  it('keeps bold, subscript and superscript in the question stem', () => {
    const { container } = renderPaper({ text: richStem, options: ['a', 'b', 'c', 'd'] })
    const body = container.querySelector('.sv-qbody')
    expect(body).toBeTruthy()
    expect(body.querySelector('strong')).toBeTruthy()
    expect(body.querySelector('sub').textContent).toBe('2')
    expect(body.querySelector('sup').textContent).toBe('2')
    // The reading order still has to be right — marked-up runs are easy to
    // render in the wrong place.
    expect(body.textContent).toBe('The formula for water is H2O. The area is 5cm2')
  })

  it('never prints the raw markup of a formatted stem', () => {
    const { container } = renderPaper({ text: richStem, options: ['a', 'b', 'c', 'd'] })
    expect(container.textContent).not.toContain('<strong>')
    expect(container.textContent).not.toContain('"type"')
  })

  it('stacks a fraction option instead of flattening it to "34"', () => {
    // The failure this guards is specific: the flattened markup for 3/4 is a
    // stack of two spans, so rendering it WITHOUT the numerator/denominator
    // styling reads as "34" — worse than the "3/4" plain text it replaced.
    const { container } = renderPaper({ text: 'Which is largest?', options: [fractionOption, '1/2', '1/5', '1/8'] })
    const stack = container.querySelector('.sv-opt-rich .math-frac-stack')
    expect(stack).toBeTruthy()
    expect(stack.querySelector('.math-frac-num').textContent).toBe('3')
    expect(stack.querySelector('.math-frac-den').textContent).toBe('4')
  })

  it('falls back to the plain mirror when a question has no rich twin', () => {
    // A block built by a caller that predates textHtml, or a legacy question
    // stored as plain text. This is the path every existing paper takes.
    const { container } = render(<PaperBlock block={{
      kind: 'question', type: 'mcq', number: 3, marks: 1,
      text: 'Name the largest planet.', options: [], optionsPlain: [],
    }} />)
    expect(container.textContent).toContain('Name the largest planet.')
    expect(container.querySelector('.sv-qbody')).toBeNull()
  })

  it('still shows the placeholder for a question with no text at all', () => {
    // An empty editor paragraph is not content: rendering it would replace the
    // placeholder with a blank line, which reads as a rendering failure.
    const { container } = render(<PaperBlock block={{
      kind: 'question', type: 'mcq', number: 4, marks: 1,
      text: '', textHtml: '<p></p>', options: [], optionsPlain: [],
    }} />)
    expect(container.textContent).toContain('(no question text)')
  })

  it('shows the teacher the same content the print window builds', () => {
    // The two renderers reading DIFFERENT fields of the same block is the whole
    // defect, so this asserts on the actual print HTML rather than restating
    // what the preview does.
    const { block, container } = renderPaper({ text: richStem, options: ['a', 'b', 'c', 'd'] })
    const printed = buildPrintableHtml(
      { title: 'T', subject: 'Integrated Science', grade: '6' },
      [{ id: 'q1', order: 1, type: 'mcq', marks: 2, correctAnswer: 0, text: richStem, options: ['a', 'b', 'c', 'd'] }],
      'paper',
    )
    expect(printed).toContain(block.textHtml)
    expect(container.querySelector('.sv-qbody').innerHTML).toBe(block.textHtml)
  })
})

// Header designs A, B and D (utils/paperHeaderDesign.js). The print window
// writes them as an HTML string from a small tree; the preview walks the same
// tree into elements. These hold the two together, and hold the current header
// exactly where it was for every paper that never chose a design.
describe('PaperBlocks — header designs', () => {
  afterEach(cleanup)

  const paper = {
    schoolName: 'Kabulonga Primary', motto: 'Learn and serve', subject: 'Integrated Science', grade: '4',
    assessmentType: 'end_of_term', term: '1', year: 2026, duration: 60,
    showNameField: true, showDateField: true, showClassField: true, showMarksField: true,
  }
  const questions = [{ id: 'q1', order: 1, type: 'short_answer', marks: 5, text: 'Name a planet.' }]
  const renderTop = (extra = {}) => {
    const blocks = buildAssessmentDocument({ ...paper, ...extra }, questions).blocks
    const top = blocks.filter((b) => b.kind === 'header' || b.kind === 'learnerFields')
    return render(<>{top.map((block) => <PaperBlock key={block.kind} block={block} />)}</>)
  }

  it('draws the current header, untouched, for a paper that chose no design', () => {
    const { container } = renderTop()
    expect(container.querySelector('.sv-paper-banner')).toBeTruthy()
    expect(container.querySelector('.sv-paper-name-row')).toBeTruthy()
    expect(container.querySelector('.phd')).toBeNull()
    expect(container.querySelector('style')).toBeNull()
  })

  it('draws design A between ruled lines and keeps the standard name line', () => {
    const { container } = renderTop({ headerStyle: { design: 'classic' } })
    expect(container.querySelector('.sv-paper-banner')).toBeNull()
    expect(container.querySelector('.phd.phd-d-classic.phd-a-centre .phd-band .phd-school'))
      .toHaveTextContent('KABULONGA PRIMARY')
    expect(container.querySelector('.sv-paper-name-row')).toBeTruthy()
    // The stylesheet travels with the block that needs it.
    expect(container.querySelector('style').textContent).toContain('.phd-d-classic .phd-band')
  })

  it('draws design B from the same tree the print window writes', () => {
    const { container } = renderTop({ headerStyle: { design: 'badge' } })
    expect(container.querySelector('.phd.phd-d-badge .phd-time')).toHaveTextContent('TIME: 60 MINUTES')
    // The name line is the boxed row, not the standard rows as well.
    expect(container.querySelectorAll('.phd-fields-boxed .phd-cell')).toHaveLength(4)
    expect(container.querySelector('.sv-paper-name-row')).toBeNull()
    expect(container.querySelector('.sv-paper-total-marks')).toBeNull()
    // Same markup in both renderers: what the teacher previews is what prints.
    const printed = buildPrintableHtml({ ...paper, headerStyle: { design: 'badge' } }, questions, 'paper')
    expect(printed).toContain(container.querySelector('.phd-id').outerHTML)
    expect(printed).toContain(container.querySelector('.phd-rule-row').outerHTML)
    for (const cell of container.querySelectorAll('.phd-cell-label')) {
      expect(printed).toContain(cell.outerHTML)
    }
  })

  it('draws design D with the marks in a box beside the title, and no second marks line', () => {
    const { container } = renderTop({ headerStyle: { design: 'bold' } })
    expect(container.querySelector('.phd-d-bold .phd-subject')).toHaveTextContent('Integrated Science')
    expect(container.querySelector('.phd-marks-box .phd-marks-total')).toHaveTextContent('/ 5')
    expect(container.querySelectorAll('.phd-fields-lines .phd-f-line')).toHaveLength(3)
    // The marks are in the header's box, so the name line has no marks of its
    // own and the standard "TOTAL MARKS" line is not drawn as well.
    expect(container.querySelector('.phd-fields')).not.toHaveTextContent(/marks/i)
    expect(container.querySelector('.sv-paper-total-marks')).toBeNull()
  })

  it('draws no name line at all when a design owns it and every field is off', () => {
    const { container } = renderTop({
      headerStyle: { design: 'badge' },
      showNameField: false, showDateField: false, showClassField: false, showMarksField: false,
    })
    expect(container.querySelector('.phd-d-badge')).toBeTruthy()
    expect(container.querySelector('.phd-fields')).toBeNull()
    expect(container.querySelector('.sv-paper-name-row')).toBeNull()
  })

  it('shows the badge when the paper has one, and leaves it off when the header says so', () => {
    const withBadge = renderTop({ schoolLogoUrl: 'https://example.test/badge.png', headerStyle: { design: 'badge' } })
    expect(withBadge.container.querySelector('img.phd-logo')).toHaveAttribute('src', 'https://example.test/badge.png')
    cleanup()
    const off = renderTop({ schoolLogoUrl: 'https://example.test/badge.png', headerStyle: { design: 'badge', showBadge: false } })
    expect(off.container.querySelector('img')).toBeNull()
  })
})

// Cover pages (utils/paperCoverDesign.js): a full first sheet in place of the
// header, the learner fields and the instructions, drawn from the same tree the
// print window writes.
describe('PaperBlocks — cover pages', () => {
  afterEach(cleanup)

  const paper = {
    schoolName: 'Kabulonga Primary', motto: 'Learn and serve', subject: 'Integrated Science', grade: '4',
    assessmentType: 'end_of_term', term: '1', year: 2026, duration: 60, showClassField: true,
    coverInstructions: 'Answer all the questions.\nUse a pen.',
    firstPage: { kind: 'cover', cover: 'classic' },
  }
  const questions = [{ id: 'q1', order: 1, type: 'short_answer', marks: 5, text: 'Name a planet.' }]
  const renderPaper = (extra = {}, mode = 'paper') => {
    const blocks = buildAssessmentDocument({ ...paper, ...extra }, questions, { mode }).blocks
    return { blocks, ...render(<>{blocks.map((block, i) => <PaperBlock key={i} block={block} />)}</>) }
  }

  it('draws the cover first, in place of the header, the name lines and the instructions box', () => {
    const { blocks, container } = renderPaper()
    expect(blocks[0].kind).toBe('cover')
    const cover = container.querySelector('.pcv.pcv-d-classic')
    expect(cover).toBeTruthy()
    expect(cover.querySelector('.pcv-school')).toHaveTextContent('KABULONGA PRIMARY')
    expect(cover.querySelector('.pcv-level')).toHaveTextContent('GRADE 4')
    expect(cover.querySelectorAll('.pcv-instr-item')).toHaveLength(2)
    expect(container.querySelector('.sv-paper-banner')).toBeNull()
    expect(container.querySelector('.sv-paper-name-row')).toBeNull()
    expect(container.querySelector('.sv-paper-instr-box')).toBeNull()
    // The cover fills its sheet: the layout gives it a height just under the page's.
    expect(cover.style.minHeight).toMatch(/^\d+mm$/)
    // …and the stylesheet that puts the page break after it travels with it.
    expect(container.querySelector('style').textContent).toContain('break-after: page')
  })

  it('draws the same facts, name lines and instructions the print window writes', () => {
    const { container } = renderPaper()
    const printed = buildPrintableHtml(paper, questions, 'paper')
    expect(printed).toContain(container.querySelector('.pcv-instr').outerHTML)
    expect(printed).toContain(container.querySelector('.pcv-facts').outerHTML)
    // Name on its own row, then Class and Date sharing the next.
    const labels = [...container.querySelectorAll('.pcv-names .pcv-f-label')]
    expect(labels.map((el) => el.textContent)).toEqual(['Name:', 'Class:', 'Date:'])
    expect(container.querySelectorAll('.pcv-names .pcv-name-row')).toHaveLength(2)
    for (const label of labels) expect(printed).toContain(label.outerHTML)
  })

  it('draws each of the five covers', () => {
    for (const cover of ['classic', 'framed', 'bold', 'banner', 'sidebar']) {
      const { container } = renderPaper({ firstPage: { kind: 'cover', cover } })
      expect(container.querySelector(`.pcv.pcv-d-${cover} .pcv-school`)).toHaveTextContent('KABULONGA PRIMARY')
      cleanup()
    }
  })

  it('keeps the ordinary header on the marking key', () => {
    const { blocks, container } = renderPaper({}, 'scheme')
    expect(blocks[0].kind).toBe('header')
    expect(container.querySelector('.pcv')).toBeNull()
    expect(container.querySelector('.sv-paper-banner')).toBeTruthy()
  })
})

describe('PaperBlocks — the learner copy and the marking key', () => {
  afterEach(cleanup)

  it('draws a passage in the paragraphs and lines it was typed in', () => {
    const { container } = render(<PaperBlock block={{ kind: 'passage', text: 'One day.\nIt rained.\n\nThe river rose.' }} />)
    const paragraphs = [...container.querySelectorAll('p')]
    expect(paragraphs.map((p) => p.innerHTML)).toEqual(['One day.<br>It rained.', 'The river rose.'])
  })

  it('makes the box of a labelled figure the picture itself, so its labels point at it', () => {
    const block = {
      kind: 'question', type: 'diagram', number: 1, marks: 2, text: 'Name the parts.',
      imageUrl: 'https://example.test/heart.png', imageWidth: 'medium', diagramMode: 'identify',
      diagramLabels: [{ x: 0.5, y: 0.5, text: 'Aorta' }], answerLines: 0,
    }
    const { container } = render(<PaperBlock block={block} />)
    const img = container.querySelector('img')
    expect(img.style.width).toBe('auto')
    expect(img.parentElement.style.width).toBe('fit-content')
    expect(container.querySelectorAll('ol li')).toHaveLength(1)
    cleanup()
    const plain = render(<PaperBlock block={{ ...block, diagramLabels: [] }} />).container.querySelector('img')
    expect(plain.style.width).toBe('100%')
    cleanup()
    const key = render(<PaperBlock block={{ ...block, showAnswer: true }} />).container
    expect(key.querySelectorAll('ol li')).toHaveLength(0)
  })

  it('heads the marking key, gives the total and leaves no room to answer', () => {
    const { blocks } = buildAssessmentDocument(
      { schoolName: 'Kabulonga Primary', subject: 'Science', grade: '5', coverInstructions: 'Write your name.' },
      [{ id: 'q1', order: 1, type: 'short_answer', text: 'Why?', correctAnswer: 'Because', marks: 3 }],
      { mode: 'scheme' },
    )
    const { container } = render(<div>{blocks.map((block, i) => <PaperBlock key={i} block={block} />)}</div>)
    expect(container).toHaveTextContent('Marking key')
    expect(container).toHaveTextContent('Total marks: 3')
    expect(container).not.toHaveTextContent('Write your name.')
    expect(container.querySelector('.sv-paper-answer-line')).toBeNull()
  })
})

describe('PaperBlocks — text choices', () => {
  afterEach(cleanup)
  const words = { ...imageMcqBlock, optionsMode: 'text', optionMedia: [], options: ['Oxygen', 'Hydrogen', 'Carbon', 'Iron'] }
  const row = (block) => render(<PaperBlock block={block} />).container.querySelector('.sv-paper-options')

  it('prints short choices one per line, as Print and Word do', () => {
    expect(row(words).className).toContain('stacked')
  })

  it('puts True and False side by side only when Page setup says so', () => {
    const tf = { ...words, type: 'tf', options: ['True', 'False'], correctAnswer: 0 }
    expect(row(tf).className).toContain('stacked')
    cleanup()
    const wide = row({ ...tf, mcqLayout: 'horizontal' })
    expect(wide.className).not.toContain('stacked')
    expect(wide.style.gridTemplateColumns).toBe('repeat(2, minmax(0, 1fr))')
  })
})

// "Describe the process of fertilisation … [3]" had one short dotted gap to
// answer on, and the gap fell to the next row by itself when the question
// filled its own. The room each part leaves is decided once (partAnswerSpace),
// so the preview and the PDF are checked against each other here.
describe('PaperBlocks — room to answer a lettered part', () => {
  afterEach(cleanup)
  const question = {
    localId: 'q1', type: 'short_answer', text: 'Chanda dissected a hibiscus flower.', marks: 7,
    subParts: [
      { text: 'Name ONE type of gamete.', marks: 1 },
      { text: 'Describe the process of fertilisation.', marks: 3 },
      { text: 'Pollen lands on the ____.', marks: 1 },
      { text: '3.47 + 2.86', marks: 2 },
    ],
  }
  const block = (mode = 'paper') => buildAssessmentDocument({ title: 'Test' }, [question], { mode }).blocks
    .find((b) => b.kind === 'question')

  it('gives a question one full line for each mark, and keeps a gap inside its sentence', () => {
    const { container } = render(<PaperBlock block={block()} />)
    const rows = [...container.querySelectorAll('.sv-paper-subpart')].map((row) => [
      row.querySelectorAll('.sv-paper-answer-line').length, row.querySelectorAll('.sv-paper-gap').length,
    ])
    expect(rows).toEqual([[1, 0], [3, 0], [0, 1], [0, 1]])
    const gap = container.querySelector('.sv-paper-gap').parentElement
    expect(gap.style.whiteSpace).toBe('nowrap')
    expect(gap.textContent).toBe('the . [1]')

    const doc = new DOMParser().parseFromString(buildPrintableHtml({ title: 'Test' }, [question]), 'text/html')
    const printed = [...doc.querySelectorAll('.subpart-row')].map((row) => [
      row.querySelectorAll('.answer-line').length, row.querySelectorAll('.subpart-gap').length,
    ])
    expect(printed).toEqual(rows)
  })

  it('leaves no lines on the marking key', () => {
    const { container } = render(<PaperBlock block={block('scheme')} />)
    expect(container.querySelectorAll('.sv-paper-answer-line')).toHaveLength(0)
  })
})
