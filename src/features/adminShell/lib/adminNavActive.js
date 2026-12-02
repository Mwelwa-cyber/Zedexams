/**
 * Which admin menu entry — and which of its tabs — a pathname belongs to.
 *
 * Pure and import-free, so it tests under plain node with fixture data
 * (`adminNavActive.test.js`) and the sidebar, the mobile drawer and the tab
 * bar all ask it the same question instead of each answering it their own way.
 *
 * ## Why NavLink alone is no longer enough
 *
 * The menu groups related pages under one entry ("Users" holds All users,
 * Learners, Teachers and Admins) and shows the group's pages as tabs. A
 * NavLink only knows its OWN `to`, so on /admin/teachers the "Users" entry
 * would read as inactive — the one place an admin looks to see where they are
 * would say "nowhere". So the match is decided here, once:
 *
 *   • A route matches its own path and anything below it
 *     (`/admin/agents` → `/admin/agents/jobs/123`), but never a sibling that
 *     merely shares a prefix (`/admin/curriculum/replace` is not
 *     `/admin/curriculum-upload`, and `/admin/import/csv` is not
 *     `/admin/import-questions`).
 *   • `end: true` means exact only — the Dashboard is `/admin`, and must not
 *     light up for every page beneath it.
 *   • `match: [...]` lends a tab extra ROUTES for pages that have no tab of
 *     their own: editing a quiz is "Manage content", so that tab carries
 *     `/admin/quizzes/:quizId/edit`. Routes are written exactly as App.jsx
 *     declares them, and a `:param` segment matches any one segment. That is
 *     on purpose: `test:route-targets` checks every route-shaped string on a
 *     `to:` line against the declared routes, so a `match` entry naming a
 *     page that does not exist fails the build instead of quietly matching
 *     nothing. (A bare prefix such as `/admin/quizzes` is not a page, and the
 *     guard rightly refused it.)
 *   • The LONGEST matching route wins, so `/admin/quizzes/new` is "Create
 *     quiz" even though "Manage content" also claims `/admin/quizzes`. Ties
 *     keep registry order.
 */

/** Lower-case, no query or hash, no trailing slash (except the root). */
export function normalizePath(pathname) {
  let path = String(pathname ?? '').trim().toLowerCase()
  path = path.split(/[?#]/)[0]
  if (!path.startsWith('/')) path = `/${path}`
  while (path.length > 1 && path.endsWith('/')) path = path.slice(0, -1)
  return path
}

const segments = (path) => normalizePath(path).split('/').filter(Boolean)

/**
 * Does `route` claim `pathname`? Segment by segment: the path must start with
 * every segment of the route — exactly, or anywhere for a `:param` segment —
 * and with `exact`, have no segments beyond them. Comparing whole segments is
 * what keeps `/admin/curriculum-upload` out of `/admin/curriculum`.
 */
export function routeMatches(route, pathname, { exact = false } = {}) {
  if (!route) return false
  const r = segments(route)
  const p = segments(pathname)
  if (p.length < r.length || (exact && p.length !== r.length)) return false
  return r.every((seg, i) => seg.startsWith(':') || seg === p[i])
}

/**
 * Resolve the menu entry and tab for a pathname.
 *
 * @param {Array<{label: string, items: Array<object>}>} sections the registry
 * @param {string} pathname e.g. location.pathname
 * @returns {{entry: object|null, tab: object|null}}
 */
export function resolveAdminNav(sections, pathname) {
  const path = normalizePath(pathname)
  let best = null

  const consider = (route, entry, tab, exact) => {
    if (!routeMatches(route, path, { exact })) return
    const length = normalizePath(route).length
    // Strictly longer only: an equal-length later candidate never displaces an
    // earlier one, which is what keeps ties in registry order.
    if (!best || length > best.length) best = { entry, tab, length }
  }

  for (const section of sections || []) {
    for (const entry of section?.items || []) {
      if (!entry || entry.command) continue
      if (entry.to) consider(entry.to, entry, null, !!entry.end)
      for (const route of entry.match || []) consider(route, entry, null, false)
      for (const tab of entry.tabs || []) {
        if (tab.to) consider(tab.to, entry, tab, !!tab.end)
        for (const route of tab.match || []) consider(route, entry, tab, false)
      }
    }
  }

  if (!best) return { entry: null, tab: null }

  // The entry's own `to` won: its tab is the one that shares that route, so
  // landing on "Users" (/admin/users) marks the "All users" tab current.
  let tab = best.tab
  if (!tab && Array.isArray(best.entry.tabs)) {
    const own = normalizePath(best.entry.to)
    tab = best.entry.tabs.find((t) => normalizePath(t.to) === own) || null
  }
  return { entry: best.entry, tab }
}
