import { useRef } from 'react'
import { Link } from 'react-router-dom'
import Icon from '../../../shared/components/Icon'
import { ArrowLeft } from '../../../shared/components/icons'
import { useGoUp } from '../../../shared/hooks/useGoBack'
import { ALL_SETTINGS_ROWS } from '../settingsSections'
import { useUnsavedGuard } from '../../../shared/hooks/useUnsavedGuard'
import UnsavedChangesDialog from './UnsavedChangesDialog'

// Chrome shared by every detail panel: back link to the hub, the row's badge
// + title + description, the panel body, and (when the panel saves) a sticky
// save bar. The back link goes UP (useGoUp), so it adds no page to history.
// While saveBar.dirty, every way off the page asks first (useUnsavedGuard).
//
// Props:
//   rowId     id from settingsSections (drives badge/title/desc)
//   title     optional override
//   children  panel body
//   saveBar   optional { onSave, saving, saved, error, dirty, disabled, label }
//             onSave resolves to false when the save failed.
export default function SettingsDetailShell({ rowId, title, children, saveBar }) {
  const row = ALL_SETTINGS_ROWS.find((r) => r.id === rowId)
  const goUp = useGoUp('/settings')
  const backLinkRef = useRef(null)
  const { asking, stay, leave } = useUnsavedGuard({ dirty: Boolean(saveBar?.dirty), goUp, backLinkRef })

  // Only while there is something to say: an empty bar hid the form under it.
  const showBar = Boolean(saveBar && (saveBar.dirty || saveBar.saving || saveBar.saved || saveBar.error))

  // Read while the page is at rest, so the question does not change its words
  // for the moment a save takes.
  const canSaveRef = useRef(true)
  if (saveBar?.dirty && !saveBar.saving) canSaveRef.current = !saveBar.disabled

  // Counts the answers given. A save can take minutes (no internet), and by the
  // time it ends the teacher may have chosen something else.
  const answersRef = useRef(0)
  const answer = (act) => () => { answersRef.current += 1; act() }

  const saveThenLeave = async () => {
    const answers = answersRef.current
    const ok = await saveBar.onSave()
    if (answersRef.current !== answers) return
    // On a failure the page stays, with the typed text and the reason.
    if (ok === false) stay()
    else leave()
  }

  return (
    <div className="tset-detail">
      <Link
        ref={backLinkRef}
        to="/settings"
        className="tset-back"
        onClick={(e) => {
          if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
          e.preventDefault()
          goUp()
        }}
      >
        <Icon as={ArrowLeft} size="sm" aria-hidden="true" />
        Settings
      </Link>
      {row && (
        <header className="tset-detail__head">
          <span className={`tset-row__badge tset-row__badge--${row.tone}`}>
            <Icon as={row.icon} size="md" />
          </span>
          <div>
            <h1 className="tset-detail__title">{title || row.title}</h1>
            <p className="tset-detail__desc">{row.desc}</p>
          </div>
        </header>
      )}
      {children}
      {saveBar && !showBar && <div className="tset-savebar-space" aria-hidden="true" />}
      {showBar && (
        <div className="tset-savebar">
          {saveBar.error ? (
            <p className="tset-savebar__status tset-savebar__status--error" role="alert">{saveBar.error}</p>
          ) : saveBar.saved && !saveBar.dirty ? (
            <p className="tset-savebar__status tset-savebar__status--saved" role="status">Saved ✓</p>
          ) : (
            <p className="tset-savebar__status">
              {saveBar.saving ? 'Saving…' : saveBar.dirty ? 'Not saved yet' : ' '}
            </p>
          )}
          <button
            type="button"
            className="tset-btn"
            onClick={saveBar.onSave}
            disabled={saveBar.saving || saveBar.disabled}
          >
            {saveBar.saving ? 'Saving…' : saveBar.label || 'Save Changes'}
          </button>
        </div>
      )}
      {asking && (
        <UnsavedChangesDialog
          saving={Boolean(saveBar?.saving)}
          canSave={canSaveRef.current}
          onSave={saveThenLeave}
          onLeave={answer(leave)}
          onStay={answer(stay)}
        />
      )}
    </div>
  )
}
