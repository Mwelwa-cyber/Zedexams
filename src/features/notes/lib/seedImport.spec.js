/**
 * seedImport — the Grade-7 seeder's convergence rules.
 *
 * The bug pinned here: `createNote` always writes `isPublished: false`, and
 * only the CREATE path published the note. A note that existed but had never
 * been published — an import that died between the create and the publish —
 * was invisible to every learner, while each
 * re-run reported "updated" or "skipped" and looked like it had worked.
 * Nothing on the learner side reads an unpublished note, so the note was
 * missing from the app rather than merely stale: absent from the notes list,
 * absent from the subject page (`where('isPublished','==',true)`), and absent
 * from the term plan's topic rows that name it.
 *
 * These are behaviour tests against fake deps — the importer's whole job is
 * deciding WHICH writes to make, so what matters is the calls it makes, not
 * the values it returns.
 */
import { describe, it, expect, vi } from 'vitest'
import { importGrade7Seed } from './seedImport'
import { withWebNotePictures } from './noteImageCore'
import { SITE_ORIGIN } from '../../../utils/runtime'
import { webReadingFor } from '../reader/noteReadings'

const DIGESTION = 'g7sci_n_1_1'
const DISEASES = 'g7sci_n_2_1'
const NO_READING = 'g7sci_ss_1_1' // a published note with no recording yet
// Still the first, flat version — retired from the learner app.
const OLD_FLAT = 'g7sci_n_5_1'

/** Fake deps. `existing` maps seedKey → the note doc findBySeedKey returns. */
function deps(existing = {}) {
  const d = {
    createQuiz: vi.fn(async () => 'quiz-new'),
    createNote: vi.fn(async () => 'note-new'),
    updateNote: vi.fn(async () => {}),
    publishNote: vi.fn(async () => {}),
    // Every seeded quiz link is healthy unless a test says otherwise, so
    // quiz churn cannot be mistaken for the note behaviour under test.
    getQuizById: vi.fn(async () => ({ isPublished: true })),
    findBySeedKey: vi.fn(async (key) => existing[key] || null),
    currentUid: 'admin-1',
    onProgress: vi.fn(),
  }
  return d
}

/** The seeded note as it stands in the bundle, so content compares equal. */
async function seededNote(seedKey, overrides = {}) {
  const { default: seed } = await import('../seed/grade7Seed.json')
  const note = seed.notes.find((n) => n.seedKey === seedKey)
  const blocks = withWebNotePictures(JSON.parse(JSON.stringify(note.blocks)), SITE_ORIGIN)
  // Mirror what a successful earlier import left behind: the quiz block
  // carries a real quizId and no quizKey.
  for (const b of blocks) {
    if (b.type === 'quiz') { b.quizId = 'quiz-existing'; delete b.quizKey }
  }
  const reading = webReadingFor(seedKey, SITE_ORIGIN)
  return { id: 'note-1', seedKey, blocks, isPublished: true, ...(reading ? { reading } : {}), ...overrides }
}

const eventFor = (d, seedKey) =>
  d.onProgress.mock.calls.map((c) => c[0]).find((e) => e.seedKey === seedKey)

describe('importGrade7Seed — learner visibility', () => {
  it('publishes an existing note that was never published, even when its content is already right', async () => {
    const note = await seededNote(DIGESTION, { isPublished: false })
    const d = deps({ [DIGESTION]: note })

    const summary = await importGrade7Seed(d)

    expect(d.publishNote).toHaveBeenCalledWith('note-1')
    expect(summary.published).toBeGreaterThanOrEqual(1)
    // Content was already correct, so it must NOT be rewritten…
    expect(d.updateNote).not.toHaveBeenCalledWith('note-1', expect.anything())
    // …and the admin must be told what actually happened.
    expect(eventFor(d, DIGESTION)).toMatchObject({ status: 'published', republished: true })
  })

  it('publishes AND updates a note that is both stale and unpublished', async () => {
    const note = await seededNote(DIGESTION, { isPublished: false, blocks: [{ type: 'paragraph', text: 'an older version' }] })
    const d = deps({ [DIGESTION]: note })

    const summary = await importGrade7Seed(d)

    expect(d.updateNote).toHaveBeenCalledWith('note-1', { blocks: expect.any(Array) })
    expect(d.publishNote).toHaveBeenCalledWith('note-1')
    expect(summary.updated).toBeGreaterThanOrEqual(1)
    expect(eventFor(d, DIGESTION)).toMatchObject({ status: 'updated', republished: true })
  })

  it.each([
    ['unpublished with a button', { unpublishedAt: 1, publishedAt: null }],
    ['unpublished before the stamp existed', { publishedAt: 1 }],
  ])('leaves a note an admin %s alone, stale content and broken quiz included', async (_, marks) => {
    const note = await seededNote(DIGESTION, { isPublished: false, ...marks, blocks: [{ type: 'paragraph', text: 'an older version' }, { type: 'quiz', quizId: 'gone' }] })
    const d = deps({ [DIGESTION]: note })
    d.getQuizById = vi.fn(async (id) => ({ isPublished: id !== 'gone' }))

    await importGrade7Seed(d)

    expect(d.publishNote).not.toHaveBeenCalledWith('note-1')
    expect(d.updateNote).not.toHaveBeenCalledWith('note-1', expect.anything())
    expect(d.getQuizById).not.toHaveBeenCalledWith('gone', expect.anything())
    expect(eventFor(d, DIGESTION)).toMatchObject({ status: 'kept', reason: 'unpublished' })
  })

  it('does not make a deleted note again, nor its quiz', async () => {
    const d = { ...deps(), wasDeleted: vi.fn(async (key) => key === DIGESTION) }
    await importGrade7Seed(d)
    expect(d.createNote).not.toHaveBeenCalledWith(expect.objectContaining({ seedKey: DIGESTION }))
    expect(d.createNote).toHaveBeenCalledWith(expect.objectContaining({ seedKey: DISEASES }))
    expect(d.createQuiz).toHaveBeenCalledTimes(d.createNote.mock.calls.filter(([n]) => n.blocks.some((b) => b.type === 'quiz' && b.quizId)).length)
    expect(eventFor(d, DIGESTION)).toMatchObject({ status: 'kept', reason: 'deleted' })
  })

  it('makes nothing when it cannot tell whether a missing note was deleted', async () => {
    const d = { ...deps(), wasDeleted: vi.fn(async () => { throw new Error('offline') }) }
    await importGrade7Seed(d)
    expect(d.createNote).not.toHaveBeenCalled()
    expect(d.createQuiz).not.toHaveBeenCalled()
  })

  it('keeps updating a note that was unpublished once and is live again', async () => {
    const note = await seededNote(DIGESTION, { unpublishedAt: 1, blocks: [{ type: 'paragraph', text: 'an older version' }] })
    const d = deps({ [DIGESTION]: note })
    await importGrade7Seed(d)
    expect(d.updateNote).toHaveBeenCalledWith('note-1', { blocks: expect.any(Array) })
  })

  it('leaves an already-published, already-current note completely alone', async () => {
    const note = await seededNote(DIGESTION)
    const d = deps({ [DIGESTION]: note })

    await importGrade7Seed(d)

    expect(d.publishNote).not.toHaveBeenCalledWith('note-1')
    expect(d.updateNote).not.toHaveBeenCalledWith('note-1', expect.anything())
    expect(eventFor(d, DIGESTION)).toMatchObject({ status: 'skipped' })
  })

  it('treats a missing isPublished field as unpublished', async () => {
    // Fail-closed: a doc predating the field is not evidence of visibility.
    const note = await seededNote(DIGESTION)
    delete note.isPublished
    const d = deps({ [DIGESTION]: note })

    await importGrade7Seed(d)

    expect(d.publishNote).toHaveBeenCalledWith('note-1')
  })

  it('still creates and publishes a note that does not exist yet', async () => {
    const d = deps({})
    const summary = await importGrade7Seed(d)

    // Every reader-format note is created; the old flat ones are not.
    expect(summary.created).toBe(summary.total - summary.old)
    expect(summary.created).toBeGreaterThanOrEqual(3)
    expect(d.publishNote).toHaveBeenCalledWith('note-new')
    expect(eventFor(d, DIGESTION)).toMatchObject({ status: 'created' })
    expect(eventFor(d, DISEASES)).toMatchObject({ status: 'created' })
  })
})

/**
 * The bug pinned here: the old flat notes were taken offline on purpose
 * (`cleanup:odd-notes`), and the importer — which publishes any note it
 * finds unpublished — put every one of them back online in one click.
 */
describe('importGrade7Seed — old flat notes stay as they are', () => {
  it('never looks up, updates or publishes an old flat note, even an unpublished stale one', async () => {
    const offline = { id: 'old-1', seedKey: OLD_FLAT, isPublished: false, blocks: [{ type: 'paragraph', text: 'an older version' }] }
    const d = deps({ [OLD_FLAT]: offline })

    const summary = await importGrade7Seed(d)

    expect(d.findBySeedKey).not.toHaveBeenCalledWith(OLD_FLAT)
    expect(d.updateNote).not.toHaveBeenCalledWith('old-1', expect.anything())
    expect(d.publishNote).not.toHaveBeenCalledWith('old-1')
    expect(eventFor(d, OLD_FLAT)).toBeUndefined()
    expect(summary.old).toBeGreaterThan(0)
  })

  it('creates no note and no quiz for an old flat note that was never imported', async () => {
    const d = deps({})
    await importGrade7Seed(d)

    const createdTitles = d.createNote.mock.calls.map((c) => c[0].seedKey)
    expect(createdTitles).not.toContain(OLD_FLAT)
    expect(createdTitles).toContain(DIGESTION)
  })

  it('counts only the new notes and their quizzes in the confirmation summary', async () => {
    const { seedSummary } = await import('./seedImport')
    const s = seedSummary()
    expect(s.notes).toBeGreaterThanOrEqual(3)
    expect(s.oldNotes).toBeGreaterThan(0)
    // 105 Grade 7 notes + 2 Grade 4 new-curriculum notes.
    expect(s.notes + s.oldNotes).toBe(136)
  })
})

describe('importGrade7Seed — note pictures reach older Android app builds', () => {
  it('stores bundled pictures as full site addresses', async () => {
    const d = deps({})
    await importGrade7Seed(d)
    const created = d.createNote.mock.calls.map((c) => c[0]).find((n) => n.seedKey === DIGESTION)
    const urls = JSON.stringify(created.blocks).match(/"url":"[^"]*"/g) || []
    expect(urls.length).toBeGreaterThan(0)
    for (const u of urls) expect(u).not.toMatch(/"url":"\/notes\//)
    expect(urls.some((u) => u.includes(`${SITE_ORIGIN}/notes/`))).toBe(true)
  })

  it('updates a note an earlier import stored with bundled paths', async () => {
    const { default: seed } = await import('../seed/grade7Seed.json')
    const note = await seededNote(DIGESTION)
    const raw = JSON.parse(JSON.stringify(seed.notes.find((n) => n.seedKey === DIGESTION).blocks))
    for (const b of raw) if (b.type === 'quiz') { b.quizId = 'quiz-existing'; delete b.quizKey }
    const d = deps({ [DIGESTION]: { ...note, blocks: raw } })
    await importGrade7Seed(d)
    expect(d.updateNote).toHaveBeenCalledWith('note-1', { blocks: expect.any(Array) })
  })
})

describe('importGrade7Seed — rewritten question banks', () => {
  // The Governance notes' banks were rewritten, so their quiz blocks carry quizRev.
  const GOVERNANCE = 'g7sci_ss_1_1'

  /** An earlier import's note: a healthy published quiz with the OLD questions. */
  async function oldQuizNote() {
    const note = await seededNote(GOVERNANCE)
    for (const b of note.blocks) if (b.type === 'quiz') delete b.quizRev
    return note
  }

  it('builds a fresh quiz instead of keeping the old one, and unpublishes the old one without deleting it', async () => {
    const d = deps({ [GOVERNANCE]: await oldQuizNote() })
    d.updateQuiz = vi.fn(async () => {})
    d.deleteQuiz = vi.fn(async () => {})

    const summary = await importGrade7Seed(d)

    expect(d.createQuiz).toHaveBeenCalledWith(expect.objectContaining({ title: '1.1 What is Democracy? — Practice Quiz' }), expect.any(Array))
    expect(d.updateQuiz).toHaveBeenCalledWith('quiz-existing', expect.objectContaining({ isPublished: false, quizType: null, replacedByQuizId: 'quiz-new', unpublishedAt: null }))
    expect(d.deleteQuiz).not.toHaveBeenCalled()
    const written = d.updateNote.mock.calls.find((c) => c[0] === 'note-1')[1].blocks.find((b) => b.type === 'quiz')
    expect(written).toMatchObject({ quizId: 'quiz-new', quizRev: 2 })
    expect(summary.replaced).toBeGreaterThanOrEqual(1)
  })

  it('keeps the quiz on a re-run once the note already links the rewritten one', async () => {
    const d = deps({ [GOVERNANCE]: await seededNote(GOVERNANCE) })
    d.updateQuiz = vi.fn(async () => {})

    await importGrade7Seed(d)

    expect(d.createQuiz).not.toHaveBeenCalledWith(expect.objectContaining({ title: '1.1 What is Democracy? — Practice Quiz' }), expect.anything())
    expect(d.updateQuiz).not.toHaveBeenCalled()
    expect(eventFor(d, GOVERNANCE)).toMatchObject({ status: 'skipped' })
  })

  it('leaves notes without quizRev on their existing quiz', async () => {
    const d = deps({ [DIGESTION]: await seededNote(DIGESTION) })
    d.updateQuiz = vi.fn(async () => {})

    await importGrade7Seed(d)

    expect(eventFor(d, DIGESTION)).toMatchObject({ status: 'skipped' })
    expect(d.updateQuiz).not.toHaveBeenCalledWith('quiz-existing', expect.anything())
  })
})

describe('importGrade7Seed — Grade 4 new-curriculum notes', () => {
  it('creates and publishes the Grade 4 notes with their quizzes', async () => {
    const { default: g4 } = await import('../seed/grade4Seed.json')
    const d = deps({})
    await importGrade7Seed(d)
    const created = d.createNote.mock.calls.map((c) => c[0])
    for (const n of g4.notes) {
      const c = created.find((x) => x.seedKey === n.seedKey)
      expect(c, n.seedKey).toBeTruthy()
      expect(c.grade).toBe('4')
      expect(c.subject).toBe('Integrated Science')
      const quiz = c.blocks.find((b) => b.type === 'quiz')
      expect(quiz.quizId).toBe('quiz-new')
    }
    const quizTitles = d.createQuiz.mock.calls.map((c) => c[0])
    expect(quizTitles.some((q) => q.grade === '4' && q.questionCount === 10)).toBe(true)
  })

  it('keeps the Grade 4 quizzes out of the learner quiz library (teachers only)', async () => {
    const d = deps({})
    await importGrade7Seed(d)
    const quizzes = d.createQuiz.mock.calls.map((c) => c[0])
    const g4 = quizzes.filter((q) => q.grade === '4')
    const g7 = quizzes.filter((q) => q.grade === '7')
    expect(g4.length).toBeGreaterThan(0)
    // Published, so a teacher can open it; not 'practice', so no learner list shows it.
    for (const q of g4) {
      expect(q.isPublished).toBe(true)
      expect(q.quizType).toBeNull()
    }
    expect(g7.length).toBeGreaterThan(0)
    for (const q of g7) expect(q.quizType).toBe('practice')
  })
})

describe('importGrade7Seed — recorded readings', () => {
  it('stores a shipped reading on a new note as full site addresses', async () => {
    const d = deps()
    await importGrade7Seed(d)
    const created = d.createNote.mock.calls.map((c) => c[0]).find((n) => n.seedKey === DIGESTION)
    expect(created.reading).toMatchObject({
      audio: `${SITE_ORIGIN}/notes/audio/g7sci_n_1_1-chinasa.mp3`,
      words: `${SITE_ORIGIN}/notes/audio/g7sci_n_1_1-chinasa.words.json`,
      voice: 'Chinasa',
    })
    const plain = d.createNote.mock.calls.map((c) => c[0]).find((n) => n.seedKey === NO_READING)
    expect(plain).not.toHaveProperty('reading')
  })

  it('adds the reading to an existing note without rewriting its blocks', async () => {
    const note = await seededNote(DIGESTION)
    delete note.reading
    const d = deps({ [DIGESTION]: note })
    await importGrade7Seed(d)
    expect(d.updateNote).toHaveBeenCalledWith('note-1', { reading: webReadingFor(DIGESTION, SITE_ORIGIN) })
    expect(eventFor(d, DIGESTION)).toMatchObject({ status: 'updated' })
  })
})

describe('importGrade7Seed — never undoes newer or edited work', () => {
  const GOVERNANCE = 'g7sci_ss_1_1' // its quiz carries quizRev

  it('keeps the blocks of a note an admin edited, and says so', async () => {
    const note = await seededNote(DIGESTION, { seedEditedAt: 1 })
    note.blocks = note.blocks.map((b, i) => (i === 1 ? { ...b, text: 'My own words' } : b))
    const d = deps({ [DIGESTION]: note })
    const summary = await importGrade7Seed(d)
    expect(d.updateNote).not.toHaveBeenCalledWith('note-1', expect.anything())
    expect(eventFor(d, DIGESTION)).toMatchObject({ status: 'kept' })
    expect(summary.kept).toBe(1)
  })

  it('still repairs the quiz link of an edited note, inside its own blocks', async () => {
    const note = await seededNote(DIGESTION, { seedEditedAt: 1 })
    note.blocks = [{ type: 'paragraph', text: 'My own words' }, ...note.blocks.filter((b) => b.type === 'quiz')]
    const d = deps({ [DIGESTION]: note })
    d.getQuizById = vi.fn(async () => null)
    await importGrade7Seed(d)
    const { blocks } = d.updateNote.mock.calls.find((c) => c[0] === 'note-1')[1]
    expect(blocks).toHaveLength(2)
    expect(blocks[0].text).toBe('My own words')
    expect(blocks[1].quizId).toBe('quiz-new')
  })

  it('makes no quiz for an edited note whose quiz the admin removed', async () => {
    const note = await seededNote(DIGESTION, { seedEditedAt: 1 })
    note.blocks = note.blocks.filter((b) => b.type !== 'quiz')
    const d = deps({ [DIGESTION]: note })
    await importGrade7Seed(d)
    expect(d.createQuiz).not.toHaveBeenCalledWith(expect.objectContaining({ title: expect.stringMatching(/^1\.1 .*(Digest|Aliment)/i) }), expect.anything())
    expect(d.updateNote).not.toHaveBeenCalledWith('note-1', expect.anything())
  })

  it("keeps the admin's own quiz on an edited note, published and linked", async () => {
    const note = await seededNote(GOVERNANCE, { seedEditedAt: 1 })
    note.blocks = note.blocks.map((b) => (b.type === 'quiz' ? { id: 'mine', type: 'quiz', quizId: 'quiz-mine' } : b))
    const d = deps({ [GOVERNANCE]: note })
    d.updateQuiz = vi.fn(async () => {})
    await importGrade7Seed(d)
    expect(d.updateNote).not.toHaveBeenCalledWith('note-1', expect.anything())
    expect(d.updateQuiz).not.toHaveBeenCalled()
  })

  it('leaves a note alone when its quiz is newer than this bundle', async () => {
    const note = await seededNote(GOVERNANCE)
    note.blocks = note.blocks.map((b) => (b.type === 'quiz' ? { ...b, quizRev: 99 } : b))
    note.blocks[0] = { type: 'paragraph', text: 'newer text' }
    const d = deps({ [GOVERNANCE]: note })
    d.updateQuiz = vi.fn(async () => {})
    await importGrade7Seed(d)
    expect(d.updateNote).not.toHaveBeenCalledWith('note-1', expect.anything())
    expect(d.updateQuiz).not.toHaveBeenCalled()
    expect(eventFor(d, GOVERNANCE)).toMatchObject({ status: 'kept', reason: 'newer' })
  })

  it('does not replace a quiz it could not read', async () => {
    const d = deps({ [DIGESTION]: await seededNote(DIGESTION) })
    d.getQuizById = vi.fn(async () => { throw new Error('offline') })
    await importGrade7Seed(d)
    expect(d.getQuizById).toHaveBeenCalledWith('quiz-existing', { strict: true })
    expect(d.updateNote).not.toHaveBeenCalledWith('note-1', expect.anything())
    expect(eventFor(d, DIGESTION)).toMatchObject({ status: 'failed' })
  })
})

describe('importGrade7Seed — a quiz an admin unpublished stays off', () => {
  const GOVERNANCE = 'g7sci_ss_1_1' // its quiz carries quizRev
  const TITLES = { [DIGESTION]: /^1\.1 .*(Digest|Aliment)/i, [GOVERNANCE]: /Democracy/ }
  const quizOff = (note, seedKey) => ({ ...deps({ [seedKey]: note }), getQuizById: vi.fn(async () => ({ isPublished: false, questionCount: 10 })), updateQuiz: vi.fn(async () => {}) })
  const madeQuiz = (d, seedKey) => d.createQuiz.mock.calls.some(([q]) => TITLES[seedKey].test(q.title))
  const quizOf = (d) => d.updateNote.mock.calls.find((c) => c[0] === 'note-1')[1].blocks.find((b) => b.type === 'quiz')

  it('makes no new quiz, publishes nothing and says why', async () => {
    const d = quizOff(await seededNote(DIGESTION), DIGESTION)
    await importGrade7Seed(d)
    expect(madeQuiz(d, DIGESTION)).toBe(false)
    expect(d.updateQuiz).not.toHaveBeenCalled()
    expect(d.updateNote).not.toHaveBeenCalledWith('note-1', expect.anything())
    expect(eventFor(d, DIGESTION)).toMatchObject({ status: 'kept', reason: 'quiz-unpublished' })
  })

  it('still updates the note, and keeps the quiz linked so it can be published again', async () => {
    const note = await seededNote(DIGESTION)
    note.blocks = [{ type: 'paragraph', text: 'an older version' }, ...note.blocks.filter((b) => b.type === 'quiz')]
    const d = quizOff(note, DIGESTION)
    await importGrade7Seed(d)
    expect(madeQuiz(d, DIGESTION)).toBe(false)
    expect(quizOf(d).quizId).toBe('quiz-existing')
    expect(eventFor(d, DIGESTION)).toMatchObject({ status: 'updated', quizOff: true })
  })

  it('stays off when its questions were rewritten, and is not marked up to date', async () => {
    const note = await seededNote(GOVERNANCE)
    note.blocks = [{ type: 'paragraph', text: 'an older version' }, ...note.blocks.filter((b) => b.type === 'quiz').map(({ quizRev: _, ...b }) => b)]
    const d = quizOff(note, GOVERNANCE)
    await importGrade7Seed(d)
    expect(madeQuiz(d, GOVERNANCE)).toBe(false)
    expect(quizOf(d)).toMatchObject({ quizId: 'quiz-existing' })
    expect(quizOf(d)).not.toHaveProperty('quizRev')
  })

  it('stays off on a note an admin edited', async () => {
    const d = quizOff(await seededNote(DIGESTION, { seedEditedAt: 1 }), DIGESTION)
    await importGrade7Seed(d)
    expect(madeQuiz(d, DIGESTION)).toBe(false)
    expect(d.updateNote).not.toHaveBeenCalledWith('note-1', expect.anything())
  })

  it.each([
    ['is gone', null],
    ['the one-field-save bug blanked', { isPublished: false, questionCount: 0 }],
    ['the import itself replaced', { isPublished: false, questionCount: 10, replacedByQuizId: 'q2', unpublishedAt: null }],
  ])('makes a quiz again when it %s', async (_, live) => {
    const d = { ...deps({ [DIGESTION]: await seededNote(DIGESTION) }), getQuizById: vi.fn(async () => live) }
    await importGrade7Seed(d)
    expect(madeQuiz(d, DIGESTION)).toBe(true)
    expect(quizOf(d).quizId).toBe('quiz-new')
  })

  it('stays off when a blanked quiz was unpublished with the button', async () => {
    const d = { ...quizOff(await seededNote(DIGESTION), DIGESTION), getQuizById: vi.fn(async () => ({ isPublished: false, questionCount: 0, unpublishedAt: 1 })) }
    await importGrade7Seed(d)
    expect(madeQuiz(d, DIGESTION)).toBe(false)
  })

  it('turns a replaced quiz off only once the note links the new one', async () => {
    const note = await seededNote(GOVERNANCE)
    for (const b of note.blocks) delete b.quizRev
    const d = { ...deps({ [GOVERNANCE]: note }), updateQuiz: vi.fn(async () => {}) }
    d.updateNote = vi.fn(async () => { throw new Error('offline') })
    await importGrade7Seed(d)
    expect(d.updateQuiz).not.toHaveBeenCalled()
  })
})
