#!/usr/bin/env node
/**
 * Which learner routes get the wide desktop column (learnerPageWidth.js).
 *
 * The rule under test is the one that module states: a route is wide only
 * when it has a desktop layout to fill the width, and it is matched
 * EXACTLY — /games is the hub, /games/leaderboard is a single list and
 * must stay on the reading column.
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { PAGE_WIDTH, learnerPageWidth } from '../src/features/learnerHome/lib/learnerPageWidth.js'

const wide = (p) => assert.equal(learnerPageWidth(p), PAGE_WIDTH.WIDE, `${p} should be wide`)
const reading = (p) => assert.equal(learnerPageWidth(p), PAGE_WIDTH.READING, `${p} should be reading`)

for (const p of ['/dashboard', '/dashboard-preview', '/games', '/papers', '/papers/leaderboard', '/notes', '/progress', '/study-plan', '/focus', '/take-quiz', '/quizzes', '/study-topic', '/profile']) wide(p)
wide('/games/') // a trailing slash is the same page

// Children of a wide hub are not the hub.
for (const p of ['/games/leaderboard', '/games/daily', '/games/stickers', '/papers/abc123', '/notes/n1']) reading(p)
// Single lists and reading screens.
for (const p of ['/notifications', '/school-calendar', '/timetable', '/daily/leaderboard', '/subjects/science', '/topics']) reading(p)
// Nothing to match is never wide.
for (const p of ['', null, undefined, '/']) reading(p)

// The class the function returns for is only worth anything if the shell
// applies it and the stylesheet defines it.
const shell = readFileSync(new URL('../src/features/learnerHome/components/LearnerShell.jsx', import.meta.url), 'utf8')
assert.match(shell, /learnerPageWidth\(pathname\)/, 'LearnerShell must ask learnerPageWidth')
assert.match(shell, /lhx-page-wide/, 'LearnerShell must apply .lhx-page-wide')
const css = readFileSync(new URL('../src/shared/styles/learnerTheme.css', import.meta.url), 'utf8')
assert.match(css, /\.lhx-page\.lhx-page-wide\s*\{[^}]*max-width/, 'learnerTheme.css must size .lhx-page-wide')

console.log('learner page width: ok')
