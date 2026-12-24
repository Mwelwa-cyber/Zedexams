import { useEffect } from 'react'

/**
 * ChooseLessonModal — shown when every lesson of a series already has a plan:
 * the teacher says which one to make again. Nothing is made until they choose.
 *
 * @param {{ open: boolean, lessons: { lessonNumber: number|string, title?: string }[],
 *   onChoose: (lessonNumber: number) => void, onCancel: () => void }} props
 */
export function ChooseLessonModal({ open, lessons = [], onChoose, onCancel }) {
  useEffect(() => {
    if (!open) return undefined
    const onKey = (e) => { if (e.key === 'Escape') onCancel() }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [open, onCancel])

  if (!open) return null
  return (
    <div
      className="lps-game fixed inset-0 z-[60] flex items-center justify-center bg-black/40 px-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="choose-lesson-title"
      onClick={onCancel}
    >
      <div
        className="max-h-[80vh] w-full max-w-sm overflow-y-auto rounded-2xl border-2 border-card-border bg-card p-5"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 id="choose-lesson-title" className="font-display text-[17px] font-extrabold text-ink">
          All {lessons.length} lessons have a plan
        </h2>
        <p className="mt-1.5 text-[14px] leading-snug text-ink-muted">
          Choose one to make again. The old plan stays in My Library.
        </p>
        <div className="mt-4 flex flex-col gap-2">
          {lessons.map((lesson) => {
            const n = Number(lesson.lessonNumber)
            return (
              <button
                key={n}
                type="button"
                onClick={() => onChoose(n)}
                className="min-h-[48px] w-full rounded-xl border-2 border-line bg-card px-3 py-2 text-left text-[14px] font-bold text-ink hover:bg-accent-tint"
              >
                Lesson {n}{lesson.title ? `: ${lesson.title}` : ''}
              </button>
            )
          })}
        </div>
        <button
          type="button"
          onClick={onCancel}
          className="mt-3 min-h-[44px] w-full rounded-lg px-3 text-[14px] font-bold text-ink-muted hover:bg-accent-tint"
        >
          Cancel
        </button>
      </div>
    </div>
  )
}
