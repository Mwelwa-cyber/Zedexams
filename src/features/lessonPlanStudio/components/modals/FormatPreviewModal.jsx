import { useEffect, useMemo } from 'react'
import LessonPlanDocumentPreview from '../LessonPlanDocumentPreview'
import { resolveLessonFormat } from '../../../../utils/lessonPlanFormat'
import {
  CBC_SAMPLE_DATA,
  CBC_SAMPLE_META,
  OLD_SAMPLE_DATA,
  OLD_SAMPLE_META,
  formatPreviewTitle,
} from '../../lib/formatPreviewSamples'

/**
 * FormatPreviewModal — shows a fully-styled sample lesson plan in the chosen
 * format, so a teacher can see what a format looks like before generating.
 *
 * The sample is drawn by LessonPlanDocumentPreview — the same A4 sheets, both
 * stylesheets and the same paginator the studio canvas and the print window
 * use — so it looks the way the plan comes out on paper. It used to call
 * renderPlanHtml() into a bare <div> with one of the two stylesheets, which
 * drew the stage table as loose borderless columns on no page at all. The live Advanced-Options toggles
 * (compact metadata, lesson evaluation, enrolment, attendance)
 * are honoured so the preview reflects the teacher's current choices.
 *
 * Props:
 *   format          : 'modern' | 'classic' | 'official' | null  — null = closed
 *   curriculumMode  : 'cbc' | 'previous'
 *   advanced        : formatOptions.advanced object (optional)
 *   onClose         : () => void
 */
export function FormatPreviewModal({ format, curriculumMode = 'cbc', advanced = {}, formatOptions = null, onClose }) {
  const open = Boolean(format)

  // Close on Escape.
  useEffect(() => {
    if (!open) return
    function onKey(e) {
      if (e.key === 'Escape') onClose?.()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [open, onClose])

  const isOld = curriculumMode === 'previous'
  const baseData = isOld ? OLD_SAMPLE_DATA : CBC_SAMPLE_DATA

  // Map the live Format & Options choices onto the renderer's meta, falling
  // back to the sample defaults when one is absent, so the page budget,
  // margins, environment display and section toggles show as they will print.
  // Memoised: the preview re-lays its sheets whenever this object changes.
  const compactMetadata = advanced?.compactMetadata
  const includeEnrolment = advanced?.includeEnrolment
  const includeAttendance = advanced?.includeAttendance
  const meta = useMemo(() => {
    const baseMeta = isOld ? OLD_SAMPLE_META : CBC_SAMPLE_META
    return {
      ...baseMeta,
      format,
      lessonFormat: resolveLessonFormat(formatOptions ?? {}),
      compactMeta: compactMetadata ?? baseMeta.compactMeta,
      showEnrolment: includeEnrolment ?? baseMeta.showEnrolment,
      showAttendance: includeAttendance ?? baseMeta.showAttendance,
    }
  }, [isOld, format, formatOptions, compactMetadata, includeEnrolment, includeAttendance])

  if (!open) return null

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label={formatPreviewTitle(format, curriculumMode)}
    >
      {/* Scrim */}
      <button
        type="button"
        aria-label="Close preview"
        onClick={onClose}
        className="absolute inset-0 bg-black/50"
      />

      {/* Panel */}
      <div className="relative flex max-h-full w-full max-w-4xl flex-col overflow-hidden rounded-xl bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-[#e5ddd0] px-4 py-3">
          <h3 className="text-[14px] font-semibold text-[#3d3529]">
            {formatPreviewTitle(format, curriculumMode)}
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="rounded-md p-1 text-[#7a6d5d] hover:bg-[#f5f0ea] hover:text-[#3d3529]"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>

        {/* Scrollable sample document, on real A4 sheets */}
        <div className="flex-1 overflow-auto bg-[#f2ede6] p-3 sm:p-6">
          <LessonPlanDocumentPreview
            planJson={baseData}
            meta={meta}
            curriculumMode={curriculumMode}
          />
        </div>
      </div>
    </div>
  )
}
