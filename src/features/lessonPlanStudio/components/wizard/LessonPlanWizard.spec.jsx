import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, act, within } from '@testing-library/react'
import { useStudioState } from '../../hooks/useStudioState'
import { LessonPlanWizard } from './LessonPlanWizard'

// ── Data-hook mocks ───────────────────────────────────────────────────────────
// The reused section forms fetch the syllabus catalogue through these hooks;
// mock them with a tiny two-grade catalogue so the wizard spec can exercise
// REAL dependent-field behaviour (grade → subject → topic → subtopic).

// All mocked hook results are module-level constants so every render sees the
// SAME references — the real hooks keep results in useState, and fresh objects
// per render would re-fire consumer effects forever.
const GRADES = { available: ['Grade 3', 'Grade 4'], loading: false }
vi.mock('../../../../shared/hooks/useAvailableGrades.js', () => ({
  useAvailableGrades: vi.fn(() => GRADES),
}))

const SUBJECTS_G3 = { subjects: ['Grade3 Math'], loading: false }
const SUBJECTS_G4 = { subjects: ['Grade4 Math'], loading: false }
const SUBJECTS_NONE = { subjects: [], loading: false }
vi.mock('../../../../shared/hooks/useSubjectsForGrade.js', () => ({
  useSubjectsForGrade: vi.fn((grade) =>
    grade === 'Grade 3' ? SUBJECTS_G3 : grade === 'Grade 4' ? SUBJECTS_G4 : SUBJECTS_NONE),
}))

const TOPICS_G4 = {
  topics: [{ label: '4.1 Numbers', subtopics: ['4.1.1 Counting', '4.1.2 Place Value'] }],
  loading: false,
  error: null,
}
const TOPICS_G3 = {
  topics: [{ label: '3.1 Shapes', subtopics: ['3.1.1 Circles'] }],
  loading: false,
  error: null,
}
const TOPICS_NONE = { topics: [], loading: false, error: null }
vi.mock('../../../../shared/hooks/useSubjectTopics.js', () => ({
  useSubjectTopics: vi.fn((subject) =>
    subject === 'Grade4 Math' ? TOPICS_G4 : subject === 'Grade3 Math' ? TOPICS_G3 : TOPICS_NONE),
}))

// IMPORTANT: the row object must be referentially stable across renders (the
// real hook keeps it in useState) — a fresh object per call would re-trigger
// the onSubtopicRowLoaded effect forever.
const STABLE_ROW = {
  specificCompetence: 'Count objects up to 1000',
  learningActivities: ['Counting games', 'Number lines'],
  expectedStandard: 'Counts accurately to 1000',
}
vi.mock('../../../../shared/hooks/useSubtopicDetail.js', () => ({
  useSubtopicDetail: vi.fn((subject, grade, topic, subtopic) => ({
    subtopicRow: topic && subtopic ? STABLE_ROW : null,
  })),
}))

// The format preview renders a full sample document — irrelevant here.
vi.mock('../modals/FormatPreviewModal', () => ({
  FormatPreviewModal: () => null,
}))

vi.mock('react-router-dom', () => ({
  Link: ({ to, children }) => <a href={to}>{children}</a>,
}))

// ── Harness — REAL useStudioState drives the wizard ───────────────────────────

let studioStateRef = null

function Harness({ onGenerate = vi.fn(), isValid = true, extra = {} }) {
  const studioState = useStudioState()
  studioStateRef = studioState
  return (
    <LessonPlanWizard
      studioState={studioState}
      aiState={{ recommendation: null, loading: false, error: null, fetchRecommendation: vi.fn() }}
      onGenerate={onGenerate}
      isValid={isValid}
      onSaveExit={extra.onSaveExit ?? vi.fn()}
      {...extra}
    />
  )
}

function renderWizard(props = {}) {
  return render(<Harness {...props} />)
}

// Fill Lesson setup completely (CBC / Grade 4 / Grade4 Math / date).
function completeStep1() {
  fireEvent.click(screen.getByRole('radio', { name: /competency-based curriculum/i }))
  fireEvent.change(document.getElementById('ldf-grade'), { target: { value: 'Grade 4' } })
  fireEvent.change(document.getElementById('ldf-subject'), { target: { value: 'Grade4 Math' } })
  fireEvent.change(document.getElementById('ldf-date'), { target: { value: '2026-07-24' } })
}

function next() {
  fireEvent.click(screen.getByRole('button', { name: /^next/i }))
}

// Topic and lesson: pick the topic. Where the lesson happens already has the
// classroom ticked, so the topic is all a teacher HAS to do here.
function completeStep2() {
  fireEvent.change(document.getElementById('tsf-topic'), { target: { value: '4.1 Numbers' } })
  fireEvent.change(document.getElementById('tsf-subtopic'), { target: { value: '4.1.1 Counting' } })
}

const placeCard = (name) =>
  within(screen.getByRole('group', { name: 'Learning environment' })).getByRole('button', { name })

// Walk the whole wizard to the Check and generate step.
function walkToCheck() {
  completeStep1(); next()
  completeStep2(); next()
}

beforeEach(() => {
  studioStateRef = null
  // jsdom's scrollTo is a noisy "not implemented" stub — the wizard scrolls to
  // the top of each new step, which is irrelevant here.
  window.scrollTo = vi.fn()
})

// ── Structure ─────────────────────────────────────────────────────────────────

describe('LessonPlanWizard — one step at a time', () => {
  it('starts on Step 1 of 3: Lesson setup', () => {
    renderWizard()
    expect(screen.getByText('Step 1 of 3: Lesson setup')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Lesson setup' })).toBeInTheDocument()
  })

  it('renders ONLY the active step content (no topic picker or plan-length cards on step 1)', () => {
    renderWizard()
    expect(document.getElementById('tsf-topic')).toBeNull()
    expect(screen.queryByText('How long should the plan be?')).not.toBeInTheDocument()
    expect(screen.queryByText(/where will the lesson happen/i)).not.toBeInTheDocument()
  })

  it('never shows a Generate button before the last step', () => {
    renderWizard()
    expect(screen.queryByRole('button', { name: /generate lesson plan/i })).not.toBeInTheDocument()
    completeStep1(); next()
    expect(screen.queryByRole('button', { name: /generate lesson plan/i })).not.toBeInTheDocument()
  })

  it('shows Save and exit on step 1 and calls onSaveExit', () => {
    const onSaveExit = vi.fn()
    renderWizard({ extra: { onSaveExit } })
    fireEvent.click(screen.getByRole('button', { name: /save and exit/i }))
    expect(onSaveExit).toHaveBeenCalledTimes(1)
  })

  it('is three steps from an empty form to Generate', () => {
    renderWizard()
    walkToCheck()
    expect(screen.getByRole('heading', { name: 'Check and generate' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Generate lesson plan' })).toBeInTheDocument()
  })
})

// ── Step 1 → curriculum collapse ─────────────────────────────────────────────

describe('LessonPlanWizard — curriculum cards collapse after selection', () => {
  it('shows both large curriculum cards before a choice', () => {
    renderWizard()
    expect(screen.getByRole('radio', { name: /competency-based curriculum/i })).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: /previous curriculum/i })).toBeInTheDocument()
  })

  it('collapses to a compact row with a Change action once picked', () => {
    renderWizard()
    fireEvent.click(screen.getByRole('radio', { name: /competency-based curriculum/i }))
    expect(screen.queryByRole('radio', { name: /previous curriculum/i })).not.toBeInTheDocument()
    expect(screen.getByText('CBC — Competency-Based Curriculum')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /change curriculum/i })).toBeInTheDocument()
  })

  it('Change re-opens the full picker', () => {
    renderWizard()
    fireEvent.click(screen.getByRole('radio', { name: /competency-based curriculum/i }))
    fireEvent.click(screen.getByRole('button', { name: /change curriculum/i }))
    expect(screen.getByRole('radio', { name: /previous curriculum/i })).toBeInTheDocument()
  })
})

// ── Validation gating ─────────────────────────────────────────────────────────

describe('LessonPlanWizard — per-step validation', () => {
  it('Next is disabled with a reason before the step is complete', () => {
    renderWizard()
    const nextBtn = screen.getByRole('button', { name: /^next/i })
    expect(nextBtn).toBeDisabled()
    expect(screen.getByText('Choose a curriculum to continue.')).toBeInTheDocument()
  })

  it('surfaces the next missing field as the teacher progresses', () => {
    renderWizard()
    fireEvent.click(screen.getByRole('radio', { name: /competency-based curriculum/i }))
    expect(screen.getByText('Select a class to continue.')).toBeInTheDocument()
    fireEvent.change(document.getElementById('ldf-grade'), { target: { value: 'Grade 4' } })
    expect(screen.getByText('Select a subject to continue.')).toBeInTheDocument()
    fireEvent.change(document.getElementById('ldf-subject'), { target: { value: 'Grade4 Math' } })
    expect(screen.getByText('Pick the lesson date to continue.')).toBeInTheDocument()
  })

  it('does not advance while the active step is invalid', () => {
    renderWizard()
    next()
    expect(screen.getByRole('heading', { name: 'Lesson setup' })).toBeInTheDocument()
  })

  it('advances to Topic and lesson once step 1 is valid', () => {
    renderWizard()
    completeStep1()
    next()
    expect(screen.getByText('Step 2 of 3: Topic and lesson')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Topic and lesson' })).toBeInTheDocument()
  })

  it('subtopic picker stays disabled until a topic is chosen', () => {
    renderWizard()
    completeStep1(); next()
    expect(document.getElementById('tsf-subtopic')).toBeDisabled()
    fireEvent.change(document.getElementById('tsf-topic'), { target: { value: '4.1 Numbers' } })
    expect(document.getElementById('tsf-subtopic')).not.toBeDisabled()
  })

  it('shows what the syllabus says, filled in, once a subtopic is picked', () => {
    renderWizard()
    completeStep1(); next()
    completeStep2()
    expect(screen.getByText('From the syllabus')).toBeInTheDocument()
    expect(screen.getByText('Count objects up to 1000')).toBeInTheDocument()
    expect(screen.getByText('Counting games')).toBeInTheDocument()
    expect(screen.getByText('Counts accurately to 1000')).toBeInTheDocument()
  })

  it('asks where the lesson happens on the topic step, in plain words, with Classroom ticked', () => {
    renderWizard()
    completeStep1(); next()
    completeStep2()
    expect(screen.getByRole('heading', { name: 'Learning environment' })).toBeInTheDocument()
    expect(screen.getByText(/Where will the lesson happen\?/)).toBeInTheDocument()
    expect(placeCard(/^Classroom/)).toHaveAttribute('aria-pressed', 'true')
    expect(placeCard(/^Outdoors/)).toHaveAttribute('aria-pressed', 'false')
    expect(placeCard(/^With technology/)).toHaveAttribute('aria-pressed', 'false')
    // The syllabus names are what is STORED, not what the teacher reads.
    expect(screen.queryByText(/artificial environment/i)).not.toBeInTheDocument()
    expect(studioStateRef.learningEnvironments).toEqual(['Artificial'])
    expect(screen.getByRole('button', { name: /^next/i })).not.toBeDisabled()
  })

  it('needs at least one place before moving on (CBC)', () => {
    renderWizard()
    completeStep1(); next()
    completeStep2()
    fireEvent.click(placeCard(/^Classroom/))
    expect(screen.getByRole('button', { name: /^next/i })).toBeDisabled()
    expect(screen.getByText('Choose where the lesson will happen.')).toBeInTheDocument()
    fireEvent.click(placeCard(/^Outdoors/))
    expect(studioStateRef.learningEnvironments).toEqual(['Natural'])
    expect(screen.getByRole('button', { name: /^next/i })).not.toBeDisabled()
  })

  it('the places stay multi-select', () => {
    renderWizard()
    completeStep1(); next()
    completeStep2()
    const outdoors = placeCard(/^Outdoors/)
    const tech = placeCard(/^With technology/)
    fireEvent.click(outdoors)
    fireEvent.click(tech)
    expect(outdoors).toHaveAttribute('aria-pressed', 'true')
    expect(tech).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(outdoors)
    expect(outdoors).toHaveAttribute('aria-pressed', 'false')
    expect(tech).toHaveAttribute('aria-pressed', 'true')
    expect(studioStateRef.learningEnvironments).toEqual(['Artificial', 'Technological'])
  })
})

// ── Dependent-field clearing across steps ─────────────────────────────────────

describe('LessonPlanWizard — changing class clears incompatible topic', () => {
  it('clears the dependent topic/subtopic synchronously on grade change', () => {
    renderWizard()
    completeStep1(); next()
    completeStep2()
    // Back to setup, switch to Grade 3 — its catalogue has different subjects.
    fireEvent.click(screen.getByRole('button', { name: /^back$/i }))
    fireEvent.change(document.getElementById('ldf-grade'), { target: { value: 'Grade 3' } })
    // Subject cleared (Grade4 Math is not offered for Grade 3) AND the old
    // topic/subtopic cleared SYNCHRONOUSLY — no stale combination survives
    // even though the topic step is unmounted right now.
    expect(document.getElementById('ldf-subject').value).toBe('')
    expect(studioStateRef.topicData.topic).toBe('')
    expect(studioStateRef.topicData.subtopic).toBe('')
    fireEvent.change(document.getElementById('ldf-subject'), { target: { value: 'Grade3 Math' } })
    next()
    expect(document.getElementById('tsf-topic').value).toBe('')
  })

  it('withdraws the Back to Check shortcut after a setup edit invalidates later steps', () => {
    renderWizard()
    walkToCheck()
    // Check → Edit "Class and subject", then change the class.
    fireEvent.click(screen.getByRole('button', { name: 'Edit Class and subject' }))
    expect(screen.getByRole('heading', { name: 'Lesson setup' })).toBeInTheDocument()
    fireEvent.change(document.getElementById('ldf-grade'), { target: { value: 'Grade 3' } })
    // Topic state was reset, so the fast path back to Check must be gone —
    // the teacher walks forward through the (now invalid) step instead.
    expect(screen.queryByRole('button', { name: /back to check/i })).not.toBeInTheDocument()
    expect(studioStateRef.topicData.topic).toBe('')
  })
})

// ── Check and generate ────────────────────────────────────────────────────────

describe('LessonPlanWizard — Check and generate', () => {
  it('sums the lesson up in four lines', () => {
    renderWizard()
    walkToCheck()
    expect(screen.getByText('Step 3 of 3: Check and generate')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Check and generate' })).toBeInTheDocument()
    const summary = within(screen.getByRole('region', { name: 'Your lesson' }))
    expect(summary.getByText('Grade 4 · Grade4 Math · CBC')).toBeInTheDocument()
    expect(summary.getByText('Fri, 24 Jul 2026 · 40 minutes')).toBeInTheDocument()
    expect(summary.getByText('4.1.1 Counting')).toBeInTheDocument()
    expect(summary.getByText('Classroom · Single lesson')).toBeInTheDocument()
  })

  it('asks how long the plan should be on the same step, with the rest under Advanced options', () => {
    renderWizard()
    walkToCheck()
    expect(screen.getByText('How long should the plan be?')).toBeInTheDocument()
    expect(screen.getByText('2 pages').closest('button')).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByTestId('writing-point-form-note')).toBeInTheDocument()
    // No layout picker in the way: it is under Advanced options, closed.
    expect(screen.getByRole('button', { name: /advanced options/i })).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByAltText('Classic format preview')).not.toBeInTheDocument()
  })

  it('Edit jumps back to the owning step and keeps every value', () => {
    renderWizard()
    walkToCheck()
    fireEvent.click(screen.getByRole('button', { name: 'Edit Topic' }))
    expect(screen.getByRole('heading', { name: 'Topic and lesson' })).toBeInTheDocument()
    // Values kept
    expect(document.getElementById('tsf-topic').value).toBe('4.1 Numbers')
    expect(document.getElementById('tsf-subtopic').value).toBe('4.1.1 Counting')
    // Fast path back to the summary
    fireEvent.click(screen.getByRole('button', { name: /back to check/i }))
    expect(screen.getByRole('heading', { name: 'Check and generate' })).toBeInTheDocument()
  })

  it('"Where and how" edits on the topic step, where the place is asked', () => {
    renderWizard()
    walkToCheck()
    fireEvent.click(screen.getByRole('button', { name: 'Edit Where and how' }))
    expect(screen.getByRole('heading', { name: 'Topic and lesson' })).toBeInTheDocument()
    fireEvent.click(placeCard(/^Outdoors/))
    fireEvent.click(screen.getByRole('button', { name: /back to check/i }))
    expect(screen.getByText('Classroom, Outdoors · Single lesson')).toBeInTheDocument()
  })

  it('calls onGenerate exactly once and blocks repeat taps while generating', () => {
    const onGenerate = vi.fn(() => {
      act(() => studioStateRef.setGenerationStatus('loading'))
    })
    renderWizard({ onGenerate })
    walkToCheck()
    const btn = screen.getByRole('button', { name: /generate lesson plan/i })
    fireEvent.click(btn)
    expect(onGenerate).toHaveBeenCalledTimes(1)
    // Loading state: label swaps and the button is disabled — a second tap is a no-op.
    const busy = screen.getByRole('button', { name: /writing your plan/i })
    expect(busy).toBeDisabled()
    fireEvent.click(busy)
    expect(onGenerate).toHaveBeenCalledTimes(1)
  })

  it('navigates to the first invalid step instead of generating when something is missing', () => {
    const onGenerate = vi.fn()
    renderWizard({ onGenerate })
    walkToCheck()
    // Invalidate the topic step by removing where the lesson happens.
    act(() => studioStateRef.setLearningEnvironments([]))
    fireEvent.click(screen.getByRole('button', { name: /generate lesson plan/i }))
    expect(onGenerate).not.toHaveBeenCalled()
    expect(screen.getByRole('heading', { name: 'Topic and lesson' })).toBeInTheDocument()
    expect(screen.getAllByText('Choose where the lesson will happen.').length).toBeGreaterThan(0)
  })

  it('the button says "Generate lesson plan" even when the subtopic already has a lesson', () => {
    const onOpenLesson = vi.fn()
    const lesson = { lessonNumber: 1, generationId: 'gen-1' }
    renderWizard({
      extra: {
        lessonMemory: { subtopicName: 'Counting', lessons: [lesson], onOpenLesson },
        generateState: { label: 'Continue Lesson Plan', action: 'continue', nextLessonNumber: 1 },
      },
    })
    walkToCheck()
    expect(screen.getByRole('button', { name: 'Generate lesson plan' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /continue lesson plan/i })).not.toBeInTheDocument()
    // What the click will do is said in words instead.
    const note = screen.getByTestId('existing-lesson-note')
    expect(note.textContent).toMatch(/You already have Lesson 1 for Counting\./)
    expect(note.textContent).toMatch(/You can make the next lesson or make one again/)
    fireEvent.click(within(note).getByRole('button', { name: 'Open Lesson 1' }))
    expect(onOpenLesson).toHaveBeenCalledWith(lesson)
  })

  it('says which lesson Generate makes when the next one is simply missing', () => {
    renderWizard({
      extra: {
        lessonMemory: { subtopicName: 'Counting', lessons: [{ lessonNumber: 1, generationId: 'gen-1' }] },
        generateState: { label: 'Create Next Lesson', action: 'create-next', nextLessonNumber: 2 },
      },
    })
    walkToCheck()
    expect(screen.getByTestId('existing-lesson-note').textContent).toMatch(/This makes Lesson 2\./)
  })

  it('a series says which lesson it makes, and lets the teacher pick another', () => {
    const onPickSeriesLesson = vi.fn()
    const lessons = [
      { lessonNumber: 1, focus: 'Counting in tens' },
      { lessonNumber: 2, focus: 'Counting in hundreds' },
    ]
    renderWizard({
      extra: {
        generateLabel: 'Make Lesson 2 of 2',
        series: { number: 2, total: 2, title: 'Counting in hundreds', hasPlan: false, allWritten: false, lessons, written: [1] },
        onPickSeriesLesson,
      },
    })
    walkToCheck()
    expect(screen.getByRole('button', { name: 'Make Lesson 2 of 2' })).toBeInTheDocument()
    expect(screen.getByText(/This makes Lesson 2 of 2: Counting in hundreds\./)).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText(/lesson to make/i), { target: { value: '1' } })
    expect(onPickSeriesLesson).toHaveBeenCalledWith(1)
  })

  it('says nothing about saved lessons when there are none', () => {
    renderWizard()
    walkToCheck()
    expect(screen.queryByTestId('existing-lesson-note')).not.toBeInTheDocument()
  })
})

// ── Class exercise (real useStudioState, real Check step) ─────────────────────

describe('LessonPlanWizard — class exercise', () => {
  const exerciseBox = () => screen.getByRole('checkbox', { name: /add a class exercise to the plan/i })

  it('is offered on the Check step without opening Advanced options', () => {
    renderWizard()
    walkToCheck()
    expect(screen.getByRole('heading', { name: 'Check and generate' })).toBeInTheDocument()
    expect(exerciseBox()).not.toBeChecked()
  })

  it('keeps the exercise in state for generation, on the same step as Generate', () => {
    renderWizard()
    walkToCheck()
    fireEvent.click(exerciseBox())
    fireEvent.change(screen.getByLabelText(/your exercise/i), {
      target: { value: 'Five short questions on counting to 1000' },
    })
    expect(exerciseBox()).toBeChecked()
    expect(screen.getByLabelText(/your exercise/i)).toHaveValue('Five short questions on counting to 1000')
    expect(screen.getByRole('button', { name: 'Generate lesson plan' })).toBeInTheDocument()
    expect(studioStateRef.formatOptions.classExercise).toEqual({
      include: true,
      details: 'Five short questions on counting to 1000',
    })
  })

  it('survives Edit → Back to Check, and is not wiped by changing the plan length', () => {
    renderWizard()
    walkToCheck()
    fireEvent.click(exerciseBox())
    fireEvent.change(screen.getByLabelText(/your exercise/i), { target: { value: 'Define counting.' } })
    fireEvent.click(screen.getByRole('button', { name: 'Edit Topic' }))
    fireEvent.click(screen.getByRole('button', { name: /back to check/i }))
    expect(screen.getByLabelText(/your exercise/i)).toHaveValue('Define counting.')
    // The plan length re-applies its own defaults — it must not take this with it.
    fireEvent.click(screen.getByText('1 page').closest('button'))
    expect(studioStateRef.formatOptions.pageBudget).toBe('1')
    expect(studioStateRef.formatOptions.classExercise).toEqual({ include: true, details: 'Define counting.' })
    expect(screen.getByLabelText(/your exercise/i)).toHaveValue('Define counting.')
  })
})

// ── Wizard-step persistence / restore ─────────────────────────────────────────

describe('LessonPlanWizard — step restore', () => {
  it('renders the step held in studioState.wizardStep (draft restore path)', () => {
    renderWizard()
    act(() => studioStateRef.setWizardStep(1))
    expect(screen.getByRole('heading', { name: 'Topic and lesson' })).toBeInTheDocument()
    expect(screen.getByText('Step 2 of 3: Topic and lesson')).toBeInTheDocument()
  })

  it('opens a draft saved on the old Format or Review step on Check and generate', () => {
    for (const oldStep of [3, 4]) {
      const { unmount } = renderWizard()
      act(() => studioStateRef.setWizardStep(oldStep))
      expect(screen.getByRole('heading', { name: 'Check and generate' })).toBeInTheDocument()
      unmount()
    }
  })

  it('clamps a corrupt restored step instead of blanking the wizard', () => {
    renderWizard()
    act(() => studioStateRef.setWizardStep(99))
    expect(screen.getByRole('heading', { name: 'Check and generate' })).toBeInTheDocument()
  })
})

// ── Saved-lessons overlay ("My lessons") ─────────────────────────────────────
// The TRIGGER lives in the studio header's utility row (one navigation cluster
// per page), so the wizard takes the open state as a prop and renders only the
// panel. These tests drive that prop directly.

describe('LessonPlanWizard — My lessons panel', () => {
  it('renders no trigger of its own — the header owns it', () => {
    renderWizard()
    expect(screen.queryByRole('button', { name: /my lessons/i })).not.toBeInTheDocument()
  })

  it('is closed unless the studio says it is open', () => {
    renderWizard()
    expect(screen.queryByRole('dialog', { name: /your progress/i })).not.toBeInTheDocument()
  })

  it('opens when the studio passes progressOpen', () => {
    renderWizard({ extra: { progressOpen: true, onCloseProgress: vi.fn() } })
    expect(screen.getByRole('dialog', { name: /your progress/i })).toBeInTheDocument()
  })

  it('explains what to do when no class/subject is chosen yet', () => {
    renderWizard({ extra: { progressOpen: true, onCloseProgress: vi.fn() } })
    expect(screen.getByText(/pick a class and subject/i)).toBeInTheDocument()
  })

  it('asks the studio to close it on Escape', () => {
    const onCloseProgress = vi.fn()
    renderWizard({ extra: { progressOpen: true, onCloseProgress } })
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(onCloseProgress).toHaveBeenCalled()
  })
})

// ── Horizontal stepper (StudioStepper) ────────────────────────────────────────

describe('LessonPlanWizard — horizontal stepper', () => {
  const stepper = () => screen.getByRole('navigation', { name: /lesson plan steps/i })

  it('renders one StudioStepper with the three short labels', () => {
    renderWizard()
    const nav = stepper()
    expect(within(nav).getAllByRole('button').map((b) => b.textContent.replace(/^\d/, '')))
      .toEqual(['Setup', 'Topic', 'Check'])
  })

  it('marks the active step and disables unreachable steps', () => {
    renderWizard()
    const nav = stepper()
    expect(within(nav).getByRole('button', { name: 'Setup' })).toHaveAttribute('aria-current', 'step')
    expect(within(nav).getByRole('button', { name: 'Check' })).toBeDisabled()
  })

  it('navigates back to a visited step on click', () => {
    renderWizard()
    completeStep1(); next()
    expect(screen.getByRole('heading', { name: 'Topic and lesson' })).toBeInTheDocument()
    fireEvent.click(within(stepper()).getByRole('button', { name: 'Setup' }))
    expect(screen.getByRole('heading', { name: 'Lesson setup' })).toBeInTheDocument()
  })
})

// ── The next lesson of the scheme ────────────────────────────────────────────

describe('LessonPlanWizard — next in the scheme', () => {
  it('offers it on the Topic step and puts it on the form when asked', () => {
    const onUseSchemeOffer = vi.fn()
    const schemeOffer = { week: 3, topic: '4.1 Numbers', subtopic: '4.1.1 Counting' }
    renderWizard({ extra: { schemeOffer, onUseSchemeOffer } })
    completeStep1(); next()
    expect(screen.getByText(/next in your scheme, week 3/i)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /use this topic/i }))
    expect(onUseSchemeOffer).toHaveBeenCalledWith(schemeOffer)
  })
})

// ── "Set up for you" card (single-source rule) ───────────────────────────────

describe('LessonPlanWizard — Set up for you card', () => {
  const chipLabels = () => [...document.querySelectorAll('.zx-chip')].map((el) => el.textContent)

  it('derives its chips from the LIVE form state, so a changed subject updates the card', () => {
    renderWizard({ extra: { appliedContext: true, setupCard: { title: 'Set up for you: this week’s lesson', weekNumber: 11 } } })
    completeStep1()
    expect(chipLabels()).toEqual(['Week 11', 'Grade 4', 'Grade4 Math', '✓ CBC curriculum'])
    // Change the class in the form — subject clears, then pick the Grade 3 one.
    fireEvent.change(document.getElementById('ldf-grade'), { target: { value: 'Grade 3' } })
    fireEvent.change(document.getElementById('ldf-subject'), { target: { value: 'Grade3 Math' } })
    // The card followed the form: no stale "Grade 4 / Grade4 Math" chips.
    expect(chipLabels()).toEqual(['Week 11', 'Grade 3', 'Grade3 Math', '✓ CBC curriculum'])
  })

  it('does not render when no context was applied', () => {
    renderWizard()
    completeStep1()
    expect(screen.queryByText(/set up for you/i)).not.toBeInTheDocument()
  })

  it('only renders on the setup step', () => {
    renderWizard({ extra: { appliedContext: true, setupCard: { title: 'Set up for you: this week’s lesson', weekNumber: 11 } } })
    completeStep1(); next()
    expect(screen.queryByText(/set up for you/i)).not.toBeInTheDocument()
  })

  it('dismisses via the × button', () => {
    const onDismissPlanContext = vi.fn()
    renderWizard({ extra: { appliedContext: true, onDismissPlanContext } })
    completeStep1()
    fireEvent.click(screen.getByRole('button', { name: /dismiss suggestion/i }))
    expect(onDismissPlanContext).toHaveBeenCalledTimes(1)
  })

  // ── One curriculum affordance at a time ──
  // The card already carries the "✓ CBC curriculum" chip and a Change action,
  // so the setup step's own curriculum row stands down while it is on screen.
  // Both Change controls open the SAME picker: if the card's did anything
  // else, hiding the row would leave no way to change curriculum at all.

  it('suppresses the setup step\'s curriculum row while the card is showing', () => {
    renderWizard({ extra: { appliedContext: true } })
    completeStep1()
    expect(screen.queryByRole('button', { name: /change curriculum/i })).not.toBeInTheDocument()
  })

  it('restores the curriculum row once the card is gone', () => {
    renderWizard()
    completeStep1()
    expect(screen.getByRole('button', { name: /change curriculum/i })).toBeInTheDocument()
  })

  it('Change re-opens the curriculum picker', () => {
    renderWizard({ extra: { appliedContext: true } })
    completeStep1()
    fireEvent.click(screen.getByRole('button', { name: 'Change' }))
    expect(screen.getByRole('radio', { name: /previous curriculum/i })).toBeInTheDocument()
    // The class and subject the teacher already chose stay on screen — Change
    // was about the curriculum, not about clearing the form under it.
    expect(document.getElementById('ldf-grade')).toBeTruthy()
  })
})

// ── Teaching Profile mapping notice ──────────────────────────────────────────

describe('LessonPlanWizard — mapping notice', () => {
  it('renders the amber warning line with the Teaching Profile link on step 1', () => {
    renderWizard({ extra: { mappingNotice: 'Grade "Baby Class" could not be matched.' } })
    expect(screen.getByText(/could not be selected automatically/i)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /review teaching profile/i })).toHaveAttribute(
      'href',
      '/settings/teaching-profile',
    )
  })
})

// ── Focus management ──────────────────────────────────────────────────────────

describe('LessonPlanWizard — focus moves to the step heading on navigation', () => {
  it('focuses the new step heading after Next', () => {
    renderWizard()
    completeStep1()
    next()
    const heading = screen.getByRole('heading', { name: 'Topic and lesson' })
    expect(document.activeElement).toBe(heading)
  })
})
