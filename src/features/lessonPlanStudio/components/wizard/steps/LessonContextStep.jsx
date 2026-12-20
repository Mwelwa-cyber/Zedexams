import { Trees, School, Monitor, Check } from 'lucide-react'
import { LessonProgressionForm } from '../../sections/LessonProgressionForm.jsx'

/**
 * Where the lesson happens. `value` is the syllabus name stored in state
 * (unchanged from the pre-wizard studio, so saved drafts, the generation
 * prompt and the printed "Learning environment" line keep working); the label
 * and description are the plain words a teacher is asked in. Classroom comes
 * first because it is where most lessons happen.
 */
const ENVIRONMENTS = [
  {
    value: 'Artificial',
    label: 'Classroom',
    description: 'Classroom, lab or workshop',
    Icon: School,
  },
  {
    value: 'Natural',
    label: 'Outdoors',
    description: 'School grounds, field trip or community',
    Icon: Trees,
  },
  {
    value: 'Technological',
    label: 'With technology',
    description: 'Computer, TV or projector',
    Icon: Monitor,
  },
]

/** The plain label for a stored environment value ('Artificial' → 'Classroom'). */
export function environmentChoiceLabel(value) {
  return ENVIRONMENTS.find((e) => e.value === value)?.label ?? value
}

/**
 * EnvironmentCards — multi-select "where will the lesson happen" cards (CBC
 * only). Same multi-select toggle semantics as the pre-wizard studio; selection
 * is shown by border + check glyph (never colour alone).
 */
export function EnvironmentCards({ learningEnvironments = [], onToggle, disabled = false }) {
  return (
    <div
      className="grid grid-cols-1 gap-2.5 sm:grid-cols-3"
      role="group"
      aria-label="Learning environment"
    >
      {ENVIRONMENTS.map(({ value, label, description, Icon }) => {
        const checked = learningEnvironments.includes(value)
        return (
          <button
            key={value}
            id={`lpw-env-${value.toLowerCase()}`}
            type="button"
            aria-pressed={checked}
            disabled={disabled}
            onClick={() => onToggle(value)}
            className={[
              'lps-lift flex w-full min-h-[64px] items-center gap-3 rounded-2xl border-2 px-3.5 py-3 text-left transition-all',
              checked
                ? 'border-accent bg-accent-tint'
                : 'border-line bg-card hover:bg-surface',
            ].join(' ')}
          >
            <span
              className={[
                'grid h-10 w-10 flex-shrink-0 place-items-center rounded-xl',
                checked ? 'bg-accent text-on-accent' : 'bg-surface text-ink-muted',
              ].join(' ')}
              aria-hidden="true"
            >
              {checked ? <Check size={20} strokeWidth={3} /> : <Icon size={20} />}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-[14px] font-bold text-ink">{label}</span>
              <span className="block text-[12px] text-ink-muted">{description}</span>
            </span>
          </button>
        )
      })}
    </div>
  )
}

/**
 * The second half of the "Topic and lesson" step (CBC): where the lesson
 * happens, then single lesson / lesson series, lesson focus and the series
 * builder. Series-only fields stay hidden in Single Lesson mode (handled inside
 * LessonProgressionForm, unchanged).
 *
 * The Previous (Outcomes-Based) curriculum has no learning environments or
 * lesson series, so this renders nothing for it — the step is the topic and
 * the outcomes alone.
 */
export function LessonContextStep({
  curriculumMode,
  learningEnvironments,
  onToggleEnvironment,
  lessonSeries,
  lessonBreakdown,
  subtopicRow,
  onUpdateSeries,
  onUpdateBreakdown,
  aiState,
}) {
  if (curriculumMode !== 'cbc') return null

  const { recommendation, loading: aiLoading, error: aiError, fetchRecommendation } = aiState ?? {}

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border-2 border-card-border bg-card p-4 shadow-[0_2px_0_var(--zt-card-border)]">
        <h3 className="text-[15px] font-extrabold text-ink">Learning environment</h3>
        <p className="mb-3 mt-0.5 text-[12.5px] text-ink-muted">Where will the lesson happen? You can pick more than one.</p>
        <EnvironmentCards
          learningEnvironments={learningEnvironments}
          onToggle={onToggleEnvironment}
          disabled={!subtopicRow}
        />
        {!subtopicRow && (
          <p className="mt-2 text-[11.5px] font-semibold text-ink-muted">
            Choose a topic and subtopic first.
          </p>
        )}
      </div>

      <div className="rounded-2xl border-2 border-card-border bg-card p-4 shadow-[0_2px_0_var(--zt-card-border)]">
        <LessonProgressionForm
          embedded
          lessonSeries={lessonSeries}
          lessonBreakdown={lessonBreakdown}
          subtopicRow={subtopicRow}
          onUpdateSeries={onUpdateSeries}
          onUpdateBreakdown={onUpdateBreakdown}
          recommendation={recommendation}
          loading={aiLoading}
          error={aiError}
          onFetchRecommendation={fetchRecommendation}
        />
      </div>
    </div>
  )
}
