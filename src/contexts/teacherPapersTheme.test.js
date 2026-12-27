/**
 * The past papers follow a teacher's own light or dark choice (owner,
 * 2026-12-27: "I don't know why it's fixed on dark mode"), and nobody else's
 * palette moves.
 *
 * Run: npm run test:teacher-papers-theme
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { isPapersPath, readingThemeFor } from './teacherPapersTheme.js'
import { TEACHER_THEME_IDS } from './teacherThemeCore.js'

for (const path of ['/papers', '/papers/', '/papers/leaderboard', '/papers/abc', '/papers/abc/grade-7-mathematics-2023']) {
  assert.ok(isPapersPath(path), `${path} is a papers page`)
}
for (const path of ['/', '/papers-archive', '/my-papers', '/games', '/teacher', '/dashboard', '', null, undefined]) {
  assert.equal(isPapersPath(path), false, `${String(path)} is not a papers page`)
}

const dark = { theme: 'midnight', lightTheme: 'sky' }
const teacher = { papersOnly: true }

// The reported bug: Midnight on the device, a light workspace.
for (const teacherTheme of TEACHER_THEME_IDS.filter((id) => id !== 'night')) {
  for (const pathname of ['/papers', '/papers/abc']) {
    assert.equal(readingThemeFor({ ...teacher, ...dark, pathname, teacherTheme }), 'sky',
      `${pathname} must be light for a teacher on ${teacherTheme}`)
  }
}
// Night in the workspace is Night on the papers, whatever the palette.
assert.equal(readingThemeFor({ ...teacher, pathname: '/papers', theme: 'oatmeal', lightTheme: 'oatmeal', teacherTheme: 'night' }), 'midnight')
// A light palette already in force stays the one they had.
assert.equal(readingThemeFor({ ...teacher, pathname: '/papers', theme: 'solar', lightTheme: 'solar', teacherTheme: 'miombo' }), 'solar')
// Off the papers, a teacher's reading palette is untouched.
assert.equal(readingThemeFor({ ...teacher, ...dark, pathname: '/games', teacherTheme: 'terracotta' }), 'midnight')

// Everybody else keeps their own palette on the papers.
for (const theme of ['midnight', 'oatmeal']) {
  for (const teacherTheme of TEACHER_THEME_IDS) {
    assert.equal(readingThemeFor({ papersOnly: false, pathname: '/papers', theme, lightTheme: 'sky', teacherTheme }), theme)
  }
}

// The applicator asks it, with the live account and both live themes.
const app = readFileSync(new URL('../app/App.jsx', import.meta.url), 'utf8')
assert.match(app, /readingThemeFor\(\{ pathname, papersOnly, theme, lightTheme, teacherTheme \}\)/,
  'App.jsx no longer resolves the papers palette for a teacher')
assert.match(app, /papersOnly = readsPapersOnly\(\{ isTeacher, isAdmin \}\)/)

console.log('teacher papers theme: follows the workspace for a teacher, unchanged for everyone else')
