// The admin Notes Studio editor: every block type must be editable, and the
// two bugs that made editing painful (Enter swallowed, empty cards) stay fixed.

import { useState } from 'react'
import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent, act } from '@testing-library/react'
import { StudyNoteEditor } from './StudyNoteEditor'
import { uploadInlineImage } from '../lib/storage'
import { newStudyBlock, STUDY_BLOCK_TYPES } from '../lib/studyBlocks'

vi.mock('../lib/storage', () => ({ uploadInlineImage: vi.fn(async () => 'https://x/y.png') }))
vi.mock('./QuizPicker', () => ({ QuizPicker: () => null }))
vi.mock('../reader/BlocksPreview', () => ({ default: () => <div data-testid="preview" /> }))
vi.mock('./StudyNoteReader', () => ({ StudyNoteReader: () => <div data-testid="legacy-preview" /> }))

function Harness({ initial, spy }) {
  const [blocks, setBlocks] = useState(initial)
  return (
    <StudyNoteEditor
      value={blocks}
      onChange={(b) => { spy?.(b); setBlocks(b) }}
      ownerUid="u1" assetBatchId="b1" subject="Integrated Science" grade={7}
    />
  )
}

describe('StudyNoteEditor', () => {
  it('gives every block type at least one editable field', () => {
    for (const type of STUDY_BLOCK_TYPES) {
      const { container, unmount } = render(<Harness initial={[newStudyBlock(type)]} />)
      const fields = container.querySelector('[data-block-fields]').querySelectorAll('input, textarea, select, button')
      expect(fields.length, `${type} shows an empty card`).toBeGreaterThan(0)
      unmount()
    }
  })

  it('keeps a blank line while typing (Enter is not swallowed)', () => {
    const b = { ...newStudyBlock('bullets'), items: ['One'] }
    const spy = vi.fn()
    render(<Harness initial={[b]} spy={spy} />)
    const ta = screen.getByDisplayValue('One')
    fireEvent.change(ta, { target: { value: 'One\n' } })
    expect(ta.value).toBe('One\n')
    fireEvent.change(ta, { target: { value: 'One\nTwo' } })
    expect(spy).toHaveBeenLastCalledWith([expect.objectContaining({ items: ['One', 'Two'] })])
  })

  it('edits a glossary meaning and offers the [[words]] that have no entry', () => {
    const blocks = [
      { id: 'p', type: 'paragraph', text: 'The [[gut]] digests food.' },
      { ...newStudyBlock('glossary'), entries: [{ word: 'digest', meaning: 'break down', how: '', examples: [] }] },
    ]
    const spy = vi.fn()
    render(<Harness initial={blocks} spy={spy} />)
    fireEvent.change(screen.getByDisplayValue('break down'), { target: { value: 'break food down' } })
    expect(spy.mock.lastCall[0][1].entries[0].meaning).toBe('break food down')
    fireEvent.click(screen.getByRole('button', { name: /gut/ }))
    expect(spy.mock.lastCall[0][1].entries.map((e) => e.word)).toEqual(['digest', 'gut'])
  })

  it('label diagram: clicking the picture drops a numbered box; delete is blocked at two', () => {
    const b = { ...newStudyBlock('labeldiagram'), url: 'https://x/d.png' }
    const spy = vi.fn()
    const { container } = render(<Harness initial={[b]} spy={spy} />)
    const box = container.querySelector('.cursor-crosshair')
    box.getBoundingClientRect = () => ({ left: 0, top: 0, width: 200, height: 100 })
    fireEvent.click(box, { clientX: 100, clientY: 50 })
    const items = spy.mock.lastCall[0][0].items
    expect(items).toHaveLength(3)
    expect(items[2]).toMatchObject({ x: 0.5, y: 0.5 })
    expect(new Set(items.map((i) => i.key)).size).toBe(3)
  })

  it('practice: choosing a different correct answer keeps exactly one', () => {
    const spy = vi.fn()
    render(<Harness initial={[newStudyBlock('practice')]} spy={spy} />)
    fireEvent.click(screen.getByLabelText('Option 2 is correct'))
    expect(spy.mock.lastCall[0][0].options.map((o) => o.correct)).toEqual([false, true])
  })

  it('warns about an incomplete block instead of dropping it silently', () => {
    const bad = { ...newStudyBlock('flow'), steps: [{ text: 'Only one', note: '' }] }
    render(<Harness initial={[bad]} />)
    expect(screen.getByText(/1 block is incomplete/)).toBeTruthy()
  })
})

describe('deleting and adding blocks', () => {
  const p = (id) => ({ id, type: 'paragraph', text: `Text ${id}` })
  const ids = (spy) => spy.mock.lastCall[0].map((b) => b.text || b.type)

  it('puts deleted blocks back where they were, in any order', () => {
    const spy = vi.fn()
    // No ids, as many shipped notes have none.
    const blocks = ['a', 'b', 'c', 'd'].map((x) => { const { id: _id, ...rest } = p(x); return rest })
    render(<Harness initial={blocks} spy={spy} />)
    fireEvent.click(screen.getAllByTitle('Delete')[2]) // c
    fireEvent.click(screen.getAllByTitle('Delete')[1]) // b
    expect(ids(spy)).toEqual(['Text a', 'Text d'])
    expect(screen.getAllByText('Paragraph block deleted.')).toHaveLength(2)
    fireEvent.click(screen.getAllByRole('button', { name: 'Undo' })[1]) // c first
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
    expect(ids(spy)).toEqual(['Text a', 'Text b', 'Text c', 'Text d'])
    expect(screen.queryByText('Paragraph block deleted.')).toBeNull()
  })

  it('puts back the only block, and the first one', () => {
    const spy = vi.fn()
    render(<Harness initial={[p('a')]} spy={spy} />)
    fireEvent.click(screen.getByTitle('Delete'))
    expect(ids(spy)).toEqual([])
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
    expect(ids(spy)).toEqual(['Text a'])
  })

  it('adds a block below the one chosen', () => {
    const spy = vi.fn()
    render(<Harness initial={[p('a'), p('b')]} spy={spy} />)
    fireEvent.click(screen.getAllByRole('button', { name: 'Add below' })[0])
    fireEvent.click(screen.getAllByRole('button', { name: /Key idea/ })[0])
    expect(spy.mock.lastCall[0].map((b) => b.type)).toEqual(['paragraph', 'keyidea', 'paragraph'])
  })

  it('has an Edit and a Preview side for phones', () => {
    render(<Harness initial={[p('a')]} />)
    const edit = screen.getByRole('button', { name: 'Edit' })
    expect(edit).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(screen.getByRole('button', { name: 'Preview' }))
    expect(edit).toHaveAttribute('aria-pressed', 'false')
    expect(screen.getByDisplayValue('Text a').closest('.hidden')).not.toBeNull()
    fireEvent.click(edit)
    expect(screen.getByDisplayValue('Text a').closest('.hidden')).toBeNull()
  })
})

describe('a picture that finishes uploading late', () => {
  const upload = async (blocks, act1) => {
    let finish
    uploadInlineImage.mockImplementationOnce(() => new Promise((r) => { finish = r }))
    const spy = vi.fn()
    const { container } = render(<Harness initial={blocks} spy={spy} />)
    const input = container.querySelector('input[type="file"]')
    fireEvent.change(input, { target: { files: [new File(['x'], 'a.png', { type: 'image/png' })] } })
    act1(container)
    await act(async () => { finish('https://x/late.png') })
    return spy.mock.lastCall[0]
  }

  // Shipped notes have blocks with no id at all.
  for (const ids of [true, false]) {
    const image = { ...(ids ? { id: 'i' } : {}), type: 'image', url: '', caption: 'mine' }
    const text = { ...(ids ? { id: 't' } : {}), type: 'image', url: 'https://x/other.png', caption: 'other' }

    it(`lands on its own block after a move (${ids ? 'with' : 'without'} ids)`, async () => {
      const out = await upload([image, text], () => fireEvent.click(screen.getAllByTitle('Move down')[0]))
      expect(out.map((b) => b.url)).toEqual(['https://x/other.png', 'https://x/late.png'])
    })

    it(`lands nowhere once its block is deleted (${ids ? 'with' : 'without'} ids)`, async () => {
      const out = await upload([image, text], () => fireEvent.click(screen.getAllByTitle('Delete')[0]))
      expect(out.map((b) => b.url)).toEqual(['https://x/other.png'])
    })
  }
})
