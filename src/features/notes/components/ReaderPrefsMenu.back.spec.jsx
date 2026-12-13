/**
 * The note reader's "Aa Reading" menu and the Android back button.
 *
 * Back used to leave the note with this menu open. The registry finds an open
 * pop-up by its trigger (aria-haspopup + aria-expanded), so this fails if the
 * trigger loses either attribute or the menu stops closing on Escape.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen } from '@testing-library/react'

vi.mock('../../learnerSettings', () => ({ ReadingThemePicker: () => null }))

import { ReaderPrefsMenu } from './ReaderPrefsMenu'
import { handleBackPress, __resetBackHandlers } from '../../../shared/utils/backHandlerCore'

beforeEach(() => { __resetBackHandlers() })

describe('ReaderPrefsMenu — Android back', () => {
  it('closes the open menu; with it closed the press is not taken', () => {
    const noop = () => {}
    render(<ReaderPrefsMenu size="md" font="sans" page="cream" setSize={noop} setFont={noop} setPage={noop} />)
    fireEvent.click(screen.getByRole('button', { name: 'Reading settings' }))
    expect(screen.getByText('Text size')).toBeInTheDocument()

    let taken
    act(() => { taken = handleBackPress() })
    expect(taken).toBe(true)
    expect(screen.queryByText('Text size')).toBeNull()

    act(() => { taken = handleBackPress() })
    expect(taken).toBe(false)
  })
})
