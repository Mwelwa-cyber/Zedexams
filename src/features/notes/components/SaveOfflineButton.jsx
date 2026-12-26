// src/features/notes/components/SaveOfflineButton.jsx
//
// Real "Save for offline" control for content-in-doc notes (study / visual /
// rich_text). Pins the note into the shared offline cache so it opens with no
// network later; a pinned note is exempt from cache cleanup until the learner
// removes it. Its pictures are saved with it. Replaces the old behaviour where STUDY/SLIDE notes had no offline
// option at all and the label "Save offline" only ever did a file download.

import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Download, Check, Trash2 } from '../../../shared/components/icons'
import { unpin } from '../../../offline/contentCache.js'
import { getContent } from '../../../offline/offlineStore.js'
import { saveNoteOffline } from '../lib/saveNoteOffline'
import { isPinnableNote } from '../lib/noteCache'
import { reportClientError } from '../../../utils/clientErrorReporting'
import ConfirmDialog from '../../../shared/components/ConfirmDialog'
import { DOWNLOADS_PATH, PHONE_FULL, isPhoneFull } from '../../../shared/utils/deviceSpace'
import '../styles/notesWelcome.css'

export function SaveOfflineButton({ note }) {
  const id = note?.id
  const [saved, setSaved] = useState(false)
  const [busy, setBusy] = useState(false)
  const [checked, setChecked] = useState(false)
  // The last save failed: the chip says so, instead of quietly going back to
  // "Save for offline" as if nothing had been tried.
  const [failed, setFailed] = useState(false)
  const [full, setFull] = useState(false)
  const [askRemove, setAskRemove] = useState(false)

  useEffect(() => {
    let alive = true
    if (!id) return undefined
    getContent('note', id)
      .then((rec) => { if (alive) setSaved(!!rec?.entry?.pinned) })
      .catch(() => {})
      .finally(() => { if (alive) setChecked(true) })
    return () => { alive = false }
  }, [id])

  if (!isPinnableNote(note) || !id) return null

  async function save() {
    if (busy) return
    setBusy(true)
    setFailed(false)
    setFull(false)
    try {
      await saveNoteOffline(id)
      setSaved(true)
    } catch (err) {
      setFailed(true)
      setFull(isPhoneFull(err))
      reportClientError(err, 'notes.saveOffline')
    } finally {
      setBusy(false)
    }
  }

  async function remove() {
    setAskRemove(false)
    if (busy) return
    setBusy(true)
    try {
      await unpin('note', id)
      setSaved(false)
    } catch (err) {
      reportClientError(err, 'notes.removeOffline')
    } finally {
      setBusy(false)
    }
  }

  // Avoid a flash of the wrong label before the pinned check resolves.
  if (!checked) return null

  if (saved) {
    return (
      <>
      <ConfirmDialog
        open={askRemove}
        title="Remove this from your phone?"
        message="You will need the internet to save it again."
        confirmLabel="Remove"
        cancelLabel="Keep it"
        emphasis="cancel"
        onConfirm={remove}
        onCancel={() => setAskRemove(false)}
      />
      <button
        type="button"
        onClick={() => setAskRemove(true)}
        disabled={busy}
        className="lhx-btn lhx-btn-quiet lhx-btn-sm notes-offline-chip"
        title="Saved on this device for offline reading — tap to remove"
      >
        {busy ? <span className="zx-spin" aria-hidden="true" /> : <Check size={14} className="is-saved" />}
        Saved offline
        <Trash2 size={13} className="opacity-60" />
      </button>
      </>
    )
  }

  return (
    <>
    <button
      type="button"
      onClick={save}
      disabled={busy}
      className="lhx-btn lhx-btn-quiet lhx-btn-sm notes-offline-chip"
      title={failed
        ? 'This note could not be saved. Check your internet and try again.'
        : 'Keep this note on your device to read without internet'}
      aria-live="polite"
    >
      {busy ? <span className="zx-spin" aria-hidden="true" /> : <Download size={14} />}
      {failed && !busy ? 'Couldn’t save. Try again' : 'Save for offline'}
    </button>
    {full && !busy && (
      <p className="notes-offline-full" role="alert">{PHONE_FULL} <Link to={DOWNLOADS_PATH}>See your downloads</Link></p>
    )}
    </>
  )
}
