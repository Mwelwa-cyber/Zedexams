// src/features/notes/components/NoteEditorNotices.jsx
//
// The messages the note editor shows around the form: how the saving stands,
// changes waiting on this device, and what is still missing before learners
// can see the note.

import { AlertTriangle, Check, Clock, Loader2 } from '../../../shared/components/icons'
import { NOTE_STATUS } from '../../../config/curriculum'

const smallBtn = 'min-h-[40px] text-sm px-3 rounded-lg border border-amber-400 bg-white text-amber-900 font-medium'

export function StatusPill({ status }) {
  const live = status === NOTE_STATUS.PUBLISHED
  return (
    <span className={`inline-flex items-center gap-1 text-xs font-medium px-2 py-0.5 rounded-full ${live ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-50 text-amber-800'}`}>
      {live ? <><Check size={11} strokeWidth={2.5} /> Published</> : <><Clock size={11} strokeWidth={2.5} /> Draft</>}
    </span>
  )
}

/** One short line that is always true: saving, saved, waiting, or failed. */
export function SaveIndicator({ state, error, dirty, live, missing, kept }) {
  const line = (cls, icon, words) => (
    <span className={`text-xs inline-flex items-center gap-1.5 ${cls}`} role="status">{icon} {words}</span>
  )
  if (state === 'saving') {
    const offline = typeof navigator !== 'undefined' && navigator.onLine === false
    return line('text-neutral-600', <Loader2 size={12} className="animate-spin" />,
      offline ? 'No internet. It saves when you are back online.' : 'Saving…')
  }
  if (state === 'error' && error?.code === 'unavailable' && kept) {
    return line('text-red-600', <AlertTriangle size={12} />, live
      ? 'No internet. Not live yet. Kept on this device.'
      : 'No internet. Kept on this device. It saves when you are back online.')
  }
  if (state === 'error') {
    return line('text-red-600', <AlertTriangle size={12} />, error?.tooLarge ? error.message : 'Could not save. Try again.')
  }
  if (dirty && !kept) return line('text-red-600', <AlertTriangle size={12} />, 'Not saved, and this device is full. Save before you leave.')
  if (dirty && missing) return line('text-amber-800', <Clock size={12} />, `Not saved yet. ${missing}`)
  if (dirty && live) return line('text-amber-800', <Clock size={12} />, 'Not live yet. Kept on this device.')
  if (state === 'saved') return line('text-emerald-700', <Check size={12} />, live ? 'Learners see this version.' : 'Saved')
  return null
}

/** Changes kept on this device from an earlier visit. */
export function WaitingChangesBanner({ kind, live, busy, onUpdate, onOpen, onDiscard }) {
  const words = {
    restored: live
      ? 'These are your changes from last time. Learners still see the old words until you update the live note.'
      : 'These are your changes from last time.',
    fresh: 'This is the note you started last time. It is kept on this device only until it is saved.',
    conflict: 'You have changes from last time, but this note has been changed since. You are looking at the newest version.',
  }[kind]
  if (!words) return null
  return (
    <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 mb-4 text-sm text-amber-900" role="status">
      <p>{words}</p>
      <div className="flex flex-wrap gap-2 mt-2">
        {kind === 'restored' && live && <button type="button" onClick={onUpdate} disabled={busy} className={`${smallBtn} disabled:opacity-50`}>Update the live note</button>}
        {kind === 'conflict' && <button type="button" onClick={onOpen} className={smallBtn}>Open my changes</button>}
        <button type="button" onClick={onDiscard} className={smallBtn}>{kind === 'fresh' ? 'Start again' : 'Throw away my changes'}</button>
      </div>
    </div>
  )
}

/** What to fix before learners can see the note. Shrinks as it is fixed. */
export function PublishProblems({ problems, onClose }) {
  if (!problems) return null
  return (
    <div className="bg-red-50 border border-red-200 rounded-xl p-3 mb-4 text-sm text-red-800" role="alert">
      <div className="flex items-start gap-2">
        <AlertTriangle size={16} className="mt-0.5 shrink-0" />
        <div className="min-w-0 flex-1">
          <p className="font-medium">
            {problems.length ? 'Fix this first. Nothing has changed for learners.' : 'All fixed. You can publish now.'}
          </p>
          {problems.length > 0 && (
            <ul className="list-disc pl-5 mt-1 space-y-0.5 break-words">{problems.map((p) => <li key={p}>{p}</li>)}</ul>
          )}
        </div>
        <button type="button" onClick={onClose} className="min-h-[40px] px-2 -my-2 font-medium underline">Close</button>
      </div>
    </div>
  )
}
