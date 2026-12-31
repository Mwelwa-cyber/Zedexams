import { Fragment, useEffect, useRef, useState } from 'react'
import RichContent from '../../../editor/RichContent'
import Button from '../../../shared/components/Button'
import ConfirmDialog from '../../../shared/components/ConfirmDialog'
import ShowMore, { useShowMore } from '../../../shared/components/ShowMore'
import { useToast } from '../../../shared/components/Toast'
import { optionLabel } from '../../../utils/mcqChoices'
import { parseBankQuestion } from '../../../utils/questionBankService'
import { changeAnswer, changedAnswers, checkAnswers, planAnswers, undoAnswer, undoRun } from '../lib/bankAnswersService'
import { answerKind, canEditAsPlainText, markedChoice, plainTextInShapeOf } from '../lib/reviewQueueCore'
import { extractRichTextPlain } from '../../../utils/quizRichText.js'
import AnswerEditor from './AnswerEditor'
import BankQuestionView from '../../../curriculum/diagrams/BankQuestionView'
import useBankQuestion from './useBankQuestion'

const n = v => (Number(v) || 0).toLocaleString()
const questionsOf = v => `${n(v)} question${v === 1 ? '' : 's'}`
const usd = v => `$${v.toFixed(2)}`
const NOT_SAVED = 'That did not work. Check your connection and try again.'
const AMOUNTS = [50, 200, 500]
const FIRST_AMOUNT = 50

const STOPPED = {
  budget: 'It stopped, because this month’s AI money is used up. What was checked is kept.',
  ai_down: 'It stopped, because Claude did not answer. What was checked is kept, so try again later.',
}

/** Rounded up to a cent, so what is shown is never less than what it can cost. */
const mostOf = questions => Math.ceil(Math.round(questions.reduce((sum, q) => sum + q.mostUsd, 0) * 1e6) / 1e4) / 100

/** Why some questions are not checked, one line each. */
function leftOutLines(leftOut) {
  const cannotSee = leftOut.picture + leftOut.missing
  return [
    leftOut.unknown > 0 && `${questionsOf(leftOut.unknown)} may have lost a map or passage, so no answer can be judged yet. “Look for pictures” may bring some back.`,
    cannotSee > 0 && `${questionsOf(cannotSee)} ${cannotSee === 1 ? 'needs' : 'need'} a picture that is missing or that Claude cannot see.`,
    leftOut.written > 0 && `${questionsOf(leftOut.written)} ${leftOut.written === 1 ? 'has' : 'have'} a written answer or none to choose from.`,
    leftOut.broken > 0 && `${questionsOf(leftOut.broken)} cannot be read, or ${leftOut.broken === 1 ? 'has' : 'have'} an empty choice.`,
  ].filter(Boolean)
}

/** What Claude found, in a few words. */
function headline(found) {
  if (found.state === 'differs') return `${found.yours ? 'You chose this answer for a copy of the question' : 'Claude’s answer'}: ${optionLabel(found.choice)}`
  if (found.right > 1) return 'Claude finds more than one right choice'
  return found.right === 1 ? 'Claude is not sure of the answer' : 'Claude finds no right choice'
}

function Finding({ found, busy, onSave }) {
  const { row, status } = useBankQuestion(found.id)
  const [editing, setEditing] = useState(false)
  const [newGuide, setNewGuide] = useState(true)
  if (status === 'loading') return <p className="rounded-2xl border border-gray-200 bg-white p-4 text-sm text-gray-500">Loading the question…</p>
  if (status !== 'ready') return <p className="rounded-2xl border border-gray-200 bg-white p-4 text-sm text-red-700">This question could not be loaded.</p>

  const question = parseBankQuestion(row)
  const marked = markedChoice(question)
  const differs = found.state === 'differs'
  // The guide on the question was written for the marked answer, so it most likely explains that one.
  const offersGuide = differs && Boolean(question?.explanation) && Boolean(found.explanation)
  const guide = canEditAsPlainText(question?.explanation, extractRichTextPlain)
    ? plainTextInShapeOf(question?.explanation, found.explanation) : found.explanation

  return (
    <div className="space-y-3 rounded-2xl border border-purple-200 bg-white p-4">
      <div className="flex flex-wrap gap-1.5 text-xs font-bold">
        {found.used
          ? <span className="rounded-full bg-green-100 px-2 py-0.5 text-green-700">Teachers use this one now</span>
          : <span className="rounded-full bg-gray-100 px-2 py-0.5 text-gray-600">Waiting for review</span>}
        {found.copies > 1 && <span className="rounded-full bg-gray-100 px-2 py-0.5 text-gray-600">{n(found.copies)} copies change together</span>}
      </div>
      <BankQuestionView question={question} fallbackText={row.preview} answerLabel="Marked answer" />

      <div className="space-y-2 rounded-xl bg-purple-50 p-3 text-sm text-purple-900">
        <p className="font-black">{headline(found)}</p>
        {differs && <RichContent value={question?.options?.[found.choice]} className="rich-option font-bold" />}
        {found.working && <p>{found.working}</p>}
        {offersGuide && !editing && (
          <label className="flex min-h-[44px] cursor-pointer items-start gap-2 border-t border-purple-200 pt-2">
            <input type="checkbox" checked={newGuide} onChange={e => setNewGuide(e.target.checked)} className="mt-1 h-4 w-4 flex-shrink-0" />
            <span>Put this in place of the marking guide above: “{found.explanation}”</span>
          </label>
        )}
      </div>

      {editing ? (
        <AnswerEditor
          id={`found-${found.id}`} question={question} busy={busy} onCancel={() => setEditing(false)}
          onSave={next => onSave(found, row, next)}
        />
      ) : (
        <div className="flex flex-wrap gap-2">
          {differs && (
            <Button
              variant="primary" size="sm" disabled={busy}
              onClick={() => onSave(found, row, { choice: found.choice, ...(offersGuide && newGuide ? { guide } : {}) }, true)}
            >
              {optionLabel(found.choice)} is right, use it
            </Button>
          )}
          {marked !== null && (
            <Button variant="secondary" size="sm" disabled={busy} onClick={() => onSave(found, row, { choice: marked })}>
              {optionLabel(marked)} is right, keep it
            </Button>
          )}
          <Button variant="secondary" size="sm" disabled={busy} onClick={() => setEditing(true)}>Choose another answer</Button>
        </div>
      )}
    </div>
  )
}

/** An answer in the list of changes: a choice by its letter, or the words themselves. */
const answerWords = (question, value) => (answerKind(question) === 'choice' ? optionLabel(Number(value)) : `“${value}”`)

const timeOf = at => new Date(at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short', hour12: false })
const answersOf = v => `${n(v)} answer${v === 1 ? '' : 's'}`

/** Above the first change of an automatic run: how many are left of it, and one press to put them all back. */
function RunHead({ change, count, busy, onUndoAll }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-purple-50 px-3 py-2 text-sm text-purple-900">
      <p><b>Claude corrected {answersOf(count)}</b>, {timeOf(change.at)}</p>
      {count > 1 && <Button variant="secondary" size="sm" disabled={busy} onClick={() => onUndoAll({ batch: change.batch, count })}>Undo all {n(count)}</Button>}
    </div>
  )
}

function Change({ change, busy, onUndo }) {
  const { row, status } = useBankQuestion(change.id)
  const question = status === 'ready' ? parseBankQuestion(row) : null
  const was = question && (change.noneBefore ? 'no answer' : answerWords(question, change.from))
  const is = question && answerWords(question, change.to)
  return (
    <div className="space-y-2 rounded-xl border border-gray-200 bg-white p-3 text-sm text-gray-700">
      {question && <p>{was === is ? <>Kept as <b>{is}</b></> : <>From <b>{was}</b> to <b>{is}</b></>}{change.copies > 1 ? `, with ${n(change.copies - 1)} ${change.copies === 2 ? 'copy' : 'copies'}` : ''}</p>}
      <p className="text-xs text-gray-500">
        {change.batch ? `Corrected by Claude, ${timeOf(change.at)}`
          : `${change.mine ? 'You' : 'Another admin'}, ${timeOf(change.at)}${change.byClaude ? '. Claude’s answer' : ''}`}
      </p>
      {question ? <BankQuestionView question={question} fallbackText={row.preview} />
        : <p className="text-gray-500">{status === 'loading' ? 'Loading the question…' : 'This question could not be loaded.'}</p>}
      <Button variant="secondary" size="sm" disabled={busy} onClick={() => onUndo(change)}>Undo</Button>
    </div>
  )
}

/**
 * Finding wrong answers and correcting them. Claude works each question out
 * without being told which choice is marked. If the admin leaves the box ticked,
 * it corrects an answer itself when it worked it out twice and chose the same
 * other one both times. Everything else is shown, for a person to decide.
 *
 * @param {{disabled: boolean, onBusy: (busy: boolean) => void, onAnswer: (rows: object[]) => void}} props
 *   `onAnswer` gets every row that changed, copies too.
 */
export default function AnswersPanel({ disabled, onBusy, onAnswer }) {
  const toast = useToast()
  const [plan, setPlan] = useState(null)
  const [asking, setAsking] = useState(null) // the questions the dialog is about, or null
  const [amount, setAmount] = useState(FIRST_AMOUNT)
  const [open, setOpen] = useState(false)
  const [changes, setChanges] = useState(null) // null = the list is closed
  const [doing, setDoing] = useState('')
  const [checking, setChecking] = useState(false)
  const [correct, setCorrect] = useState(true)
  const [result, setResult] = useState('') // what the last check did, until the next one
  const [putBack, setPutBack] = useState(null) // the run the "Undo all" dialog is about
  const stop = useRef(false)
  useEffect(() => { stop.current = false; return () => { stop.current = true } }, [])

  const busy = disabled || Boolean(doing)
  const found = plan?.found || []
  const page = useShowMore(found, 10, open)
  const inRun = new Map()
  for (const c of changes || []) if (c.batch) inRun.set(c.batch, (inRun.get(c.batch) || 0) + 1)
  const headsRun = change => change.batch && changes.find(c => c.batch === change.batch) === change
  const changePage = useShowMore(changes || [], 10, 'changes')
  const used = (plan?.questions || []).filter(q => q.used)
  const waiting = (plan?.questions || []).filter(q => !q.used)
  const chosen = (asking || []).slice(0, amount)
  const most = mostOf(chosen)
  const left = plan?.budget?.leftUsd ?? null
  const tooMuch = left !== null && most > left

  async function work(words, fn) {
    setAsking(null)
    setDoing(words)
    onBusy(true)
    let ok = false
    try {
      await fn()
      ok = true
    } catch (e) {
      console.warn('question bank answers failed', e)
      toast.error(e?.code === 'functions/invalid-argument' ? e.message : NOT_SAVED)
    }
    setDoing('')
    setChecking(false)
    onBusy(false)
    return ok
  }

  const look = () => work('Counting the questions…', async () => { setPlan(await planAnswers()) })

  function askAbout(questions) {
    setAmount(Math.min(FIRST_AMOUNT, questions.length))
    setAsking(questions)
  }

  async function check() {
    const all = chosen.length
    stop.current = false
    setChecking(true)
    setResult('')
    setChanges(null)
    const told = p => `${correct ? `${n(p.corrected)} corrected, ` : ''}${n(p.findings)} to look at.`
    let last = null
    const ok = await work(`Claude is working out ${questionsOf(all)}. Keep this page open.`, async () => {
      last = await checkAnswers(chosen, {
        correct,
        atOnce: plan.atOnce,
        onRows: onAnswer,
        onProgress: p => { last = p; setDoing(`${n(p.looked)} of ${n(all)} checked, ${told(p)} Keep this page open.`) },
        shouldStop: () => stop.current,
      })
      if (last.stopped) toast.error(STOPPED[last.stopped])
    })
    if (last) {
      setResult([
        !ok && 'It stopped half way.',
        `${questionsOf(last.done)} checked, ${told(last)}`,
        last.corrected > 0 && 'The corrected ones are under “Changed answers”, where you can undo them.',
        last.noPicture > 0 && `${n(last.noPicture)} had a picture that does not open.`,
        last.failed > 0 && `${n(last.failed)} did not work, so check again.`,
      ].filter(Boolean).join(' '))
    }
    // Also after a stop half way: what was checked is kept.
    await look()
    setOpen(true)
  }

  async function save(item, row, next, byClaude = false) {
    if (await work('Saving the answer…', async () => {
      const { rows } = await changeAnswer(row, next, { byClaude })
      onAnswer(rows)
    })) {
      toast.success('Saved. You can undo it under “Changed answers”.')
      setPlan(p => ({ ...p, found: p.found.filter(f => f !== item) }))
      setChanges(null)
    }
  }

  const showChanges = () => work('Reading the changes…', async () => { setChanges(await changedAnswers()) })

  async function undo(change) {
    setResult('')
    if (await work('Putting the answer back…', async () => {
      const { rows } = await undoAnswer(change.run)
      onAnswer(rows)
      if (rows.length) toast.success('The answer is back as it was.')
      else toast.error('It was changed again since, so nothing was undone.')
      setChanges(await changedAnswers())
    }) && plan) await look()
  }

  async function undoAll({ batch }) {
    setPutBack(null)
    setResult('')
    if (await work('Putting the answers back…', async () => {
      const { back, failed } = await undoRun(batch, { onRows: onAnswer })
      if (failed) toast.error(`${n(failed)} did not go back. Press “Undo all” again.`)
      else if (back) toast.success('The answers are back as they were.')
      else toast.error('They were changed again since, so nothing was undone.')
      setChanges(await changedAnswers())
    }) && plan) await look()
  }

  return (
    <section aria-label="Answers" className="space-y-3 rounded-2xl border theme-border bg-white p-4">
      <ConfirmDialog
        open={Boolean(asking)} variant="primary"
        title={`Let Claude check ${correct ? 'and correct ' : ''}${questionsOf(chosen.length)}?`}
        message={(
          <div className="space-y-3">
            {(asking?.length || 0) > FIRST_AMOUNT && (
              <label className="flex flex-wrap items-center gap-2">
                <span className="font-bold">How many</span>
                <select value={amount} onChange={e => setAmount(Number(e.target.value))} className="min-h-[44px] rounded-lg border border-gray-300 bg-white px-3 text-gray-800">
                  {AMOUNTS.filter(a => a < asking.length).map(a => <option key={a} value={a}>{n(a)}</option>)}
                  <option value={asking.length}>All {n(asking.length)}</option>
                </select>
              </label>
            )}
            <p>It can cost at most <b>{usd(most)}</b>.{left !== null && ` This month’s AI money has ${usd(left)} left, and teachers use the same money.`}</p>
            {tooMuch && <p className="font-bold text-red-700">That is more than is left. Choose fewer, or wait for the new month.</p>}
            <label className="flex min-h-[44px] cursor-pointer items-start gap-2">
              <input type="checkbox" checked={correct} onChange={e => setCorrect(e.target.checked)} className="mt-1 h-4 w-4 flex-shrink-0" />
              <span><b>Correct the wrong ones for me.</b> An answer changes only when Claude works it out twice and gets the same other answer both times. You can undo each one, or all of them.</span>
            </label>
            <p>{correct ? 'The ones Claude is not sure of are left for you. An answer you chose yourself never changes.' : 'Claude changes no answer. You decide each one it shows you.'}</p>
            <p>A quiz or paper that already has a question keeps its own answer.</p>
          </div>
        )}
        confirmLabel={correct ? 'Check and correct them' : 'Check them'} confirmDisabled={tooMuch} onConfirm={check} onCancel={() => setAsking(null)}
      />
      <ConfirmDialog
        open={Boolean(putBack)} variant="primary" title={`Put ${answersOf(putBack?.count || 0)} back?`}
        message="Each question gets the answer and marking guide it had before Claude corrected it. An answer that was changed again since stays."
        confirmLabel="Put them back" onConfirm={() => undoAll(putBack)} onCancel={() => setPutBack(null)}
      />

      <div className="flex flex-wrap items-center gap-3">
        <div className="min-w-0 flex-1 basis-72 space-y-1 text-sm text-gray-600">
          <p className="font-black text-gray-800">Answers</p>
          <div className="space-y-1" role="status">
            {doing ? <p>{doing}</p> : !plan ? (
              <p>Find wrong answers and correct them. Claude works out each question without seeing which choice is marked, and you see only the ones it is not sure of. Counting them first is free.</p>
            ) : plan.questions.length ? (
              <p>{questionsOf(plan.questions.length)} not checked yet: {[used.length > 0 && `${n(used.length)} that teachers use now`, waiting.length > 0 && `${n(waiting.length)} waiting for review`].filter(Boolean).join(', and ')}.{plan.checked > 0 ? ` ${n(plan.checked)} already checked.` : ''}</p>
            ) : <p>Every question that can be checked has been checked.</p>}
          </div>
          {!doing && result && <p className="font-bold text-gray-800" role="status">{result}</p>}
          {!doing && plan && leftOutLines(plan.leftOut).map(line => <p key={line} className="text-xs">{line}</p>)}
        </div>
        {checking ? <Button variant="secondary" size="md" onClick={() => { stop.current = true }}>Stop</Button>
          : !plan && <Button variant="primary" size="md" disabled={busy} onClick={look}>Count the questions</Button>}
      </div>

      <div className="flex flex-wrap gap-2">
        {used.length > 0 && <Button variant="primary" size="sm" disabled={busy} onClick={() => askAbout(used)}>Check the ones teachers use ({n(used.length)})</Button>}
        {waiting.length > 0 && <Button variant="secondary" size="sm" disabled={busy} onClick={() => askAbout(waiting)}>Check the waiting ones ({n(waiting.length)})</Button>}
        {found.length > 0 && (
          <Button variant="secondary" size="sm" aria-expanded={open} onClick={() => setOpen(o => !o)}>{open ? 'Hide the ones to look at' : found.length === 1 ? 'Look at this one' : `Look at these ${n(found.length)}`}</Button>
        )}
        <Button variant="secondary" size="sm" disabled={busy} aria-expanded={Boolean(changes)} onClick={() => (changes ? setChanges(null) : showChanges())}>
          {changes ? 'Hide the changed answers' : 'Changed answers'}
        </Button>
      </div>

      {open && found.length > 0 && (
        <div className="space-y-3">
          <p className="text-sm text-gray-600">
            Claude can be wrong too, so check before you press. A quiz or paper that already has a question keeps its own answer: correct it there too.
          </p>
          {page.shown.map(f => <Finding key={f.id} found={f} busy={busy} onSave={save} />)}
          <ShowMore {...page.more} />
        </div>
      )}
      {changes && (
        <div className="space-y-3">
          {!changes.length && <p className="text-sm text-gray-600">No answer has been changed here yet.</p>}
          {changePage.shown.map(c => (
            <Fragment key={`${c.run}-${c.at}`}>
              {headsRun(c) && <RunHead change={c} count={inRun.get(c.batch)} busy={busy} onUndoAll={setPutBack} />}
              <Change change={c} busy={busy} onUndo={undo} />
            </Fragment>
          ))}
          <ShowMore {...changePage.more} />
        </div>
      )}
    </section>
  )
}
