import { describe, it, expect, vi, beforeEach } from 'vitest'
import { useState } from 'react'
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react'

// Mock the client wrapper so the editor never touches firebase/config and we
// can assert exactly what it asks the AI to do.
const { mockRevise, lock } = vi.hoisted(() => ({ mockRevise: vi.fn(), lock: { held: false } }))
vi.mock('../../../utils/reviseLessonSection', () => ({
  reviseLessonSection: mockRevise,
  messageFromReviseError: (e) => e?.message || 'failed',
}))
// The AI edit now routes through useAiOperationLock. Mock it to a deterministic
// passthrough (runs the action with a fixed key, returns {ok,data}) so these
// tests stay about the editor, not the module-level lock's cross-test state.
// mockRevise still receives the payload (+ the fixed idempotencyKey).
vi.mock('../../../hooks/useAiOperationLock', () => ({
  useAiOperationLock: () => ({
    run: async ({ action }) => {
      if (lock.held) return { ok: false, reason: 'locked' }
      try {
        return { ok: true, data: await action('11111111-1111-4111-8111-111111111111') }
      } catch (error) {
        return { ok: false, reason: 'error', error }
      }
    },
    isRunning: false,
    otherTabRunning: false,
    clear: () => {},
  }),
}))

import LessonPlanEditor from './LessonPlanEditor'

function samplePlan() {
  return {
    generalCompetences: ['Communication', 'Critical Thinking'],
    specificCompetence: '4.3.1 Manage resources',
    lessonGoal: 'Identify the parts of a plant.',
    rationale: 'This lesson matters because...',
    references: ['Syllabus p. 12'],
    learningEnvironment: { natural: 'garden', artificial: 'classroom', technological: 'tablet' },
    materials: ['chart', 'real leaves'],
    stages: [
      {
        name: 'INTRODUCTION',
        durationMinutes: 5,
        teacherActivities: ['Ask learners about plants'],
        learnerActivities: ['Share what they know'],
        assessmentCriteria: ['Names one plant'],
      },
    ],
    remedialWork: 'Revisit with simpler examples.',
  }
}

describe('LessonPlanEditor — manual editing', () => {
  beforeEach(() => mockRevise.mockReset())

  it('renders the plan body fields and stage editor', () => {
    render(<LessonPlanEditor planJson={samplePlan()} curriculumMode="cbc" context={{}} onChange={() => {}} />)
    expect(screen.getByDisplayValue('Identify the parts of a plant.')).toBeInTheDocument()
    expect(screen.getByDisplayValue('INTRODUCTION')).toBeInTheDocument()
    expect(screen.getByText('Lesson Progression')).toBeInTheDocument()
    // Learner column label follows CBC terminology.
    expect(screen.getByText("Learners' Activities")).toBeInTheDocument()
  })

  it('uses "Pupils" terminology for the previous curriculum', () => {
    render(<LessonPlanEditor planJson={samplePlan()} curriculumMode="previous" context={{}} onChange={() => {}} />)
    expect(screen.getByText("Pupils' Activities")).toBeInTheDocument()
  })

  it('propagates a manual prose edit through onChange', () => {
    const onChange = vi.fn()
    render(<LessonPlanEditor planJson={samplePlan()} curriculumMode="cbc" context={{}} onChange={onChange} />)
    fireEvent.change(screen.getByDisplayValue('Identify the parts of a plant.'), {
      target: { value: 'Describe the parts of a plant.' },
    })
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ lessonGoal: 'Describe the parts of a plant.' }))
  })

  it('omits fields the plan does not contain', () => {
    const plan = { lessonGoal: 'Goal only', stages: [] }
    render(<LessonPlanEditor planJson={plan} curriculumMode="cbc" context={{}} onChange={() => {}} />)
    expect(screen.queryByText('Rationale')).not.toBeInTheDocument()
    // Lesson Goal is a core field, always shown.
    expect(screen.getByDisplayValue('Goal only')).toBeInTheDocument()
  })

  it('writes both stage field families when a stage activity changes', () => {
    const onChange = vi.fn()
    render(<LessonPlanEditor planJson={samplePlan()} curriculumMode="cbc" context={{}} onChange={onChange} />)
    fireEvent.change(screen.getByDisplayValue('Ask learners about plants'), {
      target: { value: 'Ask learners to name plants' },
    })
    const next = onChange.mock.calls.at(-1)[0]
    const stage = next.stages[0]
    expect(stage.teacherActivities).toEqual(['Ask learners to name plants'])
    // String mirror kept in sync for the preview renderer.
    expect(stage.teacher).toBe('Ask learners to name plants')
  })

  it('names the stage on each activity box, so two stages do not sound the same', () => {
    render(<LessonPlanEditor planJson={samplePlan()} curriculumMode="cbc" context={{}} onChange={() => {}} />)
    const stageName = samplePlan().stages[0].name
    expect(screen.getByRole('textbox', { name: new RegExp(`${stageName}.*Teacher's Activities, item 1`, 'i') }))
      .toHaveValue('Ask learners about plants')
  })
})

describe('LessonPlanEditor — undo', () => {
  function plan3() {
    const stage = (name) => ({ name, durationMinutes: 5, teacherActivities: [`${name} teacher`], learnerActivities: [], assessmentCriteria: [] })
    return { lessonGoal: 'Goal', materials: ['chart', 'leaves', 'soil'], stages: [stage('ONE'), stage('TWO'), stage('THREE')] }
  }
  let latest
  function Host() {
    const [plan, setPlan] = useState(plan3())
    latest = plan
    return <LessonPlanEditor planJson={plan} curriculumMode="cbc" context={{}} onChange={setPlan} />
  }
  const names = () => screen.getAllByPlaceholderText(/stage name/i).map((el) => el.value)

  it('puts a removed stage back at its place, keeping what was typed since', () => {
    render(<Host />)
    fireEvent.click(screen.getAllByRole('button', { name: 'Remove stage' })[1])
    expect(names()).toEqual(['ONE', 'THREE'])
    fireEvent.change(screen.getByDisplayValue('THREE'), { target: { value: 'LAST' } })
    expect(screen.getByRole('status')).toHaveTextContent('Stage removed.')
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
    expect(names()).toEqual(['ONE', 'TWO', 'LAST'])
    expect(latest.stages[1].teacherActivities).toEqual(['TWO teacher'])
    expect(screen.queryByRole('button', { name: 'Undo' })).not.toBeInTheDocument()
  })

  it('puts a removed list item back, in a field and in a stage', () => {
    render(<Host />)
    const soil = screen.getByDisplayValue('leaves').closest('.flex')
    fireEvent.click(soil.querySelector('[aria-label="Remove item"]'))
    expect(latest.materials).toEqual(['chart', 'soil'])
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
    expect(latest.materials).toEqual(['chart', 'leaves', 'soil'])

    const row = screen.getByDisplayValue('TWO teacher').closest('.flex')
    fireEvent.click(row.querySelector('[aria-label="Remove item"]'))
    expect(latest.stages[1].teacherActivities).toEqual([])
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
    expect(latest.stages[1].teacherActivities).toEqual(['TWO teacher'])
  })
})

describe('LessonPlanEditor — lesson details', () => {
  it('shows the printed details here and sends only what changed', () => {
    const onDetailsChange = vi.fn()
    render(
      <LessonPlanEditor
        planJson={samplePlan()}
        onChange={() => {}}
        details={{ teacherName: 'J. Mwansa', grade: 'Grade 5', date: '2027-01-11', duration: '40' }}
        onDetailsChange={onDetailsChange}
      />,
    )
    expect(screen.getByLabelText('Teacher')).toHaveValue('J. Mwansa')
    expect(screen.getByLabelText('Date')).toHaveValue('2027-01-11')
    fireEvent.change(screen.getByLabelText('Class'), { target: { value: 'Grade 5A' } })
    expect(onDetailsChange).toHaveBeenLastCalledWith({ klass: 'Grade 5A' })
    fireEvent.change(screen.getByLabelText('Boys'), { target: { value: '21 boys' } })
    expect(onDetailsChange).toHaveBeenLastCalledWith({ boys: '21' })
    // The old note sent teachers to a sidebar that is not there.
    expect(screen.queryByText(/sidebar/i)).not.toBeInTheDocument()
  })

  it('shows no card where the details cannot be changed', () => {
    render(<LessonPlanEditor planJson={samplePlan()} onChange={() => {}} />)
    expect(screen.queryByText('Lesson details')).not.toBeInTheDocument()
  })
})

describe('LessonPlanEditor — typing in a stage', () => {
  // The editor is controlled by its parent, so what matters is what comes back.
  function Host() {
    const [plan, setPlan] = useState(samplePlan())
    return <LessonPlanEditor planJson={plan} curriculumMode="cbc" context={{}} onChange={setPlan} />
  }

  it('keeps a space typed at the end of a stage name and an activity', () => {
    render(<Host />)
    fireEvent.change(screen.getByDisplayValue('INTRODUCTION'), { target: { value: 'CLASS ' } })
    expect(screen.getByPlaceholderText(/stage name/i).value).toBe('CLASS ')
    fireEvent.change(screen.getByDisplayValue('Ask learners about plants'), { target: { value: 'Ask ' } })
    expect(screen.getByPlaceholderText('Ask learners to…').value).toBe('Ask ')
  })

  it('"Add item" adds an empty row to a stage list', () => {
    render(<Host />)
    const addButtons = screen.getAllByRole('button', { name: 'Add item' })
    const before = screen.getAllByPlaceholderText('Learner correctly…').length
    fireEvent.click(addButtons[addButtons.length - 1])
    expect(screen.getAllByPlaceholderText('Learner correctly…')).toHaveLength(before + 1)
  })
})

describe('LessonPlanEditor — AI editing', () => {
  beforeEach(() => mockRevise.mockReset())

  it('calls reviseLessonSection with the section + modifier and applies returned text', async () => {
    mockRevise.mockResolvedValue({ text: 'Polished goal.' })
    const onChange = vi.fn()
    render(<LessonPlanEditor planJson={{ lessonGoal: 'rough goal', stages: [] }}
      curriculumMode="cbc" context={{ grade: 'Grade 4' }} onChange={onChange} />)

    fireEvent.click(screen.getByRole('button', { name: /edit with ai/i }))
    fireEvent.click(screen.getByRole('button', { name: 'Polish' }))

    await waitFor(() => expect(mockRevise).toHaveBeenCalledTimes(1))
    expect(mockRevise).toHaveBeenCalledWith(expect.objectContaining({
      sectionLabel: 'Lesson Goal',
      kind: 'text',
      curriculumMode: 'cbc',
      modifier: 'polish',
      current: 'rough goal',
    }))
    await waitFor(() => expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ lessonGoal: 'Polished goal.' })))
  })

  it('applies an AI list rewrite to a stage activity list', async () => {
    mockRevise.mockResolvedValue({ items: ['Ask a hook question', 'Show a picture'] })
    const onChange = vi.fn()
    render(<LessonPlanEditor planJson={samplePlan()} curriculumMode="cbc" context={{}} onChange={onChange} />)

    // Open AI on the first list (General Competences) and rewrite it.
    const aiButtons = screen.getAllByRole('button', { name: /edit with ai/i })
    fireEvent.click(aiButtons[0])
    // The just-opened panel is the only one with quick-action chips visible.
    fireEvent.click(screen.getByRole('button', { name: 'Rewrite' }))

    await waitFor(() => expect(mockRevise).toHaveBeenCalledTimes(1))
    expect(mockRevise.mock.calls[0][0]).toEqual(expect.objectContaining({ kind: 'list', modifier: 'rewrite' }))
    await waitFor(() => {
      const next = onChange.mock.calls.at(-1)[0]
      expect(next.generalCompetences).toEqual(['Ask a hook question', 'Show a picture'])
    })
  })

  it('shows a message and does not call onChange when the AI returns nothing', async () => {
    mockRevise.mockResolvedValue({ text: '' })
    const onChange = vi.fn()
    render(<LessonPlanEditor planJson={{ lessonGoal: 'g', stages: [] }} curriculumMode="cbc" context={{}} onChange={onChange} />)
    fireEvent.click(screen.getByRole('button', { name: /edit with ai/i }))
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Rewrite' }))
    })
    await waitFor(() => expect(screen.getByText(/returned nothing/i)).toBeInTheDocument())
    expect(onChange).not.toHaveBeenCalled()
  })

  it('says so when another AI edit holds the lock', async () => {
    lock.held = true
    try {
      render(<LessonPlanEditor planJson={{ lessonGoal: 'g', stages: [] }} onChange={() => {}} />)
      fireEvent.click(screen.getByRole('button', { name: /edit with ai/i }))
      await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Polish' })) })
      expect(screen.getByText(/another edit is still running/i)).toBeInTheDocument()
      expect(mockRevise).not.toHaveBeenCalled()
    } finally {
      lock.held = false
    }
  })
})

describe('LessonPlanEditor — a slow AI edit on a stage', () => {
  beforeEach(() => mockRevise.mockReset())

  const twoStages = () => ({
    lessonGoal: 'Goal',
    stages: [
      { name: 'ONE', durationMinutes: 5, teacherActivities: ['old one'], content: 'first column' },
      { name: 'TWO', durationMinutes: 10, teacherActivities: ['old two'], content: 'second column' },
    ],
  })

  function Harness({ spy }) {
    const [plan, setPlan] = useState(twoStages)
    return <LessonPlanEditor planJson={plan} onChange={(next) => { spy(next); setPlan(next) }} />
  }

  // Starts an AI rewrite of stage ONE's teacher activities and returns its answer.
  function startEdit(spy) {
    let answer
    mockRevise.mockReturnValue(new Promise((resolve) => { answer = resolve }))
    render(<Harness spy={spy} />)
    // [0] is the Lesson Goal; [1] is stage ONE's teacher activities.
    fireEvent.click(screen.getAllByRole('button', { name: /edit with ai/i })[1])
    fireEvent.click(screen.getByRole('button', { name: 'Rewrite' }))
    return (value) => act(async () => { answer(value) })
  }

  it('keeps what was typed while it was running', async () => {
    const spy = vi.fn()
    const answer = startEdit(spy)
    await waitFor(() => expect(mockRevise).toHaveBeenCalled())
    fireEvent.change(screen.getByDisplayValue('ONE'), { target: { value: 'STARTER' } })
    fireEvent.change(screen.getByDisplayValue('old two'), { target: { value: 'typed two' } })
    await answer({ items: ['new one'] })
    const { stages } = spy.mock.calls.at(-1)[0]
    expect(stages[0]).toMatchObject({ name: 'STARTER', teacherActivities: ['new one'] })
    expect(stages[1].teacherActivities).toEqual(['typed two'])
  })

  it('follows its stage when the stage moves, extra columns included', async () => {
    const spy = vi.fn()
    const answer = startEdit(spy)
    await waitFor(() => expect(mockRevise).toHaveBeenCalled())
    fireEvent.click(screen.getAllByTitle('Move stage down')[0])
    await answer({ items: ['new one'] })
    const { stages } = spy.mock.calls.at(-1)[0]
    expect(stages.map((s) => s.name)).toEqual(['TWO', 'ONE'])
    expect(stages.map((s) => s.content)).toEqual(['second column', 'first column'])
    expect(stages[0].teacherActivities).toEqual(['old two'])
    expect(stages[1].teacherActivities).toEqual(['new one'])
  })

  it('is dropped when its stage was removed', async () => {
    const spy = vi.fn()
    const answer = startEdit(spy)
    await waitFor(() => expect(mockRevise).toHaveBeenCalled())
    fireEvent.click(screen.getAllByTitle('Remove stage')[0])
    await answer({ items: ['new one'] })
    const { stages } = spy.mock.calls.at(-1)[0]
    expect(stages).toHaveLength(1)
    expect(stages[0]).toMatchObject({ name: 'TWO', teacherActivities: ['old two'] })
  })

  // Preview closes the editor; the AI answer arrives after that.
  async function answerAfterClosing(latest) {
    const spy = vi.fn()
    let answer
    mockRevise.mockReturnValue(new Promise((resolve) => { answer = resolve }))
    const plan = twoStages()
    const { unmount } = render(
      <LessonPlanEditor planJson={plan} onChange={spy} latestPlan={() => latest(plan)} />,
    )
    fireEvent.click(screen.getAllByRole('button', { name: /edit with ai/i })[1])
    fireEvent.click(screen.getByRole('button', { name: 'Rewrite' }))
    await waitFor(() => expect(mockRevise).toHaveBeenCalled())
    unmount()
    await act(async () => { answer({ items: ['new one'] }) })
    return spy
  }

  it('still lands after the editor closed, when the plan is the same one', async () => {
    const spy = await answerAfterClosing((plan) => plan)
    expect(spy.mock.calls.at(-1)[0].stages[0].teacherActivities).toEqual(['new one'])
  })

  it('never puts an old plan back over one that changed after the editor closed', async () => {
    const spy = await answerAfterClosing(() => ({ lessonGoal: 'A new lesson', stages: [] }))
    expect(spy).not.toHaveBeenCalled()
  })
})

describe('LessonPlanEditor — one line of text that wraps', () => {
  it('shows the stage names and the learning environment in full, as one line', () => {
    const onChange = vi.fn()
    render(<LessonPlanEditor planJson={samplePlan()} curriculumMode="cbc" context={{}} onChange={onChange} />)
    for (const value of ['INTRODUCTION', 'garden', 'classroom', 'tablet']) {
      const box = screen.getByDisplayValue(value)
      expect(box.tagName).toBe('TEXTAREA')
      expect(box.parentElement).toHaveClass('lpe-grow')
      expect(box.parentElement).toHaveAttribute('data-value', value)
      expect(fireEvent.keyDown(box, { key: 'Enter' })).toBe(false)
    }
    fireEvent.change(screen.getByLabelText('Learning environment, natural'), { target: { value: 'garden\nand pond' } })
    expect(onChange.mock.calls[0][0].learningEnvironment.natural).toBe('garden and pond')
  })
})
