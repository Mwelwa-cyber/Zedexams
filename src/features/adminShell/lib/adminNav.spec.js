/**
 * The REAL admin menu, end to end.
 *
 * The sidebar went from 36 rows to 16 entries (2026-12): pages that do one
 * job became TABS of one entry, shown as a row at the top of the page. The
 * promise was that nothing becomes harder to reach, and this file is what
 * makes that a checked claim rather than a promise:
 *
 *   • every page the old menu listed is still in the menu, under the label
 *     admins learned it by — as an entry of its own or as a tab;
 *   • typing that label into ⌘K still puts the page first;
 *   • every /admin route declared in App.jsx resolves to a menu entry, so no
 *     admin page opens with nothing highlighted and no way to its siblings;
 *   • the five retired studio copies under /admin/generate/* redirect to
 *     teacher studios that exist.
 *
 * The resolver's own rules (longest match, exact Dashboard, look-alike
 * prefixes) are tested on fixtures in `adminNavActive.test.js`; this file
 * runs them over the registry that actually ships. It is a Vitest spec rather
 * than a node script because the registry imports icon components, which
 * only resolve through the bundler.
 */
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, it, expect } from 'vitest'
import {
  ADMIN_NAV_SECTIONS,
  ADMIN_PALETTE_SECTIONS,
  flattenAdminCommands,
} from './adminNav'
import { normalizePath, resolveAdminNav } from './adminNavActive'
import { searchAdminCommands } from './adminNavSearch'
import { navCount, navUrgent } from './navBadge'

const read = (relative) => readFileSync(fileURLToPath(new URL(relative, import.meta.url)), 'utf8')
const APP_JSX = read('../../../app/App.jsx')
const TEACHER_ROUTES_JSX = read('../../../app/routes/teacherRoutes.jsx')

// The 36 rows the sidebar listed before the regrouping, copied from the
// registry as it stood at de308ad. Frozen on purpose: it is the promise being
// checked, so it must not be regenerated from the code it checks.
const OLD_MENU = [
  ['/admin', 'Dashboard'],
  ['/admin/company', 'AI Company'],
  ['/admin/analytics', 'Analytics'],
  ['/admin/users', 'All users'],
  ['/admin/learners', 'Learners'],
  ['/admin/teachers', 'Teachers'],
  ['/admin/admins', 'Admins'],
  ['/admin/content', 'Manage content'],
  ['/admin/quizzes/new', 'Create quiz'],
  ['/admin/lessons', 'Notes Studio'],
  ['/admin/lessons/new', 'Create note'],
  ['/admin/papers', 'Past papers'],
  ['/admin/import/csv', 'CSV import'],
  ['/admin/cbc-kb', 'CBC KB'],
  ['/admin/curriculum/replace', 'Replace syllabus'],
  ['/admin/curriculum-upload', 'Curriculum uploads'],
  ['/admin/games-seed', 'Games seed'],
  ['/admin/spelling', 'Spelling content'],
  ['/admin/daily-quiz', 'Daily quiz'],
  ['/admin/approvals', 'Content queue'],
  ['/admin/question-review', 'Question review'],
  ['/admin/import-questions', 'Import questions'],
  ['/admin/agents', 'AI agents'],
  ['/admin/generations', 'AI generations'],
  ['/admin/feedback', 'Suggestions'],
  ['/admin/visitors', 'Website visitors'],
  ['/admin/results', 'Results'],
  ['/admin/ai-costs', 'AI costs'],
  ['/admin/voice', 'Voice & speech'],
  ['/admin/payments', 'Payments'],
  ['/admin/demo-trials', 'Demo trials'],
  ['/admin/settings', 'Settings'],
  ['/admin/announcements', 'Announcements'],
  ['/admin/activity', 'Activity log'],
  ['/admin/app-check', 'App Check'],
]

// Renamed on purpose (2026-12) to the title the page itself shows. The old name
// must still find the page in ⌘K, which the search test below checks.
const RENAMED = {
  '/admin/cbc-kb': 'Syllabus topics',
  '/admin/curriculum/replace': 'New national syllabus',
  '/admin/curriculum-upload': 'Teaching books',
  '/admin/games-seed': 'Games',
  '/admin/spelling': 'Spelling words',
}

// Real admin pages the old menu never listed — reachable only from a
// dashboard tile and a link on the CBC KB page. The regrouping added them.
const ADDED_TO_MENU = [
  ['/admin/visuals', 'Visual Studio'],
  ['/admin/picture-bank', 'Picture bank'],
  ['/admin/reports', 'Problem reports'],
]

// The decision the regrouping recorded. A 17th row is allowed — but as a
// choice, not an accident: put a new page under the entry it belongs to as a
// tab, or raise this number on purpose.
const MAX_SIDEBAR_ENTRIES = 16

/** Every page the menu reaches: entries without tabs, and every tab. */
function menuPages() {
  const pages = []
  for (const section of ADMIN_NAV_SECTIONS) {
    for (const entry of section.items) {
      if (Array.isArray(entry.tabs) && entry.tabs.length) {
        for (const tab of entry.tabs) pages.push({ to: tab.to, label: tab.label, entry, tab })
      } else {
        pages.push({ to: entry.to, label: entry.label, entry, tab: null })
      }
    }
  }
  return pages
}

const entries = () => ADMIN_NAV_SECTIONS.flatMap((section) => section.items)

/** `<Route path="/admin…">` declarations in App.jsx, with the line each sits on. */
function declaredAdminRoutes() {
  return APP_JSX.split('\n').flatMap((line) => {
    const m = line.match(/<Route\s+path="(\/admin(?:\/[^"]*)?)"/)
    return m ? [{ path: m[1], line }] : []
  })
}

describe('admin menu registry', () => {
  it('still has every page the old menu listed, under its label or the one it was given since', () => {
    const pages = menuPages()
    const missing = []
    for (const [to, oldLabel] of OLD_MENU) {
      const label = RENAMED[to] || oldLabel
      const page = pages.find((p) => p.to === to)
      if (!page) missing.push(`${label} (${to}) is not in the menu`)
      else if (page.label !== label) missing.push(`${to} is labelled "${page.label}", was "${label}"`)
    }
    expect(missing).toEqual([])
    expect(OLD_MENU).toHaveLength(35)
  })

  it('now lists the visual pages the old menu left out', () => {
    const pages = menuPages()
    for (const [to, label] of ADDED_TO_MENU) {
      expect(pages.find((p) => p.to === to)?.label).toBe(label)
    }
  })

  it('keeps the sidebar to at most 16 entries', () => {
    expect(entries().length).toBeLessThanOrEqual(MAX_SIDEBAR_ENTRIES)
  })

  it('gives every grouped entry at least two tabs, one of them on the entry\'s own route', () => {
    for (const entry of entries()) {
      if (!entry.tabs) continue
      expect(entry.tabs.length, entry.label).toBeGreaterThanOrEqual(2)
      expect(entry.tabs.map((t) => t.to), entry.label).toContain(entry.to)
      const labels = entry.tabs.map((t) => t.label)
      expect(new Set(labels).size, `${entry.label} has two tabs with one name`).toBe(labels.length)
    }
  })

  it('only lends a tab routes App.jsx actually declares', () => {
    // `test:route-targets` sees a `match` on a `to:` line; this holds wherever
    // the entry is written.
    const declared = new Set(declaredAdminRoutes().map((r) => r.path))
    const lent = entries().flatMap((e) => [...(e.match || []), ...(e.tabs || []).flatMap((t) => t.match || [])])
    expect(lent.length).toBeGreaterThan(0)
    expect(lent.filter((route) => !declared.has(route))).toEqual([])
  })

  it('lists each page once', () => {
    const routes = menuPages().map((p) => normalizePath(p.to))
    const dupes = routes.filter((r, i) => routes.indexOf(r) !== i)
    expect(dupes).toEqual([])
  })

  it('puts every pending count on the tab it belongs to, once, and the entry shows the sum of its tabs', () => {
    const keyed = menuPages().filter((p) => (p.tab || p.entry).badgeKey).map((p) => [p.to, (p.tab || p.entry).badgeKey])
    expect(keyed).toEqual([
      ['/admin/approvals', 'content'],
      ['/admin/question-review', 'questions'],
      ['/admin/agents', 'agents'],
      ['/admin/email-drafts', 'emailDrafts'],
      ['/admin/feedback', 'feedback'],
      ['/admin/reports', 'reports'],
      ['/admin/question-reports', 'questionReports'],
      ['/admin/payments', 'payments'],
      ['/admin/payment-problems', 'incidents'],
    ])
    const inbox = entries().find((e) => e.label === 'Inbox')
    expect(navCount(inbox, { feedback: 1, reports: 2, questionReports: 4 })).toBe(7)
    // One that could not be loaded adds nothing, and hides none of the others.
    expect(navCount(inbox, { feedback: 1, reports: null })).toBe(1)
    expect(navUrgent(inbox, { reports: 2, childSafety: 1 })).toBe(true)
    expect(navUrgent(inbox, { reports: 2, childSafety: 0 })).toBe(false)
    expect(navUrgent(entries().find((e) => e.label === 'Payments'), { childSafety: 1 })).toBe(false)
  })
})

describe('where am I — the shipped registry', () => {
  it('lights up the owning entry, and the tab, for every page in the menu', () => {
    for (const page of menuPages()) {
      const { entry, tab } = resolveAdminNav(ADMIN_NAV_SECTIONS, page.to)
      expect(entry, page.to).toBe(page.entry)
      expect(tab, page.to).toBe(page.tab)
    }
  })

  it('resolves every /admin route App.jsx declares to a menu entry', () => {
    // The two exceptions are not pages of the admin area: MFA enrolment runs
    // full-screen outside the shell on purpose (an admin who has not enrolled
    // must be able to reach it), and /admin/generate/* are redirects.
    const routes = declaredAdminRoutes()
      .map((r) => r.path)
      .filter((p) => p !== '/admin/security/mfa-setup' && !p.startsWith('/admin/generate/'))
    // A parser that silently matched nothing would pass the check below.
    expect(routes.length).toBeGreaterThan(40)
    const homeless = routes.filter((path) => {
      const concrete = path.split('/').map((seg) => (seg.startsWith(':') ? 'x' : seg)).join('/')
      return !resolveAdminNav(ADMIN_NAV_SECTIONS, concrete).entry
    })
    expect(homeless).toEqual([])
  })

  it('opens editing a quiz under Library › Manage content, not nowhere', () => {
    const { entry, tab } = resolveAdminNav(ADMIN_NAV_SECTIONS, '/admin/quizzes/abc/edit')
    expect(entry?.label).toBe('Library')
    expect(tab?.label).toBe('Manage content')
  })
})

describe('the retired /admin/generate/* studio copies', () => {
  const SLUGS = ['worksheet', 'flashcards', 'scheme-of-work', 'class-timetable', 'notes']

  it('redirect, behind the gates the old admin page had (admin role AND admin MFA), to the teacher studio of the same name', () => {
    const routes = declaredAdminRoutes().filter((r) => r.path.startsWith('/admin/generate/'))
    expect(routes.map((r) => r.path).sort()).toEqual(SLUGS.map((s) => `/admin/generate/${s}`).sort())
    for (const { path, line } of routes) {
      const slug = path.slice('/admin/generate/'.length)
      // The teacher route checks only the role, so without the MFA gate here
      // an admin who never enrolled MFA would get through an address that
      // used to stop them (AdminRoute = ProtectedRoute + AdminMfaGate).
      expect(line, path).toContain(
        `<ProtectedRoute requiredRole="admin"><AdminMfaGate><Navigate to="/teacher/generate/${slug}" replace /></AdminMfaGate></ProtectedRoute>`,
      )
    }
  })

  it('point at teacher studios that are still declared', () => {
    for (const slug of SLUGS) {
      // studio(...) or page(...): a studio that is switched off mounts its
      // plan gate itself, inside the availability check.
      expect(TEACHER_ROUTES_JSX, slug).toMatch(new RegExp(`(studio|page)\\('/teacher/generate/${slug}'`))
    }
  })
})

describe('⌘K over the shipped registry', () => {
  const commands = flattenAdminCommands(ADMIN_PALETTE_SECTIONS)

  it('still puts each old page first when its old name is typed', () => {
    const wrong = []
    for (const [to, label] of [...OLD_MENU, ...ADDED_TO_MENU, ...Object.entries(RENAMED)]) {
      const top = searchAdminCommands(commands, label)[0]
      if (top?.to !== to) wrong.push(`"${label}" → ${top ? `${top.label} (${top.to})` : 'nothing'}, expected ${to}`)
    }
    expect(wrong).toEqual([])
  })

  it('finds a page by the word for the job, not only by its name', () => {
    const first = (words) => searchAdminCommands(commands, words)[0]?.to
    for (const [words, to] of [
      ['suspend', '/admin/users'], ['block', '/admin/users'], ['sign ups', '/admin/users'],
      ['maintenance', '/admin/settings'], ['mfa', '/admin/admins'], ['refund', '/admin/payments'],
      ['night', '/admin/account'], ['theme', '/admin/account'],
      ['import notes', '/admin/lessons/import'], ['new past paper', '/admin/papers/new'],
      ['all agent jobs', '/admin/agents/jobs'],
    ]) expect(first(words), words).toBe(to)
  })

  it('finds a grouped entry\'s pages by the entry\'s name', () => {
    const found = searchAdminCommands(commands, 'learner practice').map((c) => c.to)
    expect(found).toEqual(['/admin/daily-quiz', '/admin/games-seed', '/admin/spelling', '/admin/zedphonics'])
  })

  it('shows a tab under its entry, so the palette says where the page now lives', () => {
    const spelling = commands.find((c) => c.to === '/admin/spelling')
    expect(spelling.section).toBe('Learner practice')
    const papers = commands.find((c) => c.to === '/admin/papers')
    expect(papers.section).toBe('Content')
  })

  it('keeps one row per destination, plus the view switches and Sign out', () => {
    const ids = commands.map((c) => c.id)
    expect(new Set(ids).size).toBe(ids.length)
    expect(commands.map((c) => c.label)).toEqual(expect.arrayContaining(['Teacher view', 'Learner view', 'Sign out']))
    expect(commands.find((c) => c.label === 'Sign out')?.command).toBe('logout')
  })

  it('carries each pending count to the row that has it', () => {
    const badge = (to) => commands.find((c) => c.to === to)?.badgeKey
    expect(badge('/admin/approvals')).toBe('content')
    expect(badge('/admin/agents')).toBe('agents')
    expect(badge('/admin/payments')).toBe('payments')
    expect(badge('/admin/feedback')).toBe('feedback')
  })
})
