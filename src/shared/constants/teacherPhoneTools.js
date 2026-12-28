/**
 * What the phone's All Teacher Tools adds to the studio registry.
 *
 * A phone has no side menu (owner, 2026-12-28), so every page the computer's
 * sidebar lists must be a card on the phone's Home or it cannot be found.
 * The list is WORKED OUT from the sidebar's own config: a page added to
 * TEACHER_NAV_GROUPS that no studio card opens becomes a card here by itself.
 */
import { ShieldCheck } from 'lucide-react'
import { TEACHER_NAV_GROUPS } from './dashboardV2Config'
import { STUDIO_CATEGORIES, TEACHER_STUDIOS } from './teacherStudios'
import { studioIdForPath } from '../utils/teacherLauncherCore'

/** The phone's groups: the studios' own, then the sidebar's Settings group. */
export const PHONE_TOOL_CATEGORIES = [
  ...STUDIO_CATEGORIES,
  { id: 'settings', label: 'Settings' },
]

/** The words and the icon colour of each card, by address. */
const CARD_DETAILS = {
  '/teacher/library': { description: 'Everything you have saved, in one place.', tint: 'orange', keywords: ['saved', 'documents', 'files'] },
  '/zedphonics/teacher': { description: 'Letter sounds and first words, for learners who can’t read yet.', tint: 'green', keywords: ['phonics', 'reading', 'sounds'] },
  '/teacher/subscription': { description: 'Your plan and your payments.', tint: 'orange', keywords: ['plan', 'pay', 'upgrade'] },
  '/settings/profile': { description: 'Your name and photo.', tint: 'teal', keywords: ['account', 'name', 'photo'] },
  '/settings': { description: 'Your school, classes, timetable and preferences.', tint: 'purple', keywords: ['preferences', 'school', 'classes', 'notifications'] },
  '/teacher/help': { description: 'Answers, and ways to reach us.', tint: 'blue', keywords: ['whatsapp', 'contact', 'support', 'problem'] },
}

/** Every sidebar page that no studio card opens, as a card. */
export const MENU_ONLY_TOOLS = TEACHER_NAV_GROUPS.flatMap((group) => group.items
  // The Dashboard is the page the cards are on.
  .filter((item) => item.to !== '/teacher' && !studioIdForPath(item.to, TEACHER_STUDIOS))
  .map((item) => ({
    id: `menu-${item.id}`,
    title: item.label,
    route: item.to,
    isPage: true,
    icon: item.icon,
    category: group.id === 'settings' ? 'settings' : 'materials',
    description: '',
    tint: 'teal',
    keywords: [],
    ...CARD_DETAILS[item.to],
  })))

/** The way back to the admin panel, for an admin only. */
export const ADMIN_PANEL_TOOL = {
  id: 'menu-admin',
  title: 'Admin Panel',
  route: '/admin',
  isPage: true,
  icon: ShieldCheck,
  category: 'settings',
  description: 'Go back to the admin side.',
  tint: 'rose',
  keywords: ['admin'],
}
