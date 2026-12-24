import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { ToastProvider } from '../../../shared/components/Toast'

const svc = vi.hoisted(() => ({}))
vi.mock('../../../shared/components/SeoHelmet', () => ({ default: () => null }))
vi.mock('../../../utils/adminCbcKbService', () => ({ expandKbLessons: vi.fn() }))
vi.mock('../lib/syllabusReplaceService', async () => ({
  formatSubject: (k) => k.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()),
  isPlausibleVersionId: (v) => /^[A-Za-z0-9][A-Za-z0-9_.-]{2,79}$/.test(v),
  timestampToDate: () => null,
  ...Object.fromEntries([
    'activateVersion', 'deleteArchivedRag', 'deleteOldVersion', 'getActiveVersionMeta', 'getSyllabusSummary',
    'invalidateKbCache', 'listSyllabi', 'rollbackVersion', 'subscribeDraftSummary', 'subscribeUploadStatus', 'uploadSyllabusFile',
  ].map((name) => [name, (...args) => svc[name](...args)])),
}))

import CurriculumReplaceStudio from './CurriculumReplaceStudio'

const NOW = 'cbc-kb-2026-04-seed'
const NEW = 'cbc-kb-2026-12-new'
const present = { topicCount: 152, bySubject: { mathematics: 39, integrated_science: 23 } }
const draft = { ok: true, topicCount: 14, subtopicCount: 20, bySubject: { integrated_science: 14 }, topics: [{ id: 't', grade: 'G7', subject: 'integrated_science', topic: 'Matter' }] }
const rows = [
  { id: 'a', filename: 'Maths Grade 7.xlsx', status: 'error', error: 'No Syllabus sheet was found.', topicCount: 0 },
  { id: 'b', filename: 'Science.xlsx', status: 'parsed', topicCount: 14 },
]

let where = ''
function Where() { where = useLocation().search; return null }
const open = async (path = `/r?version=${NEW}`) => {
  await act(async () => {
    render(<MemoryRouter initialEntries={[path]}><ToastProvider><CurriculumReplaceStudio /><Where /></ToastProvider></MemoryRouter>)
  })
}

beforeEach(() => {
  svc.getActiveVersionMeta = vi.fn(async () => ({ version: NOW, previousVersion: null, usePrivateCurriculum: true }))
  svc.getSyllabusSummary = vi.fn(async () => present)
  svc.listSyllabi = vi.fn(async () => ({
    stored: [{ version: NOW, topicCount: 152 }], books: 3,
    waiting: [{ version: NEW, topicCount: 14, bySubject: { integrated_science: 14 }, files: [{ status: 'error' }, { status: 'parsed' }] }],
  }))
  svc.subscribeUploadStatus = vi.fn((_v, cb) => { cb({ ok: true, rows }); return () => {} })
  svc.subscribeDraftSummary = vi.fn((_v, cb) => { cb(draft); return () => {} })
  svc.activateVersion = vi.fn(async () => ({ ok: true, version: NEW, previousVersion: NOW }))
})

describe('CurriculumReplaceStudio', () => {
  it('shows a file that failed on an earlier visit, and calls the syllabus not complete', async () => {
    await open()
    const files = screen.getByRole('list', { name: 'Files' })
    expect(within(files).getByText('Maths Grade 7.xlsx')).toBeInTheDocument()
    expect(within(files).getByText(/Did not work. No Syllabus sheet/)).toBeInTheDocument()
    expect(screen.getByText('Not complete')).toBeInTheDocument()
    expect(screen.queryByText(/ready to activate/i)).toBeNull()
  })

  it('says what will be lost and needs the typed word when the new one is smaller', async () => {
    await open()
    fireEvent.click(screen.getByRole('button', { name: 'Start using this syllabus' }))
    const ask = await screen.findByRole('alertdialog')
    expect(ask).toHaveTextContent('Now: 152 topics, 2 subjects')
    expect(ask).toHaveTextContent('New: 14 topics, 1 subject')
    expect(ask).toHaveTextContent('The new syllabus has no topics for: Mathematics. Teachers’ tools keep the topics built into the app for these.')
    expect(ask).toHaveTextContent('138 topics fewer')
    expect(ask).toHaveTextContent('Not read: Maths Grade 7.xlsx')
    const go = within(ask).getByRole('button', { name: 'Start using it' })
    expect(go).toBeDisabled()
    fireEvent.change(within(ask).getByRole('textbox'), { target: { value: 'replace' } })
    expect(go).toBeEnabled()
    await act(async () => { fireEvent.click(go) })
    expect(svc.activateVersion).toHaveBeenCalledWith({ version: NEW, expectedPreviousVersion: NOW })
  })

  it('a present syllabus that could not be counted also needs the word', async () => {
    svc.getSyllabusSummary = vi.fn(async () => { throw new Error('offline') })
    svc.subscribeUploadStatus = vi.fn((_v, cb) => { cb({ ok: true, rows: [rows[1]] }); return () => {} })
    await open()
    fireEvent.click(screen.getByRole('button', { name: 'Start using this syllabus' }))
    const ask = await screen.findByRole('alertdialog')
    expect(ask).toHaveTextContent('we could not count April 2026')
    expect(within(ask).getByRole('button', { name: 'Start using it' })).toBeDisabled()
  })

  it('a complete one is asked about without a word', async () => {
    svc.subscribeUploadStatus = vi.fn((_v, cb) => { cb({ ok: true, rows: [rows[1]] }); return () => {} })
    svc.subscribeDraftSummary = vi.fn((_v, cb) => { cb({ ...draft, ...present }); return () => {} })
    await open()
    expect(screen.queryByText('Not complete')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Start using this syllabus' }))
    const ask = await screen.findByRole('alertdialog')
    expect(within(ask).queryByRole('textbox')).toBeNull()
    expect(within(ask).getByRole('button', { name: 'Start using it' })).toBeEnabled()
  })

  it('lists an unfinished upload and opens it from the address', async () => {
    await open('/r')
    const box = screen.getByRole('region', { name: 'Not finished' })
    expect(box).toHaveTextContent('December 2026 new')
    expect(box).toHaveTextContent('14 topics, 1 subject, 1 file did not work')
    fireEvent.click(within(box).getByRole('button', { name: 'Continue' }))
    expect(where).toBe(`?version=${NEW}`)
    expect(await screen.findByRole('list', { name: 'Files' })).toBeInTheDocument()
  })

  it('an unfinished upload can be deleted, with the typed word', async () => {
    svc.deleteOldVersion = vi.fn(async () => ({ ok: true }))
    await open('/r')
    fireEvent.click(screen.getByRole('button', { name: 'Delete December 2026 new' }))
    const ask = await screen.findByRole('alertdialog')
    expect(ask).toHaveTextContent('Teachers never used it')
    const go = within(ask).getByRole('button', { name: 'Delete for ever' })
    expect(go).toBeDisabled()
    fireEvent.change(within(ask).getByRole('textbox'), { target: { value: 'delete' } })
    await act(async () => { fireEvent.click(go) })
    expect(svc.deleteOldVersion).toHaveBeenCalledWith({ version: NEW, confirmVersion: NEW })
  })

  it('starts from a typed name, and refuses the name of one already kept', async () => {
    await open('/r')
    const name = screen.getByLabelText('Name')
    fireEvent.change(name, { target: { value: NOW } })
    fireEvent.click(screen.getByRole('button', { name: /Next/ }))
    expect(await screen.findByText(/already kept/)).toBeInTheDocument()
    fireEvent.change(name, { target: { value: 'New syllabus 2027' } })
    fireEvent.click(screen.getByRole('button', { name: /Next/ }))
    expect(where).toBe('?version=new-syllabus-2027')
  })

  it('going back says what happens to the Teaching books', async () => {
    const meta = { version: NEW, previousVersion: NOW, usePrivateCurriculum: false }
    for (const [previousUsePrivateCurriculum, said] of [[true, true], [false, false]]) {
      svc.getActiveVersionMeta = vi.fn(async () => ({ ...meta, previousUsePrivateCurriculum }))
      await open('/r')
      fireEvent.click(screen.getByRole('button', { name: /^Go back to/ }))
      const ask = await screen.findByRole('alertdialog')
      if (said) expect(ask).toHaveTextContent('The AI tools read the Teaching books again.')
      else expect(ask).not.toHaveTextContent('Teaching books')
      cleanup()
    }
  })

  it('once it is in use the steps are gone', async () => {
    svc.getActiveVersionMeta = vi.fn(async () => ({ version: NEW, previousVersion: NOW, usePrivateCurriculum: false }))
    await open()
    expect(screen.getByText('This syllabus is live')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Start using this syllabus' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Go back to April 2026' })).toBeInTheDocument()
  })

  it('an answer that got lost is checked against what is in use', async () => {
    svc.activateVersion = vi.fn(async () => ({ ok: false, code: 'functions/deadline-exceeded', error: 'deadline-exceeded' }))
    await open()
    svc.getActiveVersionMeta = vi.fn(async () => ({ version: NEW, previousVersion: NOW, usePrivateCurriculum: false }))
    fireEvent.click(screen.getByRole('button', { name: 'Start using this syllabus' }))
    const ask = await screen.findByRole('alertdialog')
    fireEvent.change(within(ask).getByRole('textbox'), { target: { value: 'REPLACE' } })
    await act(async () => { fireEvent.click(within(ask).getByRole('button', { name: 'Start using it' })) })
    expect(await screen.findByText(/Teachers now use December 2026 new/)).toBeInTheDocument()
  })

  it('when the syllabus in use cannot be read, nothing can be changed', async () => {
    svc.getActiveVersionMeta = vi.fn(async () => ({ version: NOW, error: 'offline' }))
    await open()
    expect(screen.getByText('We could not see which syllabus is in use')).toBeInTheDocument()
    await waitFor(() => expect(screen.getByRole('button', { name: 'Start using this syllabus' })).toBeDisabled())
  })
})
