/**
 * One School Based Assessment task as a real .pdf, in the standard SBA look.
 *
 * The page is the same drawing the studio shows (sbaSheetHtml.js), laid out on
 * A4 by its own `@page` rule, with the paper's code and "Page 1 of 2" at the
 * foot of every page. The teacher's copy adds the marking scheme on a new page.
 *
 * No ZedExams mark is printed on it, on any plan (the owner's decision).
 */
import { escapeHtml as safe } from '../../utils/htmlPdfExport.js'
import { downloadHtmlAsPdf } from '../../utils/htmlToPdf.js'
import { printHtml } from '../../utils/printDocument.js'
import { buildSbaScheme, buildSbaSheet } from '../../shared/utils/sbaTaskToPaper.js'
import { SBA_SHEET_CSS, sbaSchemeBody, sbaSheetBody } from './sbaSheetHtml.js'

// Exported for the plain-node export tests — pure string builder, no DOM.
export function buildSbaTaskPrintableHtml(task, { includeAnswers = false, schoolName = '', year } = {}) {
  const sheet = buildSbaSheet(task, { schoolName, year })
  const code = sheet.code.replace(/["\\\n<>]/g, ' ')
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<title>${safe(task?.header?.title || 'SBA Task')}${includeAnswers ? ' — Teacher Copy' : ''}</title>
<style>
  @page{size:A4;margin:13mm 17mm 17mm 17mm;@bottom-left{content:"${code}";font:8.5pt Arial,sans-serif;color:#555}@bottom-right{content:"Page " counter(page) " of " counter(pages);font:8.5pt Arial,sans-serif;color:#555}}
  html,body{margin:0;padding:0;background:#fff}
  .new-page{break-before:page;page-break-before:always}
${SBA_SHEET_CSS}
  @media print{body{-webkit-print-color-adjust:exact;print-color-adjust:exact}}
</style>
</head>
<body>
${sbaSheetBody(sheet)}
${includeAnswers ? `<div class="new-page">${sbaSchemeBody(buildSbaScheme(task, { schoolName, year }))}</div>` : ''}
</body>
</html>`
}

export function printSbaTaskPdf(task, { filename, ...opts } = {}) {
  if (!task) throw new Error('No SBA task to export.')
  return printHtml(buildSbaTaskPrintableHtml(task, opts), {
    filename, size: { height: 1200 }, pdf: { pageRule: true },
  })
}

/**
 * Download the SBA task as a real .pdf file. `includeAnswers: true` adds the
 * marking scheme on its own page. Falls back to the browser's print window when
 * the file cannot be drawn.
 */
export async function downloadSbaTaskPdf(task, filename = 'sba-task.pdf', opts = {}) {
  if (!task) throw new Error('No SBA task to export.')
  return downloadHtmlAsPdf(buildSbaTaskPrintableHtml(task, opts), filename, {
    pageRule: true,
    footer: { left: buildSbaSheet(task, opts).code },
    onFallback: () => printSbaTaskPdf(task, { ...opts, filename }),
  })
}
