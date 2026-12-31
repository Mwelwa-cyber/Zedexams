import { useState } from 'react'
import Button from '../../../shared/components/Button'
import ConfirmDialog from '../../../shared/components/ConfirmDialog'
import ShowMore, { useShowMore } from '../../../shared/components/ShowMore'
import { useToast } from '../../../shared/components/Toast'
import BankQuestionView from '../../../curriculum/diagrams/BankQuestionView'
import { parseBankQuestion } from '../../../utils/questionBankService'
import { putTypedChoicesBack, takeOutTypedChoices } from '../lib/adminQuestionBankService'
import { findTypedTwice } from '../lib/bankTidyService'
import useBankQuestion from './useBankQuestion'

const n = v => (Number(v) || 0).toLocaleString()
const questions = v => `${n(v)} question${v === 1 ? '' : 's'}`
const NOT_SAVED = 'That did not work. Check your connection and try again.'

/** One question as it is and as it would be, with its own button. */
function Change({ item, done, busy, onTake, onBack }) {
  const { row, status } = useBankQuestion(item.id)
  if (status !== 'ready') {
    return <p className="rounded-2xl border border-gray-200 p-4 text-sm text-gray-600">{status === 'loading' ? 'Loading the question…' : 'This question could not be loaded.'}</p>
  }
  const { textJSON: _json, ...question } = parseBankQuestion(row) || {}
  const copies = item.ids.length - 1
  return (
    <div className="space-y-3 rounded-2xl border border-gray-200 bg-white p-4">
      <div className="grid gap-3 md:grid-cols-2">
        <div className="space-y-2 rounded-xl border border-gray-200 p-3">
          <p className="text-xs font-black text-gray-600">Before</p>
          <BankQuestionView question={{ ...question, text: item.before }} />
        </div>
        <div className="space-y-2 rounded-xl border border-green-200 p-3">
          <p className="text-xs font-black text-green-700">After</p>
          <BankQuestionView question={{ ...question, text: item.after }} />
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2 text-sm text-gray-600">
        {done ? (
          <>
            <span className="font-bold text-green-700">Changed</span>
            <Button variant="secondary" size="sm" disabled={busy} onClick={() => onBack(item)}>Undo</Button>
          </>
        ) : (
          <Button variant="primary" size="sm" disabled={busy} onClick={() => onTake([item])}>Change this one</Button>
        )}
        {item.shared && <span>Teachers use this one now.</span>}
        {copies > 0 && <span>{copies === 1 ? 'Its copy changes' : `Its ${n(copies)} copies change`} with it.</span>}
      </div>
    </div>
  )
}

/**
 * Questions that have their choices typed in the question as well ("… A. 5 B. 7
 * C. 4"), so they print twice. Looking changes nothing. Each change is shown
 * first and made only when it is pressed.
 *
 * @param {{disabled: boolean, onBusy: (busy: boolean) => void}} props
 */
export default function TypedTwicePanel({ disabled, onBusy }) {
  const toast = useToast()
  const [plan, setPlan] = useState(null)
  const [done, setDone] = useState(() => new Set())
  const [asking, setAsking] = useState(false)
  const [doing, setDoing] = useState('')
  const busy = disabled || Boolean(doing)
  const { shown, more } = useShowMore(plan?.found || [], 10)
  const waiting = shown.filter(item => !done.has(item.id))

  async function work(words, fn) {
    setAsking(false)
    setDoing(words)
    onBusy(true)
    try {
      await fn()
    } catch (e) {
      console.warn('choices typed twice failed', e)
      toast.error(NOT_SAVED)
    }
    setDoing('')
    onBusy(false)
  }

  const look = () => work('Looking through the bank and the published quizzes…', async () => {
    setPlan(await findTypedTwice())
    setDone(new Set())
  })

  const take = items => work('Saving…', async () => {
    let changed = 0
    let since = 0
    for (const item of items) {
      const saved = await takeOutTypedChoices(item)
      if (saved.length) {
        changed += 1
        setDone(now => new Set(now).add(item.id))
      } else since += 1
    }
    if (changed) toast.success(`${questions(changed)} changed.`)
    if (since) toast.error(`${questions(since)} had changed since you looked, so ${since === 1 ? 'it was' : 'they were'} left alone.`)
  })

  const back = item => work('Saving…', async () => {
    const saved = await putTypedChoicesBack(item)
    if (!saved.length) { toast.error('It was changed again since, so nothing was undone.'); return }
    setDone(now => { const next = new Set(now); next.delete(item.id); return next })
    toast.success('The question is back as it was.')
  })

  return (
    <section aria-label="Choices typed twice" className="space-y-3 rounded-2xl border theme-border bg-white p-4">
      <ConfirmDialog
        open={asking}
        variant="primary"
        title={`Change these ${questions(waiting.length)}?`}
        message="The choices typed at the end of each question go. The choices below it, the right answer, its topic and its place in the bank stay. No quiz or paper changes, and you can undo each one."
        confirmLabel={`Change ${n(waiting.length)}`}
        onConfirm={() => take(waiting)}
        onCancel={() => setAsking(false)}
      />
      <div className="flex flex-wrap items-center gap-3">
        <div className="min-w-0 flex-1 basis-72 space-y-1 text-sm text-gray-600" role="status">
          <p className="font-black text-gray-800">Choices typed twice</p>
          {doing ? <p>{doing}</p> : !plan ? (
            <p>Find questions that have their choices typed in the question too, so they print twice. This only looks.</p>
          ) : plan.found.length ? (
            <p>{questions(plan.found.length)} in the bank. Each one is shown below as it is and as it would be.</p>
          ) : <p>No question in the bank has its choices typed twice.</p>}
        </div>
        {!plan && <Button variant="primary" size="md" disabled={busy} onClick={look}>Look for them</Button>}
      </div>

      {plan?.quizzes.length > 0 && (
        <div className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">
          <p className="font-black">Published quizzes with the same fault. A quiz keeps its own copy, so change it in the quiz.</p>
          <ul className="mt-1 list-disc pl-5">
            {plan.quizzes.map(quiz => (
              <li key={quiz.id}>{quiz.title || 'A quiz with no name'}: question{quiz.numbers.length === 1 ? '' : 's'} {quiz.numbers.join(', ')}</li>
            ))}
          </ul>
        </div>
      )}
      {plan && !plan.quizzes.length && !doing && <p className="text-sm text-gray-600">No published quiz has this fault.</p>}

      {shown.length > 0 && (
        <div className="space-y-3">
          {shown.map(item => <Change key={item.id} item={item} done={done.has(item.id)} busy={busy} onTake={take} onBack={back} />)}
          {waiting.length > 1 && (
            <Button variant="primary" size="md" disabled={busy} onClick={() => setAsking(true)}>Change the {n(waiting.length)} shown here</Button>
          )}
          <ShowMore {...more} />
        </div>
      )}
    </section>
  )
}
