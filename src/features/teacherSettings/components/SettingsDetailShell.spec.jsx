/**
 * Leaving a settings page: the arrow goes up, and typed changes are never lost
 * without a question. Runs the real BrowserRouter, because the browser's back
 * button and the router's own history index are what is being tested.
 */
import { describe, it, expect, vi, beforeAll, beforeEach, afterAll, afterEach } from 'vitest'
import { useState } from 'react'
import { render, screen, fireEvent, waitFor, act, within } from '@testing-library/react'
import { BrowserRouter, Link, Routes, Route } from 'react-router-dom'
import SettingsDetailShell from './SettingsDetailShell'
import { SLOW_SAVE_MS } from './UnsavedChangesDialog'
import ScrollToTop from '../../../shared/components/ScrollToTop'
import { installPopGuard, resetNavHistory } from '../../../shared/utils/navHistoryCore.js'
import { confirmShellNavigation } from '../../../shared/utils/shellNavGuardCore'
import { handleBackPress } from '../../../shared/utils/backHandlerCore'

const save = vi.fn()
let bar = {}

function Panel() {
  const [text, setText] = useState('')
  const [stored, setStored] = useState('')
  const dirty = text !== stored
  const onSave = async () => {
    const ok = await save(text)
    if (ok !== false) setStored(text)
    return ok
  }
  return (
    <SettingsDetailShell rowId="school" saveBar={{ onSave, dirty, disabled: !dirty, ...bar }}>
      <input aria-label="School name" value={text} onChange={(e) => setText(e.target.value)} />
    </SettingsDetailShell>
  )
}

let removeGuard
beforeAll(() => {
  window.scrollTo = () => {}
  // As main.jsx does: before the router mounts.
  removeGuard = installPopGuard()
})
afterAll(() => removeGuard())

beforeEach(async () => {
  bar = {}
  save.mockReset().mockResolvedValue(true)
  resetNavHistory()
  window.history.pushState(null, '', '/start')
})
afterEach(() => vi.restoreAllMocks())

async function openPanel() {
  render(
    <BrowserRouter>
      <ScrollToTop />
      <Link to="/teacher/library">Menu library</Link>
      <Routes>
        <Route path="/start" element={<Link to="/settings">Open settings</Link>} />
        <Route path="/settings" element={<Link to="/settings/school">Settings home</Link>} />
        <Route path="/settings/school" element={<Panel />} />
        <Route path="/teacher/library" element={<p>Library page</p>} />
      </Routes>
    </BrowserRouter>,
  )
  fireEvent.click(screen.getByText('Open settings'))
  fireEvent.click(await screen.findByText('Settings home'))
  await screen.findByLabelText('School name')
}
const type = (value = 'Kafue Primary') =>
  fireEvent.change(screen.getByLabelText('School name'), { target: { value } })
const question = () => screen.queryByRole('alertdialog', { name: 'Save your changes?' })
const backLink = () => screen.getByRole('link', { name: 'Settings' })
const press = async (n) => { await act(async () => { window.history.go(n); await new Promise((r) => setTimeout(r, 60)) }) }

describe('the Settings arrow', () => {
  it('goes back to Settings and leaves no extra page in history', async () => {
    await openPanel()
    const idx = window.history.state.idx
    fireEvent.click(backLink())
    expect(await screen.findByText('Settings home')).toBeInTheDocument()
    expect(window.history.state.idx).toBe(idx - 1)
    expect(question()).toBeNull()
  })
})

describe('the save bar', () => {
  it('is drawn only when there is something to save or to say', async () => {
    await openPanel()
    expect(screen.queryByRole('button', { name: 'Save Changes' })).toBeNull()
    type()
    expect(screen.getByRole('button', { name: 'Save Changes' })).toBeEnabled()
    expect(screen.getByText('Not saved yet')).toBeInTheDocument()
  })

  it('stays for "Saved" and for a reason it could not save', async () => {
    bar = { saved: true }
    await openPanel()
    expect(screen.getByRole('status')).toHaveTextContent('Saved')
    bar = { error: 'Could not save.' }
    type()
    expect(screen.getByRole('alert')).toHaveTextContent('Could not save.')
  })
})

describe('leaving with unsaved changes', () => {
  it('the arrow asks; Keep editing keeps the text; Leave goes back', async () => {
    await openPanel()
    type()
    fireEvent.click(backLink())
    expect(question()).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Keep editing' }))
    expect(question()).toBeNull()
    expect(screen.getByLabelText('School name')).toHaveValue('Kafue Primary')

    fireEvent.click(backLink())
    fireEvent.click(screen.getByRole('button', { name: 'Leave without saving' }))
    expect(await screen.findByText('Settings home')).toBeInTheDocument()
    expect(save).not.toHaveBeenCalled()
    expect(question()).toBeNull()
  })

  it('a menu link asks; Save saves and then goes there', async () => {
    await openPanel()
    type()
    fireEvent.click(screen.getByText('Menu library'))
    expect(screen.queryByText('Library page')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(await screen.findByText('Library page')).toBeInTheDocument()
    expect(save).toHaveBeenCalledWith('Kafue Primary')
  })

  it('a save that fails stays on the page with the text', async () => {
    save.mockResolvedValue(false)
    await openPanel()
    type()
    fireEvent.click(screen.getByText('Menu library'))
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(question()).toBeNull())
    expect(screen.getByLabelText('School name')).toHaveValue('Kafue Primary')
  })

  it('the browser back button asks, keeps the page, and can still leave', async () => {
    await openPanel()
    type()
    await press(-1)
    expect(question()).toBeInTheDocument()
    expect(window.location.pathname).toBe('/settings/school')
    expect(screen.getByLabelText('School name')).toHaveValue('Kafue Primary')
    fireEvent.click(screen.getByRole('button', { name: 'Leave without saving' }))
    expect(await screen.findByText('Settings home')).toBeInTheDocument()
  })

  it('the Android back button asks; the next press closes the question', async () => {
    await openPanel()
    type()
    act(() => { expect(handleBackPress()).toBe(true) })
    expect(question()).toBeInTheDocument()
    act(() => { expect(handleBackPress()).toBe(true) })
    expect(question()).toBeNull()
    expect(screen.getByLabelText('School name')).toHaveValue('Kafue Primary')
  })

  it('closing the tab and Log out ask too', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
    await openPanel()
    const closing = () => {
      const event = new Event('beforeunload', { cancelable: true })
      window.dispatchEvent(event)
      return event.defaultPrevented
    }
    expect(closing()).toBe(false)
    expect(confirmShellNavigation()).toBe(true)
    type()
    expect(closing()).toBe(true)
    expect(confirmShellNavigation()).toBe(false)
    expect(confirm).toHaveBeenCalledTimes(1)
  })

  it('after a save nothing asks', async () => {
    await openPanel()
    type()
    fireEvent.click(screen.getByRole('button', { name: 'Save Changes' }))
    await waitFor(() => expect(screen.queryByText('Not saved yet')).toBeNull())
    await press(-1)
    expect(await screen.findByText('Settings home')).toBeInTheDocument()
    expect(question()).toBeNull()
  })

  // With no internet a save does not fail, it just never answers.
  describe('while a save has no answer', () => {
    let answer
    const pressSave = async () => {
      save.mockReturnValue(new Promise((resolve) => { answer = resolve }))
      await openPanel()
      type()
      fireEvent.click(backLink())
      bar = { saving: true }
      fireEvent.click(screen.getByRole('button', { name: 'Save' }))
      // The panel re-renders with saving: true, as useSettingsSave makes it do.
      type('Kafue Primary ')
      expect(within(question()).getByRole('button', { name: 'Saving…' })).toBeDisabled()
    }
    const late = () => act(async () => { answer(true); await new Promise((r) => setTimeout(r, 60)) })

    it('Leave leaves, and the late answer moves nobody', async () => {
      await pressSave()
      const idx = window.history.state.idx
      fireEvent.click(screen.getByRole('button', { name: 'Leave now' }))
      expect(await screen.findByText('Settings home')).toBeInTheDocument()
      await late()
      expect(window.history.state.idx).toBe(idx - 1)
    })

    it.each([
      ['Keep editing', () => fireEvent.click(screen.getByRole('button', { name: 'Keep editing' }))],
      ['Escape', () => fireEvent.keyDown(document, { key: 'Escape' })],
      ['a tap outside', () => fireEvent.mouseDown(question().parentElement)],
    ])('%s goes back to the page, and the late answer leaves it there', async (_name, choose) => {
      await pressSave()
      choose()
      expect(question()).toBeNull()
      await late()
      expect(window.location.pathname).toBe('/settings/school')
      expect(screen.getByLabelText('School name')).toBeInTheDocument()
    })

    it('says after six seconds that it is waiting for the internet', async () => {
      await pressSave()
      expect(screen.queryByText(/Waiting for the internet/)).toBeNull()
      await act(() => new Promise((r) => setTimeout(r, SLOW_SAVE_MS + 100)))
      expect(screen.getByText(/Waiting for the internet/)).toBeInTheDocument()
    }, 10000)
  })

  it('offers no Save when the page cannot be saved, but still a way out', async () => {
    bar = { disabled: true }
    await openPanel()
    type()
    fireEvent.click(backLink())
    expect(screen.queryByRole('button', { name: 'Save' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Leave without saving' }))
    expect(await screen.findByText('Settings home')).toBeInTheDocument()
  })
})
