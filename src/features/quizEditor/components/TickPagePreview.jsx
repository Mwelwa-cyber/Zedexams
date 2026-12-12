/**
 * The Quiz Editor's view of a "tick on the paper" question: the printed page
 * with one ring over each option letter, the correct one filled in green.
 *
 * Tapping a ring makes that letter the correct answer — the same change the
 * option list makes. The rings themselves are not moved here; they are placed
 * in Past Paper Studio → Quiz → "Tick on the paper". Rules and wording:
 * lib/tickPageEditor.js.
 *
 * Rings are positioned in percentages of the image box, like the learner's
 * card, so they sit on the same letters at any width. Colours are fixed
 * (not theme tokens) because they are drawn over a scanned white page.
 */
import { useState } from 'react'
import { safeImageSrc } from '../../../shared/utils/safeImageSrc.js'
import { tickPageEditorModel, canPickTickAnswer } from '../lib/tickPageEditor.js'

export default function TickPagePreview({ question, onPickAnswer }) {
  const model = tickPageEditorModel(question)
  const [failed, setFailed] = useState(false)
  if (!model) return null
  const canPick = typeof onPickAnswer === 'function'

  return (
    <section
      className="theme-bg-subtle theme-border space-y-2 rounded-xl border-2 p-3"
      aria-label="Tick on the paper question"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="theme-text text-sm font-black">
          Answered on the page{model.page ? ` (page ${model.page})` : ''}
        </p>
        <p className="theme-text-muted text-xs font-bold">
          {model.correctLetter ? `Correct answer: ${model.correctLetter}` : 'No correct answer chosen yet'}
        </p>
      </div>
      <p className="theme-text-muted text-xs font-bold leading-relaxed">
        Learners tap a {model.shape === 'box' ? 'box' : 'ring'} on the printed page.
        {canPick ? ` Tap a ${model.shape === 'box' ? 'box' : 'ring'} here to make it the correct answer.` : ''}
        {' '}To move the {model.shape === 'box' ? 'boxes' : 'rings'}, use Past Paper Studio → Quiz → Tick on the paper.
      </p>
      {model.mismatch && (
        <p role="alert" className="rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-xs font-bold text-red-800">
          {model.mismatch}
        </p>
      )}
      {failed ? (
        <p role="alert" className="rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-xs font-bold text-red-800">
          The page picture could not be loaded, so the rings cannot be shown. The question itself is unchanged.
        </p>
      ) : (
        <div className="relative mx-auto w-full max-w-2xl overflow-hidden rounded-lg border border-slate-300 bg-white">
          <img
            src={safeImageSrc(model.imageUrl)}
            alt={model.imageAlt}
            className="block h-auto w-full select-none"
            draggable={false}
            onError={() => setFailed(true)}
          />
          {model.rings.map(ring => (
            <button
              key={ring.index}
              type="button"
              disabled={!canPick || !canPickTickAnswer(question, ring.index)}
              onClick={() => onPickAnswer(ring.index)}
              aria-pressed={ring.isCorrect}
              aria-label={`Option ${ring.letter}${ring.isCorrect ? ', correct answer' : ''}`}
              title={ring.isCorrect ? `${ring.letter} is the correct answer` : `Make ${ring.letter} the correct answer`}
              className="absolute flex min-h-0 items-center justify-center p-0 text-[10px] font-black leading-none shadow-none"
              style={{
                left: `${ring.leftPercent}%`,
                top: `${ring.topPercent}%`,
                width: `${model.sizePercent}%`,
                aspectRatio: '1 / 1',
                transform: 'translate(-50%, -50%)',
                borderRadius: model.shape === 'box' ? '12%' : '50%',
                border: `2px solid ${ring.isCorrect ? '#15803d' : '#1d4ed8'}`,
                background: ring.isCorrect ? 'rgba(34, 197, 94, 0.35)' : 'rgba(255, 255, 255, 0.15)',
                color: ring.isCorrect ? '#14532d' : '#1e3a8a',
                cursor: canPick ? 'pointer' : 'default',
              }}
            >
              {ring.isCorrect ? '✓' : ''}
            </button>
          ))}
        </div>
      )}
    </section>
  )
}
