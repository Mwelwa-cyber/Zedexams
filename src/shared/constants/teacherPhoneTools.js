/**
 * Where a phone keeps the pages that only the computer's sidebar lists.
 *
 * A phone has no side menu (owner, 2026-12-28). A sidebar page that no studio
 * card opens goes to one of two places: the tools on Home, or, for the
 * sidebar's Settings group, the My profile page behind the picture in the
 * corner, which is where a learner finds theirs.
 * Both lists are WORKED OUT from the sidebar's own config, so a page added to
 * TEACHER_NAV_GROUPS cannot go missing on a phone.
 */
import { TEACHER_NAV_GROUPS } from './dashboardV2Config'
import { TEACHER_STUDIOS } from './teacherStudios'
import { studioIdForPath } from '../utils/teacherLauncherCore'

/** The page the picture in the phone header's corner opens. */
export const TEACHER_ACCOUNT_PATH = '/teacher/account'

/** The words and the icon colour of each, by address. */
const DETAILS = {
  '/teacher/library': { description: 'Everything you have saved, in one place.', tint: 'orange', keywords: ['saved', 'documents', 'files'] },
  '/zedphonics/teacher': { description: 'Letter sounds and first words, for learners who can’t read yet.', tint: 'green', keywords: ['phonics', 'reading', 'sounds'] },
  '/settings/profile': { description: 'Your name and photo', tint: 'teal', order: 1 },
  '/teacher/subscription': { description: 'Your plan and your payments', tint: 'orange', order: 2 },
  '/settings': { description: 'Your school, classes, timetable and preferences', tint: 'purple', order: 3 },
  '/teacher/help': { description: 'Answers, and ways to reach us', tint: 'blue', order: 4 },
}

const menuOnly = TEACHER_NAV_GROUPS.flatMap((group) => group.items
  // The Dashboard is the phone's Home.
  .filter((item) => item.to !== '/teacher' && !studioIdForPath(item.to, TEACHER_STUDIOS))
  .map((item) => ({
    id: `menu-${item.id}`,
    title: item.label,
    route: item.to,
    isPage: true,
    icon: item.icon,
    category: group.id === 'settings' ? 'account' : 'materials',
    description: '',
    tint: 'teal',
    keywords: [],
    order: 9,
    ...DETAILS[item.to],
  })))

/** Cards beside the studios in All Teacher Tools. */
export const PHONE_ONLY_TOOLS = menuOnly.filter((page) => page.category !== 'account')

/** Rows of the My profile page. */
export const ACCOUNT_PAGES = menuOnly.filter((page) => page.category === 'account')
  .sort((a, b) => a.order - b.order)
