/**
 * Where the register grid's sticky header row and sticky columns should sit.
 *
 * Pure, so it runs under plain `node`.
 *
 * The grid used to pin its second header row at a fixed 2rem from the top and
 * its Adm / Learner columns at fixed 2rem / 7rem from the left. That only holds
 * while the cells keep their designed size. With the phone's large-text
 * setting, or a long admission number, the first row grows taller and the
 * first columns wider, and the pinned row and columns slid over them and hid
 * the dates and numbers. The view now measures the real sizes and hands them
 * here; the result is set as CSS variables that the sticky classes read.
 *
 * Returns {} until there is a real measurement (jsdom and the first paint
 * report 0), so the class fallbacks (2rem / 2rem / 7rem) apply.
 */
export function stickyOffsetVars({ headerRowHeight, noColWidth, admColWidth } = {}) {
  const h = Number(headerRowHeight) || 0
  const a = Number(noColWidth) || 0
  const b = Number(admColWidth) || 0
  if (h <= 0 || a <= 0 || b <= 0) return {}
  return {
    '--reg-head-top': `${Math.round(h)}px`,
    '--reg-col2-left': `${Math.round(a)}px`,
    '--reg-col3-left': `${Math.round(a + b)}px`,
  }
}

/**
 * The week grid has ONE pinned column (number + name together), so only the
 * header offset is measured: the day-name row sits under the "Week N" row at
 * that row's real height. Returns {} until there is a measurement.
 */
export function stickyHeadTopVar(headerRowHeight) {
  const h = Number(headerRowHeight) || 0
  return h > 0 ? { '--reg-head-top': `${Math.round(h)}px` } : {}
}
