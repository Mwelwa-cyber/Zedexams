import { describe, it, expect, vi, beforeEach } from 'vitest'

// Capture the document written by addDoc so we can assert its exact shape —
// the aiGenerations create rule for `lesson_plan` is strict (keys().hasOnly),
// so a stray top-level field would be rejected by Firestore at runtime.
const { addDocMock, updateDocMock } = vi.hoisted(() => ({
  addDocMock: vi.fn(async () => ({ id: 'gen-123' })),
  updateDocMock: vi.fn(async () => {}),
}))

vi.mock('firebase/firestore', () => ({
  addDoc: addDocMock,
  collection: vi.fn((_db, name) => ({ __collection: name })),
  doc: vi.fn(),
  getDoc: vi.fn(),
  getDocs: vi.fn(),
  getDocsFromCache: vi.fn(),
  deleteDoc: vi.fn(),
  updateDoc: updateDocMock,
  query: vi.fn(),
  where: vi.fn(),
  orderBy: vi.fn(),
  limit: vi.fn(),
  startAt: vi.fn(),
  startAfter: vi.fn((after) => ({ after })),
  serverTimestamp: vi.fn(() => 'SERVER_TS'),
}))
vi.mock('../firebase/config', () => ({ db: {} }))
vi.mock('./libraryClassification', () => ({
  TOOL_TO_LIBRARY_TYPE: {},
  classifyForLibrary: vi.fn(() => ({ libraryType: 'lesson_plans', gradeForm: 'Grade 4', subject: 'Mathematics' })),
}))

import { getDoc, getDocs, getDocsFromCache, limit, startAfter, startAt, where } from 'firebase/firestore'
import { __resetRequestDeduplicationForTests } from './requestDeduplication.js'
import {
  saveLessonPlanGeneration,
  updateGenerationContent,
  toolLabel,
  duplicateGeneration,
  CLIENT_CREATED_TOOLS,
  summarizeGenerations,
  titleForGeneration,
  TOOL_META,
  TOOL_FILTER_OPTIONS,
  getItemPermissions,
  listMyGenerations,
  listMyGenerationsFromDevice,
  listOlderGenerations,
  GENERATIONS_PAGE_SIZE,
  getGeneration,
  formatDate,
} from './teacherLibraryService'

function fakeSnap(rows) {
  return { docs: rows.map((r) => ({ id: r.id, data: () => r })) }
}

// The exact top-level keys the firestore.rules `lesson_plan` create rule
// permits (keys().hasOnly([...])). Keep in sync with firestore.rules.
const ALLOWED_KEYS = new Set([
  'ownerUid', 'tool', 'status', 'visibility',
  'createdAt', 'inputs', 'library',
  'meta', 'data', 'html', 'studioFormat',
])

describe('saveLessonPlanGeneration', () => {
  beforeEach(() => addDocMock.mockClear())

  const plan = { lessonGoal: 'Identify plant parts', stages: [{ name: 'INTRODUCTION', teacher: 'Ask' }] }

  it('writes a rules-compliant lesson_plan doc and returns the id', async () => {
    const id = await saveLessonPlanGeneration({
      uid: 'u1',
      planJson: plan,
      html: '<div class="doc">…</div>',
      meta: { format: 'classic', subject: 'Mathematics' },
      studioFormat: 'classic',
      inputs: { grade: 'Grade 4', subject: 'mathematics', topic: 'Plants', subtopic: 'Parts' },
      classification: { libraryType: 'lesson_plans', grade: 'Grade 4', subject: 'mathematics' },
    })
    expect(id).toBe('gen-123')
    expect(addDocMock).toHaveBeenCalledTimes(1)

    const written = addDocMock.mock.calls[0][1]
    // Fixed literals the rule pins.
    expect(written.ownerUid).toBe('u1')
    expect(written.tool).toBe('lesson_plan')
    expect(written.status).toBe('complete')
    expect(written.visibility).toBe('private')
    // The plan + rendered HTML are stored under the legacy studio fields.
    expect(written.data).toEqual(plan)
    expect(written.html).toContain('class="doc"')
    expect(written.studioFormat).toBe('classic')
    expect(written.createdAt).toBe('SERVER_TS')
    // CRITICAL: no `output` (forbidden on create) and no stray keys.
    expect('output' in written).toBe(false)
    for (const key of Object.keys(written)) {
      expect(ALLOWED_KEYS.has(key)).toBe(true)
    }
  })

  it('omits the library key when classification yields nothing', async () => {
    const { classifyForLibrary } = await import('./libraryClassification')
    classifyForLibrary.mockReturnValueOnce(null)
    await saveLessonPlanGeneration({ uid: 'u1', planJson: plan, html: '<p>x</p>' })
    const written = addDocMock.mock.calls[0][1]
    expect('library' in written).toBe(false)
  })

  it('rejects when not signed in', async () => {
    await expect(saveLessonPlanGeneration({ planJson: plan })).rejects.toThrow(/sign in/i)
    expect(addDocMock).not.toHaveBeenCalled()
  })

  it('rejects when there is no plan', async () => {
    await expect(saveLessonPlanGeneration({ uid: 'u1', planJson: null })).rejects.toThrow(/generate a plan/i)
    expect(addDocMock).not.toHaveBeenCalled()
  })
})

describe('updateGenerationContent', () => {
  beforeEach(() => { updateDocMock.mockReset(); updateDocMock.mockResolvedValue(undefined); addDocMock.mockClear() })

  it('updates the same lesson plan with exactly the fields the rule allows', async () => {
    const id = await updateGenerationContent('plan-1', { data: { stages: [] }, html: '<p>x</p>', meta: { klass: '5A' } })
    expect(id).toBe('plan-1')
    expect(addDocMock).not.toHaveBeenCalled()
    expect(updateDocMock.mock.calls[0][1]).toEqual({
      data: { stages: [] }, html: '<p>x</p>', meta: { klass: '5A' }, teacherEdited: true,
    })
  })

  it('updates any other document through `output` only', async () => {
    await updateGenerationContent('gen-9', { output: { weeks: [1] } })
    expect(updateDocMock.mock.calls[0][1]).toEqual({ output: { weeks: [1] }, teacherEdited: true })
  })

  it('throws words a teacher can read when the write is refused, or there is nothing to save', async () => {
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {})
    updateDocMock.mockRejectedValueOnce(Object.assign(new Error('x'), { code: 'permission-denied' }))
    await expect(updateGenerationContent('gen-9', { output: {} })).rejects.toThrow('Could not save your changes')
    await expect(updateGenerationContent('gen-9', {})).rejects.toThrow('nothing to save')
    await expect(updateGenerationContent('', { output: {} })).rejects.toThrow('has not been saved')
    quiet.mockRestore()
  })
})

describe('document names (T5-11)', () => {
  it('names the SBA documents and never shows a code or "Generation"', () => {
    expect(toolLabel('sba_task')).toBe('SBA Task')
    expect(toolLabel('sba_mark_sheet')).toBe('SBA Mark Sheet')
    expect(toolLabel('sba_plan')).toBe('SBA Plan')
    expect(toolLabel('something_new')).toBe('Document')
    expect(titleForGeneration({ tool: 'sba_task', inputs: { taskType: 'reading_comprehension', grade: 'G4', subject: 'english', term: '1' } }))
      .toBe('Reading comprehension · Grade 4 English · Term 1')
    expect(titleForGeneration({ tool: 'sba_task' })).toBe('SBA task')
    expect(titleForGeneration({ tool: 'sba_plan', output: { header: { grade: 'G5', gradeLabel: 'Grade 5', subjectLabel: 'Mathematics' } } }))
      .toBe('Grade 5 Mathematics SBA plan')
    // One per class and year, so the name tells them apart.
    expect(titleForGeneration({ tool: 'sba_mark_sheet', output: { header: { grade: 'G5', gradeLabel: 'Grade 5', subjectLabel: 'Science', className: '5A', year: '2026' } } }))
      .toBe('Grade 5 Science SBA marks · 5A · 2026')
    expect(titleForGeneration({ tool: 'something_new' })).toBe('Document')
  })

  it('spells out grade, form and subject codes in every fallback', () => {
    expect(titleForGeneration({ tool: 'exam_paper', inputs: { grade: 'G4', subject: 'social_studies' } }))
      .toBe('Grade 4 Social Studies exam questions')
    expect(titleForGeneration({ tool: 'weekly_forecast', output: { header: { grade: 'F1', subject: 'Biology', term: 1, weekNumber: 3 } } }))
      .toBe('Form 1 Biology — Term 1 Week 3 Forecast')
    expect(titleForGeneration({ tool: 'scheme_of_work', inputs: { grade: 'G5', subject: 'mathematics' } }))
      .toBe('Grade 5 Mathematics — Scheme of Work')
    expect(titleForGeneration({ tool: 'mark_schedule', output: { header: { grade: 'G5', term: 1, year: 2026 }, pupils: [1, 2] } }))
      .toBe('Grade 5 — Term 1 Mark Schedule 2026 (2 pupils)')
    expect(titleForGeneration({ tool: 'rubric' })).toBe('Rubric')
  })
})

describe('duplicateGeneration', () => {
  beforeEach(() => addDocMock.mockClear())

  // The exact top-level keys the firestore.rules client-tool create rule
  // permits (keys().hasOnly([...])). Keep in sync with firestore.rules.
  const CLIENT_CREATE_KEYS = new Set([
    'ownerUid', 'tool', 'status', 'visibility',
    'createdAt', 'inputs', 'output', 'library',
  ])

  const item = {
    id: 'gen-1',
    ownerUid: 'u1',
    tool: 'mark_schedule',
    status: 'complete',
    visibility: 'private',
    inputs: { grade: 'G5', term: '1', subject: null, topic: 'Term 1 mark schedule' },
    output: { header: { grade: 'G5', term: 1 }, pupils: [{ name: 'A' }] },
    library: { libraryType: 'mark_schedules' },
    // Read-only fields that must NOT leak into the copy:
    exportedFormats: ['docx'],
    teacherEdited: true,
    createdAt: { seconds: 1 },
  }

  it('writes a rules-compliant copy owned by the caller and returns the new id', async () => {
    const id = await duplicateGeneration(item, 'u1')
    expect(id).toBe('gen-123')
    const written = addDocMock.mock.calls[0][1]
    expect(written.ownerUid).toBe('u1')
    expect(written.tool).toBe('mark_schedule')
    expect(written.status).toBe('complete')
    expect(written.visibility).toBe('private')
    expect(written.createdAt).toBe('SERVER_TS') // fresh timestamp, not the original's
    expect(written.inputs).toEqual(item.inputs)
    expect(written.output).toEqual(item.output)
    expect(written.library).toEqual(item.library)
    // CRITICAL: no leaked read-only keys — the create rule's keys().hasOnly
    // would reject the whole write.
    for (const key of Object.keys(written)) {
      expect(CLIENT_CREATE_KEYS.has(key)).toBe(true)
    }
  })

  it('omits library when the source has none', async () => {
    await duplicateGeneration({ ...item, library: undefined }, 'u1')
    expect('library' in addDocMock.mock.calls[0][1]).toBe(false)
  })

  it('rejects AI-generated tools (client cannot create those docs)', async () => {
    await expect(duplicateGeneration({ ...item, tool: 'worksheet' }, 'u1'))
      .rejects.toThrow(/cannot be duplicated/i)
    expect(addDocMock).not.toHaveBeenCalled()
  })

  it('rejects when signed out or when the doc has no output', async () => {
    await expect(duplicateGeneration(item, null)).rejects.toThrow(/sign in/i)
    await expect(duplicateGeneration({ ...item, output: null }, 'u1'))
      .rejects.toThrow(/no content/i)
    expect(addDocMock).not.toHaveBeenCalled()
  })

  it('covers every client-creatable tool from firestore.rules', () => {
    expect(CLIENT_CREATED_TOOLS.sort()).toEqual([
      'class_timetable', 'mark_schedule', 'record_of_work',
      'sba_mark_sheet', 'sba_plan', 'weekly_forecast',
    ])
  })
})

// getGeneration must tell a genuinely missing/foreign doc (→ null → "Not found")
// from a transient load failure (→ re-throw → retryable panel). The subtlety is
// the owner-only read rule: for a normal teacher a deleted OR foreign doc is
// DENIED (permission-denied) rather than returned empty, so snap.exists() is
// never reached for those — the classification hinges on the error code.
describe('getGeneration — missing/foreign vs load failure', () => {
  beforeEach(() => getDoc.mockReset())

  it('returns null for a falsy id without touching Firestore', async () => {
    expect(await getGeneration('')).toBeNull()
    expect(getDoc).not.toHaveBeenCalled()
  })

  it('maps permission-denied (deleted/foreign under owner-only rules) to null', async () => {
    getDoc.mockRejectedValueOnce(Object.assign(new Error('Missing or insufficient permissions.'), { code: 'permission-denied' }))
    expect(await getGeneration('gone')).toBeNull()
  })

  it('returns null when an admin reads a truly deleted doc (snap does not exist)', async () => {
    getDoc.mockResolvedValueOnce({ exists: () => false })
    expect(await getGeneration('deleted')).toBeNull()
  })

  it('re-throws a transient failure so the caller can offer a retry', async () => {
    getDoc.mockRejectedValueOnce(Object.assign(new Error('backend unavailable'), { code: 'unavailable' }))
    await expect(getGeneration('g1')).rejects.toThrow(/unavailable/i)
  })

  it('returns the normalised doc when the read succeeds', async () => {
    getDoc.mockResolvedValueOnce({
      exists: () => true,
      id: 'g1',
      data: () => ({ ownerUid: 'u1', tool: 'worksheet', inputs: { grade: 'G4' }, output: {} }),
    })
    const row = await getGeneration('g1')
    expect(row.id).toBe('g1')
    expect(row.tool).toBe('worksheet')
  })
})

describe('summarizeGenerations', () => {
  it('counts rows per snake_cased tool id and skips rows without a tool', () => {
    const rows = [
      { tool: 'lesson_plan' },
      { tool: 'lesson_plan' },
      { tool: 'scheme_of_work' },
      { tool: 'full_lesson' },
      { tool: null },
      {},
    ]
    const summary = summarizeGenerations(rows)
    expect(summary.total).toBe(6)
    expect(summary.byTool.lesson_plan).toBe(2)
    expect(summary.byTool.scheme_of_work).toBe(1)
    expect(summary.byTool.full_lesson).toBe(1)
    // byTool must be keyed by the raw Firestore tool ids — never dash-cased.
    for (const key of Object.keys(summary.byTool)) {
      expect(key).not.toContain('-')
    }
  })

  it('resolves counts via the exact lookup StudioCard performs for every dashboard libraryKey', () => {
    // The dash-cased libraryKeys used by TeacherDashboard STUDIO_GROUPS tiles.
    // StudioCard reads byTool[libraryKey.replace(/-/g, '_')]; if byTool were
    // ever re-keyed (the "0 saved" bug), this fails for every multi-word key.
    const LIBRARY_KEYS = [
      'scheme-of-work', 'weekly-forecast', 'lesson-plan', 'record-of-work',
      'class-timetable', 'notes', 'worksheet', 'flashcards', 'exam-paper',
      'rubric', 'sba-task', 'mark-schedule', 'homework',
    ]
    const rows = LIBRARY_KEYS.map((key) => ({ tool: key.replace(/-/g, '_') }))
    const { byTool } = summarizeGenerations(rows)
    for (const key of LIBRARY_KEYS) {
      expect(byTool[key.replace(/-/g, '_')]).toBe(1)
    }
  })

  it('handles empty and missing input', () => {
    expect(summarizeGenerations([])).toEqual({ total: 0, byTool: {} })
    expect(summarizeGenerations()).toEqual({ total: 0, byTool: {} })
  })
})

// Regression: getItemPermissions checked item.ownerUid === userProfile.uid but
// AuthContext stores profiles as { id: uid, ...data } (no uid field on the doc).
// The fix: userProfile.uid ?? userProfile.id — covers both old and new shapes.
describe('getItemPermissions — uid ?? id ownership check', () => {
  it('grants download to a Pro teacher whose profile has only id (AuthContext shape)', () => {
    // AuthContext profile: { id: <uid>, ...Firestore data }  ← no uid field
    const userProfile = { id: 'u1', teacherPlan: 'pro' }
    const item = { ownerUid: 'u1' }
    const { canDownload } = getItemPermissions({ userProfile, item })
    expect(canDownload).toBe(true)
  })

  it('grants download to a Pro teacher whose profile has uid field (legacy shape)', () => {
    const userProfile = { uid: 'u1', teacherPlan: 'pro' }
    const item = { ownerUid: 'u1' }
    const { canDownload } = getItemPermissions({ userProfile, item })
    expect(canDownload).toBe(true)
  })

  it('denies download on a Pro teacher\'s non-owned item', () => {
    const userProfile = { id: 'u1', teacherPlan: 'pro' }
    const item = { ownerUid: 'u2' }
    const { canDownload } = getItemPermissions({ userProfile, item })
    expect(canDownload).toBe(false)
  })

  it('grants full access to admin regardless of ownership or profile shape', () => {
    const userProfile = { id: 'u1' }
    const item = { ownerUid: 'u2' }
    const { canDownload, canExport } = getItemPermissions({ userProfile, isAdmin: true, item })
    expect(canDownload).toBe(true)
    expect(canExport).toBe(true)
  })
})

// Library downloads follow the live teacher plan (2026-12-21): trial, Pro and
// Max download, Free and ended plans view only. The old subscription flags
// (premium, subscriptionPlan) are never cleared when a plan ends, so they must
// not grant downloads on their own.
describe('getItemPermissions — live teacher plan', () => {
  const NOW = new Date('2026-12-21T12:00:00Z')
  const past = new Date('2026-12-01T00:00:00Z')
  const future = new Date('2027-01-21T00:00:00Z')
  const own = { ownerUid: 'u1' }
  const other = { ownerUid: 'u2' }
  const perms = (userProfile, item = own) => getItemPermissions({ userProfile, item, now: NOW })

  it('lets a trial teacher download their own work until the trial ends', () => {
    expect(perms({ id: 'u1', teacherPlan: 'trial', teacherTrialEndsAt: future }).canDownload).toBe(true)
    expect(perms({ id: 'u1', teacherPlan: 'trial', teacherTrialEndsAt: past }).canDownload).toBe(false)
  })

  it('lets the Free starter download its own lesson plans, schemes and tests only', () => {
    const starter = { id: 'u1', teacherPlan: 'trial', teacherTrialKind: 'papers', teacherTrialEndsAt: null }
    expect(perms(starter, { ownerUid: 'u1', tool: 'lesson_plan' }).canDownload).toBe(true)
    expect(perms(starter, { ownerUid: 'u2', tool: 'lesson_plan' }).canDownload).toBe(false)
    expect(perms(starter, { ownerUid: 'u1', tool: 'sba_task' })).toMatchObject({ canView: true, canDownload: false, starter: true })
    expect(perms({ ...starter, teacherTrialEndsAt: past }, { ownerUid: 'u1', tool: 'lesson_plan' }).canDownload).toBe(false)
  })

  it('stops downloads when a Pro or Max plan has ended', () => {
    expect(perms({ id: 'u1', teacherPlan: 'pro', teacherPlanExpiresAt: future }).canDownload).toBe(true)
    expect(perms({ id: 'u1', teacherPlan: 'pro', teacherPlanExpiresAt: past }).canDownload).toBe(false)
    expect(perms({ id: 'u1', teacherPlan: 'max', teacherPlanExpiresAt: past }, other).canDownload).toBe(false)
  })

  it('lets an active Max teacher download library items they did not make', () => {
    expect(perms({ id: 'u1', teacherPlan: 'max', teacherPlanExpiresAt: future }, other).canDownload).toBe(true)
  })

  it('does not grant downloads from old subscription flags alone', () => {
    const lapsed = { id: 'u1', premium: true, subscriptionStatus: 'active', subscriptionPlan: 'max_monthly' }
    expect(perms(lapsed).canDownload).toBe(false)
    expect(perms(lapsed).level).toBe('free')
  })

  it('keeps a Free teacher view-only', () => {
    expect(perms({ id: 'u1' })).toMatchObject({ canView: true, canDownload: false, canPrint: false, canExport: false })
  })
})

describe('homework library metadata', () => {
  it('has TOOL_META and a filter option (homework used to fall through to generic)', () => {
    expect(TOOL_META.homework?.label).toBe('Homework')
    expect(TOOL_META.homework?.route).toBe('/teacher/generate/homework')
    expect(TOOL_FILTER_OPTIONS.some((o) => o.value === 'homework')).toBe(true)
  })

  it('titles a homework generation from header.title, then topic, never "Generation"', () => {
    expect(titleForGeneration({ tool: 'homework', output: { header: { title: 'Fractions homework' } } }))
      .toBe('Fractions homework')
    expect(titleForGeneration({ tool: 'homework', inputs: { topic: 'Fractions', grade: 'G5' } }))
      .toBe('Homework — Fractions · Grade 5')
    expect(titleForGeneration({ tool: 'homework' })).toBe('Homework')
  })
})

describe('class timetable title', () => {
  const title = (grade, curriculumId, className = '') => titleForGeneration({
    tool: 'class_timetable', output: { header: { grade, className, term: '1', year: '2027' }, curriculumId },
  })

  it('calls a new-curriculum G8 class Form 1, and a 2013 one Grade 8', () => {
    expect(title('G8', 'cbc-2023')).toBe('Form 1 Timetable — Term 1 2027')
    expect(title('G8', 'obc-2013')).toBe('Grade 8 Timetable — Term 1 2027')
    expect(title('G4', undefined)).toBe('Grade 4 Timetable — Term 1 2027')
    expect(title('G8', 'cbc-2023', 'Form 1 A')).toBe('Form 1 A Timetable — Term 1 2027')
  })
})

describe('listMyGenerations — request de-duplication', () => {
  beforeEach(() => {
    __resetRequestDeduplicationForTests()
    getDocs.mockReset()
  })

  it('two concurrent callers for the same teacher share one Firestore read', async () => {
    getDocs.mockResolvedValue(fakeSnap([{ id: 'g1', tool: 'lesson_plan', inputs: {} }]))

    const [a, b] = await Promise.all([
      listMyGenerations({ uid: 'teacher-1' }),
      listMyGenerations({ uid: 'teacher-1' }),
    ])

    expect(getDocs).toHaveBeenCalledTimes(1)
    expect(a).toEqual(b)
  })

  it('different teachers never share a request', async () => {
    getDocs
      .mockResolvedValueOnce(fakeSnap([{ id: 'g1', tool: 'lesson_plan', inputs: {}, ownerUid: 'teacher-1' }]))
      .mockResolvedValueOnce(fakeSnap([{ id: 'g2', tool: 'lesson_plan', inputs: {}, ownerUid: 'teacher-2' }]))

    const [a, b] = await Promise.all([
      listMyGenerations({ uid: 'teacher-1' }),
      listMyGenerations({ uid: 'teacher-2' }),
    ])

    expect(getDocs).toHaveBeenCalledTimes(2)
    expect(a[0].id).toBe('g1')
    expect(b[0].id).toBe('g2')
  })

  it('a different filter combination for the same teacher is a separate request', async () => {
    getDocs.mockResolvedValue(fakeSnap([
      { id: 'g1', tool: 'lesson_plan', inputs: { grade: 'G4' } },
      { id: 'g2', tool: 'worksheet', inputs: { grade: 'G4' } },
    ]))

    await Promise.all([
      listMyGenerations({ uid: 'teacher-1' }),
      listMyGenerations({ uid: 'teacher-1', tool: 'worksheet' }),
    ])

    expect(getDocs).toHaveBeenCalledTimes(2)
  })

  it('a failed read is not cached — the next call retries against Firestore', async () => {
    getDocs.mockRejectedValueOnce(Object.assign(new Error('boom'), { code: 'unavailable' }))
    await expect(listMyGenerations({ uid: 'teacher-1' })).rejects.toThrow()

    getDocs.mockResolvedValueOnce(fakeSnap([{ id: 'g1', tool: 'lesson_plan', inputs: {} }]))
    const rows = await listMyGenerations({ uid: 'teacher-1' })
    expect(rows).toHaveLength(1)
  })
})

describe('documents older than the newest page', () => {
  beforeEach(() => {
    __resetRequestDeduplicationForTests()
    getDocs.mockReset()
    where.mockClear()
    limit.mockClear()
    startAt.mockClear()
  })

  it('a tool is part of the query, so its old documents are not cut off by newer work', async () => {
    getDocs.mockResolvedValue(fakeSnap([{ id: 's1', tool: 'scheme_of_work', inputs: {} }]))
    await listMyGenerations({ uid: 'teacher-1', tool: 'scheme_of_work' })
    expect(where).toHaveBeenCalledWith('tool', '==', 'scheme_of_work')

    await listMyGenerations({ uid: 'teacher-1', tool: 'lesson_plan' })
    // Older studio plans carry the hyphenated spelling.
    expect(where).toHaveBeenCalledWith('tool', 'in', ['lesson_plan', 'lesson-plan'])
  })

  it('loads the page behind the list, without repeating what is held', async () => {
    getDocs.mockResolvedValue(fakeSnap([{ id: 'last' }, { id: 'older' }]))
    const { rows, hasMore } = await listOlderGenerations('teacher-1', [{ id: 'new', createdAt: 9 }, { id: 'last', createdAt: 5 }])
    expect(startAt).toHaveBeenCalledWith(5)
    expect(rows.map((r) => r.id)).toEqual(['older'])
    expect(hasMore).toBe(false)
  })

  it('an offline read is a failure, not the end of the library', async () => {
    getDocs.mockResolvedValue({ docs: [], metadata: { fromCache: true } })
    await expect(listOlderGenerations('teacher-1', [{ id: 'last', createdAt: 5 }])).rejects.toThrow(/older documents/)
  })
})

// A plan made in the Lesson Plan Studio leaves two rows: the plan, and the
// server's own record of the AI call. The record was listed too, as a second
// copy called "Document" that opened an empty page.
describe('the server’s records of AI calls are not documents', () => {
  const plan = (n) => ({ id: `plan-${n}`, tool: 'lesson_plan', inputs: {} })
  const record = (n) => ({ id: `rec-${n}`, tool: 'lesson_plan_studio', inputs: {} })
  const pairs = (from, count) => Array.from({ length: count }, (_, i) => [plan(from + i), record(from + i)]).flat()

  beforeEach(() => {
    __resetRequestDeduplicationForTests()
    getDocs.mockReset()
    getDocsFromCache.mockReset()
    startAfter.mockClear()
  })

  it('lists each plan once, live and from the device', async () => {
    getDocs.mockResolvedValue(fakeSnap([plan(1), record(1), { id: 'r', tool: 'suggest_answer', inputs: {} }]))
    getDocsFromCache.mockResolvedValue(fakeSnap([plan(1), record(1)]))
    expect((await listMyGenerations({ uid: 'teacher-1' })).map((r) => r.id)).toEqual(['plan-1'])
    expect((await listMyGenerationsFromDevice('teacher-1')).map((r) => r.id)).toEqual(['plan-1'])
  })

  it('reads on when records shorten a page, so older plans are still offered', async () => {
    getDocs
      .mockResolvedValueOnce(fakeSnap(pairs(0, 30)))
      .mockResolvedValueOnce(fakeSnap(pairs(30, 30)))
    const rows = await listMyGenerations({ uid: 'teacher-1' })
    // My Library takes a list shorter than a page to mean nothing older is left.
    expect(rows).toHaveLength(GENERATIONS_PAGE_SIZE)
    expect(new Set(rows.map((r) => r.id)).size).toBe(GENERATIONS_PAGE_SIZE)
    expect(startAfter.mock.calls[0][0].id).toBe('rec-29')
  })

  it('an older page of nothing but records is passed over, not read as the end', async () => {
    getDocs
      .mockResolvedValueOnce(fakeSnap(Array.from({ length: 120 }, (_, i) => record(i))))
      .mockResolvedValueOnce(fakeSnap([plan(500)]))
    const { rows, hasMore } = await listOlderGenerations('teacher-1', [{ id: 'last', createdAt: 5 }])
    expect(rows.map((r) => r.id)).toEqual(['plan-500'])
    expect(hasMore).toBe(false)
  })
})

describe('formatDate', () => {
  it('counts calendar days, so yesterday evening is never "0d ago"', () => {
    vi.useFakeTimers()
    try {
      vi.setSystemTime(new Date(2026, 9, 14, 7, 0))
      expect(formatDate(new Date(2026, 9, 13, 20, 0))).toBe('1d ago')
      expect(formatDate(new Date(2026, 9, 12, 20, 0))).toBe('2d ago')
      expect(formatDate(new Date(2026, 9, 14, 6, 5))).toBe('06:05')
    } finally {
      vi.useRealTimers()
    }
  })
})
