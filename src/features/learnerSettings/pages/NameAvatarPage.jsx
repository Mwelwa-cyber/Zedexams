// src/features/learnerSettings/pages/NameAvatarPage.jsx
//
// /settings/profile — Name & avatar, and NOTHING else.
//
// Built to docs/learner/zedexams-avatars-mockup.html. What it holds is the
// short list on purpose: a live preview, the picture, and two name fields.
// Email, grade, date of birth, gender, school, class, guardian details and
// billing all used to sit on the same screen, which is how "Name & avatar" and
// "Delete account" came to be the same URL. They live on their own routes now.
//
// ── The preview is the point of the screen ─────────────────────────────────
//
// The first thing on the page is how the app shows them, updating as they type:
// the PREFERRED name (falling back to the first name; see nameAvatarFormCore)
// beside the grade and streak, and under it the name the leaderboards print,
// which comes from the FULL name ("Lydia B.") whatever they asked to be called.
//
// ── A picture saves itself; a name waits for Save ──────────────────────────
//
// Tapping a character, choosing a photo or removing the picture is a finished
// choice, so it is saved at once, with Undo beside "Picture saved". A half-typed
// name is not, so the names keep the Save button. It sits above the phone's
// menu bar and shows only while there is something to save: a comparison with
// what is stored, so typing a letter and deleting it again hides it. The rules
// are in `lib/nameAvatarFormCore.js` and node-tested; this file is the wiring.
//
// ── Leaving with an unsaved name ───────────────────────────────────────────
//
// Back (on the page, on the phone and in the browser) asks first, and
// beforeunload covers closing the tab. React Router's BrowserRouter gives us
// no useBlocker, so a tap on the menu is not stopped.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import '../../../shared/styles/learnerTheme.css'
import { useAuth } from '../../../contexts/AuthContext'
import SeoHelmet from '../../../shared/components/SeoHelmet'
import CharacterAvatar from '../../../shared/components/CharacterAvatar'
import useLearnerStats from '../../../hooks/useLearnerStats'
import { sendOrQueue } from '../../../shared/utils/sendOrQueue.js'
import { displayStreak } from '../../../utils/gamificationCore'
import { lusakaDayString } from '../../../shared/utils/lusakaWeek.js'
import {
  avatarsInGroup,
  getAvatar,
  groupsForGrade,
} from '../../../shared/components/learnerAvatarManifest'
import {
  avatarSelection,
  canSave,
  dirtyPatch,
  formFromProfile,
  isDirty,
  previewName,
  boardName,
} from '../lib/nameAvatarFormCore'
import LearnerPageTop from '../../../shared/components/LearnerPageTop'
import ConfirmDialog from '../../../shared/components/ConfirmDialog'
import { useBackTo } from '../../../shared/hooks/useGoBack.js'
import useBackHandler from '../../../shared/hooks/useBackHandler.js'
import '../settingsGroup.css'

const PHOTO_SIZE = 256

/** The picture currently chosen, at whatever size the caller asks for. */
function AvatarFace({ characterId, photoUrl, size, name, decorative = false }) {
  const box = {
    width: size, height: size, borderRadius: '50%', flex: '0 0 auto',
    overflow: 'hidden', display: 'grid', placeItems: 'center',
    background: 'var(--lhx-indigo-soft)',
  }
  if (photoUrl) {
    return (
      <div style={box}>
        <img
          src={photoUrl}
          alt={decorative ? '' : 'Your photo'}
          aria-hidden={decorative ? 'true' : undefined}
          style={{ width: '100%', height: '100%', objectFit: 'cover' }}
        />
      </div>
    )
  }
  if (characterId && getAvatar(characterId)) {
    return (
      <div style={box}>
        <CharacterAvatar
          characterId={characterId}
          className="lhx-av-img"
          decorative={decorative}
          title={name}
        />
      </div>
    )
  }
  return (
    <div style={{ ...box, fontSize: Math.round(size * 0.42), fontWeight: 900, color: 'var(--lhx-indigo-text)' }}>
      <span aria-hidden="true">{(name || 'Z').charAt(0).toUpperCase()}</span>
    </div>
  )
}

export default function NameAvatarPage() {
  const navigate = useNavigate()
  const back = useBackTo('/settings')
  const { currentUser, userProfile, updateProfileFields } = useAuth()
  const { stats } = useLearnerStats(currentUser?.uid)

  const baseline = useMemo(() => formFromProfile(userProfile), [userProfile])
  const [form, setForm] = useState(baseline)
  const [saving, setSaving] = useState(false)
  // { text, undo? }: `undo` is the picture fields to put back.
  const [toast, setToast] = useState(null)
  const [error, setError] = useState('')
  const [asking, setAsking] = useState(false)

  // Re-seed from the profile ONLY while the form is untouched. A profile
  // snapshot can land mid-edit (another tab, a server write), and overwriting
  // what a child is halfway through typing is worse than showing them a value
  // one second stale.
  const dirty = isDirty(baseline, form)
  const dirtyRef = useRef(dirty)
  dirtyRef.current = dirty
  useEffect(() => {
    if (!dirtyRef.current) setForm(baseline)
  }, [baseline])

  // What is really stored, for a picture that did not save.
  const storedPicture = { avatarCharacter: baseline.avatarCharacter, avatarPhotoUrl: baseline.avatarPhotoUrl }
  const savedPicture = useRef(storedPicture)
  savedPicture.current = storedPicture
  // The names alone: the only part that waits for Save.
  const nameForm = { ...form, ...storedPicture }
  const namesDirty = isDirty(baseline, nameForm)

  const grade = userProfile?.grade
  const groups = useMemo(() => groupsForGrade(grade), [grade])
  const [groupId, setGroupId] = useState(() => groups[0]?.id)
  useEffect(() => { setGroupId(groups[0]?.id) }, [groups])
  const tiles = useMemo(() => avatarsInGroup(groupId), [groupId])
  const ownGroup = groups[0]

  const streak = displayStreak(stats, lusakaDayString(new Date())).count
  const shownName = previewName(form)
  const onBoards = boardName(form.displayName)
  const gate = canSave(baseline, nameForm, { saving })

  const setField = (key) => (event) => {
    setError('')
    setForm((f) => ({ ...f, [key]: event.target.value }))
  }

  // Taps can come faster than a slow save. Each one is told apart by its turn,
  // so only the newest may put a picture back or say what happened.
  const formRef = useRef(form)
  formRef.current = form
  const pictureTurn = useRef(0)
  const savePicture = useCallback(async (next, { undoing = false } = {}) => {
    const { avatarCharacter, avatarPhotoUrl } = formRef.current
    const before = { avatarCharacter, avatarPhotoUrl }
    if (next.avatarCharacter === before.avatarCharacter && next.avatarPhotoUrl === before.avatarPhotoUrl) return
    const turn = ++pictureTurn.current
    setError('')
    setToast({ text: 'Saving your picture…' })
    setForm((f) => ({ ...f, ...next }))
    try {
      const outcome = await sendOrQueue(Promise.resolve(updateProfileFields?.(next)))
      if (turn !== pictureTurn.current) return
      setToast(undoing
        ? { text: 'Your old picture is back.' }
        : { text: outcome === 'queued' ? 'Picture kept. It will send when you are online.' : 'Picture saved.', undo: before })
    } catch {
      if (turn !== pictureTurn.current) return
      setToast(null)
      setForm((f) => ({ ...f, ...savedPicture.current }))
      setError('Your picture did not save. Check your internet and try again.')
    }
  }, [updateProfileFields])

  const onPhoto = useCallback((event) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    if (!/^image\//.test(file.type)) {
      setError('That file is not a picture. Try a photo from your gallery.')
      return
    }
    const reader = new FileReader()
    reader.onload = () => {
      const img = new Image()
      img.onload = () => {
        // Square, centre-cropped, downscaled to 256px before it is ever
        // stored — a phone photo is several megabytes and this lands in a
        // profile document that every screen reads.
        const canvas = document.createElement('canvas')
        canvas.width = PHOTO_SIZE
        canvas.height = PHOTO_SIZE
        const ctx = canvas.getContext('2d')
        const side = Math.min(img.width, img.height)
        // JPEG has no transparency: unpainted, a see-through PNG comes out black.
        ctx.fillStyle = '#ffffff'
        ctx.fillRect(0, 0, PHOTO_SIZE, PHOTO_SIZE)
        ctx.drawImage(
          img,
          (img.width - side) / 2, (img.height - side) / 2, side, side,
          0, 0, PHOTO_SIZE, PHOTO_SIZE,
        )
        // Re-encoding through a canvas is also what strips the EXIF block, so
        // the GPS tag on a photo taken at a child's home never leaves the device.
        savePicture(avatarSelection('photo', canvas.toDataURL('image/jpeg', 0.82)))
      }
      img.onerror = () => setError('We could not open that picture. Try another one.')
      img.src = String(reader.result || '')
    }
    reader.onerror = () => setError('We could not read that picture. Try another one.')
    reader.readAsDataURL(file)
  }, [savePicture])

  const save = async () => {
    if (!gate.ok) return
    const patch = dirtyPatch(baseline, nameForm)
    setSaving(true)
    setError('')
    try {
      const outcome = await sendOrQueue(Promise.resolve(updateProfileFields?.(patch)))
      setToast({ text: outcome === 'queued' ? 'Name kept. It will send when you are online.' : 'Saved. This is how you appear now.' })
    } catch {
      setError('That did not save. Check your internet and try again.')
    } finally {
      setSaving(false)
    }
  }

  useEffect(() => {
    if (!toast) return undefined
    const t = setTimeout(() => setToast(null), toast.undo ? 8000 : 4000)
    return () => clearTimeout(t)
  }, [toast])

  // Closing the tab or reloading with unsaved edits.
  useEffect(() => {
    if (!dirty) return undefined
    const warn = (e) => { e.preventDefault(); e.returnValue = '' }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])

  const leave = () => (namesDirty ? setAsking(true) : back.go())
  // Held while the question is open too: let go of it there and "Leave" would
  // meet it again on the way out and ask a second time.
  useBackHandler(namesDirty, () => setAsking(true), { web: true })

  return (
    <>
      <SeoHelmet title="Name & avatar" path="/settings/profile" noIndex />

      <LearnerPageTop back={{ label: back.label, go: leave }} title="Name & avatar" />

      {/* This is how you'll appear — live. */}
      <div className="lhx-av-preview" data-testid="name-avatar-preview">
        <div className="lhx-av-preview-label">This is how you&apos;ll appear</div>
        <div className="lhx-av-preview-row">
          <AvatarFace
            characterId={form.avatarCharacter}
            photoUrl={form.avatarPhotoUrl}
            size={46}
            name={shownName}
            decorative
          />
          <span className="lhx-av-preview-text">
            <b>{shownName}</b>
            <small>
              {grade ? `Grade ${grade}` : 'Your grade'} · 🔥 {streak} day streak
            </small>
            {onBoards && <small>On leaderboards: {onBoards}</small>}
          </span>
        </div>
      </div>

      {/* Your picture */}
      <div className="lhx-set-head">Your picture</div>
      <div className="lhx-av-card">
        <div className="lhx-av-bigrow">
          <AvatarFace
            characterId={form.avatarCharacter}
            photoUrl={form.avatarPhotoUrl}
            size={92}
            name={shownName}
          />
          <div className="lhx-av-bigtext">
            <div className="lhx-av-bigname">
              {form.avatarPhotoUrl
                ? 'Your photo'
                : getAvatar(form.avatarCharacter)?.name || 'No picture yet'}
            </div>
            <div className="lhx-av-bigsub">Tap a picture below. It saves by itself.</div>
            <label className="lhx-btn lhx-btn-second lhx-btn-sm lhx-av-upload">
              📷 Upload a photo
              <input type="file" accept="image/*" onChange={onPhoto} hidden />
            </label>
            {(form.avatarPhotoUrl || form.avatarCharacter) && (
              <button
                type="button"
                className="lhx-av-clear"
                onClick={() => savePicture(avatarSelection('none'))}
              >
                Remove picture
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Choose a character — grouped by grade, own group first */}
      <div className="lhx-set-head">Choose a character</div>
      <div className="lhx-av-card">
        <div className="lhx-av-seg" role="tablist" aria-label="Avatar groups">
          {groups.map((g) => (
            <button
              key={g.id}
              type="button"
              role="tab"
              aria-selected={g.id === groupId}
              className={`lhx-av-segbtn${g.id === groupId ? ' is-on' : ''}`}
              onClick={() => setGroupId(g.id)}
            >
              {g.label}
            </button>
          ))}
        </div>

        <div className="lhx-av-grid">
          {tiles.map((a) => {
            const on = a.id === form.avatarCharacter && !form.avatarPhotoUrl
            return (
              <button
                key={a.id}
                type="button"
                className={`lhx-av-tile${on ? ' is-on' : ''}`}
                aria-pressed={on}
                onClick={() => savePicture(avatarSelection('character', a.id))}
              >
                <CharacterAvatar characterId={a.id} className="lhx-av-tile-img" decorative />
                <span>{a.name}</span>
              </button>
            )
          })}
        </div>

        {ownGroup && (
          <p className="lhx-av-hint">
            {grade ? <>You&apos;re in <b>Grade {grade}</b>, so we show <b>{ownGroup.label}</b> first</> : <>We show <b>{ownGroup.label}</b> first</>}
            {' '}— but you can pick any of them.
          </p>
        )}
      </div>

      {/* Your name */}
      <div className="lhx-set-head">Your name</div>
      <div className="lhx-av-card">
        <label className="lhx-av-field" htmlFor="lhx-preferred">
          <span className="lhx-av-flabel">What should we call you?</span>
          <input
            id="lhx-preferred"
            className="lhx-av-input"
            value={form.preferredName}
            onChange={setField('preferredName')}
            maxLength={24}
            autoComplete="nickname"
            placeholder={shownName}
          />
          <span className="lhx-av-fhint">Your Home page uses this name</span>
        </label>

        <label className="lhx-av-field" htmlFor="lhx-fullname">
          <span className="lhx-av-flabel">Full name</span>
          <input
            id="lhx-fullname"
            className="lhx-av-input"
            value={form.displayName}
            onChange={setField('displayName')}
            maxLength={80}
            autoComplete="name"
          />
          <span className="lhx-av-fhint">
            Leaderboards show your first name and the first letter of your surname
            {onBoards ? `: ${onBoards}` : ''}
          </span>
        </label>
      </div>

      {/* Looking for something else? */}
      <div className="lhx-set-head">Looking for something else?</div>
      <div className="lhx-set-group">
        <button type="button" className="lhx-set-row" onClick={() => navigate('/settings/learning')}>
          <span className="lhx-set-ic" aria-hidden="true">📚</span>
          <span className="lhx-set-txt"><span className="lhx-set-title">Grade &amp; subjects</span></span>
          <span className="lhx-set-chev" aria-hidden="true">›</span>
        </button>
        <button type="button" className="lhx-set-row" onClick={() => navigate('/settings/security')}>
          <span className="lhx-set-ic" aria-hidden="true">🔒</span>
          <span className="lhx-set-txt"><span className="lhx-set-title">Password</span></span>
          <span className="lhx-set-chev" aria-hidden="true">›</span>
        </button>
        <button type="button" className="lhx-set-row" onClick={() => navigate('/settings/guardian')}>
          <span className="lhx-set-ic" aria-hidden="true">🛡️</span>
          <span className="lhx-set-txt"><span className="lhx-set-title">Your grown-up</span></span>
          <span className="lhx-set-chev" aria-hidden="true">›</span>
        </button>
      </div>

      {/* Fixed above the menu bar, so what happened is seen wherever the
          learner has scrolled to. */}
      <div className="lset-dock">
        <div role="status">
          {toast && !error && (
            <div className="lset-dock-note">
              <span>{toast.text}</span>
              {toast.undo && (
                <button type="button" className="lhx-btn lhx-btn-second lhx-btn-sm" onClick={() => savePicture(toast.undo, { undoing: true })}>
                  Undo
                </button>
              )}
            </div>
          )}
        </div>
        {error && <p className="lset-dock-note is-error" role="alert">{error}</p>}
        {gate.reason && gate.reason !== 'clean' && gate.reason !== 'saving' && (
          <p className="lset-dock-note is-error" role="alert">{gate.reason}</p>
        )}
        {(namesDirty || saving) && (
          <div className="lset-dock-save">
            <button
              type="button"
              className="lhx-btn lhx-btn-primary lhx-btn-block"
              disabled={!gate.ok}
              aria-busy={saving || undefined}
              onClick={save}
            >
              {saving ? 'Saving…' : 'Save my name'}
            </button>
          </div>
        )}
      </div>

      <ConfirmDialog
        open={asking}
        emphasis="cancel"
        title="Leave without saving?"
        message="Your new name is not saved yet."
        cancelLabel="Stay here"
        confirmLabel="Leave"
        onCancel={() => setAsking(false)}
        onConfirm={() => { setAsking(false); back.go() }}
      />
    </>
  )
}
