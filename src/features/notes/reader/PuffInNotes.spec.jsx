/** Every place in a note where Puff stands. */
import { describe, it, expect, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

vi.mock('../../../shared/characters/PuffFriend', () => ({
  default: ({ act, children }) => <i data-testid="puff" data-act={act}>{children}</i>,
}))
import ReaderBlock from './ReaderBlock'
import NoteEnd from './NoteEnd'
import BlocksPreview from './BlocksPreview'
import ReaderEngine from './ReaderEngine'

const show = (block) => render(<MemoryRouter><ReaderBlock block={{ id: 'b', ...block }} /></MemoryRouter>).container
const acts = () => screen.queryAllByTestId('puff').map((p) => p.dataset.act)

describe('Puff in the notes', () => {
  it.each([
    [{ type: 'note', lines: ['Never add the bottom numbers.'] }, 'remember', 'Remember:'],
    [{ type: 'think', lines: ['Which fruits grow near you?'] }, 'ponder', 'Think first:'],
    [{ type: 'tip', lines: ['Draw it.'] }, 'key', 'Puff’s tip:'],
    [{ type: 'exam', q: 'Say why.', a: 'Always.' }, 'remember', 'Exam alert!'],
    [{ type: 'keyidea', text: 'A river flows.' }, 'key', 'KEY IDEA'],
    [{ type: 'guesssteps', title: '2 3/4 = ?/4', steps: [{ ask: 'How many?', options: [{ text: '8', correct: true }], show: '8' }] }, 'example', 'WORKED EXAMPLE'],
  ])('stands beside $type, and the words stay', (block, act, words) => {
    const box = show(block)
    expect(acts()).toEqual([act])
    expect(box).toHaveTextContent(words)
    expect(box.querySelector('img')).toBeNull()
  })

  it('speaks in a bubble only when it asks or tells the learner to do something', () => {
    const bubble = (block) => show(block).querySelector('.lhx-puff-bubble')
    expect(bubble({ type: 'think', lines: ['Which fruits grow near you?'] })).toHaveTextContent('Think first: Which fruits grow near you?')
    expect(bubble({ type: 'tip', lines: ['Draw it.'] })).toHaveTextContent('Puff’s tip: Draw it.')
    expect(bubble({ type: 'note', lines: ['Mangoes grow on farms.'] })).toBeNull()
    expect(bubble({ type: 'exam', q: 'Say why.' })).toBeNull()
  })

  it('heads a fact with "Did you know?" once', () => {
    const box = show({ type: 'note', lines: ['**Did you know?** Soya flour has **twice** as much protein.'] })
    expect(box.textContent.replace('🧠', '')).toBe('Did you know? Soya flour has twice as much protein.')
  })

  const TOGETHER = [
    { id: 'p', type: 'paragraph', text: 'Fruits are food.' },
    { id: 'n1', type: 'note', lines: ['Mangoes grow on farms.'] },
    { id: 'n2', type: 'note', lines: ['**Did you know?** Bats eat fruit.'] },
    { id: 't', type: 'think', lines: ['Name four fruits.'] },
    { id: 'p2', type: 'paragraph', text: 'Seeds are food too.' },
    { id: 'n3', type: 'note', lines: ['Beans are seeds.'] },
  ]
  it.each([
    ['the reader', () => <ReaderEngine note={{ title: 'Fruits' }} blocks={TOGETHER} initialMode="revise" />],
    ['the preview', () => <BlocksPreview blocks={TOGETHER} />],
  ])('gives boxes that stand together one Puff, with every word in order: %s', (_, page) => {
    const { container } = render(<MemoryRouter>{page()}</MemoryRouter>)
    expect(acts().filter((a) => a !== 'done')).toEqual(['ponder', 'remember'])
    expect(container.textContent.replaceAll(/🧠|💭/gu, '')).toContain('Fruits are food.Remember: Mangoes grow on farms.Did you know? Bats eat fruit.Think first: Name four fruits.Seeds are food too.Remember: Beans are seeds.')
  })

  it('puts a question and a tip that stand together in one bubble', () => {
    const { container } = render(<MemoryRouter><BlocksPreview blocks={[{ type: 'think', lines: ['Why?'] }, { type: 'tip', lines: ['Draw it.'] }]} /></MemoryRouter>)
    expect(container.querySelectorAll('.lhx-puff-bubble')).toHaveLength(1)
    expect(acts()).toEqual(['ponder'])
  })

  it('thinks it through again after a wrong answer in a section check', () => {
    const box = show({
      type: 'sectioncheck', q: 'Where does it start?', options: [{ text: 'The sea' }, { text: 'Its source', correct: true }],
      remediation: { explain: 'A river starts at its source.', retryQ: 'Where does the Zambezi start?', retryOptions: [{ text: 'Mwinilunga', correct: true }] },
    })
    expect(acts()).toEqual([])
    fireEvent.click(screen.getByRole('button', { name: /The sea/ }))
    expect(acts()).toEqual(['ponder'])
    expect(box).toHaveTextContent('Let’s look at it again')
    expect(box.querySelector('img')).toBeNull()
  })

  it('jumps for joy at the end of the note', () => {
    const { container } = render(<MemoryRouter><NoteEnd mode="learn" name="Chanda" backLabel="Back to Notes" onBack={() => {}} onRevise={() => {}} /></MemoryRouter>)
    expect(acts()).toEqual(['done'])
    expect(container).toHaveTextContent('You finished it, Chanda!')
    expect(container.querySelector('img')).toBeNull()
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
