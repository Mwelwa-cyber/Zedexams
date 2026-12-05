import { describe, it, expect } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { NoteToc } from './NoteToc'

const TOC = [
  { id: 'a', key: 'a', label: 'Introduction' },
  { id: 'b', key: 'b', label: 'Key ideas' },
]

describe('NoteToc drawer', () => {
  it('closes on Escape and gives focus back to the Contents pill', () => {
    render(<NoteToc toc={TOC} activeKey="a" />)
    const pill = screen.getByRole('button', { name: 'Open contents' })
    fireEvent.click(pill)
    expect(screen.getByRole('dialog', { name: 'Contents' })).toBeInTheDocument()
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Close contents' }))
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(document.activeElement).toBe(pill)
  })
})
