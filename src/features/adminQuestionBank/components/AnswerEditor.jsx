import { useState } from 'react'
import RichContent from '../../../editor/RichContent'
import Button from '../../../shared/components/Button'
import { optionLabel } from '../../../utils/mcqChoices'
import { extractRichTextPlain } from '../../../utils/quizRichText.js'
import { answerKind, canEditAsPlainText, markedChoice, plainTextInShapeOf } from '../lib/reviewQueueCore'

const plain = value => {
  try { return extractRichTextPlain(value) } catch { return String(value || '') }
}
const BOX = 'w-full rounded-lg border border-indigo-200 bg-white px-3 py-2 text-sm text-gray-800'

/**
 * Choosing or writing the right answer of one question, and correcting its
 * marking guide, which may still explain the old one.
 *
 * @param {{id: string, question: object, busy: boolean, onSave: (next: object) => void, onCancel: () => void}} props
 *   `onSave` gets { choice } or { written }, with { guide } only when it was changed.
 */
export default function AnswerEditor({ id, question, busy, onSave, onCancel }) {
  const kind = answerKind(question)
  const marked = markedChoice(question)
  const [choice, setChoice] = useState(marked)
  const [written, setWritten] = useState(() => (kind === 'written' ? plain(String(question.correctAnswer ?? '')) : ''))
  const canEdit = canEditAsPlainText(question.explanation, plain)
  const before = canEdit ? plain(question.explanation) : ''
  const [guide, setGuide] = useState(before)
  const [replace, setReplace] = useState(false) // a guide with maths in it is only ever replaced on purpose

  const answered = kind === 'choice' ? choice !== null : Boolean(written.trim())
  function save() {
    const next = kind === 'choice' ? { choice } : { written: written.trim() }
    const newGuide = canEdit ? guide !== before : replace && guide.trim() !== ''
    onSave(newGuide ? { ...next, guide: canEdit ? plainTextInShapeOf(question.explanation, guide) : guide.trim() } : next)
  }

  return (
    <div className="space-y-3 rounded-xl border border-indigo-100 bg-indigo-50 p-3 text-sm text-gray-800">
      {kind === 'choice' ? (
        <fieldset className="space-y-1.5">
          <legend className="mb-1 text-xs font-black text-indigo-700">Which answer is right?</legend>
          {question.options.map((option, i) => (
            <label key={i} className="flex min-h-[44px] cursor-pointer items-center gap-2 rounded-lg border border-indigo-200 bg-white px-3 py-2">
              <input type="radio" name={`answer-${id}`} checked={choice === i} onChange={() => setChoice(i)} className="h-4 w-4 flex-shrink-0" />
              <span className="font-black">{optionLabel(i)}.</span>
              <span className="min-w-0 flex-1"><RichContent value={option} className="rich-option" /></span>
              {i === marked && <span className="text-xs text-gray-500">marked now</span>}
            </label>
          ))}
        </fieldset>
      ) : (
        <label className="block space-y-1">
          <span className="block text-xs font-black text-indigo-700">The right answer</span>
          <input type="text" inputMode={question.type === 'numeric' ? 'decimal' : undefined} value={written} onChange={e => setWritten(e.target.value)} className={BOX} />
        </label>
      )}

      {canEdit || replace ? (
        <label className="block space-y-1">
          <span className="block text-xs font-black text-indigo-700">Marking guide{before ? '. Check that it does not explain the old answer.' : ' (you can leave it empty)'}</span>
          <textarea value={guide} rows={3} onChange={e => setGuide(e.target.value)} className={BOX} />
        </label>
      ) : (
        <div className="space-y-2">
          <p className="text-xs text-indigo-700">The marking guide above has maths or formatting, so it cannot be edited here. If it explains the old answer, write a new one.</p>
          <Button variant="secondary" size="sm" onClick={() => setReplace(true)}>Write a new marking guide</Button>
        </div>
      )}

      <div className="flex gap-2">
        <Button variant="primary" size="sm" className="flex-1" disabled={busy || !answered} onClick={save}>Save the answer</Button>
        <Button variant="secondary" size="sm" className="flex-1" onClick={onCancel}>Cancel</Button>
      </div>
      <p className="text-xs text-gray-600">Copies of this question in the bank change with it. A quiz or paper that already has it keeps its own answer, so correct it there too.</p>
    </div>
  )
}
