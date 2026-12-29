import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { searchEntries } from '../utils/teacherSearchCore'
import { filterAvailableEntries, isToolAvailable } from '../../config/studioAvailability'
import { SETTINGS_ENTRIES, buildToolEntries } from './teacherSearchEntries'

const entries = buildToolEntries({
  isAvailable: (tool) => isToolAvailable(tool),
  filterEntries: (list, key = 'to') => filterAvailableEntries(list, undefined, key),
})
const first = (q) => searchEntries(entries, q)[0]?.to

describe('teacher search entries', () => {
  it('knows every settings page', () => {
    // Read as text: shared code may not import a feature.
    const source = readFileSync('src/features/teacherSettings/settingsSections.js', 'utf8')
    const pages = [...source.matchAll(/^\s+path: '([\w-]+)'/gm)].map((m) => `/settings/${m[1]}`)
    expect(pages.length).toBeGreaterThan(10)
    const listed = new Set(['/settings/profile', ...SETTINGS_ENTRIES.map((e) => e.to)])
    expect([...listed].sort()).toEqual(pages.sort())
  })

  it('lists each address once, apart from the removed tools', () => {
    const live = entries.filter((e) => !e.id.startsWith('was-')).map((e) => e.to)
    expect(new Set(live).size).toBe(live.length)
  })

  it.each([
    ['lesson', '/teacher/lesson-plans/new'],
    ['past papers', '/papers'],
    ['zedphonics', '/zedphonics/teacher'],
    ['password', '/settings/security'],
    ['timetable', '/teacher/generate/class-timetable'],
    ['homework', '/teacher/assessment-papers/new'],
    ['worksheet', '/teacher/assessment-papers/new'],
    ['rubric', '/teacher/library'],
    ['mark register', '/teacher/attendance'],
  ])('"%s" finds %s first', (query, to) => {
    expect(first(query)).toBe(to)
  })
})
