/**
 * Editing a maths item twice: the click that opens the edit box must carry what
 * the item says NOW. The views are reused across edits, and each one used to
 * keep handing out the values it was first drawn with, so a second edit put the
 * old numbers back.
 */
import { describe, it, expect, afterEach } from 'vitest'
import { Editor } from '@tiptap/core'
import { buildExtensions } from './buildExtensions.js'

const CASES = [
  ['mathInline', 'tiptap-math-click', { latex: 'x' }, { latex: 'y^2' }, (d) => ({ latex: d.latex })],
  ['numberBase', 'tiptap-number-base-click', { number: '101', base: '2' }, { number: '34', base: '5' }, (d) => d.attrs],
  ['mathFraction', 'tiptap-fraction-click', { num: '1', den: '2' }, { num: '3', den: '4' }, (d) => d.attrs],
  ['verticalArithmetic', 'tiptap-vert-arith-click', { operator: '+', answer: '46' }, { operator: '-', answer: '35' }, (d) => d.attrs],
]

let editor
afterEach(() => { editor?.destroy(); document.body.innerHTML = '' })

describe('clicking a maths item after an edit', () => {
  it.each(CASES)('%s opens with the edited values', (type, event, before, after, read) => {
    const host = document.createElement('div')
    document.body.appendChild(host)
    editor = new Editor({ element: host, extensions: buildExtensions({ placeholder: '' }), content: '<p></p>' })
    editor.commands.insertContent({ type, attrs: before })

    let pos = null
    editor.state.doc.descendants((n, p) => { if (n.type.name === type) pos = p })
    expect(pos).not.toBeNull()
    const dom = editor.view.nodeDOM(pos)
    editor.view.dispatch(editor.state.tr.setNodeMarkup(pos, undefined, after))
    expect(editor.view.nodeDOM(pos)).toBe(dom) // the same view, reused

    let detail = null
    host.addEventListener(event, (e) => { detail = e.detail })
    dom.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))

    expect(read(detail)).toMatchObject(after)
  })
})
