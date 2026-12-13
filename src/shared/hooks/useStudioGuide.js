import { useCallback, useState } from 'react'
import {
  hasSeenStudioGuide,
  markStudioGuideSeen,
  shouldAutoOpenStudioGuide,
} from '../utils/studioGuideCore.js'

function deviceStorage() {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null
  } catch {
    return null
  }
}

/**
 * Open/close state for a studio's "How this works" guide (StudioGuide.jsx).
 *
 * The guide opens by itself the first time a device visits the studio and is
 * recorded as seen at that moment — not on close — so a refresh, a crash or a
 * navigation away can never bring it back uninvited. After that it opens only
 * from `openGuide` (the header button).
 *
 * @param {string} studioId stable id, e.g. 'lesson_plan'
 * @param {{ blocked?: boolean }} [options] `blocked` keeps the first-visit
 *   opening quiet (editing a saved document, arriving with the form prefilled).
 *   Read once, on mount.
 * @returns {{ open: boolean, openGuide: () => void, closeGuide: () => void }}
 */
export function useStudioGuide(studioId, { blocked = false } = {}) {
  const [open, setOpen] = useState(() => {
    const storage = deviceStorage()
    if (!storage) return false
    const auto = shouldAutoOpenStudioGuide({
      seen: hasSeenStudioGuide(storage, studioId),
      blocked,
    })
    if (auto) markStudioGuideSeen(storage, studioId)
    return auto
  })

  const openGuide = useCallback(() => {
    const storage = deviceStorage()
    if (storage) markStudioGuideSeen(storage, studioId)
    setOpen(true)
  }, [studioId])

  const closeGuide = useCallback(() => setOpen(false), [])

  return { open, openGuide, closeGuide }
}
