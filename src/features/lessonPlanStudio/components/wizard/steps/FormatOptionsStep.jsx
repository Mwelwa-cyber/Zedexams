import { FormatOptionsForm } from '../../sections/FormatOptionsForm.jsx'

/**
 * The plan-length and options half of the "Check and generate" step.
 *
 * How long the plan is, how it is written (a picker only when there is no page
 * limit), the class exercise, and the Advanced options accordion (header,
 * paper fit, language of teaching, parts of the plan, layout). Entirely the
 * reused FormatOptionsForm — including the format preview modal — in embedded
 * mode, where it draws its own two cards.
 */
export function FormatOptionsStep({
  formatOptions,
  onUpdateFormat,
  onUpdateAdvanced,
  onUpdateSection,
  onUpdateMedium,
  lessonMedium,
  curriculumMode,
}) {
  return (
    <FormatOptionsForm
      embedded
      formatOptions={formatOptions}
      onUpdateFormat={onUpdateFormat}
      onUpdateAdvanced={onUpdateAdvanced}
      onUpdateSection={onUpdateSection}
      onUpdateMedium={onUpdateMedium}
      lessonMedium={lessonMedium}
      curriculumMode={curriculumMode}
    />
  )
}
