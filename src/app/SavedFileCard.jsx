import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { XMarkIcon } from '@heroicons/react/24/solid'
import { canOpenSavedFile, openSavedFile, shareBlobNative } from '../utils/nativeDownload.js'

const SHOWN_MS = 10_000

/** The message itself. It sits just above the place of the short messages (Toast), so both can show. */
export default function SavedFileCard({ file, onClose }) {
  const [problem, setProblem] = useState('')

  useEffect(() => {
    const timer = setTimeout(onClose, SHOWN_MS)
    return () => clearTimeout(timer)
    // Counted again when there is something new to read.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [problem])

  const act = (go, sorry) => async () => {
    try {
      await go()
      onClose()
    } catch {
      setProblem(sorry)
    }
  }
  const open = act(() => openSavedFile(file), 'This phone could not open the file. Tap Share to send it somewhere else.')
  const share = act(() => shareBlobNative(file.blob, file.filename), 'Could not share it. The file is in your Downloads.')

  return createPortal(
    <div className="pointer-events-none fixed inset-x-0 z-[200] flex justify-center px-4" style={{ bottom: 'calc(88px + env(safe-area-inset-bottom, 0px))' }}>
      <div role="status" className="zx-toast pointer-events-auto font-body w-full max-w-sm rounded-2xl border theme-card theme-border p-4 shadow-elev-xl">
        <div className="flex items-start gap-3">
          <div className="min-w-0 flex-1">
            <p className="text-body-sm font-extrabold theme-text">Saved to Downloads</p>
            <p className="mt-0.5 break-words text-body-sm theme-text-muted">{problem || file.filename}</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="-m-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-lg theme-text-muted">
            <XMarkIcon className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>
        <div className="mt-3 flex gap-2">
          {canOpenSavedFile() && file.uri && (
            <button type="button" onClick={open} className="min-h-[44px] flex-1 rounded-xl px-4 text-body-sm font-extrabold" style={{ background: 'var(--lhx-action, #c2410c)', color: 'var(--lhx-action-ink, #fff)' }}>Open</button>
          )}
          <button type="button" onClick={share} className="min-h-[44px] flex-1 rounded-xl border theme-border px-4 text-body-sm font-extrabold theme-text">Share</button>
        </div>
      </div>
    </div>,
    document.body,
  )
}
