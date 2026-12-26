import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, render, screen } from '@testing-library/react'
import { STATUS, statusLabel } from './connectivityCore.js'

let status
vi.mock('./OfflineContext.jsx', () => ({
  useOffline: () => ({
    status, STATUS, tone: 'warn', showIndicator: status !== STATUS.ONLINE, label: statusLabel(status, 1, { signedIn: true }),
  }),
}))

import OfflineIndicator from './OfflineIndicator'

beforeEach(() => { vi.useFakeTimers() })
afterEach(() => { vi.useRealTimers() })

describe('OfflineIndicator', () => {
  it('says it in full, then shrinks, and says a new state in full', () => {
    status = STATUS.OFFLINE
    const { rerender } = render(<OfflineIndicator />)
    expect(screen.getByRole('status')).toHaveTextContent('Offline · your work will sync later')
    act(() => { vi.advanceTimersByTime(5000) })
    expect(screen.getByRole('status').textContent).toBe('Offline')
    status = STATUS.WAITING
    rerender(<OfflineIndicator />)
    expect(screen.getByRole('status')).toHaveTextContent('Waiting to sync')
    // Offline again is news again.
    status = STATUS.OFFLINE
    rerender(<OfflineIndicator />)
    expect(screen.getByRole('status')).toHaveTextContent('your work will sync later')
  })
})
