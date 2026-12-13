import { render } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, it, expect } from 'vitest'
import ReaderBlock from './ReaderBlock'
import { coerceStudyBlocks } from '../lib/studySchema'

const show = (block) => render(<MemoryRouter><ReaderBlock block={block} /></MemoryRouter>).container.querySelector('img')

describe('image block size', () => {
  it("size 'small' keeps the picture modest", () => {
    expect(show({ id: 'a', type: 'image', url: '/notes/x.jpg', caption: 'x', size: 'small' }).className).toBe('lhx-note-img lhx-note-img--small')
  })
  it('without size the picture is full width, as before', () => {
    expect(show({ id: 'a', type: 'image', url: '/notes/x.jpg', caption: 'x' }).className).toBe('lhx-note-img')
  })
  it('the reader keeps size when it reads the blocks', () => {
    expect(coerceStudyBlocks([{ type: 'image', url: '/notes/x.jpg', size: 'small' }])[0].size).toBe('small')
  })
})
