#!/usr/bin/env node
/**
 * The teacher shell has ONE breakpoint: 768px (Tailwind `md`). At and above
 * it the sidebar is mounted and MobileChrome is not, so TeacherTopBar — the
 * only place the bell, plan chip and Create menu live on studio pages — must
 * be visible from `md`. It used to hide until `lg` (1024px), leaving tablets
 * with no notifications at all on every studio page.
 */
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'

const src = readFileSync(new URL('../src/features/teacherShell/components/TeacherTopBar.jsx', import.meta.url), 'utf8')
assert.match(src, /tdv2-topbar[^"]*\bhidden md:flex\b/, 'the top bar must appear from md (768px)')
assert.doesNotMatch(src, /\bhidden lg:(?:flex|block|inline-flex)\b/, 'a top-bar control is hidden until lg (1024px)')
console.log('teacher-topbar-breakpoint: 2 assertions passed')
