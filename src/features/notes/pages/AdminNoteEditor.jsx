// src/features/notes/pages/AdminNoteEditor.jsx
//
// /admin/lessons/new        — create a new note
// /admin/lessons/:id/edit   — edit an existing note
//
// Behaviour:
//   • Title + subject + grade are required to save.
//   • The first save creates the doc; subsequent saves update it.
//   • File uploads (in file mode) require the doc to exist first — the user
//     is prompted to save the draft before the uploader is enabled.
//   • A note learners cannot see yet autosaves 1.5 s after the last edit, and
//     at once when the page is left or hidden with edits still waiting.
//   • A PUBLISHED note is never saved by typing, leaving or switching a type.
//     The edit is kept on this device (lib/noteDraftCore.js) and only "Update
//     the live note" writes it.
//   • An existing note is saved now or not at all (lib/firestore.js saveNote):
//     a save never waits for the internet and lands on a note that has since
//     gone live. Until it has landed the words are kept on this device.
//   • One save runs at a time; edits made while it runs are saved after it.
//   • Nothing can be saved over an existing note until that note has loaded.
//   • Publish and Update both run lib/publishCheck.js first; unpublish asks.
//   • A note changed somewhere else is not published, and edits held back while
//     it was live are not saved over it: the newest version is shown and the
//     edits wait on this device (showNewest).
//   • Changing the type keeps the old words until the new type has some.
//   • Existing slide-built lessons (noteFormat='slides' or with a slides[]
//     array) can be published, hidden or deleted here but not edited. They stay
//     viewable for learners via LessonPlayer.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import { getFunctions, httpsCallable } from 'firebase/functions'
import {
  ArrowLeft, Save, FileText, Upload, Trash2, Loader2, Layout,
  ListChecks, ImageIcon, Highlighter,
} from '../../../shared/components/icons'
import { useAuth } from '../../../contexts/AuthContext'
import { NOTE_FORMAT, NOTE_STATUS } from '../../../config/curriculum'
import app from '../../../firebase/config'

// generateNotePictures can take several minutes per note (sequential image
// generation + Storage uploads) — give it a generous client-side timeout.
const functionsInstance = getFunctions(app, 'us-central1')
const generateNotePicturesCallable = httpsCallable(
  functionsInstance,
  'generateNotePictures',
  { timeout: 600_000 },
)

import { useNote } from '../hooks/useNote'
import { generateNoteSmart, smartErrorMessage } from '../lib/smart'
import { createNote, saveNote, deleteNote, getNote, watchNoteStatus } from '../lib/firestore'
import { buildExcerpt } from '../lib/format'
import { blankStudyBlocks, buildStudyExcerpt, isStudyBlocksOverSize, withStoredPictures } from '../lib/studyBlocks'
import { coerceStudyBlocks } from '../lib/studySchema'
import { cannotOpenWords, hasNoteContent, learnersCanOpen, publishProblems } from '../lib/publishCheck'
import {
  buildNoteDraft, draftSignature, noteDraftKey, noteSignature, olderDraftKey, readNoteDraft, removeNoteDraft,
  removeOwnNoteDraft, takeOverNoteDraft, writeNoteDraft,
} from '../lib/noteDraftCore'

import { NoteMetaPanel } from '../components/NoteMetaPanel'
import { NoteEditor }    from '../components/NoteEditor'
import { StudyNoteEditor } from '../components/StudyNoteEditor'
import { NoteUploader }  from '../components/NoteUploader'
import { PublishToggle } from '../components/PublishToggle'
import { SlideNotesReader } from '../components/SlideNotesReader'
import { PublishProblems, SaveIndicator, StatusPill, WaitingChangesBanner } from '../components/NoteEditorNotices'
import SeoHelmet         from '../../../shared/components/SeoHelmet'
import ConfirmDialog     from '../../../shared/components/ConfirmDialog'
import LeaveGuard        from '../../../shared/components/LeaveGuard'
import { useGoUp }       from '../../../shared/hooks/useGoBack'
import { useToast }      from '../../../shared/components/Toast'
import { useDebouncedDraftWrite } from '../../../hooks/useDebouncedDraftWrite'
import '../styles/notes.css'
import { ensureNotesFonts } from '../lib/notesFonts'

ensureNotesFonts()

const AUTOSAVE_DELAY_MS = 1500
// What one made picture costs us, near enough to say before spending it.
const PICTURE_COST_USD = 0.05

const FORMAT_NAMES = {
  [NOTE_FORMAT.STUDY]: 'Study note',
  [NOTE_FORMAT.RICH_TEXT]: 'Rich text',
  [NOTE_FORMAT.FILE]: 'PDF / Word file',
}
const formatOf = (note) => note.noteFormat || (Array.isArray(note.slides) && note.slides.length > 0
  ? NOTE_FORMAT.SLIDES
  : NOTE_FORMAT.RICH_TEXT)

let noCryptoBatchSeq = 0

const makeAssetBatchId = () => {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return `notes-${crypto.randomUUID().slice(0, 8)}`
  }
  // Non-secure contexts lack randomUUID but still have getRandomValues.
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    const bytes = crypto.getRandomValues(new Uint8Array(3))
    const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
    return `notes-${Date.now()}-${hex}`
  }
  // No Web Crypto at all: an un-filled Uint8Array is zeroes, so this appended
  // a constant `000000` and two batches started in the same millisecond shared
  // a batch id. A process-local counter keeps them apart without Math.random.
  noCryptoBatchSeq += 1
  return `notes-${Date.now()}-${noCryptoBatchSeq.toString(36).padStart(6, '0')}`
}

export function AdminNoteEditor() {
  const navigate = useNavigate()
  const location = useLocation()
  // Back to the list as it was left: its search and filters are in its address.
  const listPath = location.state?.from || '/admin/lessons'
  const goToList = useGoUp(listPath)
  const { id } = useParams()
  const isNew = !id

  const { currentUser } = useAuth()
  const toast = useToast()
  const { note, loading, refresh } = useNote(id)

  // ── form state ──────────────────────────────────────────────────────
  const [docId,        setDocId]        = useState(id || null)
  // The note whose content is in the form. An existing note is not editable
  // (or savable) before this matches the URL.
  const [loadedId,     setLoadedId]     = useState(null)
  const [title,        setTitle]        = useState('')
  const [subject,      setSubject]      = useState('')
  const [grade,        setGrade]        = useState(4)
  const [term,         setTerm]         = useState(null)
  const [week,         setWeek]         = useState(null)
  const [noteFormat,   setNoteFormat]   = useState(NOTE_FORMAT.STUDY)
  const [content,      setContent]      = useState('')
  const [blocks,       setBlocks]       = useState(() => isNew ? blankStudyBlocks() : [])
  const [fileMeta,     setFileMeta]     = useState(null)
  const [status,       setStatus]       = useState(NOTE_STATUS.DRAFT)
  const [readable,     setReadable]     = useState(true) // the stored note opens for learners
  // Generate the asset batch eagerly for new notes so inline image uploads
  // work before the first save. The same id is persisted on the doc on
  // first save so subsequent edits reuse the same Storage folder.
  const [assetBatchId, setAssetBatchId] = useState(() => isNew ? makeAssetBatchId() : null)

  const [saveState,  setSaveState]  = useState('idle')   // idle | saving | saved | error
  const [saveError,  setSaveError]  = useState(null)

  // Picture generation state: 'idle' | 'generating' | 'done' | 'error'
  const [picState,   setPicState]   = useState('idle')
  const [picResult,  setPicResult]  = useState(null)  // { succeeded, failed, skipped }

  // AI highlights generation state: 'idle' | 'loading' | 'done' | 'error'
  const [smartState, setSmartState] = useState('idle')
  const [smartMsg,   setSmartMsg]   = useState('')

  // Which question is open: 'delete' | 'pictures' | 'throwaway' | 'overwrite'
  // | { format } (change the type) | null.
  const [pendingConfirm, setPendingConfirm] = useState(null)
  const [deleting, setDeleting] = useState(false)

  // Changes kept on this device from last time: null | 'restored' | 'fresh'
  // (a new note) | 'conflict' (the note was changed since; not opened).
  const [waiting,  setWaiting]  = useState(null)
  const [keptHere, setKeptHere] = useState(true)
  const [checking, setChecking] = useState(false) // show what stops it going live
  const [publishing, setPublishing] = useState(false)
  // Remounts the block and text editors when the form is filled from outside.
  const [formKey, setFormKey] = useState(0)

  // Every edit counts up; a save remembers the count it stored. Different
  // counts mean there are edits not stored yet, even ones made mid-save.
  const saveTimeoutRef = useRef(null)
  const editSeqRef     = useRef(0)
  const savedSeqRef    = useRef(0)
  const isDirty = () => editSeqRef.current !== savedSeqRef.current
  const locked  = picState === 'generating'
  const live    = status === NOTE_STATUS.PUBLISHED
  const liveRef = useRef(live)
  liveRef.current = live
  // Set once the note is live: what was typed then is compared with the stored
  // note before it is saved to the draft it becomes again.
  const heldRef = useRef(false)
  if (live) heldRef.current = true

  const isLegacySlides = noteFormat === NOTE_FORMAT.SLIDES
    || (note && !note.noteFormat && Array.isArray(note.slides) && note.slides.length > 0)
  // AI visual slide-notes: not editable here (regenerate to change content),
  // but previewable and publishable via the standard toggle.
  const isVisual = noteFormat === NOTE_FORMAT.VISUAL

  // The id this editor created itself. The form already holds that note, and
  // may hold newer edits, so the copy that loads after it is not put back in.
  const createdIdRef = useRef(null)
  const docIdRef     = useRef(id || null)

  // What is stored: its type, and a mark of its words (noteDraftCore).
  const storedFormatRef = useRef(null)
  const storedSigRef    = useRef('')
  const draftKey = noteDraftKey(currentUser?.uid, docId)

  const fillForm = useCallback((form) => {
    setTitle(form.title || '')
    setSubject(form.subject || '')
    setGrade(form.grade ? Number(form.grade) : 4)
    setTerm(form.term == null ? null : Number(form.term))
    setWeek(form.week == null ? null : Number(form.week))
    setNoteFormat(form.noteFormat)
    setContent(form.content || '')
    setBlocks(form.blocks || [])
    setFileMeta(form.fileMeta || null)
    if (form.assetBatchId) setAssetBatchId(form.assetBatchId)
    setFormKey((n) => n + 1)
  }, [])

  const fillFromNote = useCallback((stored) => {
    docIdRef.current = stored.id
    savedSeqRef.current = editSeqRef.current
    storedFormatRef.current = formatOf(stored)
    storedSigRef.current = noteSignature(stored)
    heldRef.current = false
    setReadable(learnersCanOpen(stored))
    setLoadedId(stored.id)
    setDocId(stored.id)
    setStatus(stored.status || NOTE_STATUS.DRAFT)
    setSaveState('idle')
    setChecking(false)
    fillForm({
      ...stored,
      noteFormat: formatOf(stored),
      blocks: coerceStudyBlocks(stored.blocks),
      fileMeta: stored.fileUrl ? {
        url: stored.fileUrl,
        fileName: stored.fileName,
        size: stored.fileSize,
        storagePath: stored.storagePath,
        updatedAt: stored.updatedAt,
      } : null,
      // Reuse the doc's existing batch id; only generate one if this is an
      // older lesson that never had inline assets (rare).
      assetBatchId: stored.assetBatchId || makeAssetBatchId(),
    })
  }, [fillForm])

  // Hydrate the form when the note loads, then put back what was waiting on
  // this device. A note changed since those edits were made is shown as it is,
  // and the edits are offered instead of being laid over it.
  useEffect(() => {
    if (!note || note.id === createdIdRef.current) return
    fillFromNote(note)
    const key = noteDraftKey(currentUser?.uid, note.id)
    let draft = readNoteDraft(key)
    if (draft && draftSignature({ ...draft.form, blocks: coerceStudyBlocks(draft.form.blocks) }) === storedSigRef.current) {
      removeNoteDraft(key) // its save had landed
      draft = null
    }
    if (draft && draft.base !== storedSigRef.current) {
      if (writeNoteDraft(olderDraftKey(key), draft)) removeNoteDraft(key)
    }
    if (!draft || draft.base !== storedSigRef.current) {
      setWaiting(readNoteDraft(olderDraftKey(key)) ? 'conflict' : null)
      return
    }
    takeOverNoteDraft(key, draft)
    fillForm(draft.form)
    editSeqRef.current += 1
    setWaiting('restored')
  }, [note, fillFromNote, fillForm, currentUser?.uid])

  // A new note that was started and never saved.
  const freshCheckedRef = useRef(false)
  useEffect(() => {
    if (!isNew || freshCheckedRef.current || !currentUser?.uid) return
    freshCheckedRef.current = true
    const key = noteDraftKey(currentUser.uid, null)
    const draft = readNoteDraft(key)
    if (!draft || editSeqRef.current > 0) return
    takeOverNoteDraft(key, draft)
    fillForm(draft.form)
    editSeqRef.current += 1
    setWaiting('fresh')
  }, [isNew, currentUser?.uid, fillForm])

  // Another tab or another admin may publish this note while it is open here.
  // From then on typing must not reach learners, so follow the status.
  useEffect(() => (docId ? watchNoteStatus(docId, setStatus) : undefined), [docId])

  // ── save logic ──────────────────────────────────────────────────────
  const ready   = isNew || loadedId === id
  const missing = [!title.trim() && 'a title', !subject && 'a subject'].filter(Boolean).join(' and ')
  const canSave = ready && title.trim() && subject && grade && currentUser?.uid && !isLegacySlides

  // Refs that mirror canSave / saveOnce so the autosave timer reads the
  // latest values when it fires, not the snapshot from when it was scheduled.
  // Without this, logging out within the 1.5 s debounce window leaves canSave
  // stale-true, and the timer saves against a logged-out user.
  const canSaveRef  = useRef(canSave)
  const saveOnceRef = useRef()
  const inFlightRef = useRef(null)  // the save now running, as a promise
  const queuedRef   = useRef(false) // another save was asked for meanwhile
  const deletedRef  = useRef(false)
  const mountedRef  = useRef(true)
  // Pictures are being made on the server, or may still be: see makePictures.
  const makingPicturesRef   = useRef(false)
  const picturesPendingRef  = useRef(false)
  const publishingRef       = useRef(false)
  canSaveRef.current = canSave

  // ── changes waiting on this device ──────────────────────────────────
  // What was typed is kept here until it is stored. Only a new note that is
  // being created is not: its first save waits on this device by itself, and a
  // draft beside it would make the note a second time.
  const dirty = isDirty()
  const form = useMemo(
    () => ({ title, subject, grade, term, week, noteFormat, content, blocks, fileMeta, assetBatchId }),
    [title, subject, grade, term, week, noteFormat, content, blocks, fileMeta, assetBatchId],
  )
  const formRef = useRef(form)
  formRef.current = form
  const draftPayload = useMemo(() => (
    dirty && ready && currentUser?.uid && !isLegacySlides && (docId || !canSave) ? { key: draftKey, form } : null
  ), [dirty, ready, currentUser?.uid, isLegacySlides, docId, canSave, draftKey, form])
  const draftWrite = useDebouncedDraftWrite({
    payload: draftPayload,
    write: ({ key, form }) => setKeptHere(writeNoteDraft(key, buildNoteDraft({ base: storedSigRef.current, form }))),
  })
  const dropDraft = (...keys) => {
    draftWrite.cancel()
    keys.forEach(removeOwnNoteDraft)
    setKeptHere(true)
    setWaiting(null)
  }

  // The stored note was changed since this form was filled: show it as it is
  // now, with anything typed here kept on the device and offered. False when
  // the device could not keep it; the form then stays as it is.
  const showNewest = (stored) => {
    const unsent = isDirty()
    const draft = buildNoteDraft({ base: storedSigRef.current, form: formRef.current })
    if (unsent && !writeNoteDraft(olderDraftKey(draftKey), draft)) { setKeptHere(false); setSaveState('idle'); return false }
    dropDraft(draftKey)
    fillFromNote(stored)
    setWaiting(readNoteDraft(olderDraftKey(draftKey)) ? 'conflict' : null)
    return true
  }

  const problems = checking ? publishProblems({
    title, subject, noteFormat, content, blocks, fileUrl: fileMeta?.url, slides: note?.slides, deck: note?.deck,
  }) : null
  // Checks the form as it stands now; true when learners may have it.
  const readyForLearners = () => {
    const found = publishProblems({
      title, subject, noteFormat, content, blocks, fileUrl: fileMeta?.url, slides: note?.slides, deck: note?.deck,
    })
    setChecking(found.length > 0)
    if (found.length) window.scrollTo?.({ top: 0, behavior: 'smooth' })
    return found.length === 0
  }

  // Set only while the admin's own "Update the live note" runs: the mark of the
  // stored note it may replace. Every other save refuses a note that is live.
  const mayReplaceRef = useRef(null)
  const newerSigRef = useRef(null) // the version somebody else saved since
  const checkStored = (stored) => {
    if (stored.status === NOTE_STATUS.PUBLISHED && mayReplaceRef.current == null) {
      throw Object.assign(new Error('The note is live now.'), { code: 'note-live' })
    }
    const mark = noteSignature(stored)
    if (mayReplaceRef.current == null && heldRef.current && mark !== storedSigRef.current) {
      throw Object.assign(new Error('The note was changed while it was live.'), { code: 'note-newer', stored })
    }
    if (mayReplaceRef.current != null && mark !== mayReplaceRef.current) {
      newerSigRef.current = mark
      throw Object.assign(new Error('The note was changed meanwhile.'), { code: 'note-changed' })
    }
  }

  // Resolves true once the form as it stood is stored.
  const saveOnce = async () => {
    if (!canSave || deletedRef.current) return false
    const seq = editSeqRef.current
    setSaveState('saving')
    setSaveError(null)

    try {
      // assetBatchId is generated on mount for new notes (so inline image
      // uploads work pre-save). Worst case we still defensively generate
      // one here.
      const batchId = assetBatchId || makeAssetBatchId()
      if (!assetBatchId) setAssetBatchId(batchId)

      // A type with nothing in it yet does not replace the words already
      // stored: until something is written there, the note stays what it was.
      const stored = storedFormatRef.current
      const saveAs = stored && stored !== noteFormat
        && !hasNoteContent(noteFormat, { content, blocks, fileUrl: fileMeta?.url }) ? stored : noteFormat

      let studyBlocks = saveAs === NOTE_FORMAT.STUDY ? coerceStudyBlocks(blocks) : null
      if (studyBlocks && picturesPendingRef.current && docIdRef.current) {
        // A picture run ended badly here but may have finished on the server.
        const fresh = await getNote(docIdRef.current)
        studyBlocks = withStoredPictures(studyBlocks, fresh?.blocks)
        setBlocks((cur) => withStoredPictures(cur, fresh?.blocks))
      }

      const payload = {
        title,
        subject,
        grade,
        term,
        week,
        noteFormat:  saveAs,
        content:     saveAs === NOTE_FORMAT.RICH_TEXT ? content : '',
        blocks:      studyBlocks,
        excerpt:     saveAs === NOTE_FORMAT.RICH_TEXT ? buildExcerpt(content)
                     : saveAs === NOTE_FORMAT.STUDY ? buildStudyExcerpt(blocks) : '',
        fileUrl:     saveAs === NOTE_FORMAT.FILE ? (fileMeta?.url || null) : null,
        fileName:    saveAs === NOTE_FORMAT.FILE ? (fileMeta?.fileName || null) : null,
        storagePath: saveAs === NOTE_FORMAT.FILE ? (fileMeta?.storagePath || null) : null,
        fileSize:    saveAs === NOTE_FORMAT.FILE ? (fileMeta?.size || null) : null,
        assetBatchId: batchId,
        // A shipped note edited here is the admin's from now on: the notes
        // import leaves its content alone (lib/seedImport.js).
        ...(note?.seedKey ? { seedEditedAt: Date.now() } : {}),
      }

      // Block a write that would exceed Firestore's per-document limit. The
      // helper measures the same coerced blocks we're about to save.
      if (saveAs === NOTE_FORMAT.STUDY && isStudyBlocksOverSize(payload.blocks)) {
        setSaveError({ tooLarge: true, message: 'This note is too long to save. Split it into two notes.' })
        setSaveState('error')
        return false
      }

      if (!docIdRef.current) {
        const newId = await createNote({
          ...payload,
          createdBy: currentUser.uid,
        })
        docIdRef.current = newId
        dropDraft(draftKey) // the new note is stored; do not offer it again
        createdIdRef.current = newId
        setDocId(newId)
        setLoadedId(newId)
        // Not if the author has already left the editor.
        if (mountedRef.current) navigate(`/admin/lessons/${newId}/edit`, { replace: true, state: location.state })
      } else {
        await saveNote(docIdRef.current, payload, checkStored)
      }
      savedSeqRef.current = seq
      storedFormatRef.current = saveAs
      storedSigRef.current = noteSignature(payload)
      heldRef.current = liveRef.current
      setReadable(learnersCanOpen(payload))
      // The stored note no longer holds the file, and the server removes it.
      if (stored === NOTE_FORMAT.FILE && saveAs !== NOTE_FORMAT.FILE) setFileMeta(null)
      if (!isDirty()) dropDraft(draftKey, noteDraftKey(currentUser.uid, docIdRef.current))
      setSaveState(isDirty() ? 'idle' : 'saved')
      return true
    } catch (err) {
      if (err?.code === 'note-newer') { showNewest(err.stored); return false }
      if (err?.code === 'note-live') setStatus(NOTE_STATUS.PUBLISHED)
      if (err?.code === 'note-live' || err?.code === 'note-changed') { setSaveState('idle'); return false }
      console.error('save failed', err)
      setSaveError(err)
      setSaveState('error')
      return false
    }
  }

  saveOnceRef.current = saveOnce

  // One save at a time: a second one started while the first is creating the
  // note would create it twice. It waits, then saves what is newer.
  const performSave = useCallback(() => {
    if (inFlightRef.current) { queuedRef.current = true; return inFlightRef.current }
    const run = (async () => {
      let ok
      do {
        queuedRef.current = false
        ok = await saveOnceRef.current()
      } while (ok && queuedRef.current && editSeqRef.current !== savedSeqRef.current)
      return ok
    })().finally(() => { inFlightRef.current = null })
    inFlightRef.current = run
    return run
  }, [])

  // Leaving, closing or hiding the page saves waiting edits now instead of
  // dropping the timer that would have.
  useEffect(() => {
    mountedRef.current = true
    const flush = () => {
      if (editSeqRef.current === savedSeqRef.current || !canSaveRef.current) return
      if (deletedRef.current || makingPicturesRef.current) return
      if (liveRef.current || publishingRef.current) return // kept on this device
      performSave()
    }
    const onHide = () => { if (document.visibilityState === 'hidden') flush() }
    window.addEventListener('pagehide', flush)
    window.addEventListener('online', flush)
    document.addEventListener('visibilitychange', onHide)
    return () => {
      mountedRef.current = false
      window.removeEventListener('pagehide', flush)
      window.removeEventListener('online', flush)
      document.removeEventListener('visibilitychange', onHide)
      flush()
    }
  }, [performSave])

  // Autosave: debounce 1.5 s after the last edit. The timer body reads from
  // refs so a logout (or any other canSave change) within the debounce window
  // is honored, not papered over with the value captured at schedule time.
  useEffect(() => {
    if (editSeqRef.current === savedSeqRef.current) return
    clearTimeout(saveTimeoutRef.current)
    saveTimeoutRef.current = setTimeout(() => {
      if (editSeqRef.current === savedSeqRef.current || liveRef.current || publishingRef.current) return
      if (canSaveRef.current && !makingPicturesRef.current) performSave()
    }, AUTOSAVE_DELAY_MS)
    return () => clearTimeout(saveTimeoutRef.current)
    // `status` and `publishing`: edits held back while the note was live, or was
    // being published, are saved once it is a draft again.
  }, [title, subject, grade, term, week, content, blocks, noteFormat, fileMeta, status, publishing, performSave])

  const markDirty = () => { editSeqRef.current += 1; setSaveState('idle') }

  // ── learners ────────────────────────────────────────────────────────
  // `over` is the mark of the version this one may replace.
  const storeLive = async (over) => {
    newerSigRef.current = null
    mayReplaceRef.current = over
    try { return await performSave() } finally { mayReplaceRef.current = null }
  }
  const writeLiveNote = async (over) => {
    setPendingConfirm(null)
    const ok = await storeLive(over)
    if (newerSigRef.current) setPendingConfirm('overwrite')
    else if (ok) toast.success('The live note is updated. Learners see it now.')
    else toast.error('Could not update the live note. Your changes are kept on this device.')
  }

  const updateLiveNote = async () => {
    if (readyForLearners()) await writeLiveNote(storedSigRef.current)
  }

  // Before "Publish": the note must be ready and stored, because from the
  // moment it is live nothing saves by itself.
  const beforePublish = async () => {
    // From here to publishSettled nothing saves by itself.
    publishingRef.current = true
    setPublishing(true)
    if (!isLegacySlides) {
      if (!readyForLearners()) return false
      await inFlightRef.current
      const fresh = await getNote(docIdRef.current)
      if (fresh && noteSignature(fresh) !== storedSigRef.current) {
        toast.error(showNewest(fresh)
          ? 'This note was changed somewhere else, so it was not published. This is the newest version. Check it, then publish.'
          : 'This note was changed somewhere else, so it was not published. This device is too full to keep your changes: copy them, then open the note again.')
        return false
      }
      if (isDirty() || inFlightRef.current) {
        if (!(await performSave()) || isDirty()) {
          toast.error('Could not save your latest changes, so the note was not published. Try again.')
          return false
        }
      }
    }
    return true
  }
  const publishSettled = () => { publishingRef.current = false; setPublishing(false) }

  const throwAwayChanges = async () => {
    setPendingConfirm(null)
    if (!docIdRef.current) {
      dropDraft(draftKey)
      savedSeqRef.current = editSeqRef.current
      setSaveState('idle')
      setChecking(false)
      fillForm({ noteFormat: NOTE_FORMAT.STUDY, blocks: blankStudyBlocks(), assetBatchId: makeAssetBatchId() })
      return
    }
    try {
      const fresh = await getNote(docIdRef.current)
      if (!fresh) throw new Error('missing')
      dropDraft(draftKey)
      if (waiting === 'conflict') removeNoteDraft(olderDraftKey(draftKey))
      fillFromNote(fresh)
      toast.success('Your changes were thrown away.')
    } catch {
      toast.error('Could not load the note, so your changes are still here. Try again.')
    }
  }

  const openWaitingChanges = () => {
    setPendingConfirm(null)
    const draft = readNoteDraft(olderDraftKey(draftKey))
    if (!draft) { setWaiting(null); return }
    removeNoteDraft(olderDraftKey(draftKey))
    fillForm(draft.form)
    markDirty()
    setWaiting('restored')
  }

  // ── the type of note ────────────────────────────────────────────────
  const formContent = { content, blocks, fileUrl: fileMeta?.url }
  const changeFormat = (next) => {
    setPendingConfirm(null)
    setNoteFormat(next)
    // Looking at another type changes nothing. It counts as an edit once that
    // type has words of its own that are not what is stored.
    if (docIdRef.current && next !== storedFormatRef.current && hasNoteContent(next, formContent)) markDirty()
  }
  const askFormat = (next) => {
    if (next === noteFormat) return
    if (hasNoteContent(noteFormat, formContent) && !hasNoteContent(next, formContent)) setPendingConfirm({ format: next })
    else changeFormat(next)
  }
  const keptFormat = docId && storedFormatRef.current && storedFormatRef.current !== noteFormat
    && !hasNoteContent(noteFormat, formContent) ? storedFormatRef.current : null

  const quizPath = () => {
    const params = new URLSearchParams()
    if (title.trim())  params.set('title',   `${title.trim()} — Quiz`)
    if (subject)       params.set('subject', subject)
    if (grade)         params.set('grade',   String(grade))
    // The note's title doubles as the quiz's topic seed when the AI/import
    // flows look for one — tweakable in the editor afterwards.
    if (title.trim())  params.set('topic',   title.trim())
    return `/admin/quizzes/new?${params.toString()}`
  }

  const handleDelete = () => {
    if (docId) setPendingConfirm('delete')
  }

  const performDelete = async () => {
    setDeleting(true)
    deletedRef.current = true // no save may follow the delete
    try {
      await inFlightRef.current
      await deleteNote(docIdRef.current)
      dropDraft()
      ;[draftKey, olderDraftKey(draftKey)].forEach(removeNoteDraft)
      savedSeqRef.current = editSeqRef.current
      toast.success(`“${title.trim() || 'The note'}” is deleted.`)
      navigate(listPath, { replace: true })
    } catch (err) {
      deletedRef.current = false
      console.error('delete failed', err)
      toast.error('Could not delete the note. Try again.')
    } finally {
      setDeleting(false)
      setPendingConfirm(null)
    }
  }

  const missingPictures = noteFormat === NOTE_FORMAT.STUDY
    ? blocks.filter(b => b && b.type === 'picture' && !b.url).length : 0

  const handleGeneratePictures = () => {
    if (!docId || !missingPictures) return
    // The pictures go onto the stored note. Storing these edits first would
    // put half-finished words in front of learners.
    if (live && isDirty()) { toast.error('Update the live note first, then make the pictures.'); return }
    setPendingConfirm('pictures')
  }

  const performGeneratePictures = async () => {
    setPendingConfirm(null)
    setPicState('generating')
    setPicResult(null)
    // The server writes the pictures into the STORED note, so store the latest
    // edits first, and take no more until it is done (the form is locked):
    // a save meanwhile would put the picture blocks back without pictures.
    const stored = isDirty() || inFlightRef.current || note?.seedKey
      ? await (live ? storeLive(storedSigRef.current) : performSave()) : true
    if (!stored) {
      setPicState('error')
      setPicResult({ error: 'Your latest edits could not be saved, so no pictures were made. Save the note and try again.' })
      return
    }
    makingPicturesRef.current = true
    try {
      const res = await generateNotePicturesCallable({ noteId: docId })
      const data = res.data || {}
      setPicResult(data)
      setPicState('done')
      // Reload the note to reflect the new block.url values written by the function.
      if (mountedRef.current) window.location.reload()
    } catch (err) {
      console.error('generateNotePictures failed', err)
      // Some pictures may be stored already, or still be on their way (a lost
      // connection does not stop the server): saveOnce brings them in.
      picturesPendingRef.current = true
      makingPicturesRef.current = false
      try {
        const fresh = await getNote(docIdRef.current)
        if (fresh && !isDirty()) fillFromNote(fresh)
        else setBlocks((cur) => withStoredPictures(cur, fresh?.blocks))
      } catch { /* the next save looks again */ }
      setPicState('error')
      setPicResult({ error: 'The pictures could not all be made. Any that were finished are in the note.' })
    }
  }

  const onGenerateHighlights = async () => {
    if (!docId) { setSmartMsg('Save the note first.'); setSmartState('error'); return }
    setSmartState('loading'); setSmartMsg('')
    try {
      const { highlights, sections } = await generateNoteSmart(docId)
      const nB = highlights ? Object.keys(highlights).length : 0
      const nS = Array.isArray(sections) ? sections.length : 0
      setSmartMsg(`Generated highlights for ${nB} block${nB === 1 ? '' : 's'} and summaries for ${nS} section${nS === 1 ? '' : 's'}.`); setSmartState('done')
    } catch (e) { setSmartMsg(smartErrorMessage(e)); setSmartState('error') }
  }

  const named = title.trim() ? `“${title.trim()}”` : 'this note'
  const question = !pendingConfirm ? null : pendingConfirm === 'delete' ? {
    title: `Delete ${named}?`,
    message: live && readable
      ? 'Learners are reading this note now. It disappears for them, with its pictures, and cannot be brought back.'
      : 'The note and its pictures are deleted. This cannot be undone.',
    yes: 'Delete', danger: true, go: performDelete,
  } : pendingConfirm === 'pictures' ? {
    title: `Make ${missingPictures} picture${missingPictures === 1 ? '' : 's'}?`,
    message: `This costs about $${(missingPictures * PICTURE_COST_USD).toFixed(2)} and can take a minute or two for each picture. Pictures already in the note stay as they are.${live ? ' Learners see the new pictures as soon as they are made, so check them right after.' : ''}`,
    yes: 'Make the pictures', go: performGeneratePictures,
  } : pendingConfirm === 'throwaway' ? {
    title: docId ? 'Throw away your changes?' : 'Start again?',
    message: docId
      ? 'The note goes back to the saved version. What you changed is lost.'
      : 'What you wrote in this new note is lost.',
    yes: docId ? 'Throw away' : 'Start again', danger: true, go: throwAwayChanges,
  } : pendingConfirm === 'openold' ? {
    title: 'Open your older changes?',
    message: 'They replace what you have just typed here.',
    yes: 'Open them', danger: true, go: openWaitingChanges,
  } : pendingConfirm === 'overwrite' ? {
    title: 'This note was changed since you opened it',
    message: 'If you go on, your version replaces the newer one for learners.',
    yes: 'Use my version', danger: true, go: () => writeLiveNote(newerSigRef.current),
  } : {
    title: `Change to ${FORMAT_NAMES[pendingConfirm.format]}?`,
    message: `The ${FORMAT_NAMES[noteFormat] || 'note'} you have now stays${live ? ' for learners' : ''} until ${pendingConfirm.format === NOTE_FORMAT.FILE ? 'you add a file' : 'you write something'} in the new type${live ? ' and update the live note' : ''}. After that it is replaced.`,
    yes: 'Change', go: () => changeFormat(pendingConfirm.format),
  }

  if (!ready && !loading && !(note && note.id !== loadedId)) {
    return (
      <div className="notes-studio notes-studio--soft min-h-screen flex flex-col items-center justify-center gap-3 p-6 text-center" role="alert">
        <p className="text-neutral-900 font-medium">Could not load this note.</p>
        <p className="text-sm text-neutral-600">Check your connection. It may also have been deleted.</p>
        <div className="flex gap-2">
          <button type="button" onClick={refresh} className="text-sm px-3 py-1.5 rounded-lg bg-[var(--accent)] text-white">Try again</button>
          <button type="button" onClick={goToList} className="text-sm px-3 py-1.5 rounded-lg border border-neutral-200 text-neutral-800">All notes</button>
        </div>
      </div>
    )
  }
  if (!ready) {
    return (
      <div className="min-h-screen flex items-center justify-center text-neutral-500">
        <Loader2 size={20} className="animate-spin" />
      </div>
    )
  }

  return (
    <div className="notes-studio notes-studio--soft min-h-full">
      <SeoHelmet title={title || (isNew ? 'New note' : 'Edit note')} noIndex />
      <main className="max-w-5xl mx-auto px-5 py-6">
        <div className="flex items-center justify-between mb-6 flex-wrap gap-3">
          <Link
            to={listPath}
            onClick={(e) => {
              if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
              e.preventDefault()
              goToList()
            }}
            className="min-h-[40px] inline-flex items-center gap-1.5 text-sm text-neutral-600 hover:text-neutral-900 transition"
          >
            <ArrowLeft size={15} /> All notes
          </Link>

          <div className="flex items-center gap-2 flex-wrap">
            <SaveIndicator
              state={saveState} error={saveError} dirty={dirty} live={live} kept={keptHere}
              missing={missing && !isLegacySlides ? `Add ${missing}.` : ''}
            />

            <StatusPill status={status} />

            {!isLegacySlides && (live ? (
              <button
                type="button"
                onClick={updateLiveNote}
                disabled={!dirty || saveState === 'saving' || locked}
                className="min-h-[40px] text-sm px-3 rounded-lg text-white font-medium inline-flex items-center gap-1.5 disabled:opacity-50"
                style={{ backgroundColor: '#047857' }}
              >
                <Save size={14} /> Update the live note
              </button>
            ) : (
              <button
                type="button"
                onClick={performSave}
                disabled={!canSave || saveState === 'saving' || locked}
                className={`${headerBtn} border-neutral-200 text-neutral-900 hover:bg-neutral-50`}
              >
                <Save size={14} /> Save draft
              </button>
            ))}

            {!isNew && (
              <PublishToggle
                noteId={docId}
                title={title.trim()}
                status={status}
                disabled={locked || deleting}
                beforePublish={beforePublish}
                onSettled={publishSettled}
                onChange={setStatus}
              />
            )}

            {!isNew && !isLegacySlides && (canSave ? (
              <Link
                to={quizPath()}
                className="min-h-[40px] text-sm px-3 rounded-lg bg-[var(--accent)] text-white hover:opacity-90 transition inline-flex items-center gap-1.5"
                title="Open the quiz creator with this note's grade and subject filled in"
              >
                <ListChecks size={14} /> Create quiz from these notes
              </Link>
            ) : null)}

            {!isNew && (missingPictures > 0 || picState === 'generating') && (
              <button
                type="button"
                onClick={handleGeneratePictures}
                disabled={picState === 'generating'}
                className={`${headerBtn} border-violet-200 text-violet-700 hover:bg-violet-50`}
              >
                {picState === 'generating'
                  ? <><Loader2 size={14} className="animate-spin" /> Making the pictures…</>
                  : <><ImageIcon size={14} /> Make the missing pictures ({missingPictures})</>}
              </button>
            )}
            {picState === 'done' && picResult && (
              <span className="text-xs text-emerald-700">
                {picResult.succeeded ?? 0} made
                {picResult.failed ? `, ${picResult.failed} failed` : ''}
              </span>
            )}
            {picState === 'error' && picResult && (
              <span className="text-xs text-red-600" role="alert">{picResult.error}</span>
            )}

            {!isNew && noteFormat === NOTE_FORMAT.STUDY && (
              <div className="inline-flex items-center gap-2">
                <button
                  type="button"
                  onClick={onGenerateHighlights}
                  disabled={smartState === 'loading' || !docId}
                  className="text-sm px-3 py-1.5 rounded-lg border border-neutral-200 hover:bg-neutral-50 inline-flex items-center gap-1.5 text-neutral-800 disabled:opacity-50"
                  title="Generate AI highlights for this study note"
                >
                  <Highlighter size={14} /> {smartState === 'loading' ? 'Generating…' : 'Generate AI highlights'}
                </button>
                {smartMsg && (
                  <span className={`text-xs ${smartState === 'error' ? 'text-red-600' : 'text-emerald-700'}`}>
                    {smartMsg}
                  </span>
                )}
              </div>
            )}

            {!isNew && (
              <button
                type="button"
                onClick={handleDelete}
                disabled={locked}
                className={`${headerBtn} border-red-200 text-red-600 hover:bg-red-50`}
              >
                <Trash2 size={14} /> Delete
              </button>
            )}
          </div>
        </div>

        {isLegacySlides && <LegacySlidesBanner />}

        <PublishProblems problems={problems} onClose={() => setChecking(false)} />
        {!isLegacySlides && (
          <WaitingChangesBanner
            kind={waiting}
            live={live}
            busy={!dirty || saveState === 'saving'}
            onUpdate={updateLiveNote}
            onOpen={() => (dirty ? setPendingConfirm('openold') : openWaitingChanges())}
            onDiscard={() => setPendingConfirm('throwaway')}
          />
        )}
        {live && !readable && !isLegacySlides && (
          <p className="text-sm text-red-800 bg-red-50 border border-red-200 rounded-xl p-3 mb-4">
            This note is published, but there is a problem. {cannotOpenWords(storedFormatRef.current)}
          </p>
        )}
        {live && readable && !waiting && !isLegacySlides && !isVisual && (
          <p className="text-sm text-neutral-700 bg-neutral-50 border border-neutral-200 rounded-xl p-3 mb-4">
            Learners are reading this note. What you change here reaches them only when you press “Update the live note”.
          </p>
        )}

        {note?.seedKey && !isLegacySlides && (
          <p className="text-sm text-neutral-700 bg-amber-50 border border-amber-200 rounded-xl p-3 mb-4">
            This note ships with ZedExams. Once you edit it here, your version stays and later updates to the shipped note are not added to it.
          </p>
        )}
        {locked && (
          <p className="text-sm text-violet-900 bg-violet-50 border border-violet-200 rounded-xl p-3 mb-4" role="status">
            Making the pictures. You can edit again when they are done.
          </p>
        )}

        <fieldset disabled={locked} className="min-w-0 border-0 p-0 m-0">
        <NoteMetaPanel
          title={title}     onTitleChange={(v)   => { if (!isLegacySlides) { setTitle(v);   markDirty() } }}
          subject={subject} onSubjectChange={(v) => { if (!isLegacySlides) { setSubject(v); markDirty() } }}
          grade={grade}     onGradeChange={(v)   => { if (!isLegacySlides) { setGrade(v);   markDirty() } }}
          term={term}       onTermChange={(v)    => { if (!isLegacySlides) { setTerm(v);    markDirty() } }}
          week={week}       onWeekChange={(v)    => { if (!isLegacySlides) { setWeek(v);    markDirty() } }}
        />

        {isVisual && (
          <div className="mt-4">
            <div className="bg-violet-50 border border-violet-200 rounded-xl p-4 mb-4 flex gap-3 items-start">
              <ImageIcon size={18} className="text-violet-700 mt-0.5 shrink-0" />
              <div className="text-sm text-violet-900">
                <strong>AI picture slides.</strong> You can look at the slides below. Learners cannot open picture
                slides yet, so they cannot be published. To change them, make new slides.
              </div>
            </div>
            <SlideNotesReader deck={note?.deck} />
          </div>
        )}

        {!isLegacySlides && !isVisual && (
          <>
            <div className="flex gap-1 p-1 bg-neutral-100 rounded-xl mb-4 max-w-xl">
              {FORMAT_TABS.map(({ format, icon, label }) => (
                <ToggleButton key={format} active={noteFormat === format} onClick={() => askFormat(format)} icon={icon} label={label} />
              ))}
            </div>
            {keptFormat && (
              <p className="text-sm text-neutral-700 -mt-1 mb-4" role="status">
                Nothing is written here yet, so the saved note is still the {FORMAT_NAMES[keptFormat] || 'old one'}.{' '}
                <button type="button" onClick={() => changeFormat(keptFormat)} className="font-medium underline min-h-[40px]">Change back</button>
              </p>
            )}

            {noteFormat === NOTE_FORMAT.STUDY ? (
              <StudyNoteEditor
                key={formKey}
                value={blocks}
                onChange={(next) => { setBlocks(next); markDirty() }}
                ownerUid={currentUser?.uid}
                assetBatchId={assetBatchId}
                subject={subject}
                grade={grade}
              />
            ) : noteFormat === NOTE_FORMAT.RICH_TEXT ? (
              <NoteEditor
                key={formKey}
                value={content}
                onChange={(v) => { setContent(v); markDirty() }}
                ownerUid={currentUser?.uid}
                assetBatchId={assetBatchId}
              />
            ) : (
              <NoteUploader
                ownerUid={currentUser?.uid}
                assetBatchId={assetBatchId}
                currentFile={fileMeta}
                onUploaded={(meta) => {
                  setFileMeta({ ...meta, updatedAt: new Date() })
                  markDirty()
                }}
                onError={(err) => toast.error(err.message)}
              />
            )}

            {!docId && (
              <p className="text-xs text-neutral-500 mt-4">
                Tip: file uploads activate after the first save. Fill in the title and subject above to enable them.
              </p>
            )}
          </>
        )}
        </fieldset>
      </main>

      <LeaveGuard
        when={dirty && !isLegacySlides && (live || !canSave || saveState === 'error')}
        up={listPath}
        title={live ? 'Leave without updating the live note?' : 'Leave before this note is saved?'}
        message={keptHere
          ? `Your changes are kept on this device, so you can finish them later.${live ? ' Learners still see the old words.' : ''}`
          : 'This device is full and could not keep your changes. If you leave now they are lost.'}
      />

      <ConfirmDialog
        open={Boolean(question)}
        title={question?.title}
        message={question?.message}
        confirmLabel={question?.yes}
        cancelLabel={question?.no}
        variant={question?.danger ? 'danger' : 'primary'}
        loading={deleting}
        onConfirm={question?.go}
        onCancel={() => setPendingConfirm(null)}
      />
    </div>
  )
}

const headerBtn = 'min-h-[40px] text-sm px-3 rounded-lg border transition inline-flex items-center gap-1.5 disabled:opacity-50'

const FORMAT_TABS = [
  { format: NOTE_FORMAT.STUDY,     icon: <Layout size={14} />,   label: 'Study note' },
  { format: NOTE_FORMAT.RICH_TEXT, icon: <FileText size={14} />, label: 'Rich text' },
  { format: NOTE_FORMAT.FILE,      icon: <Upload size={14} />,   label: 'Upload PDF / Word' },
]

function LegacySlidesBanner() {
  return (
    <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 mb-4 flex gap-3 items-start">
      <Layout size={18} className="text-amber-700 mt-0.5 shrink-0" />
      <div className="text-sm text-amber-900">
        <strong>This is a legacy slide-built lesson.</strong> The new Notes Studio editor doesn't
        support editing slide layouts. Learners can still view this lesson, and you can publish,
        unpublish, or delete it from here. To replace its content, delete and create a new note.
      </div>
    </div>
  )
}

function ToggleButton({ active, onClick, icon, label }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={`flex-1 min-h-[40px] text-sm px-2 sm:px-3 py-2 rounded-lg transition flex items-center justify-center gap-2 ${
        active ? 'bg-white shadow-sm font-medium text-neutral-900' : 'text-neutral-600 hover:text-neutral-800'
      }`}
    >
      {icon} {label}
    </button>
  )
}
