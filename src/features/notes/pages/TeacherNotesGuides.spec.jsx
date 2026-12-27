/**
 * /teacher/notes-guides — Books & Guides.
 *
 * Pinned here, for a teacher:
 *   • the page is the books' shelf (features/teacherBooks, which has its own
 *     spec); with no book open to them, one line says books and guides are
 *     coming soon, whatever the address asks for: no guide, no note, no quiz,
 *     and nothing is read.
 *
 * And for an admin, who still reads the Teacher's Guides of the learners' notes:
 *   • a topic opens on its Teacher's Guide, and a published learner note is
 *     nowhere on the page: no tab, no button, and an old tab=notes link opens
 *     the guide;
 *   • a topic with no guide yet says so;
 *   • only reader-format notes give a topic (the learner hub's rule), in topic
 *     order, plus a teacher-only topic for each held guide, whose note no
 *     learner can open and which has a tab for it;
 *   • a hidden grade (HIDDEN_NOTE_GRADES) is not listed, whatever the address,
 *     the last visit or the teacher's classes say;
 *   • the topic's practice quiz is the learners': no PDFs, no preview, no link;
 *   • the Page picker (Plain / Lines / Squares) starts on Lines and sets the
 *     paper of the guide and of a held note, through the learner reader's own
 *     page setting;
 *   • the address holds what was picked: opening a topic adds one step to the
 *     history, a filter replaces it, and "All topics" goes back;
 *   • with nothing in the address the page opens on the last place used on
 *     this device, else on the teacher's own class and subject;
 *   • the guide loads when its topic opens, and says so when it cannot.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, useLocation, useNavigationType } from 'react-router-dom'
import seed from '../seed/grade7Seed.json'

let notes = []
vi.mock('../lib/firestore', () => ({
  fetchLearnerNotes: vi.fn(async () => notes),
}))
vi.mock('../../../shared/components/SeoHelmet', () => ({ default: () => null }))
let userProfile
let isAdmin = true
vi.mock('../../../contexts/AuthContext', () => ({
  useAuth: () => ({ currentUser: { uid: 'teacher1' }, userProfile, isAdmin }),
}))
let teachingProfile
vi.mock('../../teacherSettings', () => ({ useTeachingProfile: () => teachingProfile }))
// No book is open: the shelf says what the page gave it to say.
vi.mock('../../teacherBooks', () => ({ BooksShelf: ({ children = null }) => <div data-testid="books">{children}</div> }))
let loadFails = false
vi.mock('../guides/guideIndex', async (orig) => {
  const real = await orig()
  return { ...real, loadGuide: (key) => (loadFails ? Promise.reject(new Error('offline')) : real.loadGuide(key)) }
})
const paywallShow = vi.fn()
vi.mock('../../../engines/payment-engine/paywall', () => ({ paywall: { show: (...a) => paywallShow(...a) } }))

import TeacherNotesGuides from './TeacherNotesGuides'
import { fetchLearnerNotes } from '../lib/firestore'

const seedNote = (key) => seed.notes.find((n) => n.seedKey === key)
const asDoc = (key, id) => ({ id, ...seedNote(key), isPublished: true })
// The seed links its quiz by bank key; an imported note carries the quiz id.
// Every seed note now has a guide, so a note with none is a seed note under a new key.
const asUnguidedDoc = (key, id) => ({ ...asDoc(key, id), seedKey: 'g7_no_guide_yet' })
const withQuiz = (doc) => ({
  ...doc,
  blocks: doc.blocks.map((b) => (b.type === 'quiz' ? { ...b, quizId: 'quiz-democracy', quizTitle: 'Democracy Quiz' } : b)),
})

// Neither the teacher's quiz PDFs and preview nor the learner's quiz link.
const expectNoQuiz = () => {
  expect(screen.queryByTestId('teacher-quiz-tools')).toBeNull()
  expect(screen.queryByText('Democracy Quiz')).toBeNull()
  expect(screen.queryByRole('button', { name: /quiz|answer key|try it as a learner/i })).toBeNull()
  expect(screen.queryByRole('link', { name: /Take the/ })).toBeNull()
}

let where
function Where() {
  const { pathname, search } = useLocation()
  where = { url: pathname + search, how: useNavigationType() }
  return null
}
function renderPage(url = '/teacher/notes-guides') {
  return render(<MemoryRouter initialEntries={[url]}><Where /><TeacherNotesGuides /></MemoryRouter>)
}
function phone(on) {
  window.matchMedia = (query) => ({
    matches: query.includes('min-width') ? !on : false,
    media: query, addEventListener() {}, removeEventListener() {},
  })
}

describe('TeacherNotesGuides', () => {
  beforeEach(() => {
    // The Page picker is a device setting; start every test on the default.
    window.localStorage.clear()
    window.scrollTo = vi.fn()
    phone(false)
    loadFails = false
    isAdmin = true
    paywallShow.mockClear()
    userProfile = { role: 'admin', school: 'Kabulonga Primary' }
    teachingProfile = { loading: false, assignments: [], schoolName: 'Kabulonga Primary' }
    notes = [
      asDoc('g7sci_ss_1_1', 'democracy'),
      { id: 'flat', title: '0.1 Old flat note', subject: 'Social Studies', grade: '7', blocks: [{ type: 'paragraph', text: 'old' }] },
    ]
  })

  it.each([
    '/teacher/notes-guides',
    '/teacher/notes-guides?grade=7&topic=democracy',
    '/teacher/notes-guides?grade=7&subject=Integrated+Science&topic=held:g7sci_n_5_3&tab=notes',
  ])('tells a teacher only that books and guides are coming soon, at %s', async (url) => {
    isAdmin = false
    userProfile = { role: 'teacher', teacherPlan: 'pro' }
    notes = [withQuiz(asDoc('g7sci_ss_1_1', 'democracy'))]
    fetchLearnerNotes.mockClear()
    renderPage(url)
    expect(screen.getByRole('heading', { name: 'Books & Guides' })).toBeTruthy()
    expect(within(screen.getByTestId('books')).getByText('Books and guides for your lessons are coming soon.')).toBeTruthy()
    await Promise.resolve()
    expect(fetchLearnerNotes).not.toHaveBeenCalled()
    expect(screen.queryByRole('navigation', { name: 'Topics' })).toBeNull()
    expect(screen.queryByTestId('guide-paper')).toBeNull()
    expect(screen.queryByTestId('note-paper')).toBeNull()
    expect(screen.queryAllByRole('button')).toHaveLength(0)
    expectNoQuiz()
  })

  it('opens a topic that has a guide on the Teacher\'s Guide', async () => {
    renderPage()
    expect(await screen.findByRole('heading', { name: '1.1 What is Democracy?' })).toBeTruthy()
    expect(await screen.findByText('Lesson plan, period by period')).toBeTruthy()
    expect(screen.getByText('Rule by the people')).toBeTruthy()
    expect(screen.getByText('Background for you')).toBeTruthy()
    // The books come first, without the coming-soon line.
    expect(screen.getByTestId('books').textContent).toBe('')
  })

  it('moves between periods and shows every quiz answer', async () => {
    renderPage()
    await screen.findByText('Rule by the people')
    fireEvent.click(screen.getByRole('tab', { name: 'Period 2' }))
    expect(screen.getByText('Elections and leaders')).toBeTruthy()
    fireEvent.click(screen.getByRole('tab', { name: 'All answers' }))
    expect(screen.getByText('Practice quiz (12 questions)')).toBeTruthy()
  })

  it('does not show the learner note, on the page or from an old link to its tab', async () => {
    const first = renderPage()
    await screen.findByText('Rule by the people')
    expect(screen.queryByRole('tab', { name: /note/i })).toBeNull()
    expect(screen.queryByRole('button', { name: /read the .*note/i })).toBeNull()
    expect(screen.queryByTestId('note-paper')).toBeNull()
    first.unmount()

    renderPage('/teacher/notes-guides?grade=7&topic=democracy&tab=notes')
    expect(await screen.findByText('Rule by the people')).toBeTruthy()
    expect(screen.queryByText(/Two types of democracy/)).toBeNull()
    expect(screen.queryByTestId('note-paper')).toBeNull()
  })

  const openHeldNote = async () => {
    fireEvent.click(await screen.findByRole('button', { name: 'Integrated Science' }))
    const topics = await screen.findByRole('navigation', { name: 'Topics' })
    fireEvent.click(within(topics).getByRole('button', { name: /^5\.3 Lightning/ }))
    fireEvent.click(await screen.findByRole('tab', { name: 'Note' }))
  }

  it('lays a held note on the reader\'s ruled paper, in the workspace\'s light look', async () => {
    renderPage()
    await openHeldNote()
    const paper = screen.getByTestId('note-paper')
    // The learner reader's own classes, so its rules draw the lines.
    expect(paper.className).toContain('lhx-note-body')
    expect(paper.className).toContain('rp-page-lines')
    // A light workspace keeps the note light whatever the reading theme is.
    expect(paper.closest('.lhx').className).toContain('lhx-day')
  })

  it('lists reader-format notes only', async () => {
    renderPage()
    const nav = await screen.findByRole('navigation', { name: 'Topics' })
    // The section number sits in its own column, so the row is found by its
    // accessible name, which is the whole title.
    expect(within(nav).getByRole('button', { name: /^1\.1 What is Democracy\?/ })).toBeTruthy()
    expect(within(nav).queryByRole('button', { name: /Old flat note/ })).toBeNull()
  })

  it('lists a held guide\'s topic, says learners cannot open it, and does not open on it', async () => {
    renderPage()
    await screen.findByText('Rule by the people')
    fireEvent.click(screen.getByRole('button', { name: 'Integrated Science' }))
    const nav = await screen.findByRole('navigation', { name: 'Topics' })
    fireEvent.click(within(nav).getByRole('button', { name: /^5\.3 Lightning, with Teacher's Guide, not open to learners yet$/ }))
    expect(await screen.findByRole('heading', { name: '5.3 Lightning' })).toBeTruthy()
    expect(screen.getByRole('note').textContent).toMatch(/Learners can't open this note/)
    expect(await screen.findByText('Lesson plan, period by period')).toBeTruthy()
    expectNoQuiz()
  })

  it('opens a held note from its address, and goes back to its guide', async () => {
    renderPage('/teacher/notes-guides?grade=7&subject=Integrated+Science&topic=held:g7sci_n_5_3&tab=notes')
    // The first version of the note, from the bundle, with no quiz button.
    expect((await screen.findByTestId('note-paper')).textContent).toMatch(/lightning arrester/i)
    expect(screen.getByRole('tab', { name: 'Note' }).getAttribute('aria-selected')).toBe('true')
    expectNoQuiz()
    fireEvent.click(screen.getByRole('tab', { name: 'Teacher\'s Guide' }))
    expect(await screen.findByRole('button', { name: 'Read the first version of the note' })).toBeTruthy()
  })

  it('says the guide is coming when a topic has none, and shows no note or quiz', async () => {
    notes = [withQuiz(asUnguidedDoc('g7sci_ss_1_1', 'democracy'))]
    renderPage()
    expect(await screen.findByText(/Teacher's Guide for this topic is coming/)).toBeTruthy()
    expect(screen.queryByText('Lesson plan, period by period')).toBeNull()
    expectNoQuiz()
    expect(screen.queryByText(/Two types of democracy/)).toBeNull()
    expect(screen.queryByRole('button', { name: 'Print the guide' })).toBeNull()
  })

  it('offers no quiz beside a guide: the notes\' quizzes are the learners\'', async () => {
    notes = [withQuiz(asDoc('g7sci_ss_1_1', 'democracy'))]
    renderPage()
    await screen.findByText('Rule by the people')
    expectNoQuiz()
  })

  it('starts on lined paper, like the learner reader', async () => {
    renderPage()
    await screen.findByText('Rule by the people')
    const picker = screen.getByRole('radiogroup', { name: 'Page' })
    expect(within(picker).getByRole('radio', { name: 'Lines' }).getAttribute('aria-checked')).toBe('true')
    expect(screen.getByTestId('guide-paper').getAttribute('data-paper')).toBe('lines')
  })

  it('changes the paper of the guide and a held note from the Page picker, and remembers it', async () => {
    renderPage()
    await screen.findByText('Rule by the people')
    const pick = (name) => fireEvent.click(within(screen.getByRole('radiogroup', { name: 'Page' })).getByRole('radio', { name }))

    pick('Squares')
    expect(screen.getByTestId('guide-paper').getAttribute('data-paper')).toBe('squares')
    await openHeldNote()
    expect(screen.getByTestId('note-paper').className).toContain('rp-page-squares')

    pick('Plain')
    expect(screen.queryByTestId('note-paper')).toBeNull()
    fireEvent.click(screen.getByRole('tab', { name: 'Teacher\'s Guide' }))
    expect((await screen.findByTestId('guide-paper')).getAttribute('data-paper')).toBe('plain')

    // The learner reader's own setting, kept on this device.
    expect(JSON.parse(window.localStorage.getItem('zx:noteReading')).page).toBe('plain')
  })

  it('says the topics could not load, and Try again loads them', async () => {
    fetchLearnerNotes.mockRejectedValueOnce(new Error('offline'))
    renderPage()
    expect(await screen.findByText(/topics could not load/)).toBeTruthy()
    expect(screen.queryByText(/No topics for Grade/)).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByRole('heading', { name: '1.1 What is Democracy?' })).toBeTruthy()
    expect(screen.queryByText(/topics could not load/)).toBeNull()
  })

  const nav = () => screen.findByRole('navigation', { name: 'Topics' })
  const topicButton = async (name) => within(await nav()).getByRole('button', { name })

  it('puts an opened topic in the address as one step, and a filter in place of the last', async () => {
    notes = [asDoc('g7sci_ss_1_1', 'democracy'), asDoc('g7sci_ss_1_2', 'elections'), asDoc('g7math_n_1_1', 'fractions')]
    renderPage()
    fireEvent.click(await screen.findByRole('button', { name: 'Social Studies' }))
    expect(where).toEqual({ url: '/teacher/notes-guides?grade=7&subject=Social+Studies', how: 'REPLACE' })

    fireEvent.click(await topicButton(/^1\.2 /))
    expect(where).toEqual({ url: '/teacher/notes-guides?grade=7&subject=Social+Studies&topic=elections', how: 'PUSH' })
    expect(document.activeElement).toBe(screen.getByRole('heading', { level: 2, name: /^1\.2 / }))
  })

  it('opens the topic a link names', async () => {
    notes = [asDoc('g7sci_ss_1_1', 'democracy'), asDoc('g7math_n_1_1', 'fractions')]
    renderPage('/teacher/notes-guides?grade=7&topic=fractions&tab=notes')
    expect(await screen.findByRole('heading', { level: 2, name: 'Operations on Fractions' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Mathematics' }).getAttribute('aria-pressed')).toBe('true')
  })

  it('on a phone a topic takes the screen, and All topics goes back to the list', async () => {
    phone(true)
    renderPage()
    const title = () => screen.getByRole('heading', { level: 1, name: 'Books & Guides' }).parentElement
    fireEvent.click(await topicButton(/^1\.1 What is Democracy/))
    expect(title().className).toContain('hidden')
    // The lesson comes before the side cards.
    const plan = await screen.findByText('Lesson plan, period by period')
    expect(plan.compareDocumentPosition(screen.getByText('At a glance')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: '← All topics' }))
    await waitFor(() => expect(where).toEqual({ url: '/teacher/notes-guides', how: 'POP' }))
    expect(title().className).not.toContain('hidden')
    // The topic just left is offered first.
    expect(screen.getByRole('button', { name: 'Carry on: 1.1 What is Democracy?' })).toBeTruthy()
  })

  it('opens on the last topic used on this device', async () => {
    notes = [asDoc('g7sci_ss_1_1', 'democracy'), asDoc('g7math_n_1_1', 'fractions')]
    window.localStorage.setItem('zedexams:notes-guides:last:teacher1',
      JSON.stringify({ grade: '7', subject: 'Mathematics', topic: 'fractions' }))
    renderPage()
    expect(await screen.findByRole('heading', { level: 2, name: 'Operations on Fractions' })).toBeTruthy()
    expect(where.url).toBe('/teacher/notes-guides')
  })

  it('with nothing used yet, puts the teacher\'s own subjects first', async () => {
    notes = [asDoc('g7sci_ss_1_1', 'democracy'), asDoc('g7math_n_1_1', 'fractions')]
    teachingProfile = { loading: false, schoolName: '', assignments: [{ grade: 'G7', subject: 'mathematics', isActive: true }] }
    renderPage()
    const chips = within(await screen.findByRole('group', { name: 'Grade and subject' }))
    await waitFor(() => expect(chips.getByRole('button', { name: 'Mathematics' }).getAttribute('aria-pressed')).toBe('true'))
    const names = chips.getAllByRole('button').map((b) => b.textContent)
    expect(names.indexOf('Mathematics')).toBeLessThan(names.indexOf('Social Studies'))
  })

  it('never lists a hidden grade: not from a link, the last visit or the teacher\'s classes', async () => {
    window.localStorage.setItem('zedexams:notes-guides:last:teacher1',
      JSON.stringify({ grade: '4', subject: 'Integrated Science', topic: 'g4' }))
    teachingProfile = { loading: false, schoolName: '', assignments: [{ grade: 'G4', subject: 'mathematics', isActive: true }] }
    fetchLearnerNotes.mockClear()
    renderPage('/teacher/notes-guides?grade=4&topic=g4&tab=notes')
    expect(await screen.findByText('Rule by the people')).toBeTruthy()
    expect(screen.queryByRole('button', { name: /^Grade 4/ })).toBeNull()
    expect(fetchLearnerNotes).not.toHaveBeenCalledWith(expect.objectContaining({ grade: '4' }))
  })

  it('says the guide could not open, and Try again opens it', async () => {
    loadFails = true
    renderPage()
    expect(await screen.findByText(/The Teacher's Guide could not open/)).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Print the guide' }).disabled).toBe(true)
    loadFails = false
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByText('Rule by the people')).toBeTruthy()
  })

  it('prints the guide with the school name', async () => {
    const written = []
    const win = { document: { open() {}, write: (h) => written.push(h), close() {}, readyState: 'loading' }, addEventListener() {} }
    window.open = vi.fn(() => win)
    renderPage()
    await screen.findByText('Rule by the people')
    fireEvent.click(screen.getByRole('button', { name: 'Print the guide' }))
    expect(written.join('')).toContain('Kabulonga Primary')
    expect(written.join('')).toContain('Rule by the people')
    expect(paywallShow).not.toHaveBeenCalled()
  })

  it('makes a lesson plan with the topic filled in', async () => {
    renderPage()
    await screen.findByText('Rule by the people')
    expect(screen.getByRole('link', { name: 'Make a lesson plan' }).getAttribute('href'))
      .toBe('/teacher/lesson-plans/new?grade=7&subject=Social+Studies&topic=What+is+Democracy%3F&curriculum=previous')
  })
})
