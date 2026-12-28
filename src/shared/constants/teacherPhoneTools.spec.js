import { describe, expect, it } from 'vitest'
import { TEACHER_NAV_GROUPS } from './dashboardV2Config'
import { ADMIN_PANEL_TOOL, MENU_ONLY_TOOLS, PHONE_TOOL_CATEGORIES } from './teacherPhoneTools'
import { TEACHER_STUDIOS } from './teacherStudios'

describe('what the phone tools add to the studios', () => {
  // Written out, so a page that drops off the phone fails here.
  it('is the sidebar pages no studio card opens', () => {
    expect(MENU_ONLY_TOOLS.map((t) => [t.category, t.title, t.route])).toEqual([
      ['materials', 'My Library', '/teacher/library'],
      ['materials', 'Zedphonics', '/zedphonics/teacher'],
      ['settings', 'Subscription', '/teacher/subscription'],
      ['settings', 'Profile', '/settings/profile'],
      ['settings', 'Settings', '/settings'],
      ['settings', 'Help & Support', '/teacher/help'],
    ])
  })

  it('every card says what it is, in a group the phone shows', () => {
    const groups = PHONE_TOOL_CATEGORIES.map((c) => c.id)
    for (const tool of [...MENU_ONLY_TOOLS, ADMIN_PANEL_TOOL]) {
      expect(tool.description, tool.title).not.toBe('')
      expect(tool.icon, tool.title).toBeTruthy()
      expect(groups, tool.title).toContain(tool.category)
    }
  })

  it('no card repeats a studio or another card', () => {
    const ids = [...TEACHER_STUDIOS, ...MENU_ONLY_TOOLS, ADMIN_PANEL_TOOL].map((t) => t.id)
    expect(new Set(ids).size).toBe(ids.length)
    const known = TEACHER_NAV_GROUPS.flatMap((g) => g.items).map((i) => i.to)
    expect(MENU_ONLY_TOOLS.every((t) => known.includes(t.route))).toBe(true)
  })
})
