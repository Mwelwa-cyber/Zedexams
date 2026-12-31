import { useState, useEffect, useCallback, useMemo, useRef } from 'react'
import { useSearchParams } from 'react-router-dom'
import { doc, onSnapshot, setDoc, serverTimestamp } from 'firebase/firestore'
import { db } from '../../../firebase/config'
import { useAuth } from '../../../contexts/AuthContext'
import ActionMenu from '../../../shared/components/ActionMenu'
import Button from '../../../shared/components/Button'
import ConfirmDialog from '../../../shared/components/ConfirmDialog'
import LoadedCountBar from '../../../shared/components/LoadedCountBar'
import Skeleton from '../../../shared/components/Skeleton'
import SeoHelmet from '../../../shared/components/SeoHelmet'
import ShowMore, { useShowMore } from '../../../shared/components/ShowMore'
import { useToast } from '../../../shared/components/Toast'
import { isAnswerMissing } from '../../../utils/quizValidation.js'
import AnswersPanel from '../components/AnswersPanel'
import BankQuestion from '../components/BankQuestion'
import CopiesPanel from '../components/CopiesPanel'
import PicturesPanel from '../components/PicturesPanel'
import TopicBox from '../components/TopicBox'
import TopicsPanel from '../components/TopicsPanel'
import TypedTwicePanel from '../components/TypedTwicePanel'
import useBankQuestion, { showSavedAnswers } from '../components/useBankQuestion'
import { topicWithGrade } from '../../../utils/topicGrade'
import { parseBankQuestion } from '../../../utils/questionBankService'
import { extractRichTextPlain } from '../../../utils/quizRichText.js'
import {
  loadReviewQueue, countReviewQueue, QUEUE_LIMIT, approveQuestion, editAndApproveQuestion, rejectQuestion,
  archiveQuestion, keepPrivateQuestion, mergeWithExisting, clearReviewQueue, loadSetAside, setQuestionTopic,
} from '../lib/adminQuestionBankService'
import {
  QUEUE_FILTERS, answerInDoubt, answerKind, canEditAsPlainText, gradeLabel, hasTopic, matchesQueueFilter, readableLabel, recommendationLabel, sourceLabel, suggestedTopic, summarizeQueue, sweepHeldNote, sweepState, withSavedAnswer,
} from '../lib/reviewQueueCore'
import { isSameQuestion } from '../lib/clearQueueCore'

/** agentControl/qix, live: the switch, the pause and what the last sweep did. Null while loading. */
function useQixControl() {
  const [control, setControl] = useState(null)
  useEffect(() => onSnapshot(
    doc(db, 'agentControl/qix'),
    (snap) => setControl((snap.exists() && snap.data()) || {}),
    () => setControl({}),
  ), [])
  return control
}

/**
 * The switch for agentControl/qix.autoApprove. On, the checker shares what it
 * does not reject or doubt, for new questions and for those already waiting
 * (functions/agents/questionSweep.js).
 */
function AutoApproveToggle({ control }) {
  const { currentUser } = useAuth()
  const on = control ? Boolean(control.autoApprove) : null // null = loading
  const [saving, setSaving] = useState(false)
  const [asking, setAsking] = useState(false)
  const toast = useToast()

  async function turn(next) {
    if (on === null || saving) return
    setSaving(true)
    try {
      await setDoc(doc(db, 'agentControl/qix'), {
        autoApprove: next,
        updatedBy: currentUser?.uid || null,
        updatedAt: serverTimestamp(),
      }, { merge: true })
      toast.success(next ? 'The checker now works by itself.' : 'Questions now wait for you.')
    } catch {
      toast.error('That was not saved. Check your connection and try again.')
    }
    setSaving(false)
    setAsking(false)
  }

  return (
    <>
    <button
      type="button"
      onClick={() => (on ? turn(false) : setAsking(true))}
      disabled={on === null || saving}
      aria-pressed={Boolean(on)}
      className={`flex min-h-[44px] items-center gap-2 text-xs font-bold px-3 py-1.5 rounded-full border transition-colors ${
        on ? 'bg-green-100 text-green-700 border-green-200' : 'bg-gray-100 text-gray-500 border-gray-200'
      } ${on === null || saving ? 'opacity-60 cursor-wait' : ''}`}
    >
      <span className={`w-2 h-2 rounded-full ${on ? 'bg-green-500' : 'bg-gray-400'}`} />
      Auto-approve {on === null ? '…' : on ? 'ON' : 'OFF'}
    </button>
    <ConfirmDialog
      open={asking}
      variant="primary"
      title="Let the checker work by itself?"
      message="It shares every question it does not reject or doubt with all teachers, the new ones and the ones waiting here. It puts away exact copies, and it asks for a second opinion when it doubts an answer. A question it cannot confirm stays with its owner and is not shared. Nothing is deleted, and you can turn this off again."
      confirmLabel="Turn it on"
      loading={saving}
      onConfirm={() => turn(true)}
      onCancel={() => setAsking(false)}
    />
    </>
  )
}

/** What the checker has done by itself today, in place of the button it replaces. */
function SweepStatus({ sweep }) {
  const n = (v) => (Number(v) || 0).toLocaleString()
  const today = sweep.today || {}
  const held = sweepHeldNote(sweep)
  return (
    <div className="bg-white rounded-2xl border theme-border p-4 space-y-1 text-sm text-gray-600" role="status">
      <p className="font-black text-gray-800">The checker is working through this list by itself.</p>
      <p>
        Today: {n(today.approved)} approved, {n(today.merged)} copies put away, {n(today.aside)} not
        shared. It runs every 30 minutes, last at {sweep.lastRunAt.toDate().toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}.
      </p>
      {held && <p>{held}</p>}
    </div>
  )
}

const SWEEP_WORDS = {
  off: 'Turn Auto-approve on and the checker works through this list by itself. Or clear what needs no second look now.',
  paused: 'The checker is paused, so nothing here moves by itself. Start it again on its page under AI agents.',
  starting: 'The checker will work through this list by itself, every 30 minutes. It has not started yet.',
  late: 'The checker should run every 30 minutes, but it has not run for over two hours.',
}

/** Clears what needs no second look in one go, for when the checker is not doing it. */
function ClearWaitingList({ words, waiting, disabled, onRunning, onFinished }) {
  const { currentUser } = useAuth()
  const toast = useToast()
  const [asking, setAsking] = useState(false)
  const [progress, setProgress] = useState(null) // null = not running
  const [result, setResult] = useState(null)
  const stop = useRef(false)
  // Leaving the page stops it at the next page of questions.
  useEffect(() => { stop.current = false; return () => { stop.current = true } }, [])

  async function run() {
    setAsking(false)
    setResult(null)
    stop.current = false
    setProgress({ looked: 0, approved: 0, merged: 0, kept: 0 })
    onRunning(true)
    try {
      setResult(await clearReviewQueue({
        adminUid: currentUser?.uid, onProgress: setProgress, shouldStop: () => stop.current,
      }))
    } catch (e) {
      console.warn('clearing the review queue failed', e)
      toast.error('It stopped before the end. What was done is saved. Check your connection and press it again to carry on.')
    }
    setProgress(null)
    onRunning(false)
    onFinished()
  }

  const n = (v) => v.toLocaleString()
  return (
    <div className="bg-white rounded-2xl border theme-border p-4 flex flex-wrap items-center gap-3">
      <ConfirmDialog
        open={asking}
        variant="primary"
        title="Clear the waiting list?"
        message="Questions the checker did not reject go to the shared Question Bank, where every teacher can use them and the Daily Quiz can pick them. Exact copies of a question already there are put away. What stays for you: questions where the checker doubts the answer, questions with no answer, and copies that are not exactly the same."
        confirmLabel="Clear the list"
        onConfirm={run}
        onCancel={() => setAsking(false)}
      />
      <div className="min-w-0 flex-1 basis-72 text-sm text-gray-600" role="status">
        {progress ? (
          <p>
            Checked {n(progress.looked)} of {n(Math.max(waiting, progress.looked))}. {n(progress.approved)} approved, {n(progress.merged)} copies
            put away, {n(progress.kept)} left for you. Keep this page open.
          </p>
        ) : result ? (
          <p>
            {result.stopped ? 'Stopped.' : 'Done.'} {n(result.approved)} approved, {n(result.merged)} copies put
            away.{result.stopped ? ' Press the button to carry on.' : ` ${n(result.kept)} left for you.`}
          </p>
        ) : (
          <p>{words}</p>
        )}
      </div>
      {progress
        ? <Button variant="secondary" size="md" onClick={() => { stop.current = true }}>Stop</Button>
        : <Button variant="primary" size="md" disabled={disabled} onClick={() => setAsking(true)}>Clear the waiting list</Button>}
    </div>
  )
}

// Decode any rich-text shape the bank stores — a stringified Tiptap doc
// ({"type":"doc",...}, what the quiz editor saves), HTML, or plain text — to
// readable text. extractRichTextPlain (not richTextToPlainText) is what keeps
// the question stem / answer / preview from rendering as raw JSON symbols in
// the review queue.
function plain(value) {
  try { return extractRichTextPlain(value) } catch { return String(value || '') }
}

function scorePill(label, value) {
  const v = Number(value) || 0
  const tone = v >= 80 ? 'bg-green-100 text-green-700'
    : v >= 60 ? 'bg-yellow-100 text-yellow-700'
      : 'bg-red-100 text-red-700'
  return (
    <span key={label} className={`text-[11px] font-bold px-2 py-0.5 rounded-full ${tone}`}>
      {label} {v}%
    </span>
  )
}

function FormattedNote() {
  return (
    <p className="text-xs text-indigo-700">
      This has maths or formatting that would be lost here, so it can only be read. Change it in the quiz or paper it
      came from. You can still change the marks and approve.
    </p>
  )
}

/** The list with the answers that were just changed or put back. */
const mergeAnswers = (rows, changed) => rows.map(row => changed.reduce(withSavedAnswer, row))

/** Questions the checker kept out of the shared bank, read only when opened. */
function SetAsideList({ busy, onAction, onAnswer }) {
  const [state, setState] = useState({ rows: null, cursor: null, done: false, failed: false })
  const [loading, setLoading] = useState(false)

  async function load(cursor = null) {
    if (loading) return
    setLoading(true)
    try {
      const page = await loadSetAside({ cursor })
      setState(prev => ({ rows: [...(cursor ? prev.rows : []), ...page.rows], cursor: page.cursor, done: page.done, failed: false }))
    } catch (e) {
      console.warn('loading the set aside questions failed', e)
      setState(prev => ({ ...prev, failed: true }))
    }
    setLoading(false)
  }

  async function act(row, fn, said) {
    if (await onAction(row, fn, said, { waiting: false })) {
      setState(prev => ({ ...prev, rows: prev.rows.filter(r => r.id !== row.id) }))
    }
  }

  // A copy of it may be on the waiting list as well.
  function answered(changed) {
    setState(prev => ({ ...prev, rows: mergeAnswers(prev.rows, changed) }))
    onAnswer(changed)
  }

  const { rows, cursor, done, failed } = state
  return (
    <details className="bg-white rounded-2xl border theme-border p-4" onToggle={e => { if (e.currentTarget.open && !rows) load() }}>
      <summary className="min-h-[32px] cursor-pointer text-sm font-black text-gray-800">Questions the checker did not share</summary>
      <div className="mt-3 space-y-3">
        <p className="text-sm text-gray-600">Only the teacher who made each one can use it. Approve one here to share it after all.</p>
        {rows?.length === 0 && done && <p className="text-sm text-gray-600">None.</p>}
        {rows?.map(row => (
          <div key={row.id} className="space-y-2">
            <p className="text-sm font-bold text-amber-900">{row.autoReview?.reason}</p>
            <ReviewCard row={row} busy={busy} onAction={act} onAnswer={answered} />
          </div>
        ))}
        {loading && <Skeleton height={120} className="!rounded-2xl" />}
        {failed && <p role="alert" className="text-sm text-red-700">These could not be loaded. Check your connection.</p>}
        {!loading && (failed || (rows && !done)) && (
          <Button variant="secondary" size="sm" onClick={() => load(cursor)}>{failed ? 'Try again' : 'Show more'}</Button>
        )}
      </div>
    </details>
  )
}

function ReviewCard({ row, idea, busy, onAction, onTopic, onAnswer }) {
  const [mode, setMode] = useState(null) // 'reject' | 'edit' | 'merge' | 'topic' | null
  const [reason, setReason] = useState('')
  const [mergeId, setMergeId] = useState(row.duplicateOf || '')
  const q = parseBankQuestion(row)
  const ai = row.aiReview || {}
  const isDup = row.reviewStatus === 'duplicate'
  const aside = row.reviewStatus === 'private_saved'
  const original = useBankQuestion(isDup ? row.duplicateOf : null)
  // The checker's own suggestion, or the syllabus one once "Suggest topics" was pressed.
  const topicIdea = suggestedTopic(row) || (hasTopic(row) ? '' : idea?.topic || '')
  const [filing, setFiling] = useState(null) // what is typed in the topic boxes
  const ideaGrade = topicIdea && topicIdea === idea?.topic ? idea.topicGrade : null
  const topicNow = filing || {
    topic: row.topic || topicIdea,
    subtopic: row.subtopic || (topicIdea === idea?.topic ? idea?.subtopic : '') || '',
    topicGrade: row.topicGrade || ideaGrade || undefined,
  }
  const exact = original.status === 'ready' && isSameQuestion(q, parseBankQuestion(original.row))
  const canMerge = isDup && original.status === 'ready'
  const noAnswer = Boolean(q) && isAnswerMissing(q)
  const seeded = {
    text: q ? plain(q.text) : '',
    explanation: q ? plain(q.explanation) : '',
    marks: row.marks || q?.marks || 1,
  }
  const [edit, setEdit] = useState(seeded)
  const canEdit = {
    text: canEditAsPlainText(q?.text, plain),
    explanation: canEditAsPlainText(q?.explanation, plain),
  }
  // Only what was changed is sent. The boxes hold a plain copy, and writing an
  // untouched copy back would replace the stored question with it.
  function changedEdits() {
    const out = { marks: edit.marks }
    for (const field of ['text', 'explanation']) {
      if (canEdit[field] && edit[field] !== seeded[field]) out[field] = edit[field]
    }
    return out
  }

  const act = (fn, said) => () => onAction(row, fn, said)

  return (
    <div className="bg-white rounded-2xl border theme-border p-4 space-y-3">
      <div className="flex items-start gap-3">
        <div className="flex-1 min-w-0">
          <div className="flex gap-1.5 flex-wrap items-center">
            {row.grade && <span className="bg-green-100 text-green-700 text-xs font-bold px-2 py-0.5 rounded-full">{gradeLabel(row.grade)}</span>}
            {row.subject && <span className="bg-blue-100 text-blue-700 text-xs font-bold px-2 py-0.5 rounded-full">{readableLabel(row.subject)}</span>}
            {hasTopic(row)
              ? <span className="bg-gray-100 text-gray-600 text-xs font-bold px-2 py-0.5 rounded-full">{topicWithGrade(row)}</span>
              : <span className="bg-red-50 text-red-700 border border-red-200 text-xs font-bold px-2 py-0.5 rounded-full" title="Teachers find questions by topic. Press Add a topic.">No topic</span>}
            {row.type && <span className="bg-purple-100 text-purple-700 text-xs font-bold px-2 py-0.5 rounded-full">{row.type === 'mcq' ? 'Multiple choice' : readableLabel(row.type)}</span>}
            <span className="bg-gray-100 text-gray-600 text-xs font-bold px-2 py-0.5 rounded-full">{row.marks || 1} mark{(row.marks || 1) === 1 ? '' : 's'}</span>
            {row.source && <span className="bg-amber-50 text-amber-700 text-xs font-bold px-2 py-0.5 rounded-full">{sourceLabel(row.source)}</span>}
          </div>
        </div>
        <span className={`inline-flex items-center text-xs font-bold px-2.5 py-1 rounded-full whitespace-nowrap flex-shrink-0 ${
          isDup ? 'bg-orange-100 text-orange-700' : 'bg-warning-subtle text-warning'
        }`}>
          {isDup ? 'Possible duplicate' : aside ? 'Not shared' : 'Needs review'}
        </span>
      </div>

      <BankQuestion row={row} busy={busy} onAnswer={onAnswer} />

      {/* What the checker said. A duplicate has only a code to show; the box below names the question. */}
      {!isDup && (
      <div className="bg-gray-50 rounded-xl p-3 space-y-1.5">
        <div className="flex items-center justify-between">
          <span className="text-xs font-black text-gray-700">
            {recommendationLabel(row)}
            {ai.qualityScore != null && <span className="ml-2 text-gray-500">quality {ai.qualityScore}%</span>}
            {ai.confidenceScore != null && <span className="ml-1 text-gray-500">· confidence {ai.confidenceScore}%</span>}
          </span>
        </div>
        {answerInDoubt(row) && <p className="text-xs font-black text-red-700">Check the marked answer: the checker is not sure it is right.</p>}
        {topicIdea && <p className="text-xs text-gray-700">Suggested topic: <span className="font-bold">{topicWithGrade({ topic: topicIdea, topicGrade: ideaGrade })}</span></p>}
        {ai.summary && <p className="text-xs text-gray-600">{ai.summary}</p>}
        {ai.scores && (
          <div className="flex gap-1 flex-wrap">
            {scorePill('answer', ai.scores.answerCorrectness)}
            {scorePill('CBC', ai.scores.curriculumAlignment)}
            {scorePill('grade', ai.scores.gradeFit)}
            {scorePill('clarity', ai.scores.clarity)}
            {scorePill('options', ai.scores.optionsQuality)}
            {scorePill('accuracy', ai.scores.accuracy)}
          </div>
        )}
        {Array.isArray(ai.issues) && ai.issues.length > 0 && (
          <details className="text-xs text-gray-700">
          <summary className="min-h-[32px] cursor-pointer py-1.5 font-bold">What it noticed ({Math.min(ai.issues.length, 5)})</summary>
          <ul className="space-y-1">
            {ai.issues.slice(0, 5).map((i, idx) => <li key={idx}><span className="font-bold">{i.category}:</span> {i.message}</li>)}
          </ul>
          </details>
        )}
      </div>
      )}

      {isDup && (
        <div className="bg-orange-50 border border-orange-200 rounded-xl p-3 space-y-2 text-sm text-orange-900">
          <p className="font-black">
            It looks like this question, already in the bank
            {row.similarity != null && ` (${Math.round(row.similarity * 100)}% alike)`}
          </p>
          {original.status === 'ready' && (
            <p>{exact ? 'The words, choices and answer are the same.' : 'They are not exactly the same. Compare them before you merge.'}</p>
          )}
          {original.status === 'loading' && <p>Finding the other question…</p>}
          {original.status === 'gone' && <p>The other question is no longer in the bank.</p>}
          {original.status === 'failed' && <p>The other question could not be loaded. Check your connection.</p>}
          {original.status === 'ready' && (
            <div className="rounded-xl border border-orange-200 bg-white p-3">
              <BankQuestion row={original.row} busy={busy} onAnswer={onAnswer} />
            </div>
          )}
        </div>
      )}

      {/* Inline panels */}
      {mode === 'reject' && (
        <div className="bg-red-50 border border-red-100 rounded-xl p-3 space-y-2">
          <textarea value={reason} onChange={e => setReason(e.target.value)} rows={2}
            placeholder="Why is this rejected? (optional)"
            className="w-full border border-red-200 rounded-lg px-3 py-2 text-xs resize-none" />
          <div className="flex gap-2">
            <Button variant="danger" size="sm" disabled={busy} className="flex-1"
              onClick={() => onAction(row, (id, uid) => rejectQuestion(id, uid, reason), 'Rejected.')}>Reject it</Button>
            <Button variant="secondary" size="sm" className="flex-1" onClick={() => setMode(null)}>Cancel</Button>
          </div>
        </div>
      )}

      {mode === 'edit' && (
        <div className="bg-indigo-50 border border-indigo-100 rounded-xl p-3 space-y-2">
          <label htmlFor={`text-${row.id}`} className="block text-xs font-black text-indigo-700">Question</label>
          <textarea id={`text-${row.id}`} value={edit.text} readOnly={!canEdit.text} onChange={e => setEdit({ ...edit, text: e.target.value })} rows={2}
            className="w-full border border-indigo-200 rounded-lg px-3 py-2 text-xs resize-none" />
          {!canEdit.text && <FormattedNote />}
          <label htmlFor={`explanation-${row.id}`} className="block text-xs font-black text-indigo-700">Marking guide / explanation</label>
          <textarea id={`explanation-${row.id}`} value={edit.explanation} readOnly={!canEdit.explanation} onChange={e => setEdit({ ...edit, explanation: e.target.value })} rows={2}
            className="w-full border border-indigo-200 rounded-lg px-3 py-2 text-xs resize-none" />
          {!canEdit.explanation && <FormattedNote />}
          <label className="block text-xs font-black text-indigo-700">Marks</label>
          <input type="number" min={1} value={edit.marks} onChange={e => setEdit({ ...edit, marks: e.target.value })}
            className="w-24 border border-indigo-200 rounded-lg px-3 py-2 text-xs" />
          <div className="flex gap-2">
            <Button variant="primary" size="sm" disabled={busy} className="flex-1"
              onClick={() => onAction(row, (id, uid) => editAndApproveQuestion(id, changedEdits(), uid), 'Saved and approved.')}>Save & approve</Button>
            <Button variant="secondary" size="sm" className="flex-1" onClick={() => setMode(null)}>Cancel</Button>
          </div>
        </div>
      )}

      {mode === 'topic' && (
        <div className="bg-indigo-50 border border-indigo-100 rounded-xl p-3 space-y-2">
          <TopicBox id={row.id} {...topicNow} topics={idea?.topics} onChange={setFiling} />
          <div className="flex gap-2">
            <Button variant="primary" size="sm" disabled={busy || !topicNow.topic.trim()} className="flex-1"
              onClick={async () => { if (await onTopic(row, topicNow)) setMode(null) }}>Save the topic</Button>
            <Button variant="secondary" size="sm" className="flex-1" onClick={() => { setFiling(null); setMode(null) }}>Cancel</Button>
          </div>
        </div>
      )}

      {mode === 'merge' && (
        <div className="bg-orange-50 border border-orange-100 rounded-xl p-3 space-y-2">
          <label className="block text-xs font-black text-orange-700">The code of the question to keep</label>
          <input value={mergeId} onChange={e => setMergeId(e.target.value)}
            aria-label="The code of the question to keep"
            className="w-full border border-orange-200 rounded-lg px-3 py-2 text-xs" />
          <div className="flex gap-2">
            <Button variant="primary" size="sm" disabled={busy || !mergeId} className="flex-1"
              onClick={() => onAction(row, (id, uid) => mergeWithExisting(id, mergeId.trim(), uid), 'Merged. The other question is kept.')}>Merge</Button>
            <Button variant="secondary" size="sm" className="flex-1" onClick={() => setMode(null)}>Cancel</Button>
          </div>
        </div>
      )}

      {noAnswer && (
        <p className="text-xs font-bold text-amber-900">
          {answerKind(q) ? 'It cannot be approved until its answer is chosen.' : 'It cannot be approved until someone chooses its answer in the quiz or paper it came from.'}
        </p>
      )}

      {!mode && (
        <div className="flex gap-2 flex-wrap items-center">
          {canMerge && (
            <Button variant="primary" size="sm" disabled={busy}
              onClick={act((id, uid) => mergeWithExisting(id, row.duplicateOf, uid), 'Merged. The other question is kept.')}>
              Same question, merge
            </Button>
          )}
          <Button variant={canMerge ? 'secondary' : 'primary'} size="sm" disabled={busy || noAnswer} onClick={act(approveQuestion, 'Approved.')}>
            {isDup ? 'Different, approve it' : 'Approve'}
          </Button>
          {topicIdea && !isDup && (
            <Button variant="secondary" size="sm" disabled={busy || noAnswer}
              onClick={act((id, uid) => approveQuestion(id, uid, topicIdea, ideaGrade), `Approved under ${topicIdea}.`)}>
              Approve under this topic
            </Button>
          )}
          {onTopic && !hasTopic(row) && (
            <Button variant="secondary" size="sm" disabled={busy} onClick={() => setMode('topic')}>Add a topic</Button>
          )}
          <Button variant="secondary" size="sm" disabled={busy} onClick={() => setMode('reject')}>Reject</Button>
          <ActionMenu
            label="More"
            caret
            disabled={busy}
            buttonClassName="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-gray-300 bg-white px-3 text-xs font-bold text-gray-700"
            items={[
              // From the question as it is now: its answer and marking guide may have been changed above.
              { label: 'Edit and approve', disabled: noAnswer, onSelect: () => { setEdit(seeded); setMode('edit') } },
              onTopic && hasTopic(row) && { label: 'Change the topic', onSelect: () => setMode('topic') },
              { label: 'Archive', hint: 'Put it away. Nobody uses it.', onSelect: act(archiveQuestion, 'Archived.') },
              { label: 'Keep private', hint: 'Only its owner can use it.', onSelect: act(keepPrivateQuestion, 'Kept private.') },
              !canMerge && { label: 'Merge with another question', onSelect: () => setMode('merge') },
            ]}
          />
        </div>
      )}
    </div>
  )
}

export default function QuestionReviewQueue() {
  const { currentUser } = useAuth()
  const control = useQixControl()
  const sweeping = control ? sweepState(control, Date.now()) : null
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const toast = useToast()
  const [askAll, setAskAll] = useState(false)
  const [ideas, setIdeas] = useState(() => new Map())
  const [clearing, setClearing] = useState(false)
  const [cleared, setCleared] = useState(false) // its result stays on show
  // The whole queue's size (an aggregate count), so the badge stops showing
  // the page size. null until counted, or when it can't be.
  const [total, setTotal] = useState(null)
  const [cursor, setCursor] = useState(null)
  const [done, setDone] = useState(true)
  const [loadingMore, setLoadingMore] = useState(false)
  // In the address, so the same list is there on coming back.
  const [params, setParams] = useSearchParams()
  const filter = QUEUE_FILTERS.some(f => f.value === params.get('show')) ? params.get('show') : 'all'
  const setFilter = value => setParams(value === 'all' ? {} : { show: value }, { replace: true })
  // A page that could not be read. Never shown as an empty queue.
  const [loadError, setLoadError] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    setLoadError('')
    countReviewQueue().then(setTotal).catch(() => setTotal(null))
    const page = await loadReviewQueue()
    if (page.error) setLoadError(page.error)
    setRows(page.rows)
    setCursor(page.cursor)
    setDone(page.error ? false : page.done)
    setLoading(false)
  }, [])

  useEffect(() => { load() }, [load])

  const loadMore = useCallback(async ({ all = false } = {}) => {
    if (done || loadingMore) return
    setLoadingMore(true)
    setLoadError('')
    let next = cursor
    try {
      for (;;) {
        const page = await loadReviewQueue({ cursor: next })
        if (page.error) { setLoadError(page.error); break }
        next = page.cursor
        setRows(prev => {
          const seen = new Set(prev.map(r => r.id))
          return [...prev, ...page.rows.filter(r => !seen.has(r.id))]
        })
        setCursor(page.cursor)
        setDone(page.done)
        if (page.done || !all) break
      }
    } finally {
      setLoadingMore(false)
    }
  }, [cursor, done, loadingMore])

  // Every loaded question has been dealt with but the queue goes on: fetch the
  // next page. This used to say "All caught up" with hundreds still waiting.
  const needsNextPage = !loading && !loadingMore && !loadError && !done && rows.length === 0
  useEffect(() => { if (needsNextPage) loadMore() }, [needsNextPage, loadMore])

  const counts = useMemo(() => summarizeQueue(rows), [rows])
  const matching = useMemo(() => rows.filter(r => matchesQueueFilter(r, filter)), [rows, filter])
  const { shown, more } = useShowMore(matching, 20, filter)
  // What "Approve all" would approve: never a question nobody has answered.
  const ready = useMemo(
    () => (filter === 'ai_approve' ? matching.filter(r => !isAnswerMissing(parseBankQuestion(r))) : []),
    [matching, filter],
  )
  const waiting = total ?? rows.length

  function drop(ids) {
    setRows(prev => prev.filter(r => !ids.has(r.id)))
    setTotal(t => (t == null ? t : Math.max(0, t - ids.size)))
  }

  // A few questions were tidied, or (with no ids) many. The question that was
  // kept leaves the screen too: it may no longer be a duplicate of anything.
  function tidied(ids) {
    if (!ids) { load(); return }
    const gone = new Set(ids)
    setRows(prev => prev.filter(r => !gone.has(r.id)))
    countReviewQueue().then(setTotal).catch(() => setTotal(null))
  }

  // Answers changed or put back anywhere on the page, copies too.
  const answered = useCallback(changed => {
    setRows(prev => mergeAnswers(prev, changed))
    showSavedAnswers(changed)
  }, [])

  // Topics saved in the "Topics" box, by question id, or null to read again.
  function filed(topics) {
    if (!topics) { load(); return }
    setRows(prev => prev.map(r => (topics.has(r.id) ? { ...r, ...topics.get(r.id) } : r)))
  }

  // What "Suggest topics" said of each question, for its card.
  function planned({ questions, lists }) {
    setIdeas(new Map(questions.flatMap(q => q.ids.map(id => [id, { topic: q.topic, subtopic: q.subtopic, topicGrade: q.topicGrade, topics: lists[q.list] }]))))
  }

  async function saveTopic(row, next) {
    setBusy(true)
    let ok = false
    try {
      await setQuestionTopic(row.id, next)
      filed(new Map([[row.id, next]]))
      toast.success(`Saved under ${next.topic.trim()}.`)
      ok = true
    } catch (e) {
      console.warn('saving a topic failed', e)
      toast.error('The topic was not saved. Check your connection and try again.')
    }
    setBusy(false)
    return ok
  }

  async function handleAction(row, fn, said, { waiting: wasWaiting = true } = {}) {
    let ok = false
    setBusy(true)
    try {
      await fn(row.id, currentUser?.uid)
      toast.success(said)
      if (wasWaiting) drop(new Set([row.id]))
      ok = true
    } catch (e) {
      console.warn('question review action failed', e)
      toast.error('That did not work, and the question is still here. Check your connection and try again.')
    }
    setBusy(false)
    return ok
  }

  async function approveAll() {
    setBusy(true)
    const done = new Set()
    for (let i = 0; i < ready.length; i += 10) {
      const group = ready.slice(i, i + 10)
      const results = await Promise.allSettled(group.map(r => approveQuestion(r.id, currentUser?.uid)))
      group.forEach((r, n) => { if (results[n].status === 'fulfilled') done.add(r.id) })
    }
    drop(done)
    setAskAll(false)
    setBusy(false)
    const left = ready.length - done.size
    if (left) toast.error(`${done.size} approved. ${left} did not save and are still here.`)
    else toast.success(`${done.size} question${done.size === 1 ? '' : 's'} approved.`)
  }

  return (
    <div className="space-y-5">
      <SeoHelmet title="Question review queue" noIndex />
      <ConfirmDialog
        open={askAll}
        variant="primary"
        title={`Approve ${ready.length} question${ready.length === 1 ? '' : 's'}?`}
        message="The checker suggests approving them. They go to the shared Question Bank, where every teacher can use them."
        confirmLabel={`Approve ${ready.length}`}
        loading={busy}
        onConfirm={approveAll}
        onCancel={() => setAskAll(false)}
      />
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1 basis-72">
          <h1 className="text-2xl font-black text-gray-800">Question review</h1>
          <p className="text-gray-500 text-sm mt-0.5">Questions the automatic checker wants you to look at. Approve one and every teacher can use it from the shared Question Bank.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <AutoApproveToggle control={control} />
          {!loading && (
            <span className={`text-sm font-black px-3 py-1.5 rounded-full whitespace-nowrap ${waiting > 0 ? 'bg-yellow-100 text-yellow-700' : 'bg-gray-100 text-gray-500'}`}>
              {waiting.toLocaleString()} to review
            </span>
          )}
        </div>
      </div>

      {!loading && loadError && (
        <div role="alert" className="bg-red-50 border border-red-200 rounded-xl px-4 py-3 text-sm text-red-700 flex flex-wrap items-center gap-3">
          <span className="flex-1 min-w-0">Could not load the questions. {loadError}</span>
          <Button variant="secondary" size="sm" onClick={() => loadMore()}>Try again</Button>
        </div>
      )}

      {sweeping === 'working' && !clearing && <SweepStatus sweep={control.sweep} />}
      {sweeping && (clearing || (sweeping !== 'working' && (cleared || (!loading && waiting > 0)))) && (
        <ClearWaitingList
          words={SWEEP_WORDS[sweeping]}
          waiting={waiting}
          disabled={busy || loading || loadingMore}
          onRunning={setClearing}
          onFinished={() => { setCleared(true); load() }}
        />
      )}

      {control && (waiting > 0 || control.shared?.count > 0) && (
        <PicturesPanel last={control.shared} disabled={busy || clearing || loading} onBusy={setBusy} onChanged={load} />
      )}

      {control && (waiting > 0 || control.tidy?.count > 0) && (
        <CopiesPanel last={control.tidy} disabled={busy || clearing || loading} onBusy={setBusy} onChanged={tidied} onAnswer={answered} />
      )}

      {/* Not only while questions wait: the ones teachers use now can be checked too. */}
      {control && <AnswersPanel disabled={busy || clearing || loading} onBusy={setBusy} onAnswer={answered} />}
      {control && <TypedTwicePanel disabled={busy || clearing || loading} onBusy={setBusy} />}

      {control && (waiting > 0 || control.topics?.count > 0) && (
        <TopicsPanel
          last={control.topics} disabled={busy || clearing || loading}
          onBusy={setBusy} onPlan={planned} onFiled={filed} onAnswer={answered}
        />
      )}

      {!loading && rows.length > 0 && (
        <LoadedCountBar
          loaded={rows.length}
          total={total}
          done={done}
          loadingMore={loadingMore}
          onLoadMore={() => loadMore()}
          onLoadAll={() => loadMore({ all: true })}
          noun="questions"
          pageSize={QUEUE_LIMIT}
        />
      )}

      {!loading && rows.length > 0 && (
        <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Show">
          {QUEUE_FILTERS.map(f => (
            <button
              key={f.value}
              type="button"
              onClick={() => setFilter(f.value)}
              aria-pressed={filter === f.value}
              className={`text-xs font-bold px-3 py-1.5 rounded-full border whitespace-nowrap ${
                filter === f.value ? 'bg-gray-800 text-white border-gray-800' : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-50'
              }`}
            >
              {f.label} ({counts[f.value].toLocaleString()})
            </button>
          ))}
          {counts.no_topic > 0 && (
            <span className="text-xs text-gray-500">
              {counts.no_topic.toLocaleString()} of the loaded questions have no topic.
            </span>
          )}
        </div>
      )}

      {loading || (rows.length === 0 && !done && !loadError) ? (
        <div className="space-y-3">{Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} height={180} className="!rounded-2xl" />)}</div>
      ) : rows.length === 0 && loadError ? null : rows.length === 0 ? (
        <div className="theme-card border theme-border rounded-2xl py-16 text-center shadow-elev-sm">
          <div className="text-5xl mb-3" aria-hidden="true">🎉</div>
          <p className="font-black theme-text">All caught up!</p>
          <p className="theme-text-muted text-sm mt-1">No questions waiting for review.</p>
        </div>
      ) : (
        matching.length === 0 ? (
          <div className="theme-card border theme-border rounded-2xl py-10 text-center text-sm theme-text-muted">
            None of the loaded questions match this filter.
          </div>
        ) : (
          <div className="space-y-3">
            {ready.length > 1 && (
              <Button variant="primary" size="md" disabled={busy || clearing} onClick={() => setAskAll(true)}>Approve all {ready.length}</Button>
            )}
            {shown.map(row => <ReviewCard key={row.id} row={row} idea={ideas.get(row.id)} busy={busy || clearing} onAction={handleAction} onTopic={saveTopic} onAnswer={answered} />)}
            <ShowMore {...more} />
          </div>
        )
      )}
      {!loading && <SetAsideList busy={busy || clearing} onAction={handleAction} onAnswer={answered} />}
    </div>
  )
}
