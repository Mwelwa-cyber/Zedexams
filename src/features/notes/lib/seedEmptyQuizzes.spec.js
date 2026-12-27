/**
 * seedImport — a quiz never goes live without its questions, and one that did
 * is put right.
 *
 * The bug pinned here: the importer published the quiz first and saved its
 * questions in a second write. An import cut short between the two (the tab
 * closed, the connection dropped) left a live quiz with no questions. No later
 * run looked inside a quiz, so it stayed empty, and because the note is made
 * only after the quiz, the next run made a second quiz beside it.
 */
import { describe, it, expect, vi } from 'vitest'
import { importGrade7Seed } from './seedImport'
import { withWebNotePictures } from './noteImageCore'
import { webReadingFor } from '../reader/noteReadings'
import { SITE_ORIGIN } from '../../../utils/runtime'
import seed from '../seed/grade7Seed.json'

const FORM = 'g7ea_n_4_1'
const GOVERNANCE = 'g7sci_ss_1_1' // its question bank was rewritten (quizRev)
const LONG_AGO = { toMillis: () => 1 }

const bundled = (key) => seed.notes.find((n) => n.seedKey === key)
const titleOf = (key) => `${bundled(key).title} — Practice Quiz`
const importQuiz = (id, key, more = {}) => ({ id, title: titleOf(key), grade: '7', mode: 'seed_import', isPublished: true, questionCount: 13, createdAt: LONG_AGO, ...more })

/** The live note an earlier, complete import left behind. */
function liveNote(key, more = {}) {
  const blocks = withWebNotePictures(structuredClone(bundled(key).blocks), SITE_ORIGIN)
  for (const b of blocks) if (b.type === 'quiz') { b.quizId = 'linked'; delete b.quizKey }
  const reading = webReadingFor(key, SITE_ORIGIN)
  return { id: `note-${key}`, seedKey: key, isPublished: true, blocks, ...(reading ? { reading } : {}), ...more }
}

/**
 * Fake live data: `notes` by seedKey, `quizzes` as stored documents, `empty`
 * the ids with no questions. Every other bundle note counts as deleted, so a
 * test sees only the notes it names.
 */
function live({ notes = {}, quizzes = [], empty = [], wanted = Object.keys(notes) }) {
  const none = new Set(empty)
  return {
    createQuiz: vi.fn(async () => 'made'),
    fillEmptyQuiz: vi.fn(async (id) => { none.delete(id) }),
    updateQuiz: vi.fn(async () => {}),
    createNote: vi.fn(async () => 'note-new'),
    updateNote: vi.fn(async () => {}),
    publishNote: vi.fn(async () => {}),
    findBySeedKey: async (key) => notes[key] || null,
    wasDeleted: async (key) => !wanted.includes(key),
    getQuizById: async (id) => quizzes.find((q) => q.id === id) || null,
    quizHasQuestions: vi.fn(async (id) => !none.has(id)),
    listImportQuizzes: async () => quizzes.filter((q) => q.mode === 'seed_import'),
    currentUid: 'admin-1',
    onProgress: vi.fn(),
  }
}
const eventOf = (d, key) => d.onProgress.mock.calls.map(([e]) => e).find((e) => e.seedKey === key)
const quizBlockIn = (blocks) => blocks.find((b) => b.type === 'quiz')

describe('a new quiz', () => {
  it('is handed over with every one of its questions, in one call', async () => {
    const d = live({ wanted: [FORM] })
    await importGrade7Seed(d)
    expect(d.createQuiz).toHaveBeenCalledTimes(1)
    const [quiz, questions] = d.createQuiz.mock.calls[0]
    expect(quiz).toMatchObject({ title: titleOf(FORM), isPublished: true, questionCount: 13 })
    expect(questions).toHaveLength(13)
  })
})

describe('a live quiz with no questions that its note links', () => {
  it('gets its questions in place: same quiz, no second one, note untouched', async () => {
    const d = live({ notes: { [FORM]: liveNote(FORM) }, quizzes: [importQuiz('linked', FORM)], empty: ['linked'] })
    const summary = await importGrade7Seed(d)
    expect(d.fillEmptyQuiz).toHaveBeenCalledTimes(1)
    const [id, questions] = d.fillEmptyQuiz.mock.calls[0]
    expect(id).toBe('linked')
    expect(questions).toHaveLength(13)
    expect(d.createQuiz).not.toHaveBeenCalled()
    expect(d.updateQuiz).not.toHaveBeenCalled()
    expect(d.updateNote).not.toHaveBeenCalled()
    expect(summary).toMatchObject({ filled: 1, updated: 1, quizzes: 0, repaired: 0, failed: 0 })
    expect(eventOf(d, FORM)).toMatchObject({ status: 'updated', quizFilled: true })
  })

  it('gets the rewritten questions, and the note says so', async () => {
    const note = liveNote(GOVERNANCE)
    delete quizBlockIn(note.blocks).quizRev
    const d = live({ notes: { [GOVERNANCE]: note }, quizzes: [importQuiz('linked', GOVERNANCE)], empty: ['linked'] })
    const summary = await importGrade7Seed(d)
    expect(d.fillEmptyQuiz).toHaveBeenCalledWith('linked', expect.any(Array))
    expect(d.createQuiz).not.toHaveBeenCalled()
    expect(d.updateQuiz).not.toHaveBeenCalled() // not unpublished as if replaced
    expect(quizBlockIn(d.updateNote.mock.calls[0][1].blocks)).toMatchObject({ quizId: 'linked', quizRev: 2 })
    expect(summary).toMatchObject({ filled: 1, replaced: 0 })
  })

  it('is repaired on a note an admin edited, whose own words stay', async () => {
    const note = liveNote(FORM, { seedEditedAt: 1 })
    note.blocks = [{ type: 'paragraph', text: 'My own words' }, quizBlockIn(note.blocks)]
    const d = live({ notes: { [FORM]: note }, quizzes: [importQuiz('linked', FORM)], empty: ['linked'] })
    await importGrade7Seed(d)
    expect(d.fillEmptyQuiz).toHaveBeenCalledWith('linked', expect.any(Array))
    expect(d.updateNote).not.toHaveBeenCalled()
  })

  it.each([
    ['an admin made it', { mode: '' }, {}],
    ['an edited note links the quiz of another note', { title: titleOf(GOVERNANCE) }, { seedEditedAt: 1 }],
    ['an admin unpublished it', { isPublished: false, unpublishedAt: 1 }, {}],
    ['it was turned off before the stamp existed', { isPublished: false }, {}],
  ])('is left alone when %s', async (_, quiz, note) => {
    const d = live({ notes: { [FORM]: liveNote(FORM, note) }, quizzes: [importQuiz('linked', FORM, quiz)], empty: ['linked'] })
    await importGrade7Seed(d)
    for (const write of [d.fillEmptyQuiz, d.createQuiz, d.updateQuiz, d.updateNote]) expect(write).not.toHaveBeenCalled()
  })

  it('is not touched when its questions could not be read', async () => {
    const d = live({ notes: { [FORM]: liveNote(FORM) }, quizzes: [importQuiz('linked', FORM)] })
    d.quizHasQuestions = vi.fn(async () => { throw new Error('offline') })
    await importGrade7Seed(d)
    for (const write of [d.fillEmptyQuiz, d.createQuiz, d.updateQuiz, d.updateNote]) expect(write).not.toHaveBeenCalled()
    expect(eventOf(d, FORM)).toMatchObject({ status: 'failed' })
  })
})

describe('an empty copy no note links', () => {
  it('becomes the quiz of a note that was never made', async () => {
    const d = live({ wanted: [FORM], quizzes: [importQuiz('stray', FORM)], empty: ['stray'] })
    const summary = await importGrade7Seed(d)
    expect(d.fillEmptyQuiz).toHaveBeenCalledWith('stray', expect.any(Array))
    expect(d.createQuiz).not.toHaveBeenCalled()
    expect(quizBlockIn(d.createNote.mock.calls[0][0].blocks)).toMatchObject({ quizId: 'stray', questionCount: 13 })
    expect(summary).toMatchObject({ created: 1, filled: 1, emptyOff: 0 })
  })

  it('is unpublished, never deleted, when the note already has a good quiz', async () => {
    const d = live({ notes: { [FORM]: liveNote(FORM) }, quizzes: [importQuiz('linked', FORM), importQuiz('stray', FORM)], empty: ['stray'] })
    d.deleteQuiz = vi.fn()
    const summary = await importGrade7Seed(d)
    expect(d.updateQuiz).toHaveBeenCalledTimes(1)
    expect(d.updateQuiz).toHaveBeenCalledWith('stray', expect.objectContaining({ isPublished: false, replacedByQuizId: 'linked' }))
    expect(d.deleteQuiz).not.toHaveBeenCalled()
    expect(d.fillEmptyQuiz).not.toHaveBeenCalled()
    expect(summary).toMatchObject({ emptyOff: 1, filled: 0 })
  })

  it.each([
    ['it has questions', {}, []],
    ['another tab may still be making it', { createdAt: { toMillis: () => Date.now() } }, ['stray']],
    ['its age is not known', { createdAt: null }, ['stray']],
    ['it is already off', { isPublished: false }, ['stray']],
    ['it belongs to another note', { title: titleOf(GOVERNANCE) }, ['stray']],
  ])('stays as it is when %s', async (_, more, empty) => {
    const d = live({ notes: { [FORM]: liveNote(FORM) }, quizzes: [importQuiz('linked', FORM), importQuiz('stray', FORM, more)], empty })
    await importGrade7Seed(d)
    expect(d.updateQuiz).not.toHaveBeenCalled()
    expect(d.fillEmptyQuiz).not.toHaveBeenCalled()
  })

  it('stays on while the note has no working quiz of its own', async () => {
    const d = live({
      notes: { [FORM]: liveNote(FORM) }, empty: ['stray'],
      quizzes: [importQuiz('linked', FORM, { isPublished: false, unpublishedAt: 1 }), importQuiz('stray', FORM)],
    })
    await importGrade7Seed(d)
    expect(d.updateQuiz).not.toHaveBeenCalled()
  })

  it('does not stop the import when the copies cannot be listed', async () => {
    const d = live({ wanted: [FORM] })
    d.listImportQuizzes = async () => { throw new Error('offline') }
    const summary = await importGrade7Seed(d)
    expect(summary).toMatchObject({ created: 1, failed: 0 })
  })
})
