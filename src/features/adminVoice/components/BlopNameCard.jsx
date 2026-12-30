/** /admin/voice: Blop says each learner's first name. The switch, the limits, and one name to try. */
import { useCallback, useEffect, useRef, useState } from 'react'
import ConfirmDialog from '../../../shared/components/ConfirmDialog'
import { useToast } from '../../../shared/components/Toast'
import { NAME_LIMITS, fetchBlopNames, saveBlopNames, tryBlopName } from '../lib/blopName'

const num = new Intl.NumberFormat('en-ZM')
const BUTTON = 'rounded-radius-md border-2 border-[color:var(--text-muted)] min-h-[44px] px-4 text-sm font-bold theme-text disabled:opacity-50'
const WHY = {
  'day-limit': 'Today’s limit is reached.', 'month-limit': 'This month’s limit is reached.', 'credit-limit': 'This month’s credits are used up.',
  'learner-limit': 'You have tried two new names today. Try one you have heard before, or wait until tomorrow.',
  'failed-today': 'That name could not be recorded today. Try another one.', making: 'It is being recorded. Try again in a minute.',
}

export default function BlopNameCard() {
  const toast = useToast()
  const [state, setState] = useState(null) // { on, counts }, or 'error'
  const [asking, setAsking] = useState(false)
  const [busy, setBusy] = useState('')
  const [name, setName] = useState('')
  const audio = useRef(null)

  const load = useCallback(() => fetchBlopNames().then(setState).catch(() => setState('error')), [])
  useEffect(() => { load() }, [load])
  useEffect(() => () => { audio.current?.pause(); if (audio.current?.src) URL.revokeObjectURL(audio.current.src) }, [])

  const on = state?.on === true
  const flip = async () => {
    setAsking(false)
    setBusy('switch')
    try {
      await saveBlopNames(!on)
      setState((s) => ({ ...s, on: !on }))
      toast.success(on ? 'Names are off. Blop says the plain hello to everyone.' : 'Names are on. Blop records each new first name once.')
    } catch { toast.error('That was not saved. Check your connection and try again.') } finally { setBusy('') }
  }
  const hear = async () => {
    setBusy('try')
    try {
      const url = await tryBlopName(name.trim())
      if (audio.current) { audio.current.pause(); URL.revokeObjectURL(audio.current.src) }
      audio.current = new Audio(url)
      await audio.current.play()
      load()
    } catch (err) {
      toast.error(WHY[err?.message] ?? (String(err?.code).includes('invalid-argument') ? 'Type one first name, such as Mutale.' : 'It could not be recorded just now.'))
    } finally { setBusy('') }
  }

  return (
    <section className="rounded-radius-md border-2 border-transparent theme-bg-subtle p-4 mb-4">
      <h2 className="theme-text font-display font-black text-sm uppercase tracking-wider mb-3">Blop says the learner&rsquo;s name</h2>
      <div className="flex flex-wrap items-center gap-2">
        <span className="theme-text text-sm font-bold">{state === null ? 'Checking…' : state === 'error' ? 'Could not check the switch.' : `Names: ${on ? 'On' : 'Off'}`}</span>
        {state === 'error'
          ? <button type="button" className={BUTTON} onClick={load}>Try again</button>
          : <button type="button" className={BUTTON} aria-pressed={on} disabled={!state || busy === 'switch'} onClick={() => (on ? flip() : setAsking(true))}>{busy === 'switch' ? 'Saving…' : on ? 'Switch names off' : 'Switch names on'}</button>}
      </div>
      <p className="theme-text-muted text-xs mt-1">
        On: a learner&rsquo;s first name is recorded once by ElevenLabs, and everyone with that name hears the same recording. It waits until the learner&rsquo;s grown-up has approved the account. Off: Blop says &ldquo;Hello!&rdquo; and nothing is sent.
      </p>
      {state?.counts && (
        <p className="theme-text text-sm mt-3 tabular-nums">
          New names: {num.format(state.counts.today)} of {NAME_LIMITS.namesPerDay} today, {num.format(state.counts.month)} of {NAME_LIMITS.namesPerMonth} this month.
          Credits: {num.format(state.counts.monthCredits)} of {num.format(NAME_LIMITS.creditsPerMonth)} this month. In all: {num.format(state.counts.total)} names, {num.format(state.counts.totalCredits)} credits.
        </p>
      )}
      <form className="mt-3 flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); hear() }}>
        <label className="min-w-0 flex-1">
          <span className="theme-text-muted text-sm font-bold">Hear a name first (about 15 credits, works with the switch off)</span>
          <input type="text" maxLength={20} value={name} onChange={(e) => setName(e.target.value)} placeholder="Mutale" className="mt-1 w-full min-h-[44px] rounded-radius-md border-2 theme-border bg-transparent px-3 py-2 text-sm theme-text" />
        </label>
        <button type="submit" className={BUTTON} disabled={!name.trim() || busy === 'try'}>{busy === 'try' ? 'Getting it…' : 'Listen'}</button>
      </form>
      <ConfirmDialog
        open={asking}
        title="Send learners’ first names to ElevenLabs?"
        message="ElevenLabs is a company outside ZedExams. Before you switch this on, the privacy page and the Google Play data form must say that a learner’s first name goes to them."
        confirmLabel="Switch on"
        onConfirm={flip}
        onCancel={() => setAsking(false)}
      />
    </section>
  )
}
