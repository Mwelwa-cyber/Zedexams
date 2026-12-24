/**
 * Tests for the pure Recovery Centre helpers: list merge/dedupe, per-studio
 * summary, resume-route derivation (incl. the SBA composite-draftId case).
 *
 * Run: node src/features/drafts/draftDashboard.test.js
 */

import {
  studioLabel,
  resumeRoute,
  summarizeDraft,
  mergeDraftLists,
  syncStatus,
  savedCopyIsAsNew,
} from './draftDashboard.js'

let failures = 0
function assert(cond, msg) {
  if (cond) console.log(`  ✓ ${msg}`)
  else { failures += 1; console.error(`  ✗ ${msg}`) }
}

console.log('studioLabel')
{
  assert(studioLabel('scheme_of_work') === 'Scheme of Work', 'known id → label')
  assert(studioLabel('sba_tracker') === 'SBA Mark Tracker', 'SBA id → label')
  assert(studioLabel('settings_timetable') === 'My Timetable', 'Settings timetable → label')
  assert(studioLabel('mystery_tool') === 'mystery tool', 'unknown id → humanised fallback')
}

console.log('\nresumeRoute — path derivation + SBA deep-link')
{
  assert(resumeRoute('worksheet', 'worksheet-current') === '/teacher/generate/worksheet', 'plain studio route')
  assert(resumeRoute('scheme_of_work', 'scheme_of_work-current') === '/teacher/generate/scheme-of-work', 'underscores become hyphens')
  assert(resumeRoute('lesson_plan', 'lesson_plan-current') === '/teacher/lesson-plans/new', 'lesson plan route')
  assert(resumeRoute('sba_task', 'sba_task-current') === '/teacher/generate/sba', 'sba_task route override (…/sba)')
  assert(resumeRoute('settings_timetable', 'settings_timetable-current') === '/settings/timetable', 'the Settings timetable opens its Settings panel')
  assert(
    resumeRoute('sba_tracker', 'sba_tracker-mathematics-G5') === '/teacher/generate/sba-tracker?subject=mathematics&grade=G5&curriculum=obc',
    'SBA tracker deep-links subject + grade from the composite draftId',
  )
  assert(
    resumeRoute('sba_planner', 'sba_planner-social-studies-G6') === '/teacher/generate/sba-planner?subject=social-studies&grade=G6&curriculum=obc',
    'hyphenated subject split on the LAST hyphen (grade is the tail)',
  )
  assert(
    resumeRoute('sba_tracker', 'sba_tracker-cbc-mathematics-G4') === '/teacher/generate/sba-tracker?subject=mathematics&grade=G4&curriculum=cbc',
    'new-curriculum SBA draft deep-links with curriculum=cbc',
  )
  assert(
    resumeRoute('sba_tracker', 'sba_tracker-mathematics-G5~new') === '/teacher/generate/sba-tracker?subject=mathematics&grade=G5&curriculum=obc',
    'work kept beside an older draft opens in the same place',
  )
}

{
  assert(
    resumeRoute('sba_tracker', 'sba_tracker-cbc-science-G5@k3f') === '/teacher/generate/sba-tracker?subject=science&grade=G5&curriculum=cbc&sheet=k3f',
    'a second class sheet opens that sheet',
  )
}

console.log('\nsummarizeDraft — best-effort title per studio shape')
{
  assert(summarizeDraft('worksheet', { curr: { grade: 'G5', subjectLabel: 'Mathematics', topic: 'Fractions' } })
    === 'Grade 5 · Mathematics · Fractions', 'form studio: grade · subject · topic')
  assert(summarizeDraft('lesson_plan', { lessonDetails: { grade: 'F1', subject: 'English' }, topicData: { topic: 'Verbs' } })
    === 'Form 1 · English · Verbs', 'lesson plan: from lessonDetails + topicData')
  assert(summarizeDraft('record_of_work', { weeks: [{}, {}, {}] }) === '3 weeks', 'record of work: week count fallback')
  assert(summarizeDraft('mark_schedule', { pupils: [{ name: 'Mwansa' }, { name: '' }] }) === '1 pupil', 'mark schedule: named-pupil count')
  assert(summarizeDraft('sba_planner', { statuses: { m1: 'done', m2: 'planned' } }) === '2 tasks planned', 'planner: status count')
  assert(summarizeDraft('class_timetable', { slots: { 'mon-1': 'Maths' } }) === '1 lessons placed', 'timetable: slot count')
  assert(summarizeDraft('settings_timetable', { doc: { scheduleBlocks: [{}, {}] } }) === '2 lessons placed', 'settings timetable: block count')
  assert(summarizeDraft('homework', { curr: { grade: 'G5', subject: 'integrated_science' } }) === 'Grade 5 · Integrated Science', 'a subject key prints as its name')
  assert(summarizeDraft('sba_tracker', { header: { className: '5 Blue', year: '2027' }, pupils: [{ name: 'A' }, { name: 'B' }] }, 'sba_tracker-social_studies-G6')
    === 'Grade 6 · Social Studies · 5 Blue · 2027 · 2 pupils', 'an SBA sheet names its subject, class and year')
  assert(summarizeDraft('worksheet', {}) === '', 'empty payload → blank (caller uses the studio label)')
}

console.log('\nsavedCopyIsAsNew')
{
  const draft = { header: { className: '5A', year: '2026' }, pupils: [{ id: 'p1', name: 'Mwansa', marks: { t1: '8', t2: '' } }, { id: 'p2', name: '' }] }
  const saved = { header: { className: '5A', year: '2026', subject: 'science' }, pupils: [{ name: 'Mwansa', marks: { t1: 8 } }] }
  assert(savedCopyIsAsNew(draft, saved), 'the same names and marks → as new')
  assert(!savedCopyIsAsNew({ ...draft, pupils: [{ name: 'Mwansa', marks: { t1: '9' } }] }, saved), 'a changed mark → still a draft')
  assert(!savedCopyIsAsNew({ ...draft, pupils: [{ name: 'Mwansa', marks: {} }] }, saved), 'a removed mark → still a draft')
  assert(!savedCopyIsAsNew({ ...draft, header: { className: '5B', year: '2026' } }, saved), 'another class name → still a draft')
  assert(savedCopyIsAsNew({ statuses: { a: 'done' } }, { statuses: { a: 'done' } }), 'an SBA plan with the same ticks → as new')
  assert(!savedCopyIsAsNew({ weeks: [{}] }, { weeks: [{}] }) && !savedCopyIsAsNew(draft, null), 'anything not compared, or no saved copy → still a draft')
}

console.log('\nmergeDraftLists — dedupe by draftId, freshest wins, source tag')
{
  const remote = [{ draftId: 'worksheet-current', studioId: 'worksheet', savedAt: 100, payload: { a: 1 } }]
  const local = [{ draftId: 'worksheet-current', studioId: 'worksheet', savedAt: 200, payload: { a: 2 } }]
  const merged = mergeDraftLists(local, remote)
  assert(merged.length === 1, 'same draftId collapses to one row')
  assert(merged[0].source === 'both', 'present in both stores → source both')
  assert(merged[0].payload.a === 2, 'freshest payload (local, savedAt 200) wins')

  const only = mergeDraftLists(
    [{ draftId: 'notes-current', studioId: 'notes', savedAt: 5, payload: {} }],
    [{ draftId: 'homework-current', studioId: 'homework', savedAt: 9, payload: {} }],
  )
  assert(only.length === 2, 'distinct draftIds kept')
  assert(only[0].draftId === 'homework-current', 'sorted newest-first')
  assert(only.find((r) => r.draftId === 'notes-current').source === 'local', 'local-only tagged local')
  assert(only.find((r) => r.draftId === 'homework-current').source === 'remote', 'remote-only tagged remote')
}

console.log('\nmergeDraftLists — savedAt falls back to payload.savedAt')
{
  const merged = mergeDraftLists([], [{ draftId: 'x', studioId: 'worksheet', payload: { savedAt: 77 } }])
  assert(merged[0].savedAt === 77, 'top-level savedAt missing → payload.savedAt used')
}

console.log('\nsyncStatus')
{
  assert(syncStatus('remote').label === 'Synced', 'remote → Synced')
  assert(syncStatus('both').label === 'Synced', 'both → Synced')
  assert(syncStatus('local').label === 'On this device only', 'local → device-only')
}

if (failures > 0) {
  console.error(`\n${failures} assertion(s) failed.`)
  process.exit(1)
}
console.log('\nAll draftDashboard tests passed.')
