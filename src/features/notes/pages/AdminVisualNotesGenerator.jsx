// src/features/notes/pages/AdminVisualNotesGenerator.jsx
//
// /admin/lessons/visual/new — admin-only generator for AI visual slide-notes.
//
// Flow (the "direct admin flow"):
//   1. Admin fills grade / subject / topic.
//   2. "Generate" calls the `generateVisualNotes` Cloud Function, which writes
//      a PRIVATE draft to aiGenerations and returns the finished deck (text +
//      Recraft line-art illustrations). This can take ~30-60s.
//   3. The deck previews inline using the same SlideNotesReader the learner sees.
//      Its id goes in the address (?gen=), so a refresh or Back finds it again.
//   4. "Save as draft note" writes it into the lessons collection
//      (noteFormat='visual_slides') and hands off to the note editor. It cannot
//      be published there: learners have no page that opens slides.

import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { getFunctions, httpsCallable } from 'firebase/functions'
import app from '../../../firebase/config'

import {
  ArrowLeft, ImageIcon, Loader2, Save, AlertTriangle,
} from '../../../shared/components/icons'
import { useAuth } from '../../../contexts/AuthContext'
import { GRADES, SUBJECTS, NOTE_FORMAT } from '../../../config/curriculum'
import { createNote } from '../lib/firestore'
import { useGenerationInUrl } from '../../../hooks/useGenerationInUrl'
import ConfirmDialog from '../../../shared/components/ConfirmDialog'
import LeaveGuard from '../../../shared/components/LeaveGuard'
import TopicSubtopicPicker from '../../../shared/components/TopicSubtopicPicker'
import { SlideNotesReader } from '../components/SlideNotesReader'
import { friendlyMessage } from '../../../utils/friendlyErrors'
import SeoHelmet from '../../../shared/components/SeoHelmet'
import AiGenerationProgress from '../../../shared/components/AiGenerationProgress'
import '../styles/notes.css'
import { ensureNotesFonts } from '../lib/notesFonts'

ensureNotesFonts()

// Visual-notes generation runs Claude + up to ~10 sequential Recraft calls, so
// give the callable plenty of headroom (the function itself caps at 300s).
const functions = getFunctions(app, 'us-central1')
const generateVisualNotesCallable = httpsCallable(functions, 'generateVisualNotes', {
  timeout: 300_000,
})

// Map the client subject labels to the backend curriculum keys the
// generateVisualNotes function validates against.
const SUBJECT_LABEL_TO_KEY = {
  'English': 'english',
  'Integrated Science': 'integrated_science',
  'Mathematics': 'mathematics',
  'Social Studies': 'social_studies',
  'Expressive Art': 'expressive_arts',
  'Technology Studies': 'technology_studies',
  'Cinyanja': 'cinyanja',
  'Home Economics': 'home_economics',
}

const KEY_TO_SUBJECT_LABEL = Object.fromEntries(Object.entries(SUBJECT_LABEL_TO_KEY).map(([label, key]) => [key, label]))

const LANGUAGES = [
  ['english', 'English'],
  ['bemba', 'Bemba'],
  ['nyanja', 'Nyanja'],
  ['tonga', 'Tonga'],
  ['lozi', 'Lozi'],
]

export function AdminVisualNotesGenerator() {
  const navigate = useNavigate()
  const { currentUser } = useAuth()

  const [grade, setGrade] = useState(GRADES[0])
  const [subjectLabel, setSubjectLabel] = useState('')
  const [topic, setTopic] = useState('')
  const [subtopic, setSubtopic] = useState('')
  const [language, setLanguage] = useState('english')
  const [instructions, setInstructions] = useState('')

  const [phase, setPhase] = useState('idle')   // idle | generating | done | error
  const [deck, setDeck] = useState(null)
  const [generationId, setGenerationId] = useState(null)
  const [warning, setWarning] = useState('')
  const [errorMsg, setErrorMsg] = useState('')

  const [askNew, setAskNew] = useState(false)
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState('')

  const { restoring, openFailed, rememberGeneration, forgetGeneration } = useGenerationInUrl({
    tool: 'slide_notes',
    uid: currentUser?.uid,
    onRestore: (output, gen) => {
      const asked = gen.inputs || {}
      const madeFor = Number(String(asked.grade || '').replace(/\D/g, ''))
      if (madeFor) setGrade(madeFor)
      setSubjectLabel(KEY_TO_SUBJECT_LABEL[asked.subject] || '')
      setTopic(asked.topic || '')
      setSubtopic(asked.subtopic || '')
      if (asked.language) setLanguage(asked.language)
      setInstructions(asked.instructions || '')
      setDeck(output)
      setGenerationId(gen.id)
      setPhase('done')
    },
  })

  const subjectKey = SUBJECT_LABEL_TO_KEY[subjectLabel] || ''
  const canGenerate = Boolean(subjectKey) && topic.trim() && phase !== 'generating'

  const handleGenerate = async () => {
    setAskNew(false)
    if (!canGenerate) return
    setPhase('generating')
    setErrorMsg('')
    setWarning('')
    setDeck(null)
    setGenerationId(null)
    setSaveError('')
    forgetGeneration()
    try {
      const res = await generateVisualNotesCallable({
        grade: `G${grade}`,
        subject: subjectKey,
        topic: topic.trim(),
        subtopic: subtopic.trim(),
        language,
        instructions: instructions.trim(),
      })
      const data = res?.data || {}
      if (!data.deck || !Array.isArray(data.deck.slides) || data.deck.slides.length === 0) {
        setErrorMsg('No slides came back. Please try again.')
        setPhase('error')
        return
      }
      setDeck(data.deck)
      setGenerationId(data.generationId || null)
      rememberGeneration(data.generationId)
      setWarning(data.warning || '')
      setPhase('done')
    } catch (err) {
      console.error('generateVisualNotes failed', err)
      setErrorMsg(friendlyMessage(err, 'The slides could not be made. Please try again.'))
      setPhase('error')
    }
  }

  const handleSaveDraft = async () => {
    if (!deck || !currentUser?.uid) return
    setSaving(true)
    setSaveError('')
    try {
      const hero = deck.slides.find((s) => s.type === 'hero')
      const newId = await createNote({
        title: deck.header?.title || topic.trim(),
        subject: subjectLabel,
        grade: String(grade),
        noteFormat: NOTE_FORMAT.VISUAL,
        deck,
        sourceGenerationId: generationId,
        excerpt: hero?.subtitle || '',
        createdBy: currentUser.uid,
      })
      // Replaced, so Back does not offer to save the same slides twice.
      navigate(`/admin/lessons/${newId}/edit`, { replace: true })
    } catch (err) {
      console.error('save visual note failed', err)
      setSaveError('Could not save the note. The slides are still here. Try again.')
      setSaving(false)
    }
  }

  return (
    <div className="notes-studio notes-studio--soft min-h-full">
      <SeoHelmet title="Make picture slides" noIndex />
      <main className="w-full px-5 py-6">
        <div className="flex items-center justify-between mb-6 flex-wrap gap-3">
          <Link
            to="/admin/lessons"
            className="min-h-[40px] inline-flex items-center gap-1.5 text-sm text-neutral-600 hover:text-neutral-900 transition"
          >
            <ArrowLeft size={15} /> All notes
          </Link>
          {phase === 'done' && deck && (
            <button
              onClick={handleSaveDraft}
              disabled={saving}
              className="admin-game-btn-primary min-h-[44px] text-sm"
            >
              {saving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
              Save as draft note
            </button>
          )}
        </div>

        <h1 className="font-display text-3xl mb-1 text-neutral-900 inline-flex items-center gap-2">
          <ImageIcon size={22} className="text-[var(--accent)]" /> Make picture slides
        </h1>
        <p className="text-sm text-neutral-500 mb-6">
          Slides with pictures for one topic. Check them below, then save them as a draft note. Learners cannot open
          picture slides yet, so they cannot be published.
        </p>

        <div className="bg-white rounded-2xl border border-neutral-200 p-5 mb-6 grid gap-4 sm:grid-cols-2">
          <Field label="Grade">
            <select
              value={grade}
              onChange={(e) => setGrade(Number(e.target.value))}
              className="w-full min-h-[44px] rounded-lg border border-neutral-200 bg-white px-3 py-2 text-sm text-neutral-900"
            >
              {GRADES.map((g) => <option key={g} value={g}>Grade {g}</option>)}
            </select>
          </Field>

          <Field label="Subject">
            <select
              value={subjectLabel}
              onChange={(e) => setSubjectLabel(e.target.value)}
              className="w-full min-h-[44px] rounded-lg border border-neutral-200 bg-white px-3 py-2 text-sm text-neutral-900"
            >
              <option value="" disabled>Choose a subject…</option>
              {SUBJECTS
                .filter((s) => SUBJECT_LABEL_TO_KEY[s.label])
                .map((s) => <option key={s.id} value={s.label}>{s.label}</option>)}
            </select>
          </Field>

          <TopicSubtopicPicker
            grade={`G${grade}`}
            subject={subjectKey}
            topic={topic}
            subtopic={subtopic}
            onChangeTopic={setTopic}
            onChangeSubtopic={setSubtopic}
            topicLabel="Topic *"
            topicPlaceholder="e.g. The Circulatory System"
            subtopicPlaceholder="e.g. How blood moves around the body"
            inputClassName="w-full min-h-[44px] rounded-lg border border-neutral-200 bg-white px-3 py-2 text-sm text-neutral-900"
            labelClassName="text-xs font-medium text-neutral-600"
          />

          <Field label="Language">
            <select
              value={language}
              onChange={(e) => setLanguage(e.target.value)}
              className="w-full min-h-[44px] rounded-lg border border-neutral-200 bg-white px-3 py-2 text-sm text-neutral-900"
            >
              {LANGUAGES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          </Field>

          <Field label="Extra instructions (optional)">
            <input
              value={instructions}
              onChange={(e) => setInstructions(e.target.value)}
              placeholder="e.g. focus on real Zambian examples"
              className="w-full min-h-[44px] rounded-lg border border-neutral-200 bg-white px-3 py-2 text-sm text-neutral-900"
            />
          </Field>

          <div className="sm:col-span-2 flex items-center gap-3">
            <button
              onClick={() => (deck ? setAskNew(true) : handleGenerate())}
              disabled={!canGenerate}
              className="admin-game-btn-primary min-h-[44px] text-sm"
            >
              {phase === 'generating'
                ? <><Loader2 size={14} className="animate-spin" /> Making them…</>
                : <><ImageIcon size={14} /> {deck ? 'Make new slides' : 'Make the slides'}</>}
            </button>
          </div>
        </div>

        {restoring && (
          <p className="text-sm text-neutral-600 mb-6 inline-flex items-center gap-2" role="status">
            <Loader2 size={14} className="animate-spin" /> Opening your last slides…
          </p>
        )}
        {openFailed && phase === 'idle' && (
          <p className="text-sm text-neutral-600 mb-6" role="status">Your last slides could not be opened. You can make new ones.</p>
        )}

        {phase === 'error' && errorMsg && (
          <div className="bg-red-50 border border-red-200 rounded-xl p-4 mb-6 flex gap-2 items-start text-sm text-red-800">
            <AlertTriangle size={16} className="mt-0.5 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {warning && phase === 'done' && (
          <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 mb-6 flex gap-2 items-start text-sm text-amber-900">
            <AlertTriangle size={16} className="mt-0.5 shrink-0" />
            <span>{warning}</span>
          </div>
        )}

        {saveError && (
          <div className="bg-red-50 border border-red-200 rounded-xl p-4 mb-6 text-sm text-red-800">
            {saveError}
          </div>
        )}

        {phase === 'generating' && (
          <div className="min-h-[30vh]">
            <AiGenerationProgress
              variant="card"
              running
              title="Making your slides. It can take a few minutes."
              preset={['reading', 'curriculum', 'content', 'diagrams', 'preview']}
            />
          </div>
        )}

        {phase === 'done' && deck && (
          <div>
            <h2 className="font-display text-xl mb-3 text-neutral-900">Preview</h2>
            <SlideNotesReader deck={deck} />
          </div>
        )}
      </main>
      <ConfirmDialog
        open={askNew}
        title="Make new slides?"
        message="The slides below are not a note yet, and new ones take their place. Save them as a draft note first if you want to keep them."
        confirmLabel="Make new ones"
        cancelLabel="Keep these"
        variant="primary"
        onConfirm={handleGenerate}
        onCancel={() => setAskNew(false)}
      />
      <LeaveGuard
        when={phase === 'generating' || (phase === 'done' && !saving)}
        up="/admin/lessons"
        title={phase === 'generating' ? 'Leave while the slides are being made?' : 'Leave without saving the slides?'}
        message={phase === 'generating'
          ? 'You would have to make them again.'
          : 'They are not a note yet. Press “Save as draft note” first to keep them.'}
      />
    </div>
  )
}

function Field({ label, children }) {
  return (
    <label className="block">
      <span className="block text-xs font-medium text-neutral-600 mb-1">{label}</span>
      {children}
    </label>
  )
}

export default AdminVisualNotesGenerator
