/** Which boxes of a note Puff stands beside, and which stay Zed's. */
import { describe, it, expect, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

vi.mock('../../../shared/characters/PuffFriend', () => ({
  default: ({ act, children }) => <i data-testid="puff" data-act={act}>{children}</i>,
}))
import ReaderBlock from './ReaderBlock'

const show = (block) => render(<MemoryRouter><ReaderBlock block={{ id: 'b', ...block }} /></MemoryRouter>).container
const acts = () => screen.queryAllByTestId('puff').map((p) => p.dataset.act)

describe('Puff in the notes', () => {
  it.each([
    [{ type: 'note', lines: ['Never add the bottom numbers.'] }, 'remember', 'Remember:'],
    [{ type: 'think', lines: ['Which fruits grow near you?'] }, 'ponder', 'Think first:'],
    [{ type: 'keyidea', text: 'A river flows.' }, 'key', 'KEY IDEA'],
    [{ type: 'guesssteps', title: '2 3/4 = ?/4', steps: [{ ask: 'How many?', options: [{ text: '8', correct: true }], show: '8' }] }, 'example', 'WORKED EXAMPLE'],
  ])('stands beside $type, and the words stay', (block, act, words) => {
    const box = show(block)
    expect(acts()).toEqual([act])
    expect(box).toHaveTextContent(words)
    expect(box.querySelector('img')).toBeNull()
  })

  it.each([
    [{ type: 'tip', lines: ['Draw it.'] }, '.lhx-tip-zed'],
    [{ type: 'exam', q: 'Say why.', a: 'Always.' }, '.lhx-tip-zed'],
  ])('leaves $type to Zed', (block, zed) => {
    const box = show(block)
    expect(acts()).toEqual([])
    expect(box.querySelector(zed)).toBeInTheDocument()
  })

  it('points at the question again after a wrong answer in "Your turn", until it is right', () => {
    show({ type: 'practice', q: 'Capital of Zambia?', options: [{ text: 'Ndola' }, { text: 'Lusaka', correct: true }] })
    expect(acts()).toEqual([])
    fireEvent.click(screen.getByRole('button', { name: /Ndola/ }))
    expect(acts()).toEqual(['check'])
    expect(screen.getByRole('status')).toHaveTextContent('Not quite — try another answer.')
    fireEvent.click(screen.getByRole('button', { name: /Lusaka/ }))
    expect(acts()).toEqual([])
  })
})
