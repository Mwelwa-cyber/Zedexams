/**
 * Which teacher studios a teacher may still OPEN — the one declaration every
 * navigation surface asks before it renders a tile, a menu row, a quick-create
 * card, a usage bar or a cross-studio link.
 *
 * Two studios left the launch surface in 2026-08, for different reasons, and
 * the difference is the whole reason this file exists rather than a pair of
 * deletions:
 *
 *   • **Rubric Studio is RETIRED.** Four-level descriptor rubrics are not part
 *     of the Zambian curriculum or the school teaching file — teachers neither
 *     use them nor look for them. There is no flag: it is gone, and a flag
 *     would only be a switch nobody is ever going to flip.
 *
 *   • **Worksheet Studio is WITHDRAWN, not deleted.** Its picture-dependent
 *     output (tracing sheets, labelled diagrams, story-with-picture) cannot be
 *     generated reliably — the model mislabels diagrams, which is not
 *     acceptable in children's materials. It returns once the curated Diagram
 *     Library exists, so the module stays and the surface is gated on
 *     `settings/global.featureFlags.worksheetStudioEnabled` (default OFF,
 *     remotely toggleable). Flipping it on restores every entry point below —
 *     which is only true because no surface deletes its worksheet entry.
 *
 * In 2026-12 the owner trimmed the teacher tools list further:
 *
 *   • **Flashcards, Notes Studio, Homework Studio and Worksheets are
 *     REMOVED.** They are hidden from every teacher surface and their routes
 *     redirect with a notice. Their code, routes and saved documents stay, so
 *     bringing one back is a one-line change here. Worksheets were WITHDRAWN
 *     behind `worksheetStudioEnabled` until then; that switch no longer
 *     restores the studio.
 *
 *   • **Visual Studio is ADMIN ONLY.** The ZedExams team draws the diagrams
 *     that go into the Picture Bank, so the studio stays open to admins and
 *     is hidden from teachers. This is the one status that depends on WHO is
 *     asking, which is why the resolvers take an optional `{ isAdmin }`.
 *
 * **Nothing here touches saved documents.** A retired tool's documents stay in
 * My Library, open, render and export exactly as before; what they lose is the
 * paths back INTO the studio ("Generate similar", "Create worksheet from this
 * plan", editing the saved inputs). `retiredNoticeForTool` supplies the label
 * those documents carry so a teacher knows why the tool is not offered.
 *
 * Pure — no React, no Firebase — so `scripts/test-studio-availability.mjs`
 * runs it under plain `node` and the launcher's own pure core can call it.
 */

/**
 * @typedef {object} StudioAvailabilityDef
 * @property {string} tool        the tool id studios/library documents use
 * @property {string} route       the studio route that is no longer offered
 * @property {'retired'|'withdrawn'|'removed'|'adminOnly'} status
 * @property {string|null} flag   featureFlags key that can restore it, or null
 * @property {string} notice      shown once, on the page the route redirects to
 * @property {string} libraryLabel  what a saved document of this tool is called
 */

/** The studios that are not on the launch surface, keyed by tool id. */
export const UNAVAILABLE_STUDIOS = Object.freeze({
  rubric: Object.freeze({
    tool: 'rubric',
    route: '/teacher/generate/rubric',
    status: 'retired',
    flag: null,
    notice: 'The rubric tool is no longer offered. Rubrics you already made are still in My Library.',
    libraryLabel: 'Rubric (retired tool)',
  }),
  worksheet: Object.freeze({
    tool: 'worksheet',
    route: '/teacher/generate/worksheet',
    status: 'removed',
    flag: null,
    notice: 'Worksheets are no longer offered. Worksheets you already made are still in My Library.',
    libraryLabel: 'Worksheet (tool removed)',
  }),
  notes: Object.freeze({
    tool: 'notes',
    route: '/teacher/generate/notes',
    status: 'removed',
    flag: null,
    notice: 'Notes Studio is no longer offered. Notes you already made are still in My Library.',
    libraryLabel: 'Teacher notes (tool removed)',
  }),
  homework: Object.freeze({
    tool: 'homework',
    route: '/teacher/generate/homework',
    status: 'removed',
    flag: null,
    notice: 'Homework Studio is no longer offered. Homework you already made is still in My Library.',
    libraryLabel: 'Homework (tool removed)',
  }),
  flashcards: Object.freeze({
    tool: 'flashcards',
    route: '/teacher/generate/flashcards',
    status: 'removed',
    flag: null,
    notice: 'Flashcards are no longer offered. Decks you already made are still in My Library.',
    libraryLabel: 'Flashcards (tool removed)',
  }),
  'visual-studio': Object.freeze({
    tool: 'visual-studio',
    route: '/teacher/visual-studio',
    status: 'adminOnly',
    flag: null,
    notice: 'Visual Studio is now used by the ZedExams team to draw pictures for the Picture Bank.',
    libraryLabel: 'Picture (made in Visual Studio)',
  }),
})

/** route → tool id, for the surfaces that only know a destination. */
const TOOL_BY_ROUTE = Object.freeze(
  Object.fromEntries(Object.values(UNAVAILABLE_STUDIOS).map((s) => [s.route, s.tool])),
)

/** Where a teacher lands when they open a route that is no longer offered. */
export const STUDIOS_LIST_ROUTE = '/teacher'

/** The query parameter carrying the notice to the studios list. */
export const RETIRED_NOTICE_PARAM = 'unavailable'

/**
 * The tool a destination opens, if it is one of the gated ones.
 * Tolerates a query string and a trailing slash, because the entry points
 * store `/teacher/generate/worksheet?grade=5` as readily as the bare path.
 */
export function gatedToolForRoute(to) {
  if (!to) return null
  const path = String(to).split('?')[0].split('#')[0].replace(/\/+$/, '')
  return TOOL_BY_ROUTE[path] || null
}

/**
 * May this studio be opened?
 *
 * `featureFlags` is `settings/global.featureFlags`; pass `undefined` when the
 * settings subscription is dead or has not resolved. Every gate here is
 * fail-CLOSED, so an unknown flag state hides a withdrawn studio rather than
 * flashing it — the failure mode of hiding a tool for a few frames is a tool
 * that appears late, and the other way round is a teacher landing in a studio
 * we know produces mislabelled material.
 *
 * `viewer.isAdmin` matters only to an `adminOnly` studio, and only an
 * explicit `true` opens it — an unknown role is a teacher.
 *
 * A tool that is not gated at all is always available: this function answers
 * only for the studios above, and must never become a general allow-list.
 */
export function isToolAvailable(tool, featureFlags, viewer) {
  const def = UNAVAILABLE_STUDIOS[tool]
  if (!def) return true
  if (def.status === 'adminOnly') return viewer?.isAdmin === true
  if (!def.flag) return false
  return featureFlags?.[def.flag] === true
}

/** The same question, asked with a route instead of a tool id. */
export function isRouteAvailable(to, featureFlags, viewer) {
  const tool = gatedToolForRoute(to)
  return tool ? isToolAvailable(tool, featureFlags, viewer) : true
}

/**
 * Drop the entries of a navigation list whose destination is not available.
 * `key` names the field holding the destination — the surfaces disagree
 * (`to` on the nav configs and tiles, `route` on the studio registry), which
 * is exactly why this takes the field rather than guessing.
 */
export function filterAvailableEntries(items, featureFlags, key = 'to', viewer) {
  if (!Array.isArray(items)) return items
  return items.filter((item) => isRouteAvailable(item?.[key], featureFlags, viewer))
}

/**
 * The label a SAVED document of a gated tool carries in My Library, or null
 * when the tool is available and its documents need no explanation.
 */
export function retiredLabelForTool(tool, featureFlags, viewer) {
  if (isToolAvailable(tool, featureFlags, viewer)) return null
  return UNAVAILABLE_STUDIOS[tool]?.libraryLabel || null
}

/**
 * The one-line notice shown after a redirect away from a gated route.
 * Looked up by tool id, which is what the redirect puts in the URL.
 */
export function noticeForTool(tool) {
  return UNAVAILABLE_STUDIOS[tool]?.notice || null
}

/** The destination a gated route redirects to, notice included. */
export function redirectTargetForTool(tool) {
  return `${STUDIOS_LIST_ROUTE}?${RETIRED_NOTICE_PARAM}=${encodeURIComponent(tool)}`
}
