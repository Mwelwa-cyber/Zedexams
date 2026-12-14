/**
 * Studio feedback — public API (docs/architecture.md §3, §14.7).
 *
 * The small card that asks a teacher, once per studio tool, how the item they
 * just made turned out. Three kinds of place use it:
 *
 *   - `components/StudioFeedbackPrompt` — mounted once by src/app/App.jsx,
 *     lazily and by path, like App's pages. It is deliberately NOT exported
 *     here: every studio imports this file, and the card's Firestore service
 *     would drag firebase/config into each studio's tests.
 *   - `noteStudioItemMade(tool)` — called by each studio the moment a new item
 *     is made (lesson plan, scheme of work, worksheet, notes, homework,
 *     flashcards, assessment paper, SBA task, weekly forecast, record of
 *     work, mark schedule). It never throws.
 *   - `studioToolLabel` / `STUDIO_FEEDBACK_RATING_LABELS` — the admin
 *     Feedback inbox (features/adminFeedback), to label each rating.
 *
 * Answers land in the existing `feedback` collection as type 'studio' and are
 * read in Admin › Inbox › Feedback. Rules: lib/studioFeedbackCore.js.
 */

export { noteStudioItemMade } from './lib/studioFeedbackStore'
// For the admin Feedback inbox, which labels each studio rating.
export { STUDIO_FEEDBACK_RATING_LABELS, studioToolLabel } from './lib/studioFeedbackCore'
