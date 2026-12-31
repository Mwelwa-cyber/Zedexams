/**
 * "Change the limit" on /admin/ai-costs: an admin types the monthly limit that
 * stops the AI. The typed number is the limit as it stands (it no longer
 * follows what people pay) until somebody changes it or goes back to automatic.
 *
 * Every change asks first and says what it can cost. A number more than twice
 * the limit now has to be typed again in the question.
 */

import { useState } from 'react'
import Button from '../../../shared/components/Button'
import ConfirmDialog from '../../../shared/components/ConfirmDialog'
import { serverMessage } from '../../../shared/utils/serverMessage'
import { saveAiMonthlyLimit } from '../lib/aiBudget'
import {
  automaticWords, changeQuestion, isBigJump, nextStart, setWhen, typedProblem, typedUsd, usd,
} from '../lib/limitCore'

const INPUT = 'theme-input min-h-[44px] w-full rounded-xl border theme-border px-3 text-base'

export default function LimitEditor({ limit, budget, month, onSaved }) {
  const [text, setText] = useState('')
  const [problem, setProblem] = useState('')
  const [asking, setAsking] = useState(null) // { next }: a number, or null for automatic
  const [again, setAgain] = useState('')
  const [busy, setBusy] = useState(false)
  const [said, setSaid] = useState('')
  const [failed, setFailed] = useState('')

  function ask(next) {
    setSaid('')
    setFailed('')
    setAgain('')
    setAsking({ next })
  }

  function submit(e) {
    e.preventDefault()
    const wrong = typedProblem(text, limit)
    setProblem(wrong)
    if (!wrong) ask(typedUsd(text))
  }

  async function save() {
    const { next } = asking
    setBusy(true)
    setFailed('')
    try {
      await saveAiMonthlyLimit({ limitUsd: next, typedAgainUsd: typedUsd(again) })
      setAsking(null)
      setText('')
      setSaid(`Saved. The limit is now ${next === null ? 'automatic' : usd(next)}. The AI tools follow it within about a minute.`)
      onSaved()
    } catch (err) {
      setFailed(serverMessage(err) || 'Could not save the limit. Check your connection and try again.')
    } finally {
      setBusy(false)
    }
  }

  const question = asking && changeQuestion({ next: asking.next, limit, budget, month })
  const typeAgain = Boolean(asking) && asking.next !== null && isBigJump(budget.budgetUsd, asking.next, limit)

  return (
    <div className="border-t theme-border pt-4">
      <h2 className="theme-text font-black text-base">Change the limit</h2>
      <p className="theme-text-muted text-sm mt-1 max-w-prose">
        When spending reaches this limit, the AI tools stop for everybody. They start again
        on {nextStart(month)}, or when you set a higher limit here.
      </p>

      <form onSubmit={submit} noValidate className="mt-3">
        <label htmlFor="ai-limit" className="block text-sm font-bold theme-text">
          New monthly limit, in US dollars
        </label>
        <div className="mt-1 flex flex-wrap items-start gap-2">
          <input
            id="ai-limit"
            type="text"
            inputMode="numeric"
            autoComplete="off"
            value={text}
            onChange={(e) => { setText(e.target.value); setProblem('') }}
            placeholder={`e.g. ${Math.min(limit.maxUsd, Math.ceil((budget.budgetUsd || limit.minUsd) / 10) * 10 + 5)}`}
            aria-invalid={Boolean(problem)}
            aria-describedby="ai-limit-help"
            className={`${INPUT} max-w-[10rem]`}
          />
          <Button type="submit" className="min-h-[44px]">Set the limit</Button>
        </div>
        <div id="ai-limit-help" className="mt-1.5 text-sm max-w-prose">
          {problem && <p role="alert" className="font-bold text-rose-700">{problem}</p>}
          <p className="theme-text-muted">
            A whole number from {usd(limit.minUsd)} to {usd(limit.maxUsd)}. A higher limit can cost
            you up to that much real money every month.
          </p>
        </div>
      </form>

      {said && <p role="status" className="mt-3 text-sm font-bold text-emerald-700">{said}</p>}

      <p className="theme-text-muted text-sm mt-3 max-w-prose">
        {limit.setUsd
          ? `Set by ${limit.setByEmail || 'an admin'}${limit.setAtMs ? ` on ${setWhen(limit.setAtMs)}` : ''}. It stays the same every month and does not follow what you earn.`
          : `The limit is automatic: ${automaticWords(limit)}. A number you set here is used instead.`}
      </p>
      {Boolean(limit.setUsd) && limit.automaticUsd > 0 && (
        <Button variant="secondary" className="mt-2 min-h-[44px]" onClick={() => ask(null)}>
          Go back to the automatic limit
        </Button>
      )}

      <ConfirmDialog
        open={Boolean(asking)}
        variant="primary"
        title={question?.title}
        confirmLabel={question?.confirm}
        cancelLabel="Leave it as it is"
        loading={busy}
        confirmDisabled={typeAgain && typedUsd(again) !== asking.next}
        onConfirm={save}
        onCancel={() => setAsking(null)}
        message={question && (
          <div className="space-y-3">
            {question.lines.map((line) => <p key={line}>{line}</p>)}
            {typeAgain && (
              <label className="block font-bold theme-text">
                That is more than twice the limit now. Type {asking.next} again to be sure.
                <input
                  type="text"
                  inputMode="numeric"
                  autoComplete="off"
                  value={again}
                  onChange={(e) => setAgain(e.target.value)}
                  className={`${INPUT} mt-1`}
                />
              </label>
            )}
            {failed && <p role="alert" className="font-bold text-rose-700">{failed}</p>}
          </div>
        )}
      />
    </div>
  )
}
