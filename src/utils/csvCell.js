/**
 * One CSV cell, made safe to open in a spreadsheet.
 *
 * Pure: no DOM, no imports, so it runs under plain `node`.
 *
 * Two jobs:
 *  1. Quote a value that holds a comma, a quote or a line break.
 *  2. Stop "formula injection". Excel, Sheets and LibreOffice run a cell that
 *     starts with = + - or @ (or a tab / carriage return before one) as a
 *     formula. Names, emails and titles in our exports are typed by users, so
 *     a learner called `=HYPERLINK("http://evil","Click")` would become a live
 *     link in an admin's spreadsheet. Such a text cell gets a leading `'`,
 *     which spreadsheets read as "this is text" — the OWASP advice.
 *
 * Real numbers (typeof 'number') are left alone, so a negative balance or a
 * score still sorts as a number. Only text is guarded.
 */

const FORMULA_START = /^[=+\-@\t\r]/

export function neutraliseFormula(value) {
  if (typeof value !== 'string') return value
  return FORMULA_START.test(value) ? `'${value}` : value
}

export function csvCell(value) {
  const guarded = neutraliseFormula(value)
  const s = String(guarded ?? '')
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}
