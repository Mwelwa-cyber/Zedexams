import RichContent from '../../../editor/RichContent'
import DiagramSvg from '../../../curriculum/diagrams/DiagramSvg'
import BankSharedPart from '../../../curriculum/diagrams/BankSharedPart'
import ExtraQuestionImages from '../../../shared/components/ExtraQuestionImages'
import ZoomableImage from '../../../shared/components/ZoomableImage'
import { optionLabel } from '../../../utils/mcqChoices'
import { resolveQuestionFigure } from '../../../utils/questionFigure'
import { isAnswerMissing } from '../../../utils/quizValidation.js'

function OptionPicture({ media, letter }) {
  if (media?.diagram) {
    return <DiagramSvg libraryKey={media.diagram.libraryKey} params={media.diagram.params} alt={media.alt || ''} className="quiz-option-image" />
  }
  if (!media?.imageUrl) return null
  return <ZoomableImage src={media.imageUrl} alt={media.alt || `Picture for ${letter}`} className="max-h-40 rounded-lg object-contain" />
}

/**
 * A question from the bank as an admin has to judge it: its words with their
 * maths and tables, its pictures (tap to open), and every choice with the right
 * one ticked. The review card used to show the marked answer alone, so a wrong
 * tick or a choice that says the same thing twice could not be seen.
 */
export default function BankQuestionView({ question, fallbackText = '', answerLabel = 'Right answer' }) {
  if (!question) return <p className="text-sm font-bold text-gray-800">{fallbackText || 'This question has no words saved.'}</p>
  const figure = resolveQuestionFigure(question)
  const options = Array.isArray(question.options) ? question.options : []
  const missing = isAnswerMissing(question)
  const right = missing || question.correctAnswer === '' || question.correctAnswer == null ? null : question.correctAnswer
  const written = right ?? question.answer

  return (
    <div className="space-y-3 text-sm text-gray-800">
      <BankSharedPart part={question.passage} />
      <RichContent value={question.text} className="font-bold leading-snug" fallback={<span className="font-bold">{fallbackText || '(no words)'}</span>} />
      {figure.kind === 'diagram' && (
        <DiagramSvg libraryKey={figure.libraryKey} params={figure.params} alt="Diagram for this question" className="mx-auto max-h-60 w-full" />
      )}
      {figure.kind === 'image' && (
        <ZoomableImage
          src={figure.imageUrl}
          alt="Picture for this question. Tap to open it."
          fallbackText={question.diagramText}
          className="max-h-60 w-full rounded-xl object-contain"
        />
      )}
      <ExtraQuestionImages question={question} />

      {options.length > 0 ? (
        <ul className="space-y-1.5">
          {options.map((option, index) => {
            const correct = right !== null && index === Number(right)
            return (
              <li
                key={index}
                className={`flex items-start gap-2 rounded-xl border px-3 py-2 ${
                  correct ? 'border-green-300 bg-green-50 text-green-900' : 'border-gray-200 bg-white text-gray-700'
                }`}
              >
                <span className="font-black">{optionLabel(index)}.</span>
                <div className="min-w-0 flex-1 space-y-1">
                  <OptionPicture media={question.optionMedia?.[index]} letter={optionLabel(index)} />
                  <RichContent value={option} className="rich-option" />
                </div>
                {correct && <span className="whitespace-nowrap text-xs font-black">✓ {answerLabel}</span>}
              </li>
            )
          })}
        </ul>
      ) : !missing && (
        <div>
          <span className="font-bold">Answer: </span>
          {written ? <RichContent value={String(written)} className="inline" /> : 'none written, the marker decides'}
        </div>
      )}

      {missing && (
        <p className="rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 font-black text-amber-900">No answer chosen</p>
      )}
      {question.explanation && (
        <div className="text-gray-600">
          <span className="font-bold">Marking guide: </span>
          <RichContent value={question.explanation} className="inline" />
        </div>
      )}
    </div>
  )
}
