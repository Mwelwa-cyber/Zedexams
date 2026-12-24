/**
 * The admin content workflow: author → validate → approve → serve.
 *
 * The one property every test here circles is that a machine check is a FLOOR
 * a human approval sits on, not a step the approval replaces. A record that
 * fails validation cannot be saved, cannot be approved, and is not served even
 * if it somehow carries `approved: true`.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { ToastProvider } from '../../../shared/components/Toast'

vi.mock('../../../shared/components/SeoHelmet', () => ({ default: () => null }))
vi.mock('../lib/spellingSpeech', () => ({
  speakWord: vi.fn(), speakChunk: vi.fn(), stopSpeech: vi.fn(), speechAvailable: () => false,
  // The admin preview renders the real coach, which warms its chunks on open.
  warmWord: vi.fn(async () => true), warmWords: vi.fn(async () => {}), preloadWords: vi.fn(async () => ({ total: 0, ready: 0, unvoiced: 0 })), CHUNK_RATE: 0.7,
}))

const saved = []
const approvals = []
vi.mock('../services/spellingContentService', () => ({
  generateAudioForWords: vi.fn(async () => null),
  listWordsForAdmin: vi.fn(async () => rows),
  saveWord: vi.fn(async (record) => { saved.push(record); return 'id-1' }),
  setApproval: vi.fn(async (id, opts) => { approvals.push({ id, ...opts }) }),
  setWordActive: vi.fn(async () => {}),
  deleteWord: vi.fn(async () => {}),
  importWords: vi.fn(async () => ({ imported: 2, skipped: 1, rejected: [{ word: 'colour', problems: ['bad'] }], total: 4 })),
}))

import SpellingAdmin from './SpellingAdmin'
import { saveWord, setApproval } from '../services/spellingContentService'

/** The bundled bank's real band ids, so band validation is genuine. */
const GOOD = {
  id: 'g7_neighbour', word: 'neighbour', grade: 7, band: 'silent', difficulty: 'medium',
  contextSentence: 'Our ___ helped us carry the water.', audio: '',
  chunks: ['neigh', 'bour'], trap: 1, strategy: 'trap', hook: '', hookNote: '',
  why: 'The -eigh- is the bit people miss.', relatedWords: [],
  status: 'pending', approved: false, active: true, source: '',
}
const BROKEN = {
  ...GOOD,
  id: 'g7_broken', word: 'separate', band: 'silent',
  contextSentence: 'Please ___ the beans.',
  // The chunks rebuild "seperate" — a cut that teaches a misspelling.
  chunks: ['sep', 'e', 'rate'], trap: 1,
}

let rows = []
beforeEach(() => { rows = [GOOD, BROKEN]; saved.length = 0; approvals.length = 0; vi.clearAllMocks() })

const renderAdmin = (at = '/admin/spelling') => render(
  <MemoryRouter initialEntries={[at]}><ToastProvider><SpellingAdmin /></ToastProvider></MemoryRouter>,
)
const rowOf = (word) => [...document.querySelectorAll('.lhx-sp-admin-row')].find((el) => el.textContent.includes(word))
const press = (scope, label) => fireEvent.click([...scope.querySelectorAll('button')].find((b) => b.textContent === label))

describe('Spelling admin', () => {
  it('lists every word with its review state and flags the broken one', async () => {
    renderAdmin()
    expect(await screen.findByText('neighbour')).toBeInTheDocument()
    expect(screen.getByText('separate')).toBeInTheDocument()
    // The problem is named on the row, not hidden behind an edit click.
    expect(screen.getByText(/rebuild/)).toBeInTheDocument()
    expect(screen.getByText(/1 problem/)).toBeInTheDocument()
  })

  it('refuses to approve a record that fails a machine check', async () => {
    renderAdmin()
    await screen.findByText('separate')
    const rowsEl = [...document.querySelectorAll('.lhx-sp-admin-row')]
    const broken = rowsEl.find((el) => el.textContent.includes('separate'))
    const approve = [...broken.querySelectorAll('button')].find((b) => b.textContent === 'Approve')
    // Disabled, with the reason on the control rather than only in a toast
    // after the click — a reviewer has to know before they try.
    expect(approve).toBeDisabled()
    expect(approve.getAttribute('title')).toMatch(/Fix the problems/)
    expect(setApproval).not.toHaveBeenCalled()
  })

  it('approves a clean record, and approval is the one act that sets it', async () => {
    renderAdmin()
    await screen.findByText('neighbour')
    const rowsEl = [...document.querySelectorAll('.lhx-sp-admin-row')]
    const good = rowsEl.find((el) => el.textContent.includes('neighbour'))
    const approve = [...good.querySelectorAll('button')].find((b) => b.textContent === 'Approve')
    expect(approve).toBeEnabled()
    fireEvent.click(approve)
    await waitFor(() => expect(setApproval).toHaveBeenCalled())
    expect(setApproval.mock.calls[0][1].approved).toBe(true)
  })

  it('the editor blocks a save while anything is wrong, and says what', async () => {
    renderAdmin()
    await screen.findByText('separate')
    const rowsEl = [...document.querySelectorAll('.lhx-sp-admin-row')]
    const broken = rowsEl.find((el) => el.textContent.includes('separate'))
    fireEvent.click([...broken.querySelectorAll('button')].find((b) => b.textContent === 'Edit'))

    const dialog = await screen.findByRole('dialog')
    expect(dialog).toHaveTextContent('Fix these before saving')
    // The one automatable check, shown live beside the field.
    expect(dialog).toHaveTextContent('rebuilds "seperate", not "separate"')
    const save = [...dialog.querySelectorAll('button')].find((b) => /problem/.test(b.textContent))
    expect(save).toBeDisabled()
    expect(saveWord).not.toHaveBeenCalled()
  })

  it('fixing the cut clears the block and the save goes through', async () => {
    renderAdmin()
    await screen.findByText('separate')
    const rowsEl = [...document.querySelectorAll('.lhx-sp-admin-row')]
    const broken = rowsEl.find((el) => el.textContent.includes('separate'))
    fireEvent.click([...broken.querySelectorAll('button')].find((b) => b.textContent === 'Edit'))

    const dialog = await screen.findByRole('dialog')
    const chunks = dialog.querySelector('input[placeholder="sep | a | rate"]')
    fireEvent.change(chunks, { target: { value: 'sep | a | rate' } })

    expect(dialog).toHaveTextContent('✓ rebuilds "separate"')
    const save = screen.getByRole('button', { name: 'Save' })
    expect(save).toBeEnabled()
    fireEvent.click(save)
    await waitFor(() => expect(saveWord).toHaveBeenCalled())
    expect(saveWord.mock.calls[0][0].chunks).toEqual(['sep', 'a', 'rate'])
  })

  it('a sentence printing its own answer is refused', async () => {
    renderAdmin()
    await screen.findByText('neighbour')
    const rowsEl = [...document.querySelectorAll('.lhx-sp-admin-row')]
    const good = rowsEl.find((el) => el.textContent.includes('neighbour'))
    fireEvent.click([...good.querySelectorAll('button')].find((b) => b.textContent === 'Edit'))

    const dialog = await screen.findByRole('dialog')
    const sentence = dialog.querySelector('textarea')
    fireEvent.change(sentence, { target: { value: 'Our neighbour helped ___ us.' } })
    expect(dialog).toHaveTextContent(/prints "neighbour"/)
  })

  it('an American spelling is refused', async () => {
    renderAdmin()
    await screen.findByText('neighbour')
    const rowsEl = [...document.querySelectorAll('.lhx-sp-admin-row')]
    const good = rowsEl.find((el) => el.textContent.includes('neighbour'))
    fireEvent.click([...good.querySelectorAll('button')].find((b) => b.textContent === 'Edit'))

    const dialog = await screen.findByRole('dialog')
    const sentence = dialog.querySelector('textarea')
    fireEvent.change(sentence, { target: { value: 'The ___ liked the color grey.' } })
    expect(dialog).toHaveTextContent(/American form/)
    expect(dialog).toHaveTextContent(/colour/)
  })

  it('the preview shows the real coach a learner would get', async () => {
    renderAdmin()
    await screen.findByText('neighbour')
    const rowsEl = [...document.querySelectorAll('.lhx-sp-admin-row')]
    const good = rowsEl.find((el) => el.textContent.includes('neighbour'))
    fireEvent.click([...good.querySelectorAll('button')].find((b) => b.textContent === 'Preview'))

    const dialog = await screen.findByRole('dialog')
    // The real component, not a mock-up of it — previewing an approximation is
    // not previewing.
    expect(dialog).toHaveTextContent("Let's fix this one")
    expect(dialog.querySelector('.lhx-sp-chunk')).toBeTruthy()
    // And the sentence both ways round, so the reviewer can judge both.
    expect(dialog).toHaveTextContent('Our neighbour helped us carry the water.')
  })

  it('a bulk import names the rows it refused rather than dropping them quietly', async () => {
    renderAdmin()
    await screen.findByText('neighbour')
    fireEvent.click(screen.getByRole('button', { name: /Add the built-in words/ }))
    expect(await screen.findByText(/2 added/)).toBeInTheDocument()
    expect(screen.getByText(/1 refused/)).toBeInTheDocument()
    expect(screen.getByText(/colour: bad/)).toBeInTheDocument()
  })

  it('a failed read says so in plain words, offers Try again, and is never an empty bank', async () => {
    const { listWordsForAdmin } = await import('../services/spellingContentService')
    listWordsForAdmin.mockRejectedValueOnce(new Error('spelling words (admin) timed out after 20000ms'))
    renderAdmin()
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('The words did not load')
    expect(alert).not.toHaveTextContent('timed out')
    // The critical part: it must NOT say "no words here", which would put a
    // whole-bank import one click away from a bank that already has 879.
    expect(screen.queryByText(/words here/)).toBeNull()
    expect(screen.getByRole('button', { name: /Add the built-in words/ })).toBeDisabled()
    fireEvent.click(screen.getByRole('button', { name: /Try again/ }))
    expect(await screen.findByText('neighbour')).toBeInTheDocument()
  })

  it('the editor offers no status, so saving can never approve a word', async () => {
    renderAdmin()
    await screen.findByText('neighbour')
    press(rowOf('neighbour'), 'Edit')
    const dialog = await screen.findByRole('dialog')
    expect(dialog).not.toHaveTextContent('Status')
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(saveWord.mock.calls[0][0]).toMatchObject({ id: 'g7_neighbour', status: 'pending', approved: false })
  })

  it('a word marked approved that nobody approved is listed as waiting, with Approve on it', async () => {
    rows = [{ ...GOOD, status: 'approved', approved: false }]
    renderAdmin()
    await screen.findByText('neighbour')
    expect(rowOf('neighbour')).toHaveTextContent('Needs review')
    expect(rowOf('neighbour')).not.toHaveTextContent('Learners get it')
    press(rowOf('neighbour'), 'Approve')
    await waitFor(() => expect(setApproval).toHaveBeenCalledWith('g7_neighbour', expect.objectContaining({ approved: true })))
  })

  it('opens on the words that are waiting, and shows a count on every list', async () => {
    rows = [GOOD, { ...GOOD, id: 'a', word: 'separate', chunks: [], trap: null, status: 'approved', approved: true }, { ...GOOD, id: 'r', word: 'honour', chunks: [], trap: null, status: 'rejected' }]
    renderAdmin()
    await screen.findByText('neighbour')
    expect(screen.getByRole('tab', { name: /^Needs review\s+1$/ })).toHaveAttribute('aria-selected', 'true')
    expect(screen.queryByText('separate')).toBeNull()
    expect(screen.getByRole('tab', { name: /^Rejected\s+1$/ })).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: /^Drafts\s+0$/ })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('tab', { name: /^Approved\s+1$/ }))
    expect(screen.getByText('separate')).toBeInTheDocument()
  })

  it('takes a word off the waiting list once it is rejected', async () => {
    rows = [GOOD, { ...GOOD, id: 'b', word: 'separate', chunks: [], trap: null, contextSentence: 'Please ___ them.' }]
    setApproval.mockImplementationOnce(async (id) => { rows = rows.map((r) => (r.id === id ? { ...r, status: 'rejected' } : r)) })
    renderAdmin()
    await screen.findByText('neighbour')
    press(rowOf('neighbour'), 'Reject')
    await waitFor(() => expect(rowOf('neighbour')).toBeUndefined())
    expect(setApproval.mock.calls[0][1].approved).toBe(false)
    expect(rowOf('separate')).toBeTruthy()
  })

  it('keeps the editor open with everything typed when a save fails', async () => {
    saveWord.mockRejectedValueOnce(new Error('Failed to get document because the client is offline.'))
    renderAdmin()
    await screen.findByText('neighbour')
    press(rowOf('neighbour'), 'Edit')
    const dialog = await screen.findByRole('dialog')
    fireEvent.change(dialog.querySelector('textarea'), { target: { value: 'My ___ sells maize.' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(dialog).toHaveTextContent('Not saved.'))
    expect(dialog).not.toHaveTextContent('client is offline')
    expect(dialog.querySelector('textarea')).toHaveValue('My ___ sells maize.')
  })

  it('asks before closing the editor only when something was changed', async () => {
    renderAdmin()
    await screen.findByText('neighbour')
    press(rowOf('neighbour'), 'Edit')
    await screen.findByRole('dialog')
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByRole('dialog')).toBeNull()

    press(rowOf('neighbour'), 'Edit')
    const dialog = await screen.findByRole('dialog')
    fireEvent.change(dialog.querySelector('textarea'), { target: { value: 'My ___ sells maize.' } })
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(await screen.findByRole('alertdialog')).toHaveTextContent('Leave without saving?')
    fireEvent.click(screen.getByRole('button', { name: 'Keep editing' }))
    expect(dialog.querySelector('textarea')).toHaveValue('My ___ sells maize.')
    fireEvent.keyDown(document, { key: 'Escape' })
    fireEvent.click(await screen.findByRole('button', { name: 'Leave' }))
    expect(screen.queryByRole('dialog')).toBeNull()
  })
})
