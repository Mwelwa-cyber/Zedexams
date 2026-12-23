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

describe('picture block', () => {
  it('shows its picture once one has been made', () => {
    const img = show({ id: 'p', type: 'picture', caption: 'A leaf', lines: ['Draw a leaf'], url: 'https://x/leaf.png' })
    expect(img.getAttribute('src')).toBe('https://x/leaf.png')
    expect(img.getAttribute('alt')).toBe('A leaf')
  })
  it('keeps its words under the picture', () => {
    const { container } = render(<MemoryRouter><ReaderBlock block={{ id: 'p', type: 'picture', caption: 'Sample notice', lines: ['Clean-up day'], url: 'https://x/n.png' }} /></MemoryRouter>)
    expect(container.textContent).toContain('Sample notice')
    expect(container.textContent).toContain('Clean-up day')
  })
  it('stays a text card while it has none', () => {
    expect(show({ id: 'p', type: 'picture', caption: 'A leaf', lines: ['Draw a leaf'] })).toBeNull()
  })
})
