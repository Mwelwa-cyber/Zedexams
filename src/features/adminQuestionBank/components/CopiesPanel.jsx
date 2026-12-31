import { useEffect, useRef, useState } from 'react'
import Button from '../../../shared/components/Button'
import ConfirmDialog from '../../../shared/components/ConfirmDialog'
import ShowMore, { useShowMore } from '../../../shared/components/ShowMore'
import { useToast } from '../../../shared/components/Toast'
import { chooseAnswer, findCopies, putCopiesAway, undoTidy } from '../lib/bankTidyService'
import { sourceLabel } from '../lib/reviewQueueCore'
import BankQuestion from './BankQuestion'
import useBankQuestion from './useBankQuestion'

const n = v => (Number(v) || 0).toLocaleString()
const copiesOf = v => `${n(v)} ${v === 1 ? 'copy' : 'copies'}`
const day = ms => new Date(ms).toLocaleDateString([], { dateStyle: 'medium' })
const NOT_SAVED = 'That did not work. Check your connection and try again.'

function Question({ id, answerLabel, busy, onAnswer }) {
  const { row, status } = useBankQuestion(id)
  if (status === 'loading') return <p className="text-sm text-gray-500">Loading the question…</p>
  if (status !== 'ready') return <p className="text-sm text-red-700">This question could not be loaded.</p>
  return <BankQuestion row={row} answerLabel={answerLabel} busy={busy} onAnswer={onAnswer} />
}

function CopyGroup({ group, busy, onPutAway, onAnswer }) {
  return (
    <div className="space-y-3 rounded-2xl border border-orange-200 bg-white p-4">
      <p className="text-xs font-black text-orange-700">
        This one is kept{group.shared ? '. Teachers already use it from the shared bank' : ''}
      </p>
      <Question id={group.keep} busy={busy} onAnswer={onAnswer} />
      <div className="rounded-xl bg-orange-50 p-3 text-sm text-orange-900">
        <p className="font-black">{copiesOf(group.copies.length)} the same as it, to put away</p>
        <ul className="mt-1 list-disc pl-5">
          {group.copies.slice(0, 6).map(c => (
            <li key={c.id}>{sourceLabel(c.source) || 'Saved'}{c.savedAt ? `, ${day(c.savedAt)}` : ''}</li>
          ))}
          {group.copies.length > 6 && <li>and {n(group.copies.length - 6)} more</li>}
        </ul>
      </div>
      <Button variant="primary" size="sm" disabled={busy} onClick={() => onPutAway(group)}>
        Put away {copiesOf(group.copies.length)}
      </Button>
    </div>
  )
}

function AnswerGroup({ versions, busy, onChoose, onAnswer }) {
  return (
    <div className="grid gap-3 rounded-2xl border border-red-200 bg-white p-4 md:grid-cols-2">
      {versions.map(v => (
        <div key={v.id} className="flex flex-col justify-between gap-3 rounded-xl border border-gray-200 p-3">
          <div className="space-y-2">
            {v.shared && <span className="rounded-full bg-green-100 px-2 py-0.5 text-xs font-bold text-green-700">Teachers use this one now</span>}
            <Question id={v.id} answerLabel="Marked answer" busy={busy} onAnswer={rows => onAnswer(versions, rows)} />
          </div>
          <Button variant="secondary" size="sm" disabled={busy} onClick={() => onChoose(versions, v)}>This answer is right</Button>
        </div>
      ))}
    </div>
  )
}

/**
 * Questions that are in the bank more than once. Looking only counts. Putting
 * away keeps one of each, deletes nothing, and the last clean-up can be undone.
 *
 * @param {{last?: object, disabled: boolean, onBusy: (busy: boolean) => void, onChanged: (ids?: string[]) => void, onAnswer: (rows: object[]) => void}} props
 *   `last` is agentControl/qix.tidy: the last clean-up, while it can be undone.
 *   `onChanged` gets the ids that were settled, or nothing when it was many.
 *   `onAnswer` gets the rows whose answer was changed here.
 */
export default function CopiesPanel({ last, disabled, onBusy, onChanged, onAnswer }) {
  const toast = useToast()
  const [plan, setPlan] = useState(null)
  const [open, setOpen] = useState(null) // 'copies' | 'answers' | null
  const [asking, setAsking] = useState(null) // 'all' | 'undo' | null
  const [doing, setDoing] = useState('') // what is running, in words
  const stop = useRef(false)
  useEffect(() => { stop.current = false; return () => { stop.current = true } }, [])

  const groups = useShowMore(plan?.groups || [], 10, open)
  const answers = useShowMore(plan?.answers || [], 10, open)
  const busy = disabled || Boolean(doing)

  /** Run one piece of work. True when it was saved. */
  async function work(words, fn) {
    setAsking(null)
    setDoing(words)
    onBusy(true)
    let ok = false
    try {
      await fn()
      ok = true
    } catch (e) {
      console.warn('question bank tidy failed', e)
      toast.error(NOT_SAVED)
    }
    setDoing('')
    onBusy(false)
    return ok
  }

  const look = () => work('Looking for copies…', async () => { setPlan(await findCopies()) })

  async function putAwayAll() {
    const all = plan.putAway
    await work(`Putting away ${copiesOf(all)}. Keep this page open.`, async () => {
      const { putAway, failed } = await putCopiesAway(plan.groups, {
        onProgress: done => setDoing(`${n(done)} of ${n(all)} put away. Keep this page open.`),
        shouldStop: () => stop.current,
      })
      toast.success(`${copiesOf(putAway)} put away.${failed ? ' Some were busy and are still here.' : ''}`)
    })
    // Also after a stop half way: what was saved is saved.
    onChanged()
    await look()
  }

  async function putAwayOne(group) {
    if (await work('Putting them away…', async () => {
      const { failed } = await putCopiesAway([group])
      if (failed) throw new Error('not saved')
    })) {
      setPlan(p => ({ ...p, putAway: p.putAway - group.copies.length, groups: p.groups.filter(g => g !== group) }))
      onChanged([group.keep, ...group.copies.map(c => c.id)])
    }
  }

  async function choose(versions, right) {
    if (await work('Saving the answer…', () => chooseAnswer(versions.flatMap(v => v.ids), right.id))) {
      toast.success('Saved. Teachers now get the question with this answer.')
      setPlan(p => ({ ...p, answers: p.answers.filter(a => a !== versions) }))
      onChanged(versions.flatMap(v => v.ids))
    }
  }

  // Every version now marks the same answer, so they are ordinary copies: the next look counts them.
  function answered(versions, rows) {
    onAnswer(rows)
    setPlan(p => ({ ...p, answers: p.answers.filter(a => a !== versions) }))
  }

  async function undo() {
    if (await work('Putting them back…', async () => {
      const back = await undoTidy(last.run)
      toast.success(`${n(back)} question${back === 1 ? '' : 's'} put back.`)
    })) {
      setPlan(null)
      onChanged()
    }
  }

  const lastAt = last?.at?.toMillis?.()
  return (
    <section aria-label="Copies" className="space-y-3 rounded-2xl border theme-border bg-white p-4">
      <ConfirmDialog
        open={asking === 'all'}
        variant="primary"
        title={`Put away ${copiesOf(plan?.putAway || 0)}?`}
        message="One of each question is kept, and a question teachers already use always stays. No quiz or paper changes. Nothing is deleted, and you can undo this."
        confirmLabel={`Put away ${n(plan?.putAway)}`}
        onConfirm={putAwayAll}
        onCancel={() => setAsking(null)}
      />
      <ConfirmDialog
        open={asking === 'undo'}
        variant="primary"
        title="Undo the last clean-up?"
        message={`The ${copiesOf(last?.count || 0)} go back to where they were. A question you have dealt with since stays as it is.`}
        confirmLabel="Undo it"
        onConfirm={undo}
        onCancel={() => setAsking(null)}
      />
      <div className="flex flex-wrap items-center gap-3">
        <div className="min-w-0 flex-1 basis-72 space-y-1 text-sm text-gray-600" role="status">
          <p className="font-black text-gray-800">Copies</p>
          {doing ? <p>{doing}</p> : !plan ? (
            <p>Find questions that are here more than once, with the same words, choices, answer and pictures. This only counts them.</p>
          ) : plan.putAway ? (
            <p>
              {n(plan.putAway)} extra {plan.putAway === 1 ? 'copy' : 'copies'} of {n(plan.groups.length)} question{plan.groups.length === 1 ? '' : 's'}.
              Put away, they leave {n(plan.waiting - plan.putAway)} of {n(plan.waiting)} to review.
            </p>
          ) : <p>No extra copies are waiting.</p>}
          {!doing && plan?.notCompared > 0 && (
            <p>{n(plan.notCompared)} question{plan.notCompared === 1 ? ' is' : 's are'} left out, because a picture or passage may be missing. “Look for pictures” may bring some back.</p>
          )}
        </div>
        {plan?.putAway > 0 && (
          <Button variant="primary" size="md" disabled={busy} onClick={() => setAsking('all')}>Put away all {n(plan.putAway)}</Button>
        )}
        {!plan && <Button variant="primary" size="md" disabled={busy} onClick={look}>Look for copies</Button>}
      </div>

      {plan && (plan.putAway > 0 || plan.answers.length > 0) && (
        <div className="flex flex-wrap gap-2">
          {plan.putAway > 0 && (
            <Button variant="secondary" size="sm" aria-expanded={open === 'copies'} onClick={() => setOpen(o => (o === 'copies' ? null : 'copies'))}>
              {open === 'copies' ? 'Hide the copies' : 'Go through them one by one'}
            </Button>
          )}
          {plan.answers.length > 0 && (
            <Button variant="secondary" size="sm" aria-expanded={open === 'answers'} onClick={() => setOpen(o => (o === 'answers' ? null : 'answers'))}>
              Same question, different answers ({n(plan.answers.length)})
            </Button>
          )}
        </div>
      )}

      {plan && open === 'copies' && (
        <div className="space-y-3">
          {groups.shown.map(g => <CopyGroup key={g.keep} group={g} busy={busy} onPutAway={putAwayOne} onAnswer={onAnswer} />)}
          <ShowMore {...groups.more} />
        </div>
      )}
      {plan && open === 'answers' && (
        <div className="space-y-3">
          <p className="text-sm text-gray-600">Choose the one with the right answer. It is shared with teachers, and the others are put away.</p>
          {answers.shown.map(v => <AnswerGroup key={v[0].id} versions={v} busy={busy} onChoose={choose} onAnswer={answered} />)}
          <ShowMore {...answers.more} />
        </div>
      )}

      {last?.count > 0 && !doing && (
        <div className="flex flex-wrap items-center gap-3 text-sm text-gray-600">
          <span>Last clean-up{lastAt ? `, ${day(lastAt)}` : ''}: {copiesOf(last.count)} put away.</span>
          <Button variant="secondary" size="sm" disabled={busy} onClick={() => setAsking('undo')}>Undo</Button>
        </div>
      )}
    </section>
  )
}
