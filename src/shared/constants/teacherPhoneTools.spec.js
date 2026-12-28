import { describe, expect, it } from 'vitest'
import { ACCOUNT_PAGES, PHONE_ONLY_TOOLS } from './teacherPhoneTools'
import { STUDIO_CATEGORIES, TEACHER_STUDIOS } from './teacherStudios'

describe('the sidebar pages no studio card opens', () => {
  // Written out, so a page that drops off the phone fails here.
  it('are cards on Home, or rows behind the profile', () => {
    expect(PHONE_ONLY_TOOLS.map((t) => [t.title, t.route])).toEqual([
      ['My Library', '/teacher/library'],
      ['Zedphonics', '/zedphonics/teacher'],
    ])
    expect(ACCOUNT_PAGES.map((t) => [t.title, t.route])).toEqual([
      ['Profile', '/settings/profile'],
      ['Subscription', '/teacher/subscription'],
      ['Settings', '/settings'],
      ['Help & Support', '/teacher/help'],
    ])
  })

  it('each says what it is', () => {
    for (const page of [...PHONE_ONLY_TOOLS, ...ACCOUNT_PAGES]) {
      expect(page.description, page.title).not.toBe('')
      expect(page.icon, page.title).toBeTruthy()
    }
  })

  it('a card is in a group Home shows, and repeats no studio', () => {
    const groups = STUDIO_CATEGORIES.map((c) => c.id)
    for (const tool of PHONE_ONLY_TOOLS) expect(groups).toContain(tool.category)
    const ids = [...TEACHER_STUDIOS, ...PHONE_ONLY_TOOLS].map((t) => t.id)
    expect(new Set(ids).size).toBe(ids.length)
  })
})
