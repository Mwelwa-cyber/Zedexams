/**
 * earlyYearsPrint — how a Baby Class, Nursery or Reception paper prints when
 * the teacher has not chosen otherwise.
 *
 * Early-years papers are set big, in a round face with single-storey "a" and
 * "g", and their choices are lettered a / b rather than A / B — that is how the
 * schools using the studio make them by hand. Before this a Reception paper
 * printed at the same 11.5pt Times as a Form 4 paper.
 *
 * Three paper settings take an `'auto'` value (or are simply absent, as they
 * are on every paper saved before the setting existed): text size, body font
 * and option-letter case. `'auto'` resolves by LEVEL — early years get the
 * early-years style, everything else keeps exactly what it always printed, so
 * no existing primary or secondary paper moves by a pixel. A value the teacher
 * picked always wins.
 *
 * Pure. Reads the level ladder only, so the browser and node tests share it.
 */

import { levelBandId } from './educationLevels.js'

export const EARLY_YEARS_PRINT = Object.freeze({
  bodySize: 'large',
  bodyFont: 'rounded',
  optionLetterCase: 'lower',
})

export function isEarlyYearsLevel(grade) {
  return levelBandId(grade) === 'early_childhood'
}

function isAuto(value) {
  return value == null || value === '' || value === 'auto'
}

/**
 * Fill the `'auto'` (or missing) layout preferences for the paper's level.
 * Returns a new object; never touches a value the teacher chose.
 */
export function applyEarlyYearsDefaults(prefs = {}, grade) {
  const out = { ...prefs }
  const early = isEarlyYearsLevel(grade)
  if (isAuto(out.bodySize)) out.bodySize = early ? EARLY_YEARS_PRINT.bodySize : undefined
  if (isAuto(out.bodyFont)) out.bodyFont = early ? EARLY_YEARS_PRINT.bodyFont : undefined
  return out
}

/** 'upper' (A, B, C) or 'lower' (a, b, c) for the paper's answer choices. */
export function resolveOptionLetterCase(assessment = {}) {
  const raw = String(assessment.optionLetterCase ?? '').trim().toLowerCase()
  if (raw === 'upper' || raw === 'lower') return raw
  return isEarlyYearsLevel(assessment.grade) ? EARLY_YEARS_PRINT.optionLetterCase : 'upper'
}
