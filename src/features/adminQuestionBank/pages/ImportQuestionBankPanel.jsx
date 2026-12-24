import { useState } from 'react'
import { useAuth } from '../../../contexts/AuthContext'
import Button from '../../../shared/components/Button'
import ConfirmDialog from '../../../shared/components/ConfirmDialog'
import LeaveGuard from '../../../shared/components/LeaveGuard'
import SeoHelmet from '../../../shared/components/SeoHelmet'
import { previewImport, runImport, regradeExistingQuestions } from '../lib/questionBankImport'

/**
 * Admin → Import questions. One-click backfill of the platform's existing
 * quiz + exam-paper questions into the Central Question Bank, regraded by the
 * CBC syllabus. Runs in the admin's browser with a progress bar; idempotent.
 */
// "Checked 120 of 695 questions", while the counting goes on.
function countingWords(counting) {
  if (!counting) return 'Starting…'
  return counting.step === 'quizzes'
    ? `Reading quizzes: ${counting.done} of ${counting.of}`
    : `Checked ${counting.done} of ${counting.of} questions`
}

const PHASES = { scanning: 'checking', promoting: 'publishing', grading: 'finding grades', writing: 'adding' }

export default function ImportQuestionBankPanel() {
  const { currentUser } = useAuth()
  const [useAi, setUseAi] = useState(true)
  const [preview, setPreview] = useState(null)
  const [progress, setProgress] = useState(null)
  const [phase, setPhase] = useState('idle') // idle | previewing | importing | done | error
  const [error, setError] = useState('')
  const [counting, setCounting] = useState(null)
  const [askRegrade, setAskRegrade] = useState(false)
  const [regrading, setRegrading] = useState(false)
  const [regrade, setRegrade] = useState(null) // { found, regraded, unchanged } | { phase, ... }

  async function onPreview() {
    setPhase('previewing'); setError(''); setPreview(null); setCounting(null)
    try {
      setPreview(await previewImport({ uid: currentUser?.uid, onProgress: setCounting }))
      setPhase('idle')
    } catch {
      setError('The questions could not be counted. Check your connection and try again.'); setPhase('error')
    }
  }

  async function onImport() {
    if (!currentUser?.uid) { setError('Please sign in as an admin.'); setPhase('error'); return }
    setPhase('importing'); setError(''); setProgress(null); setCounting(null)
    try {
      const totals = await runImport({
        uid: currentUser.uid,
        useAi,
        onProgress: (p) => (p.counting ? setCounting(p.counting) : setProgress(p)),
      })
      setProgress(totals)
      setPhase('done')
    } catch {
      setError('The import stopped before the end. What was added stays. Check your connection and press Import again to carry on.'); setPhase('error')
    }
  }

  async function onRegrade() {
    if (!currentUser?.uid) { setError('Please sign in as an admin.'); return }
    setAskRegrade(false)
    setRegrading(true); setError(''); setRegrade(null)
    try {
      const totals = await regradeExistingQuestions({
        uid: currentUser.uid,
        onProgress: (p) => setRegrade(p),
      })
      setRegrade(totals)
    } catch {
      setError('The grade check stopped before the end. Check your connection and run it again.')
    }
    setRegrading(false)
  }

  const busy = phase === 'previewing' || phase === 'importing' || regrading
  const pct = progress && progress.found
    ? Math.min(100, Math.round((progress.processed / progress.found) * 100))
    : 0

  return (
    <div className="space-y-5 max-w-2xl">
      <SeoHelmet title="Import questions" noIndex />
      <LeaveGuard
        when={phase === 'importing' || regrading}
        up="/admin"
        title="Leave while this is running?"
        message="It stops if you leave. What is done so far is kept, and you can run it again."
      />
      <ConfirmDialog
        open={askRegrade}
        variant="primary"
        title="Check the grade of every imported question?"
        message="Each question is moved to the grade it really belongs to. The AI reads the ones the syllabus cannot settle, which uses a little of the AI budget. Keep this page open while it runs."
        confirmLabel="Check the grades"
        onConfirm={onRegrade}
        onCancel={() => setAskRegrade(false)}
      />

      <div>
        <h1 className="text-2xl font-black text-gray-800">Import existing questions</h1>
        <p className="text-gray-500 text-sm mt-1">
          This adds the questions already on ZedExams — from your published quizzes and exam papers —
          into the Question Bank, and files each one under the grade it belongs to (using the syllabus).
          New questions are added automatically; this is a one-time catch-up for the older ones.
        </p>
      </div>

      <div className="bg-blue-50 border border-blue-200 rounded-2xl p-4 text-sm text-blue-900 space-y-1">
        <p className="font-bold">Before you start</p>
        <ul className="list-disc list-inside space-y-0.5">
          <li>Click <b>Preview</b> first — it just counts, it changes nothing.</li>
          <li><b>Import</b> puts the questions straight into the shared Question Bank, so every teacher can use them. Nobody has to approve them again.</li>
          <li>Keep this page open while it runs. You can run it again: questions already added are skipped, and questions from an earlier import that are still waiting are published. Questions you rejected, or that the checker sent to you, are left alone.</li>
        </ul>
      </div>

      <label className="flex items-center gap-2 text-sm font-bold text-gray-700">
        <input type="checkbox" checked={useAi} onChange={(e) => setUseAi(e.target.checked)} disabled={busy} />
        Let AI work out the grade for tricky questions (recommended)
      </label>

      <div className="flex gap-2">
        <Button variant="secondary" disabled={busy} onClick={onPreview}>
          {phase === 'previewing' ? 'Counting…' : 'Preview'}
        </Button>
        <Button variant="primary" disabled={busy || !preview} onClick={onImport}>
          {phase === 'importing' ? 'Importing…' : 'Import now'}
        </Button>
      </div>

      {(phase === 'previewing' || (phase === 'importing' && !progress)) && (
        <p role="status" className="text-sm font-bold text-gray-600">{countingWords(counting)}</p>
      )}

      {error && (
        <div className="bg-red-50 border border-red-200 rounded-xl px-4 py-3 text-sm text-red-700" role="alert">{error}</div>
      )}

      {preview && (
        <div className="bg-white border theme-border rounded-2xl p-4 text-sm space-y-1">
          <p className="font-black text-gray-800">Preview</p>
          <p>Questions found: <b>{preview.found}</b></p>
          <p>Already in the bank (will be skipped): <b>{preview.alreadyBanked}</b></p>
          <p>Will be added to the shared Question Bank: <b>{preview.toImport}</b></p>
          {preview.toPromote > 0 && (
            <p>From an earlier import, will be published: <b>{preview.toPromote}</b></p>
          )}
          <p className="text-gray-500 text-xs pt-1">
            Of those: {preview.regrade.syllabus} graded straight from the syllabus,
            {' '}{preview.regrade.needsAi} need the AI to decide the grade,
            {' '}{preview.regrade.unchanged} keep their current grade.
          </p>
        </div>
      )}

      {(phase === 'importing' || phase === 'done') && progress && (
        <div className="bg-white border theme-border rounded-2xl p-4 space-y-2">
          <div className="flex items-center justify-between text-sm font-bold text-gray-700">
            <span>{phase === 'done' ? 'Done' : `Working: ${PHASES[progress.phase] || 'please wait'}`}</span>
            <span>{pct}%</span>
          </div>
          <div className="h-3 bg-gray-100 rounded-full overflow-hidden">
            <div className="h-full bg-indigo-500 transition-all" style={{ width: `${pct}%` }} />
          </div>
          <div className="text-xs text-gray-500 flex gap-4 flex-wrap">
            <span>Imported: <b>{progress.imported}</b></span>
            {progress.promoted > 0 && <span>Published from earlier import: <b>{progress.promoted}</b></span>}
            <span>Skipped (already there): <b>{progress.skipped}</b></span>
            <span>Re-graded: <b>{progress.regraded}</b></span>
            {progress.ungraded > 0 && <span>Grade not checked: <b>{progress.ungraded}</b></span>}
          </div>
          {phase === 'done' && progress.ungraded > 0 && (
            <p className="text-sm text-amber-800 font-bold">
              The AI could not check the grade of {progress.ungraded} question{progress.ungraded === 1 ? '' : 's'}, so
              {progress.ungraded === 1 ? ' it was' : ' they were'} filed under the grade of the quiz or paper. Run
              &ldquo;Re-grade imported questions&rdquo; below to try again.
            </p>
          )}
          {phase === 'done' && (
            <p className="text-sm text-green-700 font-bold">
              Added {progress.imported + (progress.promoted || 0)} questions to the shared Question Bank. They’re now visible
              to every teacher in the Question Bank, inside the{' '}
              <a className="underline" href="/teacher/assessment-papers/new?view=bank">Assessment Paper Studio</a>.
            </p>
          )}
        </div>
      )}

      <div className="bg-purple-50 border border-purple-200 rounded-2xl p-4 space-y-3">
        <div>
          <p className="font-black text-purple-900">Fix mixed grades (re-grade imported questions)</p>
          <p className="text-purple-800 text-sm mt-1">
            Past papers and exam papers mix grades — a Grade 7 paper pulls questions from Grades 4–7 — and the import
            filed them all under the paper’s grade. This re-checks every imported question (quizzes and exam papers):
            a clear syllabus match wins, otherwise the AI reads the question and re-files it under the grade it really
            belongs to. It sends 25 questions every ten seconds or so, so a large bank takes a while. Uses a little AI
            credit; safe to re-run.
          </p>
        </div>
        <Button variant="primary" disabled={busy} onClick={() => setAskRegrade(true)}>
          {regrading
            ? `Re-grading… (${regrade?.processed ?? 0}/${regrade?.found ?? '…'})`
            : 'Re-grade imported questions'}
        </Button>
        {regrade && !regrading && (
          <p className="text-sm text-green-700 font-bold">
            Checked {regrade.found} imported question{regrade.found === 1 ? '' : 's'} — re-filed{' '}
            <b>{regrade.regraded}</b> under a corrected grade, {regrade.unchanged} were already right.
          </p>
        )}
        {regrade?.ungraded > 0 && !regrading && (
          <p className="text-sm text-amber-800 font-bold">
            The AI could not check {regrade.ungraded} question{regrade.ungraded === 1 ? '' : 's'}. Their grades were
            left as they are. Run this again later.
          </p>
        )}
      </div>
    </div>
  )
}
