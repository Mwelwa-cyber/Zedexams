import { Eye, Info } from 'lucide-react'
import { cleanSubjectName } from '../../../../../shared/utils/subjectName.js'
import { formatFriendlyDate } from '../../sections/LessonDetailsForm.jsx'
import { FormatOptionsStep } from './FormatOptionsStep.jsx'
import { environmentChoiceLabel } from './LessonContextStep.jsx'
import { TOPIC_STEP } from '../wizardSteps'
import { outcomesForRow, planningModeFor } from '../../../lib/lessonScope'

const CURRICULUM_SHORT = { cbc: 'CBC', previous: 'Previous curriculum' }

const CARD_CLS = 'rounded-2xl border-2 border-card-border bg-card p-4 shadow-[0_2px_0_var(--zt-card-border)]'

function SummaryRow({ label, value, stepIndex, onEditStep }) {
  return (
    <div className="flex min-h-[48px] items-center gap-2.5">
      <div className="min-w-0 flex-1">
        <dt className="text-[12px] font-bold text-ink-muted">{label}</dt>
        <dd className="text-[14px] font-semibold leading-snug text-ink">{value || '—'}</dd>
      </div>
      <button
        type="button"
        onClick={() => onEditStep(stepIndex)}
        aria-label={`Edit ${label}`}
        className="inline-flex min-h-[40px] flex-shrink-0 items-center rounded-lg px-2.5 text-[13px] font-bold text-accent-text hover:bg-accent-tint"
      >
        Edit
      </button>
    </div>
  )
}

/**
 * What Generate will do when the subtopic already has saved lessons. The
 * button itself always reads "Generate lesson plan"; this line carries what
 * used to be folded into a changing button label.
 *
 * @returns {{ have: string, will: string, lastNumber: number }|null}
 */
function existingLessonNote(lessons, generateState, planningMode) {
  if (planningMode === 'series' || !Array.isArray(lessons) || lessons.length === 0) return null
  const last = lessons[lessons.length - 1]
  const lastNumber = Number(last?.lessonNumber) || lessons.length
  const have = lessons.length === 1 ? `Lesson ${lastNumber}` : `${lessons.length} lessons`
  const next = Number(generateState?.nextLessonNumber) || null
  const will = generateState?.action === 'create-next' && next
    ? `This makes Lesson ${next}.`
    : 'You can make the next lesson or make one again. You choose after pressing the button.'
  return { have, will, lastNumber }
}

/**
 * Step 3 — Check and generate.
 *
 * A four-line summary of the lesson with Edit links back to the step that owns
 * each line (every other value is kept — the draft is the single source of
 * truth), then how long the plan should be, and the Advanced options. The
 * Generate action itself lives in the wizard navigation, so it appears exactly
 * once, on this step only.
 *
 * Props:
 *   studioState   : full useStudioState() value (read-only here)
 *   onEditStep    : (stepIndex) => void
 *   hasPlan       : boolean — a plan exists OR a generation is in flight/failed
 *   onViewPlan    : () => void — reopen the document canvas view
 *   lessonMemory  : { lessons, subtopicName, onOpenLesson } — saved lessons for
 *                   the chosen subtopic
 *   generateState : generateButtonState() — what Generate will do next
 *   series        : seriesTarget() plus { lessons, written } while planning a
 *                   series, else null
 *   onPickSeriesLesson : (lessonNumber) => void
 *   onUpdateFormat / onUpdateAdvanced / onUpdateSection / onUpdateMedium :
 *                   the format setters, handed straight to FormatOptionsStep
 */
export function ReviewGenerateStep({
  studioState,
  onEditStep,
  hasPlan = false,
  onViewPlan,
  lessonMemory = {},
  generateState = null,
  series = null,
  onPickSeriesLesson,
  onUpdateFormat,
  onUpdateAdvanced,
  onUpdateSection,
  onUpdateMedium,
}) {
  const generating = studioState.generationStatus === 'loading'
  const {
    curriculumMode,
    lessonDetails,
    topicData,
    selectedOutcomes,
    learningEnvironments,
    lessonSeries,
    lessonBreakdown,
    formatOptions,
  } = studioState

  const planningMode = planningModeFor(curriculumMode, lessonSeries)

  const classAndSubject = [
    lessonDetails.grade,
    cleanSubjectName(lessonDetails.subject),
    CURRICULUM_SHORT[curriculumMode],
  ].filter(Boolean).join(' · ')

  const dayAndLength = [
    formatFriendlyDate(lessonDetails.date) || lessonDetails.date,
    lessonDetails.time,
    lessonDetails.duration ? `${lessonDetails.duration} minutes` : '',
  ].filter(Boolean).join(' · ')

  const lessonCount = planningMode === 'series'
    ? `Lesson series (${lessonBreakdown?.length ?? 0} lessons)`
    : 'Single lesson'
  const outcomeCount = outcomesForRow(selectedOutcomes, topicData.subtopicRow).length
  const whereAndHow = curriculumMode === 'cbc'
    ? [learningEnvironments.map(environmentChoiceLabel).join(', ') || 'Not picked', lessonCount].join(' · ')
    : outcomeCount
      ? `${outcomeCount} specific outcome${outcomeCount === 1 ? '' : 's'}`
      : ''

  const seriesNote = !series?.total ? ''
    : series.number == null
      ? `All ${series.total} lessons have a plan. Choose one to make again.`
      : series.hasPlan
        ? `This makes Lesson ${series.number} again. The old plan stays in My Library.`
        : `This makes Lesson ${series.number} of ${series.total}${series.title ? `: ${series.title}` : ''}.`

  const note = existingLessonNote(lessonMemory.lessons, generateState, planningMode)
  const lastLesson = note ? lessonMemory.lessons[lessonMemory.lessons.length - 1] : null

  return (
    <div className="space-y-4">
      {hasPlan && (
        <button
          type="button"
          onClick={onViewPlan}
          className="lps-btn-ghost w-full min-h-[48px] px-4 text-[13px]"
        >
          <Eye size={18} aria-hidden="true" />
          {generating ? 'See your plan being written' : 'Open the plan you made'}
        </button>
      )}

      <section className={CARD_CLS} aria-label="Your lesson">
        <dl className="grid grid-cols-1 gap-x-6 gap-y-1 sm:grid-cols-2">
          <SummaryRow label="Class and subject" value={classAndSubject} stepIndex={0} onEditStep={onEditStep} />
          <SummaryRow label="Day and length" value={dayAndLength} stepIndex={0} onEditStep={onEditStep} />
          <SummaryRow label="Topic" value={topicData.subtopic || topicData.topic} stepIndex={TOPIC_STEP} onEditStep={onEditStep} />
          <SummaryRow
            label={curriculumMode === 'cbc' ? 'Where and how' : 'Specific outcomes'}
            value={whereAndHow}
            stepIndex={TOPIC_STEP}
            onEditStep={onEditStep}
          />
        </dl>
      </section>

      <FormatOptionsStep
        formatOptions={formatOptions}
        onUpdateFormat={onUpdateFormat}
        onUpdateAdvanced={onUpdateAdvanced}
        onUpdateSection={onUpdateSection}
        onUpdateMedium={onUpdateMedium}
        lessonMedium={lessonDetails.medium}
        curriculumMode={curriculumMode ?? 'cbc'}
      />

      {seriesNote && (
        <div
          role="note"
          data-testid="series-lesson-note"
          className="flex flex-col gap-3 rounded-2xl border-2 border-line bg-card px-4 py-3 text-[14px] leading-snug text-ink sm:flex-row sm:items-center"
        >
          <span className="min-w-0 flex-1 font-semibold">{seriesNote}</span>
          <select
            aria-label="Lesson to make"
            value={series.number ?? ''}
            onChange={(e) => onPickSeriesLesson?.(Number(e.target.value) || null)}
            className="min-h-[44px] w-full rounded-xl px-3 text-[14px] font-semibold sm:w-auto sm:max-w-[260px]"
          >
            {series.number == null && <option value="">Choose a lesson</option>}
            {series.lessons.map((lesson) => {
              const n = Number(lesson.lessonNumber)
              return (
                <option key={n} value={n}>
                  Lesson {n}{lesson.title ? `: ${lesson.title}` : ''}{series.written.includes(n) ? ' (has a plan)' : ''}
                </option>
              )
            })}
          </select>
        </div>
      )}

      {note && (
        <div
          role="note"
          data-testid="existing-lesson-note"
          className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-2xl border-2 border-line bg-card px-4 py-3 text-[13.5px] leading-snug text-ink"
        >
          <Info size={18} className="flex-shrink-0 text-ink-muted" aria-hidden="true" />
          <span className="min-w-[220px] flex-1">
            You already have <strong>{note.have}</strong>
            {lessonMemory.subtopicName ? ` for ${lessonMemory.subtopicName}` : ''}. {note.will}
          </span>
          {typeof lessonMemory.onOpenLesson === 'function' && lastLesson?.generationId && (
            <button
              type="button"
              onClick={() => lessonMemory.onOpenLesson(lastLesson)}
              className="lps-btn-ghost min-h-[40px] px-3 text-[13px]"
            >
              Open Lesson {note.lastNumber}
            </button>
          )}
        </div>
      )}
    </div>
  )
}
