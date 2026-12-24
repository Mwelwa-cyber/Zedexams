import { useCallback, useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { getGeneration } from '../utils/teacherLibraryService'

/**
 * Keeps a generator studio's RESULT reachable across a refresh.
 *
 * The AI generators save their output to `aiGenerations` the moment the model
 * returns, but the studio only held that document's id in React state — so a
 * refresh dropped the teacher onto an empty form with the finished result
 * stranded in My Library. This hook puts the id in the URL (`?gen=<id>`, via
 * REPLACE so Back doesn't walk through it) and, when a page loads with one,
 * reads the generation back and hands it to the studio to show as done.
 *
 * Contract:
 *   rememberGeneration(id)  call after a generation succeeds
 *   forgetGeneration()      call when the studio starts over / regenerates
 *   onRestore(output, gen)  called once with a generation that passed validation
 *   openFailed              the address named a generation that could not be opened
 *
 * A `gen` that is missing, belongs to a different tool, is unreadable, or has no
 * output is DROPPED from the URL — otherwise every refresh would retry the same
 * dead id. Ownership is enforced by firestore.rules (`getGeneration` yields null
 * for another teacher's doc), not here.
 */
export const GEN_PARAM = 'gen'

/** Pure: the output worth restoring from a loaded generation, or null. */
export function restorableOutput(gen, tool) {
  if (!gen || typeof gen !== 'object') return null
  if (gen.tool !== tool) return null
  if (gen.status && gen.status !== 'complete' && gen.status !== 'done') return null
  const out = gen.output
  return out && typeof out === 'object' ? out : null
}

export function useGenerationInUrl({ tool, uid, onRestore }) {
  const [params, setParams] = useSearchParams()
  const genParam = params.get(GEN_PARAM)
  const [restoring, setRestoring] = useState(Boolean(genParam))
  const [openFailed, setOpenFailed] = useState(false)
  const onRestoreRef = useRef(onRestore)
  onRestoreRef.current = onRestore
  // The id this page already holds in state — either restored or just generated.
  // Without it, remembering a fresh generation would change the URL and the effect
  // below would immediately "restore" the thing the studio is already showing.
  const handledRef = useRef(null)

  const setGenParam = useCallback((id) => {
    setParams((prev) => {
      const next = new URLSearchParams(prev)
      if (id) next.set(GEN_PARAM, id)
      else next.delete(GEN_PARAM)
      return next
    }, { replace: true })
  }, [setParams])

  useEffect(() => {
    if (!genParam) { setRestoring(false); return undefined }
    if (handledRef.current === genParam) { setRestoring(false); return undefined }
    if (!uid) return undefined // wait for auth; the effect re-runs when it lands
    let cancelled = false
    setRestoring(true)
    setOpenFailed(false)
    ;(async () => {
      let output = null
      let gen = null
      try {
        gen = await getGeneration(genParam)
        output = restorableOutput(gen, tool)
      } catch {
        output = null
      }
      if (cancelled) return
      handledRef.current = genParam
      if (output) onRestoreRef.current?.(output, gen)
      else { setOpenFailed(true); setGenParam(null) }
      setRestoring(false)
    })()
    return () => { cancelled = true }
  }, [genParam, uid, tool, setGenParam])

  const rememberGeneration = useCallback((id) => {
    if (!id) return
    handledRef.current = id
    setOpenFailed(false)
    setGenParam(id)
  }, [setGenParam])

  const forgetGeneration = useCallback(() => {
    handledRef.current = null
    setGenParam(null)
  }, [setGenParam])

  return { restoring, openFailed, rememberGeneration, forgetGeneration }
}
