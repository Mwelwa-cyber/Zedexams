import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useAuth } from '../../../contexts/AuthContext'
import PageHeader from '../../../shared/components/PageHeader'
import Card from '../../../shared/components/Card'
import Button from '../../../shared/components/Button'
import ConfirmDialog from '../../../shared/components/ConfirmDialog'
import ContentLoadError from '../../../shared/components/ContentLoadError'
import ShowMore, { useShowMore } from '../../../shared/components/ShowMore'
import { useDebouncedDraftWrite } from '../../../hooks/useDebouncedDraftWrite'
import { useToast } from '../../../shared/components/Toast'
import SurveySheet from '../../../components/ui/SurveySheet'
import {
  createSurvey,
  listAllSurveys,
  listSurveyResponses,
  setSurveyStatus,
} from '../../../services/surveys'
import {
  SURVEY_AUDIENCES,
  SURVEY_AUDIENCE_LABELS,
  SURVEY_MAX_QUESTIONS,
  SURVEY_QUESTION_TYPES,
  SURVEY_QUESTION_TYPE_LABELS,
  SURVEY_RATING_LABELS,
  groupTextAnswers,
  hasAnyAnswer,
  starterQuestions,
  summariseResponses,
  toMs,
  validateSurveyDraft,
} from '../../../shared/utils/surveyCore'

// In-app surveys (Admin › Inbox › Surveys). An admin writes a few short
// questions about the app and picks learners, teachers or both; the pop-up
// (components/ui/SurveyPrompt) shows it to them after three minutes of use,
// at most twice. Answers come back here, without names. A sent survey's
// questions are not editable — changing them halfway would mix answers to two
// different questions — so the controls are Close (stops the pop-up, keeps
// the answers) and Reopen.
//
// Admins never get the real pop-up, so Preview draws the same sheet here —
// for a sent survey or for the draft before it is sent. A preview saves
// nothing, sends nothing and records no analytics event.

const LABEL = 'mb-1 block text-sm font-bold theme-text'
const INPUT = 'theme-input w-full rounded-xl border theme-border px-3 py-2.5 text-base min-h-[44px]'

// One unsent survey is kept on this device until it is sent or thrown away.
const DRAFT_KEY = 'zedexams:admin-survey-draft'
function readDraft() {
  try {
    const kept = JSON.parse(localStorage.getItem(DRAFT_KEY))
    return Array.isArray(kept?.questions) ? kept : null
  } catch { return null }
}
const dropDraft = () => { try { localStorage.removeItem(DRAFT_KEY) } catch { /* nothing to drop */ } }

// Who gets it, for the question before it is sent.
const EVERYBODY = { learners: 'all learners', teachers: 'all teachers', both: 'all learners and teachers' }

function fmt(ts) {
  const ms = toMs(ts)
  if (ms == null) return '—'
  return new Date(ms).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
}

function emptyDraft() {
  return {
    title: 'Help us improve ZedExams',
    intro: 'Two quick questions. Your answers help us improve the app.',
    audience: 'both',
    questions: starterQuestions().map((q) => ({ ...q, optionsText: '' })),
  }
}

function toPayload(draft) {
  return {
    ...draft,
    questions: draft.questions.map((q) => ({
      type: q.type,
      text: q.text,
      options: q.type === 'choice' ? q.optionsText.split('\n') : undefined,
    })),
  }
}

function SurveyPreview({ survey, onClose }) {
  const [answers, setAnswers] = useState({})
  const [sent, setSent] = useState(false)
  return (
    <SurveySheet
      preview
      survey={survey}
      answers={answers}
      onAnswer={(id, value) => setAnswers((a) => ({ ...a, [id]: value }))}
      canSend={hasAnyAnswer(survey, answers)}
      sent={sent}
      onSend={() => setSent(true)}
      onClose={onClose}
    />
  )
}

function Bar({ value, max }) {
  const pct = max > 0 ? Math.round((value / max) * 100) : 0
  return (
    <div className="h-2 rounded-full bg-gray-100 overflow-hidden flex-1">
      <div className="h-full rounded-full bg-blue-500" style={{ width: `${pct}%` }} />
    </div>
  )
}

/** Written answers, the same words joined with a count. */
function TextAnswers({ answers }) {
  const { shown, more } = useShowMore(useMemo(() => groupTextAnswers(answers), [answers]), 20)
  return (
    <>
      <ul className="space-y-2">
        {shown.map((a) => (
          <li key={a.text} className="rounded-lg bg-gray-50 px-3 py-2 text-sm theme-text">
            <p className="whitespace-pre-wrap break-words">
              {a.text}{a.count > 1 && <strong className="ml-2 whitespace-nowrap">x {a.count}</strong>}
            </p>
            <p className="mt-1 text-xs theme-text-muted">
              {[a.learners && `${a.learners} ${a.learners === 1 ? 'learner' : 'learners'}`, a.teachers && `${a.teachers} ${a.teachers === 1 ? 'teacher' : 'teachers'}`, fmt(a.at)].filter(Boolean).join(' · ')}
            </p>
          </li>
        ))}
      </ul>
      <ShowMore {...more} />
    </>
  )
}

function Results({ survey }) {
  const [attempt, setAttempt] = useState(0)
  const [state, setState] = useState({ loading: true, failed: false, summary: null })

  useEffect(() => {
    let cancelled = false
    setState({ loading: true, failed: false, summary: null })
    listSurveyResponses(survey.id)
      .then((rows) => { if (!cancelled) setState({ loading: false, failed: false, summary: summariseResponses(survey, rows) }) })
      .catch(() => { if (!cancelled) setState({ loading: false, failed: true, summary: null }) })
    return () => { cancelled = true }
  }, [survey, attempt])

  if (state.loading) return <p className="text-sm theme-text-muted py-3">Loading answers…</p>
  if (state.failed) return <ContentLoadError className="mt-3" title="Could not load the answers" message="Check your connection and try again." onRetry={() => setAttempt((n) => n + 1)} />
  const { summary } = state
  if (!summary.total) return <p className="text-sm theme-text-muted py-3">No answers yet.</p>

  return (
    <div className="space-y-4 pt-3" data-testid="survey-results">
      <p className="text-sm font-bold theme-text">
        {summary.total} {summary.total === 1 ? 'answer' : 'answers'}
        <span className="theme-text-muted font-semibold"> · {summary.byRole.learner} from learners · {summary.byRole.teacher} from teachers</span>
      </p>
      {summary.questions.map((q, i) => (
        <div key={q.id} className="rounded-xl border theme-border p-3 space-y-2">
          <p className="text-sm font-black theme-text">{i + 1}. {q.text}</p>
          {q.type === 'rating' && (
            <>
              <p className="text-xs theme-text-muted">
                {q.average == null ? 'No ratings yet' : `Average ${q.average} out of 5`} · {q.answered} answered
              </p>
              {q.counts.map((n, idx) => (
                <div key={idx} className="flex items-center gap-2 text-xs">
                  <span className="w-20 theme-text-muted">{SURVEY_RATING_LABELS[idx]}</span>
                  <Bar value={n} max={q.answered} />
                  <span className="w-8 text-right font-bold theme-text">{n}</span>
                </div>
              ))}
            </>
          )}
          {q.type === 'choice' && (
            <>
              <p className="text-xs theme-text-muted">{q.answered} answered</p>
              {q.options.map((opt) => (
                <div key={opt} className="flex items-center gap-2 text-xs">
                  <span className="w-28 break-words theme-text-muted">{opt}</span>
                  <Bar value={q.counts[opt]} max={q.answered} />
                  <span className="w-8 text-right font-bold theme-text">{q.counts[opt]}</span>
                </div>
              ))}
            </>
          )}
          {q.type === 'text' && (
            q.answers.length === 0 ? (
              <p className="text-xs theme-text-muted">No written answers yet.</p>
            ) : (
              <TextAnswers answers={q.answers} />
            )
          )}
        </div>
      ))}
    </div>
  )
}

export default function SurveysAdmin() {
  const { currentUser } = useAuth()
  const toast = useToast()
  const [items, setItems] = useState([])
  const [loading, setLoading] = useState(true)
  const [loadFailed, setLoadFailed] = useState(false)
  const [kept] = useState(readDraft)
  const [draft, setDraft] = useState(() => kept || emptyDraft())
  const [touched, setTouched] = useState(Boolean(kept))
  const [formOpen, setFormOpen] = useState(false)
  const [asking, setAsking] = useState(null) // 'send' | the survey to open again
  const formRef = useRef(null)
  const [errors, setErrors] = useState([])
  const [saving, setSaving] = useState(false)
  const [openId, setOpenId] = useState(null)
  const [busyId, setBusyId] = useState(null)
  const [previewSurvey, setPreviewSurvey] = useState(null)
  const closePreview = useCallback(() => setPreviewSurvey(null), [])

  const reload = useCallback(async () => {
    setLoading(true)
    try {
      setItems(await listAllSurveys())
      setLoadFailed(false)
    } catch {
      setLoadFailed(true)
    } finally {
      setLoading(false)
    }
  }, [])
  useEffect(() => { reload() }, [reload])

  const { cancel } = useDebouncedDraftWrite({
    payload: touched ? draft : null,
    write: (value) => localStorage.setItem(DRAFT_KEY, JSON.stringify(value)),
  })
  const change = (fn) => { setTouched(true); setDraft(fn) }
  function startOver() {
    cancel()
    dropDraft()
    setTouched(false)
    setErrors([])
    setDraft(emptyDraft())
  }
  function openForm() {
    setFormOpen(true)
    setTimeout(() => {
      document.getElementById('survey-title')?.focus({ preventScroll: true })
      formRef.current?.scrollIntoView?.({ block: 'start' })
    }, 0)
  }

  const set = (key, value) => change((d) => ({ ...d, [key]: value }))
  const setQuestion = (idx, patch) => change((d) => ({
    ...d,
    questions: d.questions.map((q, i) => (i === idx ? { ...q, ...patch } : q)),
  }))
  const addQuestion = () => change((d) => ({
    ...d,
    questions: [...d.questions, { type: 'rating', text: '', optionsText: '' }],
  }))
  const removeQuestion = (idx) => change((d) => ({ ...d, questions: d.questions.filter((_, i) => i !== idx) }))

  function askToSend(e) {
    e.preventDefault()
    const { ok, errors: found } = validateSurveyDraft(toPayload(draft))
    setErrors(ok ? [] : found)
    if (ok) setAsking('send')
  }

  async function handleSend() {
    setSaving(true)
    try {
      const res = await createSurvey(toPayload(draft), { createdBy: currentUser?.uid })
      if (!res.ok) {
        setErrors(res.errors)
        return
      }
      toast.success('Survey sent. People will see it after three minutes in the app.')
      startOver()
      setFormOpen(false)
      reload()
    } catch {
      setErrors(['Could not send the survey. It is still here. Try again.'])
    } finally {
      setSaving(false)
      setAsking(null)
    }
  }

  function previewDraft() {
    const { survey } = validateSurveyDraft(toPayload(draft))
    if (!survey.questions.length) {
      setErrors(['Add at least one question to preview.'])
      return
    }
    setErrors([])
    setPreviewSurvey(survey)
  }

  async function toggleStatus(item) {
    setBusyId(item.id)
    try {
      const closing = item.status === 'active'
      await setSurveyStatus(item.id, closing ? 'closed' : 'active')
      toast.success(closing ? 'Closed. Nobody is asked any more, and the answers are kept.' : 'Open again.')
      setItems((rows) => rows.map((r) => (r.id === item.id ? { ...r, status: closing ? 'closed' : 'active' } : r)))
    } catch {
      toast.error('That did not save. Try again.')
    } finally {
      setBusyId(null)
      setAsking(null)
    }
  }

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Inbox"
        title="Surveys"
        description="Ask learners and teachers how they find ZedExams. A survey pops up after someone has used the app for more than three minutes, at most twice, and never during a quiz or exam. Answers come back here without names."
        actions={!formOpen && <Button onClick={openForm}>{touched ? 'Finish your new survey' : 'New survey'}</Button>}
      />

      <Card variant="flat" size="md" className="!p-0 overflow-hidden">
        <div className="px-5 py-3 border-b theme-border text-xs font-black uppercase tracking-wider theme-text-muted">
          Surveys sent
        </div>
        {loading ? (
          <p className="px-5 py-8 text-sm theme-text-muted text-center">Loading…</p>
        ) : loadFailed ? (
          <ContentLoadError className="m-4" title="Could not load the surveys" message="Check your connection and try again." onRetry={reload} />
        ) : items.length === 0 ? (
          <p className="px-5 py-8 text-sm theme-text-muted text-center">No surveys yet.</p>
        ) : (
          items.map((item) => (
            <div key={item.id} className="border-b theme-border last:border-b-0 px-5 py-3" data-testid="survey-row">
              <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-black theme-text">{item.title}</p>
                  <p className="text-sm mt-1 theme-text-muted">
                    {SURVEY_AUDIENCE_LABELS[item.audience] || '—'} · {(item.questions || []).length} {(item.questions || []).length === 1 ? 'question' : 'questions'} · sent {fmt(item.createdAt)}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className={`text-xs font-black px-2 py-0.5 rounded-full ${item.status === 'active' ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-600'}`}>
                    {item.status === 'active' ? 'Open' : 'Closed'}
                  </span>
                  <Button size="sm" className="!min-h-[44px]" variant="ghost" onClick={() => setPreviewSurvey(item)}>Preview</Button>
                  <Button size="sm" className="!min-h-[44px]" variant="secondary" onClick={() => setOpenId(openId === item.id ? null : item.id)}>
                    {openId === item.id ? 'Hide answers' : 'See answers'}
                  </Button>
                  <Button size="sm" className="!min-h-[44px]" variant="ghost" disabled={busyId === item.id} onClick={() => (item.status === 'active' ? toggleStatus(item) : setAsking(item))}>
                    {item.status === 'active' ? 'Close survey' : 'Open again'}
                  </Button>
                </div>
              </div>
              {openId === item.id && <Results survey={item} />}
            </div>
          ))
        )}
      </Card>

      {formOpen && (
      <div ref={formRef} className="scroll-mt-24">
      <Card variant="elevated" size="md">
        <form onSubmit={askToSend} className="space-y-4" data-testid="survey-form">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-black theme-text">New survey</h2>
            <span className="flex gap-2">
              {touched && <Button type="button" variant="ghost" size="sm" className="!min-h-[44px]" onClick={startOver}>Clear it</Button>}
              <Button type="button" variant="ghost" size="sm" className="!min-h-[44px]" onClick={() => setFormOpen(false)}>Hide</Button>
            </span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div className="md:col-span-2">
              <label className={LABEL} htmlFor="survey-title">Title</label>
              <input id="survey-title" value={draft.title} onChange={(e) => set('title', e.target.value)} className={INPUT} maxLength={120} />
            </div>
            <div className="md:col-span-2">
              <label className={LABEL} htmlFor="survey-intro">Short message (optional)</label>
              <input id="survey-intro" value={draft.intro} onChange={(e) => set('intro', e.target.value)} className={INPUT} maxLength={300} />
            </div>
            <div>
              <label className={LABEL} htmlFor="survey-audience">Who should answer</label>
              <select id="survey-audience" value={draft.audience} onChange={(e) => set('audience', e.target.value)} className={`${INPUT} font-bold`}>
                {SURVEY_AUDIENCES.map((a) => <option key={a} value={a}>{SURVEY_AUDIENCE_LABELS[a]}</option>)}
              </select>
            </div>
          </div>

          <div className="space-y-3">
            {draft.questions.map((q, idx) => (
              <div key={idx} className="rounded-xl border theme-border p-3 space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-bold theme-text">Question {idx + 1}</span>
                  <select
                    aria-label={`Question ${idx + 1} type`}
                    value={q.type}
                    onChange={(e) => setQuestion(idx, { type: e.target.value })}
                    className="theme-input min-h-[44px] rounded-lg border theme-border px-2 text-base"
                  >
                    {SURVEY_QUESTION_TYPES.map((t) => <option key={t} value={t}>{SURVEY_QUESTION_TYPE_LABELS[t]}</option>)}
                  </select>
                  <button
                    type="button"
                    className="ml-auto min-h-[44px] text-sm font-bold text-red-700 underline"
                    onClick={() => removeQuestion(idx)}
                  >
                    Remove
                  </button>
                </div>
                <input
                  aria-label={`Question ${idx + 1}`}
                  value={q.text}
                  onChange={(e) => setQuestion(idx, { text: e.target.value })}
                  className={INPUT}
                  maxLength={200}
                  placeholder="e.g. Which part of ZedExams do you use most?"
                />
                {q.type === 'choice' && (
                  <textarea
                    aria-label={`Question ${idx + 1} choices`}
                    value={q.optionsText}
                    onChange={(e) => setQuestion(idx, { optionsText: e.target.value })}
                    rows={3}
                    className={INPUT}
                    placeholder={'One choice per line, e.g.\nQuizzes\nNotes\nPast papers'}
                  />
                )}
                {q.type === 'rating' && <p className="text-sm theme-text-muted">They pick a face from Very bad to Very good.</p>}
                {q.type === 'text' && <p className="text-sm theme-text-muted">They type a short answer. The box reminds them not to write their name or phone number.</p>}
              </div>
            ))}
            {draft.questions.length < SURVEY_MAX_QUESTIONS && (
              <Button type="button" variant="secondary" size="sm" onClick={addQuestion}>Add a question</Button>
            )}
          </div>

          {errors.length > 0 && (
            <ul className="text-sm font-bold text-red-700 list-disc pl-5" role="alert">
              {errors.map((er) => <li key={er}>{er}</li>)}
            </ul>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <Button type="submit" variant="primary" disabled={saving}>Send survey</Button>
            <Button type="button" variant="secondary" onClick={previewDraft}>Preview</Button>
          </div>
        </form>
      </Card>
      </div>
      )}

      <ConfirmDialog
        open={asking === 'send'}
        title={`Send this survey to ${EVERYBODY[draft.audience]}?`}
        message={`${draft.questions.length} ${draft.questions.length === 1 ? 'question' : 'questions'}. It cannot be changed after it is sent. You can close it at any time.`}
        confirmLabel="Send survey"
        cancelLabel="Go back"
        variant="primary"
        loading={saving}
        onConfirm={handleSend}
        onCancel={() => setAsking(null)}
      />
      <ConfirmDialog
        open={Boolean(asking) && asking !== 'send'}
        title="Open this survey again?"
        message={asking && asking !== 'send' ? `"${asking.title}" will pop up again for ${EVERYBODY[asking.audience] || 'people'} who have not answered it.` : ''}
        confirmLabel="Open it again"
        cancelLabel="Go back"
        variant="primary"
        loading={Boolean(busyId)}
        onConfirm={() => toggleStatus(asking)}
        onCancel={() => setAsking(null)}
      />

      {previewSurvey && <SurveyPreview survey={previewSurvey} onClose={closePreview} />}
    </div>
  )
}
