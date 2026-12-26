import { useRef, useState } from 'react'
import Button from '../../../shared/components/Button'
import ConfirmDialog from '../../../shared/components/ConfirmDialog'
import LeaveGuard from '../../../shared/components/LeaveGuard'
import PageHeader from '../../../shared/components/PageHeader'
import SeoHelmet from '../../../shared/components/SeoHelmet'
import { useToast } from '../../../shared/components/Toast'
import { GRADES, isLearnerGrade } from '../../../config/curriculum'
import { grantDemoTrials } from '../services/demoTrialsService'
import { downloadCredentialsCsv } from '../export/downloadCredentialsCsv'
import {
  DEFAULT_DAYS,
  DEFAULT_SCHOOL,
  MAX_DAYS,
  MIN_DAYS,
  PLAN_OPTIONS,
  buildGrantPayload,
  buildPreviewRows,
  linesLeft,
  resultWords,
  signInText,
  summariseResults,
  validateBatch,
} from '../lib/demoTrialsCore'
import { serverMessage } from '../../../shared/utils/serverMessage.js'

const LABEL = 'mb-1 block text-sm font-bold theme-text'
const INPUT = 'theme-input w-full rounded-xl border theme-border px-3 py-2.5 text-base min-h-[44px]'
const CARD = 'theme-card theme-border rounded-2xl border p-4 shadow-sm sm:p-5'
const accounts = (n) => `${n} ${n === 1 ? 'account' : 'accounts'}`
const longDay = (ms) => new Date(ms).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })

/** Add rows to the ones already on the page; a retried person replaces their old row. */
const addRows = (old, fresh) => {
  const redone = new Set(fresh.map((r) => r.email))
  return [...(old || []).filter((r) => r.status !== 'error' && !redone.has(r.email)), ...fresh]
}

export default function BulkGrantTrialsPanel() {
  const toast = useToast()
  const [namesBlob, setNamesBlob] = useState('')
  const [password, setPassword] = useState('')
  const [plan, setPlan] = useState('monthly')
  const [days, setDays] = useState(DEFAULT_DAYS)
  const [grade, setGrade] = useState(7)
  const [school, setSchool] = useState(DEFAULT_SCHOOL)
  const [running, setRunning] = useState(false)
  const [results, setResults] = useState(null)
  const [expiresAt, setExpiresAt] = useState(null)
  // The passwords are on this page and nowhere else. The file downloads by
  // itself, but a phone may refuse it, so leaving asks until the admin has
  // pressed Download or Copy.
  const [saved, setSaved] = useState(false)
  const [pending, setPending] = useState(null) // { entries, daysNum }
  const resultsRef = useRef(null)

  const rows = buildPreviewRows(namesBlob)
  const bad = rows.filter((r) => r.problem).length
  const good = rows.length - bad
  const counts = summariseResults(results)
  const planLabel = PLAN_OPTIONS.find((p) => p.id === plan).label

  function choosePlan(id) {
    setPlan(id)
    setDays(PLAN_OPTIONS.find((p) => p.id === id).days)
  }

  function submit(e) {
    e.preventDefault()
    const { error, entries, daysNum } = validateBatch({ namesBlob, password, days })
    if (error) toast.error(error)
    else setPending({ entries, daysNum })
  }

  async function run({ entries, daysNum }) {
    setRunning(true)
    try {
      const out = await grantDemoTrials(buildGrantPayload({ entries, daysNum, grade, plan, school, password }))
      const fresh = Array.isArray(out.results) ? out.results : []
      const next = addRows(results, fresh)
      const done = summariseResults(fresh)
      setResults(next)
      setExpiresAt(out.expiresAt || null)
      setNamesBlob(linesLeft(namesBlob, fresh))
      if (done.ok) {
        setSaved(false)
        try { await downloadCredentialsCsv(next) } catch { /* the buttons below still work */ }
        toast.success(`${accounts(done.ok)} ready. The passwords were downloaded to this device.`)
      }
      if (done.err) toast.error(`${done.err} could not be made. They are still in the box.`)
      setTimeout(() => resultsRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'start' }), 0)
    } catch (err) {
      toast.error(serverMessage(err) || 'The accounts were not made. Try again.')
    }
    setRunning(false)
    setPending(null)
  }

  async function copyAll() {
    try {
      await navigator.clipboard.writeText(signInText(results))
      setSaved(true)
      toast.success('Copied. Paste it into WhatsApp.')
    } catch {
      toast.error('Could not copy. Use Download instead.')
    }
  }

  const unsavedPasswords = Boolean(results) && counts.ok > 0 && !saved

  return (
    <div className="space-y-5">
      <SeoHelmet title="Demo accounts" noIndex />
      <LeaveGuard
        when={running || unsavedPasswords || Boolean(namesBlob.trim())}
        up="/admin/payments"
        title={unsavedPasswords ? 'Have you saved the passwords?' : 'Leave this page?'}
        message={unsavedPasswords
          ? 'The passwords are shown only once. Check that the file is in your downloads, or press Copy all, before you leave.'
          : 'The names you typed are lost if you leave now.'}
      />

      <PageHeader
        eyebrow="Payments"
        title="Demo accounts"
        description="Make up to 50 learner accounts at once, each with a free plan for a number of days. For workshops and schools that want to try ZedExams."
      />

      <form onSubmit={submit} className={`${CARD} space-y-4`}>
        <div>
          <label htmlFor="trial-names" className={LABEL}>Names, one on each line</label>
          <textarea
            id="trial-names"
            value={namesBlob}
            onChange={(e) => setNamesBlob(e.target.value)}
            rows={6}
            placeholder={'Grace Mwale\nTendai Banda, tendai@example.com'}
            className={INPUT}
          />
          <p className="mt-1 text-sm theme-text-muted">
            If they have an email, put it after a comma. If not, we make one from the name. They only use it to sign in.
          </p>
        </div>

        {rows.length > 0 && (
          <div>
            <p className="text-sm font-bold theme-text" role="status">
              {accounts(good)} will be made{bad > 0 && <span className="text-red-700">, {bad} {bad === 1 ? 'line needs' : 'lines need'} fixing</span>}
            </p>
            <ol className="mt-2 max-h-80 theme-border overflow-y-auto rounded-xl border px-3">
              {rows.map((r, i) => (
                <li key={i} className="border-b theme-border py-2 text-sm last:border-b-0">
                  <span className="font-bold theme-text">{i + 1}. {r.name || '(no name)'}</span>
                  {r.email !== '(invalid name)' && <span className="block break-all theme-text-muted">{r.email}</span>}
                  {r.problem && <span className="block font-bold text-red-700">{r.problem}</span>}
                </li>
              ))}
            </ol>
          </div>
        )}

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label className="block">
            <span className={LABEL}>Plan</span>
            <select value={plan} onChange={(e) => choosePlan(e.target.value)} className={INPUT}>
              {PLAN_OPTIONS.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
            </select>
          </label>
          <label className="block">
            <span className={LABEL}>For how many days</span>
            <input type="number" inputMode="numeric" min={MIN_DAYS} max={MAX_DAYS} value={days} onChange={(e) => setDays(e.target.value)} className={INPUT} />
          </label>
          <label className="block">
            <span className={LABEL}>Grade</span>
            <select value={grade} onChange={(e) => setGrade(Number(e.target.value))} className={INPUT}>
              {[...GRADES].reverse().map((g) => <option key={g} value={g}>Grade {g}{isLearnerGrade(g) ? '' : ' (not open yet)'}</option>)}
            </select>
            {!isLearnerGrade(grade) && (
              <span className="mt-1 block text-sm font-bold text-amber-700">Grade {grade} is not open to learners yet. They would only see a waiting page.</span>
            )}
          </label>
          <label className="block">
            <span className={LABEL}>School</span>
            <input value={school} onChange={(e) => setSchool(e.target.value)} className={INPUT} />
          </label>
          <label className="block sm:col-span-2">
            <span className={LABEL}>One password for everybody <span className="font-normal theme-text-muted">(leave empty to give each person their own)</span></span>
            <input value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="off" className={INPUT} />
          </label>
        </div>

        <Button type="submit" size="lg" fullWidth disabled={!good || running}>
          {good ? `Make ${accounts(good)}` : 'Make the accounts'}
        </Button>
      </form>

      {results && (
        <section ref={resultsRef} className={`${CARD} space-y-3`} aria-label="Accounts made">
          <div>
            <h2 className="text-base font-black theme-text">
              {accounts(counts.ok)} ready{counts.err ? `, ${counts.err} not done` : ''}
            </h2>
            {expiresAt && <p className="text-sm theme-text-muted">Their plan ends on {longDay(expiresAt)}.</p>}
          </div>
          {counts.ok > 0 && (
            <>
              <p className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm font-bold text-amber-900">
                The passwords are shown only once. Save them before you leave this page.
              </p>
              <div className="flex flex-wrap gap-2">
                <Button onClick={copyAll}>Copy all for WhatsApp</Button>
                <Button variant="secondary" onClick={() => { downloadCredentialsCsv(results); setSaved(true) }}>Download</Button>
              </div>
            </>
          )}
          <ul className="grid gap-3 sm:grid-cols-2">
            {results.map((r) => (
              <li key={r.email} className="rounded-xl border theme-border p-3 text-sm">
                <p className="break-words font-black theme-text">{r.name}</p>
                <p className="break-all theme-text">{r.email}</p>
                {r.password && r.status !== 'error' && <p className="theme-text">Password: <strong className="break-all font-mono">{r.password}</strong></p>}
                <p className={r.status === 'error' ? 'font-bold text-red-700' : 'theme-text-muted'}>{resultWords(r)}</p>
              </li>
            ))}
          </ul>
        </section>
      )}

      <ConfirmDialog
        open={Boolean(pending)}
        title={`Make ${accounts(pending?.entries.length ?? 0)}?`}
        message={(
          <>
            <p>
              Real accounts that can sign in straight away: Grade {grade}, the {planLabel} plan, free for{' '}
              {pending?.daysNum} {pending?.daysNum === 1 ? 'day' : 'days'}.
            </p>
            {bad > 0 && <p className="mt-2">{bad} {bad === 1 ? 'line is' : 'lines are'} left out. {bad === 1 ? 'It stays' : 'They stay'} in the box for you to fix.</p>}
          </>
        )}
        confirmLabel="Yes, make them"
        cancelLabel="Go back"
        variant="primary"
        loading={running}
        onConfirm={() => run(pending)}
        onCancel={() => setPending(null)}
      />
    </div>
  )
}
