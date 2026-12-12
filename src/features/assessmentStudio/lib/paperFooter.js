/**
 * paperFooter — the code printed at the foot of every page of a paper.
 *
 * The studio generates one ("G4/Integrated Science/Term 3/2026") and, until
 * now, printed it whether or not it was the school's own style: the field was
 * read-only. Many schools set their own — Jemareen's papers read
 * "GRADE 4/INTEGRATED SCIENCE/TERM 3/2026" — so the teacher can now type it,
 * or take the full-word style in one click, and go back to the automatic one.
 *
 * A typed footer is the TEACHER's and is stored with `footerCodeSource:
 * 'manual'`; an automatic one is not carried back into the form on reopen, so
 * it keeps following the paper's grade, subject, term and year as they change —
 * the same rule the paper's title follows (`titleSource`).
 *
 * Pure.
 */

import { buildFooterCode } from '../../../utils/assessmentPaperLayout.js'
import { paperGradeLabel } from '../../../shared/utils/paperTaxonomy.js'

export const FOOTER_CODE_MAX_LENGTH = 80

export function cleanFooterCode(value) {
  return String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, FOOTER_CODE_MAX_LENGTH)
}

/**
 * The code that prints: the teacher's own when they typed one, else the
 * automatic one. The studio passes its own generator (it names the level the
 * way the curriculum KB does); anything else gets the shared one.
 */
export function resolveFooterCode(form = {}, automaticCode = buildFooterCode(form)) {
  return cleanFooterCode(form.customFooterCode) || automaticCode
}

export function footerCodeSource(form = {}) {
  return cleanFooterCode(form.customFooterCode) ? 'manual' : 'auto'
}

function yearOf(form) {
  if (form.year) return String(form.year)
  if (form.assessmentDate) {
    const d = new Date(form.assessmentDate)
    if (!Number.isNaN(d.getTime())) return String(d.getFullYear())
  }
  return ''
}

/**
 * The full-word, capitals style many Zambian schools print:
 * "GRADE 4/INTEGRATED SCIENCE/TERM 3/2026". Parts the paper does not state are
 * left out rather than printed blank.
 */
export function fullStyleFooterCode(form = {}) {
  const grade = form.grade ? paperGradeLabel(form.grade) : ''
  const term = String(form.term ?? '').trim()
  return [
    grade,
    String(form.subject || '').trim(),
    term ? `Term ${term}` : '',
    yearOf(form),
  ].filter(Boolean).join('/').toUpperCase()
}

/** What a saved paper contributes back to the form on reopen. */
export function footerFormFields(saved = {}) {
  if (saved.footerCodeSource === 'manual' && cleanFooterCode(saved.footerCode)) {
    return { customFooterCode: cleanFooterCode(saved.footerCode) }
  }
  return {}
}
