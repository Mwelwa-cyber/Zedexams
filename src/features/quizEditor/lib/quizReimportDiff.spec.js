import { describe, expect, it } from 'vitest'
import { isQuestionChanged } from './quizReimportDiff.js'

// Needs a DOM: the HTML side of an equation is only read as symbols there.
describe('re-import diff: equations', () => {
  const question = (text) => ({ text, options: ['1', '2'], marks: 1, type: 'mcq' })
  const saved = (latex) => question({
    type: 'doc',
    content: [{ type: 'paragraph', content: [
      { type: 'text', text: 'Find ' }, { type: 'mathInline', attrs: { latex } }, { type: 'text', text: 'now.' },
    ] }],
  })
  const imported = (latex) => question(`<p>Find <span class="mnode" data-latex="${latex}"></span>now.</p>`)

  it('the same equation is not a change, saved or freshly imported', () => {
    const latex = '\\sqrt{16} \\times \\frac{x+1}{2}'
    expect(isQuestionChanged(saved(latex), imported(latex))).toBe(false)
    expect(isQuestionChanged(question(JSON.stringify(saved(latex).text)), imported(latex))).toBe(false)
  })

  it('a corrected equation is', () => {
    expect(isQuestionChanged(saved('\\sqrt{16}'), imported('\\sqrt{25}'))).toBe(true)
  })
})
