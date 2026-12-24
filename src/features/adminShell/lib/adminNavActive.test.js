/**
 * Pure tests for the admin menu's "where am I" resolver.
 *
 * Run: node src/features/adminShell/lib/adminNavActive.test.js
 *
 * Fixtures shaped like the real registry rather than the registry itself: the
 * registry imports icon components and this is a plain-node script. The REAL
 * registry is checked end to end in `adminNav.spec.js` (Vitest), which proves
 * every page the old menu listed is still reachable and every declared /admin
 * route resolves to an entry.
 */
import assert from 'node:assert/strict'
import { normalizePath, resolveAdminNav, routeMatches } from './adminNavActive.js'

const SECTIONS = [
  {
    label: 'Overview',
    items: [
      { to: '/admin', label: 'Dashboard', end: true },
      {
        to: '/admin/analytics', label: 'Reports',
        tabs: [
          { to: '/admin/analytics', label: 'Analytics' },
          { to: '/admin/visitors', label: 'Website visitors' },
        ],
      },
    ],
  },
  {
    label: 'Content',
    items: [
      {
        to: '/admin/content', label: 'Library',
        tabs: [
          { to: '/admin/content', label: 'Manage content', match: ['/admin/quizzes/:quizId/edit'] },
          { to: '/admin/quizzes/new', label: 'Create quiz' },
          { to: '/admin/import/csv', label: 'CSV import' },
        ],
      },
      {
        to: '/admin/cbc-kb', label: 'Curriculum',
        tabs: [
          { to: '/admin/cbc-kb', label: 'Syllabus topics' },
          { to: '/admin/curriculum-upload', label: 'Teaching books' },
          { to: '/admin/curriculum/replace', label: 'New national syllabus' },
        ],
      },
      { to: '/admin/papers', label: 'Past papers' },
      {
        to: '/admin/lessons', label: 'Notes Studio',
        tabs: [
          { to: '/admin/lessons', label: 'Notes Studio' },
          { to: '/admin/lessons/new', label: 'Create note' },
        ],
      },
    ],
  },
  {
    label: 'Approvals',
    items: [
      {
        to: '/admin/approvals', label: 'Review queue',
        tabs: [
          { to: '/admin/approvals', label: 'Content queue' },
          { to: '/admin/import-questions', label: 'Import questions' },
        ],
      },
      {
        to: '/admin/agents', label: 'AI agents',
        tabs: [
          { to: '/admin/agents', label: 'AI agents' },
          { to: '/admin/company', label: 'AI Company' },
        ],
      },
    ],
  },
  { label: 'Account', items: [{ command: 'logout', label: 'Sign out' }] },
]

const where = (path) => {
  const { entry, tab } = resolveAdminNav(SECTIONS, path)
  return [entry?.label ?? null, tab?.label ?? null]
}

const tests = []
const test = (name, fn) => tests.push([name, fn])

test('paths are compared case-blind, without query, hash or trailing slash', () => {
  assert.equal(normalizePath('/Admin/Users/'), '/admin/users')
  assert.equal(normalizePath('/admin/users?status=suspended#top'), '/admin/users')
  assert.equal(normalizePath('/'), '/')
  assert.equal(normalizePath(''), '/')
  assert.equal(normalizePath(undefined), '/')
})

test('a route claims itself and what is below it, never a sibling sharing a prefix', () => {
  assert.equal(routeMatches('/admin/agents', '/admin/agents/jobs/123'), true)
  assert.equal(routeMatches('/admin/curriculum', '/admin/curriculum-upload'), false)
  assert.equal(routeMatches('/admin/import', '/admin/import-questions'), false)
  assert.equal(routeMatches('/admin', '/admin/users', { exact: true }), false)
  assert.equal(routeMatches('', '/admin'), false)
})

test('a :param segment matches any one segment, and only one', () => {
  assert.equal(routeMatches('/admin/quizzes/:quizId/edit', '/admin/quizzes/abc123/edit'), true)
  assert.equal(routeMatches('/admin/quizzes/:quizId/edit', '/admin/quizzes/new'), false)
  assert.equal(routeMatches('/admin/quizzes/:quizId/edit', '/admin/quizzes/abc123'), false)
  assert.equal(routeMatches('/admin/users/:userId', '/admin/users/u1', { exact: true }), true)
  assert.equal(routeMatches('/admin/users/:userId', '/admin/users/u1/x', { exact: true }), false)
})

test('the Dashboard is exact: it never lights up for the pages beneath it', () => {
  assert.deepEqual(where('/admin'), ['Dashboard', null])
  assert.deepEqual(where('/admin/'), ['Dashboard', null])
  assert.deepEqual(where('/admin/papers'), ['Past papers', null])
})

test('landing on a grouped entry marks the tab that shares its route', () => {
  assert.deepEqual(where('/admin/content'), ['Library', 'Manage content'])
  assert.deepEqual(where('/admin/analytics'), ['Reports', 'Analytics'])
})

test('a sibling page in a group lights up the group AND its own tab', () => {
  assert.deepEqual(where('/admin/visitors'), ['Reports', 'Website visitors'])
  assert.deepEqual(where('/admin/company'), ['AI agents', 'AI Company'])
})

test('the longest matching route wins: a new note is "Create note", not the Notes Studio it sits under', () => {
  assert.deepEqual(where('/admin/lessons/new'), ['Notes Studio', 'Create note'])
  assert.deepEqual(where('/admin/lessons/n1/edit'), ['Notes Studio', 'Notes Studio'])
})

test('a new quiz is "Create quiz"; an edited one is "Manage content", through its match route', () => {
  assert.deepEqual(where('/admin/quizzes/new'), ['Library', 'Create quiz'])
  assert.deepEqual(where('/admin/quizzes/abc123/edit'), ['Library', 'Manage content'], 'editing a quiz is managing content')
  // The match names the edit route only, so a quiz address that is not one
  // of the two declared routes claims nothing.
  assert.deepEqual(where('/admin/quizzes'), [null, null])
})

test('detail pages under a tab resolve to that tab', () => {
  assert.deepEqual(where('/admin/agents/jobs/job-1'), ['AI agents', 'AI agents'])
  assert.deepEqual(where('/admin/papers/p1/edit'), ['Past papers', null])
})

test('look-alike routes stay in their own groups', () => {
  assert.deepEqual(where('/admin/curriculum/replace'), ['Curriculum', 'New national syllabus'])
  assert.deepEqual(where('/admin/curriculum-upload'), ['Curriculum', 'Teaching books'])
  assert.deepEqual(where('/admin/import/csv'), ['Library', 'CSV import'])
  assert.deepEqual(where('/admin/import-questions'), ['Review queue', 'Import questions'])
})

test('a page the menu does not know is nowhere, not the nearest guess', () => {
  assert.deepEqual(where('/admin/security/mfa-setup'), [null, null])
  assert.deepEqual(where('/teacher'), [null, null])
  assert.deepEqual(resolveAdminNav(undefined, '/admin'), { entry: null, tab: null })
})

test('ties keep registry order', () => {
  const sections = [{ label: 'X', items: [
    { to: '/admin/a', label: 'First' },
    { to: '/admin/a', label: 'Second' },
  ] }]
  assert.equal(resolveAdminNav(sections, '/admin/a').entry.label, 'First')
})

let failed = 0
for (const [name, fn] of tests) {
  try {
    fn()
    console.log(`  ok  ${name}`)
  } catch (err) {
    failed += 1
    console.error(`  FAIL ${name}\n       ${String(err && err.message).split('\n').join('\n       ')}`)
  }
}
console.log(`\n─── ${tests.length} tests · ${tests.length - failed} passed · ${failed} failed ───`)
if (failed) process.exit(1)
