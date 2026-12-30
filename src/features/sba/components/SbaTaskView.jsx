/**
 * A generated SBA task as it will print. Shared by the SBA studios and the
 * Library.
 *
 * It is the PDF's own drawing (sbaSheetHtml.js), so what the teacher sees here
 * is what the file holds. `showAnswers` adds the marking scheme beneath the
 * learner's sheet. Every value in it is escaped by the drawing.
 */

import { useMemo } from 'react'
import { buildSbaScheme, buildSbaSheet } from '../../../shared/utils/sbaTaskToPaper'
import { SBA_SHEET_CSS, sbaSchemeBody, sbaSheetBody } from '../../../engines/export-engine/sbaSheetHtml'

// The paper keeps its own black on white in every theme.
const PAGE = 'mx-auto w-full max-w-[800px] overflow-x-auto rounded-sm border theme-border bg-white p-4 shadow-sm sm:p-10'

export default function SbaTaskView({ task, showAnswers = true, schoolName }) {
  const pages = useMemo(() => {
    if (!task) return null
    const opts = { schoolName: schoolName || task.header?.schoolName || '' }
    return {
      sheet: sbaSheetBody(buildSbaSheet(task, opts)),
      scheme: showAnswers ? sbaSchemeBody(buildSbaScheme(task, opts)) : '',
    }
  }, [task, showAnswers, schoolName])
  if (!pages) return null

  return (
    <div className="space-y-5">
      <style>{SBA_SHEET_CSS}</style>
      <div className={PAGE} data-testid="sba-sheet" dangerouslySetInnerHTML={{ __html: pages.sheet }} />
      {pages.scheme && (
        <div className={PAGE} data-testid="sba-scheme" dangerouslySetInnerHTML={{ __html: pages.scheme }} />
      )}
    </div>
  )
}
