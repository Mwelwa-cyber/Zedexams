import { useState } from 'react'
import { act, renderHook } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { useUndoRedo } from './useUndoRedo.js'

function usePaper(initial) {
  const [value, setValue] = useState(initial)
  return { value, setValue, ...useUndoRedo(value, setValue, { delay: 600 }) }
}

describe('useUndoRedo — an edit made just before undo', () => {
  it('undoes that edit, not the one before it, and redo brings it back', async () => {
    const { result } = renderHook(() => usePaper('A'))
    act(() => result.current.setValue('B'))
    await act(() => new Promise(resolve => { setTimeout(resolve, 650) }))

    // Still inside the 600ms before a change is recorded.
    act(() => result.current.setValue('C'))
    act(() => result.current.undo())
    expect(result.current.value).toBe('B')
    act(() => result.current.redo())
    expect(result.current.value).toBe('C')
  })
})
