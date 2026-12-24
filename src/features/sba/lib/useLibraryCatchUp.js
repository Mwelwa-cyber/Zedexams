import { useEffect, useRef } from 'react'
import { useFlushOnLeave } from '../../../hooks/useFlushOnLeave'
import { savedCopyIsAsNew } from '../../../shared/utils/savedCopy.js'

/**
 * Keeps the library copy of an SBA sheet or plan from falling behind the page.
 * The library save waits for the typing to stop, so a teacher who left at once
 * kept the last change in the draft only: the next visit opened the draft, said
 * "Saved", and never sent it.
 *
 * - Leaving the page sends a change that is still waiting.
 * - A restored draft that differs from the library copy counts as unsaved, so
 *   the usual autosave sends it. Only a draft at least as new as that copy.
 *
 * Both only ever update a document that exists; `generationId` names it.
 * Returns noteRestored(payload), to call when a draft is put on screen.
 */
export function useLibraryCatchUp({ sheetKey, settled, savedDocument, generationId, artifact, dirty, onBehind, save }) {
  const sentRef = useRef(null)
  useFlushOnLeave(() => {
    // Hiding a tab and closing it are two signals for one change.
    if (!dirty || !generationId || sentRef.current === artifact) return
    sentRef.current = artifact
    save()
  })

  const restoredRef = useRef(null) // { sheetKey, savedAt }
  useEffect(() => {
    // Once the teacher edits, that edit is what gets saved.
    if (dirty) restoredRef.current = null
    const draft = restoredRef.current
    if (!draft || !settled || !generationId || savedDocument?.id !== generationId) return
    restoredRef.current = null
    if (draft.sheetKey !== sheetKey) return
    const saved = savedDocument.output
    if (Number(saved?.savedAt) > draft.savedAt) return
    if (!savedCopyIsAsNew(artifact, saved)) onBehind()
  }, [sheetKey, settled, savedDocument, generationId, artifact, dirty, onBehind])

  return (payload) => { restoredRef.current = { sheetKey, savedAt: Number(payload?.savedAt) || 0 } }
}
