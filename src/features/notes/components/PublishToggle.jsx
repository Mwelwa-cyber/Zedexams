// src/features/notes/components/PublishToggle.jsx
//
// Publish / unpublish button. `beforePublish` runs first and says whether the
// note may go to learners (AdminNoteEditor checks it and saves waiting edits).
// Taking a note away from learners asks first.

import { useState } from 'react'
import { Sparkles, EyeOff } from '../../../shared/components/icons'
import { publishNote, unpublishNote } from '../lib/firestore'
import { NOTE_STATUS } from '../../../config/curriculum'
import ConfirmDialog from '../../../shared/components/ConfirmDialog'
import { useToast } from '../../../shared/components/Toast'

export function PublishToggle({ noteId, title, status, disabled, beforePublish, onSettled, onChange }) {
  const toast = useToast()
  const [busy, setBusy]     = useState(false)
  const [asking, setAsking] = useState(false)

  const isPublished = status === NOTE_STATUS.PUBLISHED

  const handlePublish = async () => {
    if (!noteId || busy) return
    setBusy(true)
    try {
      if (beforePublish && !(await beforePublish())) return
      await publishNote(noteId)
      onChange?.(NOTE_STATUS.PUBLISHED)
      toast.success('Published. Learners can read this note now.')
    } catch (err) {
      console.error('publishNote failed', err)
      toast.error('Could not publish this note. Please try again.')
    } finally {
      setBusy(false)
      onSettled?.()
    }
  }

  const handleUnpublish = async () => {
    if (!noteId || busy) return
    setBusy(true)
    try {
      await unpublishNote(noteId)
      onChange?.(NOTE_STATUS.DRAFT)
      setAsking(false)
      toast.success('Unpublished. Learners can no longer see this note.')
    } catch (err) {
      console.error('unpublishNote failed', err)
      toast.error('Could not unpublish this note. Please try again.')
    } finally { setBusy(false) }
  }

  if (isPublished) {
    return (
      <>
        <button
          type="button"
          onClick={() => setAsking(true)}
          disabled={disabled || busy}
          className="min-h-[40px] text-sm px-4 rounded-lg transition inline-flex items-center gap-1.5 border border-neutral-200 text-neutral-700 hover:bg-neutral-50 disabled:opacity-50"
        >
          <EyeOff size={14} /> Unpublish
        </button>
        <ConfirmDialog
          open={asking}
          title="Hide this note from learners?"
          message={`Learners will not be able to open “${title || 'this note'}” until you publish it again. Nothing is deleted.`}
          confirmLabel="Hide it"
          loading={busy}
          onConfirm={handleUnpublish}
          onCancel={() => setAsking(false)}
        />
      </>
    )
  }

  return (
    <button
      type="button"
      onClick={handlePublish}
      disabled={disabled || busy}
      className="min-h-[40px] text-sm px-4 rounded-lg text-white transition hover:opacity-90 inline-flex items-center gap-1.5 disabled:opacity-50"
      style={{ backgroundColor: '#047857' }}
    >
      <Sparkles size={14} />
      {busy ? 'Publishing…' : 'Publish'}
    </button>
  )
}
