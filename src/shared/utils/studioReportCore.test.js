// node src/shared/utils/studioReportCore.test.js — the teacher studio
// "Report a problem" links (studioReportCore.js).
import assert from 'node:assert'
import { studioNameForPath, buildStudioReportLinks, DEFAULT_SUPPORT_EMAIL } from './studioReportCore.js'

let passed = 0
function ok(name, cond) { assert.ok(cond, name); console.log(`  ok  ${name}`); passed++ }

console.log('studioReportCore')
ok('lesson plan studio', studioNameForPath('/teacher/lesson-plans/new') === 'Lesson Plan Studio')
ok('assessment studio edit page', studioNameForPath('/teacher/assessment-papers/abc/edit') === 'Assessment Studio')
ok('SBA tracker beats SBA task (longest prefix)', studioNameForPath('/teacher/generate/sba-tracker') === 'SBA Mark Tracker')
ok('SBA task studio', studioNameForPath('/teacher/generate/sba') === 'SBA Task Studio')
ok('register tab', studioNameForPath('/teacher/register/c1/reports') === 'Class Register')
ok('notes and guides', studioNameForPath('/teacher/notes-guides') === 'Notes & Guides')
ok('dashboard has no studio', studioNameForPath('/teacher') === null)
ok('help page has no studio', studioNameForPath('/teacher/help') === null)
ok('a look-alike prefix is not a studio', studioNameForPath('/teacher/registers-old') === null)
ok('query string ignored', studioNameForPath('/teacher/generate/worksheet?grade=5') === 'Worksheet Studio')

const links = buildStudioReportLinks({ pathname: '/teacher/generate/worksheet?grade=5' })
ok('whatsapp goes to the support line', links.whatsappUrl.startsWith('https://wa.me/260977740465?text='))
ok('whatsapp names the studio and page',
  decodeURIComponent(links.whatsappUrl.split('text=')[1]).includes('Worksheet Studio (page /teacher/generate/worksheet)'))
ok('email goes to the default support address', links.mailtoUrl.startsWith(`mailto:${DEFAULT_SUPPORT_EMAIL}?subject=`))
ok('email subject names the studio', links.mailtoUrl.includes(encodeURIComponent('Problem in the Worksheet Studio')))
ok('platform support address is used when set',
  buildStudioReportLinks({ pathname: '/teacher/sba', supportEmail: 'help@example.com' }).mailtoUrl.startsWith('mailto:help@example.com?'))

console.log(`\n${passed} passed`)
