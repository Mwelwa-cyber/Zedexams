/**
 * studioReportCore — which teacher studio a page belongs to, and the WhatsApp
 * and email links its "Report a problem" button opens (2026-12-21, operator
 * ask: a report button inside every teacher studio, for every teacher, free
 * included).
 *
 * Pure: no React, no DOM, no Firebase, so it tests under plain `node`
 * (studioReportCore.test.js → npm run test:studio-report).
 *
 * The WhatsApp number and greeting style are the support line Help & Support
 * already uses (whatsAppHelpCore). Both messages are pre-filled with the
 * studio and the page so the report says where the problem is; the teacher
 * can change the text before sending, and nothing is sent by the app itself.
 */
import { whatsAppHelpUrl } from './whatsAppHelpCore.js'

export const DEFAULT_SUPPORT_EMAIL = 'support@zedexams.com'

// Longest prefix first, so '/teacher/generate/sba-tracker' wins over
// '/teacher/generate/sba'.
const STUDIOS = [
  ['/teacher/lesson-plans', 'Lesson Plan Studio'],
  ['/teacher/lessons', 'Lessons'],
  ['/teacher/assessment-papers', 'Assessment Studio'],
  ['/teacher/generate/scheme-of-work', 'Scheme of Work Studio'],
  ['/teacher/generate/weekly-forecast', 'Weekly Forecast Studio'],
  ['/teacher/generate/record-of-work', 'Record of Work Studio'],
  ['/teacher/generate/worksheet', 'Worksheet Studio'],
  ['/teacher/generate/homework', 'Homework Studio'],
  ['/teacher/generate/notes', 'Teacher Notes Studio'],
  ['/teacher/generate/flashcards', 'Flashcards Studio'],
  ['/teacher/generate/mark-schedule', 'Mark Schedule Studio'],
  ['/teacher/generate/class-timetable', 'Class Timetable Studio'],
  ['/teacher/generate/sba-secondary', 'Secondary SBA Studio'],
  ['/teacher/generate/sba-tracker', 'SBA Mark Tracker'],
  ['/teacher/generate/sba-planner', 'SBA Year Planner'],
  ['/teacher/generate/sba', 'SBA Task Studio'],
  ['/teacher/sba', 'SBA'],
  ['/teacher/register', 'Class Register'],
  ['/teacher/attendance', 'Attendance'],
  ['/teacher/notes-guides', 'Notes & Guides'],
  ['/teacher/library', 'My Library'],
  ['/teacher/visual-studio', 'Visual Studio'],
  ['/teacher/templates', 'Templates'],
  ['/teacher/calendar', 'Calendar'],
  ['/teacher/curriculum', 'Curriculum'],
  ['/teacher/syllabi', 'Syllabi'],
  ['/teacher/drafts', 'Drafts'],
].sort((a, b) => b[0].length - a[0].length)

/**
 * The studio a teacher page belongs to, or null for pages with no studio
 * (the dashboard, Help & Support itself, settings, subscription).
 */
export function studioNameForPath(pathname = '') {
  const path = String(pathname || '').split(/[?#]/)[0].replace(/\/+$/, '')
  for (const [prefix, name] of STUDIOS) {
    if (path === prefix || path.startsWith(`${prefix}/`)) return name
  }
  return null
}

/** The pre-filled WhatsApp and email links for a report from this page. */
export function buildStudioReportLinks({ pathname = '', supportEmail = DEFAULT_SUPPORT_EMAIL } = {}) {
  const studio = studioNameForPath(pathname) || 'Teacher studio'
  const page = String(pathname || '').split(/[?#]/)[0] || '/teacher'
  const whatsappText =
    `Hi ZedExams, I want to report a problem in the ${studio} (page ${page}). What happened: `
  const subject = `Problem in the ${studio}`
  const body =
    `Studio: ${studio}\nPage: ${page}\n\nWhat happened:\n\n\nWhat I expected:\n`
  const email = String(supportEmail || DEFAULT_SUPPORT_EMAIL).trim() || DEFAULT_SUPPORT_EMAIL
  return {
    studio,
    whatsappUrl: whatsAppHelpUrl(whatsappText),
    mailtoUrl: `mailto:${email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`,
  }
}
