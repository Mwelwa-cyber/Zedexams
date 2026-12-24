import { render, screen } from '@testing-library/react'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterEach, describe, it, expect, vi } from 'vitest'

// lenco.js pulls in the Firebase callables; stub them so the real, pure
// detect/resolve operator logic can run under jsdom without booting Firebase.
vi.mock('firebase/functions', () => ({
  getFunctions: () => ({}),
  httpsCallable: () => () => ({ data: {} }),
}))
vi.mock('../../../firebase/config', () => ({ default: {} }))

import NetworkField from './NetworkField'

function setup(props = {}) {
  render(<NetworkField phone="" {...props} />)
}

describe('NetworkField — automatic network detection', () => {
  it('prompts for a number before anything is typed (no dropdown)', () => {
    setup({ phone: '' })
    expect(screen.getByText(/detect your network automatically/i)).toBeInTheDocument()
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument()
  })

  it('auto-detects MTN from an 096 number and shows it confirmed', () => {
    setup({ phone: '0966 123 456' })
    expect(screen.getByText('MTN MoMo')).toBeInTheDocument()
    expect(screen.getByText(/detected/i)).toBeInTheDocument()
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument()
  })

  it('auto-detects Airtel (097) and Zamtel (095)', () => {
    const { unmount } = render(
      <NetworkField phone="0977 000 111" />,
    )
    expect(screen.getByText('Airtel Money')).toBeInTheDocument()
    unmount()
    render(<NetworkField phone="0955 000 111" />)
    expect(screen.getByText('Zamtel Kwacha')).toBeInTheDocument()
  })

  it('shows an error, not a dropdown, when the prefix is unrecognised', () => {
    setup({ phone: '0900 000 000' })
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument()
    expect(screen.getByRole('alert').textContent).toMatch(/could not detect/i)
  })

  it('offers no way to override the detected network', () => {
    setup({ phone: '0966 123 456' })
    expect(screen.queryByRole('button', { name: /change/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument()
  })
})

// A learner's Night sets the body class alone. The grey ink lightens there, so
// the box behind the network's name has to darken with it.
describe('NetworkField — in Night', () => {
  const css = readFileSync(resolve(__dirname, 'networkField.css'), 'utf8')

  function luminance(rgb) {
    const [r, g, b] = rgb.match(/\d+/g).slice(0, 3).map((v) => {
      const c = Number(v) / 255
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
    })
    return 0.2126 * r + 0.7152 * g + 0.0722 * b
  }
  function contrast(a, b) {
    const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
    return (hi + 0.05) / (lo + 0.05)
  }

  afterEach(() => {
    document.body.className = ''
    document.documentElement.removeAttribute('data-theme')
    document.head.querySelector('#night-test')?.remove()
  })

  it.each([
    ["a learner's Night", () => { document.body.className = 'theme-midnight' }],
    ['the teacher workspace Night', () => { document.documentElement.setAttribute('data-theme', 'night') }],
  ])('keeps the network readable in %s', (_name, night) => {
    const style = document.createElement('style')
    style.id = 'night-test'
    style.textContent = css
    document.head.append(style)
    night()
    const { unmount } = render(<NetworkField phone="0966 123 456" />)
    const box = getComputedStyle(screen.getByText('MTN MoMo').parentElement).backgroundColor
    // Night's own ink, #F5F5F7 (--text), on the box.
    expect(contrast('rgb(245, 245, 247)', box)).toBeGreaterThan(7)
    expect(contrast(getComputedStyle(screen.getByText(/detected/i)).color, box)).toBeGreaterThan(4.5)
    unmount()
    render(<NetworkField phone="0900 000 000" />)
    // The unknown-number line sits on the window itself, #1C1C1E.
    expect(contrast(getComputedStyle(screen.getByRole('alert')).color, 'rgb(28, 28, 30)')).toBeGreaterThan(4.5)
  })
})
