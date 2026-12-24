import { TopicSubtopicForm } from '../../sections/TopicSubtopicForm.jsx'
import { CurriculumSummaryCard } from '../../sections/CurriculumSummaryCard.jsx'
import { SpecificOutcomeForm } from '../../sections/SpecificOutcomeForm.jsx'

/**
 * Step 2 — Topic & Curriculum.
 *
 * Topic + subtopic pickers (subtopic stays disabled until a topic is chosen —
 * enforced inside TopicSubtopicForm) and the auto-filled
 * Curriculum Summary (specific competence, learning activities, expected
 * standard). When a CBC sub-topic has several competences the teacher picks
 * the one this lesson targets, and can tick the learning activities this lesson
 * focuses on. For the Previous curriculum the summary lists the specific
 * outcomes and the teacher picks the one(s) this lesson targets.
 *
 * When the teacher has a scheme for this class and subject, its next lesson
 * without a plan is offered above the pickers (`schemeOffer`).
 *
 * Props mirror the reused sections; all state lives in useStudioState.
 */
export function TopicCurriculumStep({
  topicData,
  lessonDetails,
  curriculumMode,
  onTopicChange,
  onSubtopicChange,
  onSubtopicRowLoaded,
  selectedOutcomes,
  onToggleOutcome,
  onSelectCompetence,
  onToggleActivity,
  schemeOffer = null,
  onUseSchemeOffer,
}) {
  const subtopicRow = topicData.subtopicRow ?? null

  // Once it is the topic on the form there is nothing left to offer.
  const offer = schemeOffer && !(
    schemeOffer.topic === topicData.topic && (schemeOffer.subtopic || '') === (topicData.subtopic || '')
  ) ? schemeOffer : null

  return (
    <div className="space-y-4">
      {offer && (
        <div className="flex flex-col gap-3 rounded-2xl border-2 border-card-border bg-accent-tint p-4 sm:flex-row sm:items-center">
          <div className="min-w-0 flex-1">
            <p className="text-[13px] font-bold text-ink-muted">Next in your scheme, Week {offer.week}</p>
            <p className="break-words text-[15px] font-extrabold leading-snug text-ink">
              {offer.subtopic || offer.topic}
            </p>
          </div>
          <button
            type="button"
            onClick={() => onUseSchemeOffer?.(offer)}
            className="lps-btn-primary min-h-[48px] flex-none px-4 text-[14px]"
          >
            Use this topic
          </button>
        </div>
      )}
      <div className="rounded-2xl border-2 border-card-border bg-card p-4 shadow-[0_2px_0_var(--zt-card-border)]">
        <TopicSubtopicForm
          embedded
          topicData={topicData}
          lessonDetails={lessonDetails}
          curriculumMode={curriculumMode}
          onTopicChange={onTopicChange}
          onSubtopicChange={onSubtopicChange}
          onSubtopicRowLoaded={onSubtopicRowLoaded}
          disabled={!lessonDetails.grade || !lessonDetails.subject}
        />
      </div>

      {/* Auto-filled curriculum summary, appears once a subtopic
          resolves to a syllabus row. */}
      <CurriculumSummaryCard
        embedded
        subtopicRow={subtopicRow}
        curriculumMode={curriculumMode}
        selectedOutcomes={selectedOutcomes}
        onSelectCompetence={onSelectCompetence}
        focusActivities={topicData.focusActivities ?? []}
        onToggleActivity={onToggleActivity}
      />

      {/* Previous curriculum: pick the specific outcome(s) for this lesson. */}
      {curriculumMode === 'previous' && subtopicRow && (
        <div className="rounded-2xl border-2 border-card-border bg-card p-4 shadow-[0_2px_0_var(--zt-card-border)]">
          <p className="lps-eyebrow mb-2.5">Specific Outcomes</p>
          <SpecificOutcomeForm
            embedded
            subtopicRow={subtopicRow}
            selectedOutcomes={selectedOutcomes}
            onToggleOutcome={onToggleOutcome}
            disabled={!subtopicRow}
          />
        </div>
      )}
    </div>
  )
}
