import { useState } from 'react'
import Button from '../../../shared/components/Button'
import { useToast } from '../../../shared/components/Toast'
import { parseBankQuestion } from '../../../utils/questionBankService'
import { extractRichTextPlain } from '../../../utils/quizRichText.js'
import { isAnswerMissing } from '../../../utils/quizValidation.js'
import { changeAnswer, undoAnswer } from '../lib/bankAnswersService'
import { answerKind, withSavedAnswer } from '../lib/reviewQueueCore'
import AnswerEditor from './AnswerEditor'
import BankQuestionView from '../../../curriculum/diagrams/BankQuestionView'

const words = value => {
  try { return extractRichTextPlain(value) } catch { return String(value || '') }
}

/**
 * A question from the bank with a "Change the answer" button under it.
 *
 * @param {{row: object, answerLabel?: string, busy?: boolean, onAnswer?: (rows: object[]) => void}} props
 *   `onAnswer` gets every row that changed, copies too: [{ id, data, version, settled }].
 */
export default function BankQuestion({ row, answerLabel, busy = false, onAnswer = () => {} }) {
  const toast = useToast()
  const [open, setOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(null) // this row as the server answered it
  const [run, setRun] = useState(null) // the change that can be undone here
  const now = withSavedAnswer(row, saved)
  const question = parseBankQuestion(now)

  async function work(fn, failed) {
    setSaving(true)
    try {
      await fn()
    } catch (e) {
      console.warn('changing an answer failed', e)
      // The server says in words when the question changed meanwhile.
      toast.error(e?.code === 'functions/invalid-argument' ? e.message : failed)
    }
    setSaving(false)
  }

  function took(rows) {
    setSaved(rows.find(r => r.id === row.id) || null)
    onAnswer(rows)
  }

  const save = next => work(async () => {
    const done = await changeAnswer(now, next)
    setRun(done.run)
    setOpen(false)
    took(done.rows)
    const copies = done.rows.length - 1
    toast.success(`The answer is saved${copies > 0 ? ` on this question and ${copies} ${copies === 1 ? 'copy' : 'copies'} of it` : ''}.`)
  }, 'The answer was not saved. Check your connection and try again.')

  const undo = () => work(async () => {
    const { rows } = await undoAnswer(run)
    setRun(null)
    took(rows)
    if (rows.length) toast.success('The answer is back as it was.')
    else toast.error('It was changed again since, so nothing was undone.')
  }, 'That was not undone. Check your connection and try again.')

  return (
    <div className="space-y-3">
      <BankQuestionView question={question} fallbackText={words(row.preview)} answerLabel={answerLabel} />
      {open ? (
        <AnswerEditor key={now.version} id={row.id} question={question} busy={busy || saving} onSave={save} onCancel={() => setOpen(false)} />
      ) : answerKind(question) && (
        <div className="flex flex-wrap items-center gap-2 text-sm text-gray-600">
          <Button variant="secondary" size="sm" disabled={busy || saving} onClick={() => setOpen(true)}>
            {isAnswerMissing(question) ? 'Choose the answer' : 'Change the answer'}
          </Button>
          {run && (
            <>
              <span className="font-bold text-green-700">Answer changed</span>
              <Button variant="secondary" size="sm" disabled={busy || saving} onClick={undo}>Undo</Button>
            </>
          )}
        </div>
      )}
    </div>
  )
}
