/**
 * attendanceMarkingText — the words that go beside an attendance percentage.
 *
 * A percentage counts only the days the teacher marked (attendanceConstants,
 * DEFAULT_ATTENDANCE_POLICY), so every place that shows one also says how many
 * school days are not marked. The screen, the PDF, Word and Excel all read the
 * sentence from here: one wording, true in every state.
 *
 * Pure module (no React / Firebase / DOM).
 */

function days(n) {
  return `${n} school day${n === 1 ? '' : 's'}`;
}

/** True when a register's percentages leave the unmarked days out. */
export function countsMarkedDaysOnly(policy) {
  return policy?.unmarkedCountsInDenominator !== true;
}

/**
 * For a class. `marking` is countMarkedDays()'s answer.
 * '' before the first school day: there is nothing to say yet.
 */
export function classMarkingText(marking) {
  const { soFar = 0, part = 0, none = 0 } = marking || {};
  if (!soFar) return '';
  if (!none && !part) return 'Every school day so far is marked.';
  if (!part) return `${days(none)} not marked.`;
  if (!none) return `${days(part)} only partly marked.`;
  return `${days(none)} not marked, ${part} only partly marked.`;
}

/** For one learner: how many of their school days have no mark. */
export function learnerMarkingText(unmarkedDays) {
  const n = Number(unmarkedDays) || 0;
  return n ? `${days(n)} not marked.` : 'Every school day so far is marked.';
}

/** What an unmarked day does to the percentage under this register's rule. */
export function percentageRuleText(policy) {
  return countsMarkedDaysOnly(policy)
    ? 'Percentages count marked days only.'
    : 'In this register a day not marked counts as a day away.';
}

/** The whole line printed under a class table. */
export function classPercentageNote(marking, policy) {
  return [classMarkingText(marking), percentageRuleText(policy)].filter(Boolean).join(' ');
}

/** The whole line printed on one learner's report. */
export function learnerPercentageNote(unmarkedDays, policy) {
  return `${learnerMarkingText(unmarkedDays)} ${percentageRuleText(policy)}`;
}
