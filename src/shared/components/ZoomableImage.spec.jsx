/** The enlarged picture on a page opened from a link: Back closes it and stays. */
import { expect, it } from 'vitest'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { BrowserRouter } from 'react-router-dom'
import { installPopGuard } from '../utils/navHistoryCore'
import ZoomableImage from './ZoomableImage'

const settle = () => act(() => new Promise((done) => { setTimeout(done, 60) }))

it('closes with the browser Back, and with Escape, on the first page of a visit', async () => {
  window.history.replaceState({ outside: true }, '', '/outside')
  window.history.pushState(null, '', '/papers/p1/quiz')
  const remove = installPopGuard()
  const view = render(<BrowserRouter><ZoomableImage src="/map.png" alt="Map of Zambia" /></BrowserRouter>)

  fireEvent.click(screen.getByRole('button', { name: 'Open Map of Zambia full size' }))
  await settle()
  act(() => { window.history.back() })
  await settle()
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(window.location.pathname).toBe('/papers/p1/quiz')

  fireEvent.click(screen.getByRole('button', { name: 'Open Map of Zambia full size' }))
  await settle()
  fireEvent.keyDown(document, { key: 'Escape' })
  await settle()
  expect(screen.queryByRole('dialog')).toBeNull()
  // Nothing is left behind: the next Back leaves, as it did before.
  act(() => { window.history.back() })
  await settle()
  expect(window.location.pathname).toBe('/outside')
  view.unmount()
  remove()
})
