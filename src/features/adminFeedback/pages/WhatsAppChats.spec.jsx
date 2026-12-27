import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'

let rows = []
let failing = false
vi.mock('../../../firebase/config', () => ({ default: {}, db: {} }))
vi.mock('../../../shared/components/SeoHelmet', () => ({ default: () => null }))
vi.mock('firebase/firestore', () => ({
  collection: (_db, name) => ({ name }),
  query: (c) => c,
  where: () => null,
  orderBy: () => null,
  limit: () => null,
  onSnapshot: (_ref, _options, next, fail) => {
    if (failing) { fail(new Error('refused')); return () => {} }
    next({ docs: rows.map((d) => ({ id: d.id, data: () => d })) })
    return () => {}
  },
}))

const { default: WhatsAppChats } = await import('./WhatsAppChats.jsx')

const ROW = {
  id: 'r1', chat: '260970000001', contact: '+260970000001', name: 'Test Parent', role: 'parent',
  question: 'How much is it?', answer: 'K50 for a month', kind: 'prices', status: 'sent', at: new Date('2026-12-27T10:00:00Z'),
}

beforeEach(() => {
  rows = [
    ROW,
    { ...ROW, id: 'r2', question: 'It did it again', answer: 'Sorry', kind: 'unsure', status: 'failed', at: new Date('2026-12-27T10:01:00Z') },
    { ...ROW, id: 'r3', chat: '260970000002', name: 'Test Teacher', role: 'teacher', question: 'Can I get a scheme?', at: new Date('2026-12-26T10:00:00Z') },
  ]
  failing = false
})

describe('WhatsAppChats', () => {
  it('shows one card per number, and the whole chat when it is opened', () => {
    render(<WhatsAppChats />)
    expect(screen.getAllByTestId('whatsapp-chat')).toHaveLength(2)
    expect(screen.queryByText('K50 for a month')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Read chat (2 messages)' }))
    expect(screen.getByText('How much is it?')).toBeTruthy()
    expect(screen.getByText('K50 for a month')).toBeTruthy()
    expect(screen.getByText('The helper did not understand this message.')).toBeTruthy()
    expect(screen.getByText('This answer did not go out.')).toBeTruthy()
  })

  it('finds teachers, and a word in a chat', () => {
    render(<WhatsAppChats />)
    fireEvent.click(screen.getByRole('button', { name: 'Teachers' }))
    expect(screen.getAllByTestId('whatsapp-chat')).toHaveLength(1)
    fireEvent.change(screen.getByLabelText('Search chats'), { target: { value: 'nothing like this' } })
    expect(screen.getByText('No chats match.')).toBeTruthy()
  })

  it('says so when it cannot load, and does not call it empty', () => {
    failing = true
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {})
    render(<WhatsAppChats />)
    expect(screen.getByText('Could not load the chats')).toBeTruthy()
    quiet.mockRestore()
  })

  it('has nothing to write or send with', () => {
    render(<WhatsAppChats />)
    expect(screen.queryByRole('button', { name: /send|reply|delete/i })).toBeNull()
  })
})
