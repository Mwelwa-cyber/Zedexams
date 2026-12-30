import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import TeachingProfileWizard from './TeachingProfileWizard'

const updateProfileFields = vi.hoisted(() => vi.fn())
vi.mock('../../../../contexts/AuthContext', () => ({
  useAuth: vi.fn(() => ({
    currentUser: { uid: 'uid-1' },
    userProfile: { school: 'Maluba Primary School', displayName: 'Grace Phiri' },
    updateProfileFields,
  })),
}))

const svc = vi.hoisted(() => ({
  addAssignment: vi.fn(),
  removeAssignment: vi.fn(),
  setDefaultAssignment: vi.fn(),
  saveTeachingProfile: vi.fn(),
}))
vi.mock('../../../../utils/teachingProfileService', () => svc)

// The assignment modal embeds StudioCurriculumSelector, whose data layer
// (curriculumDataService → syllabusKbService) imports firebase/config. Stub the
// syllabi source so the import chain stays firebase-free; an empty catalog is
// fine — these tests don't drive the cascade.
vi.mock('../../../../utils/syllabusKbService', () => ({
  getMergedSyllabi: vi.fn(() => Promise.resolve({})),
}))

const CONTEXT = {
  status: 'ok',
  academicYear: 2026,
  isClosed: false,
  termName: 'Second Term',
  weekNumber: 2,
  weekBeginningLabel: '11 May 2026',
  weekEndingLabel: '15 May 2026',
  nextTerm: { termName: 'Third Term', openLabel: '7 September 2026' },
}
const ASSIGN = [{ id: 'a1', grade: 'G4', subject: 'mathematics', className: '', curriculumType: 'cbc', isActive: true }]

function renderWizard(props = {}) {
  return render(
    <MemoryRouter>
      <TeachingProfileWizard
        uid="uid-1"
        initialProfile={{}}
        initialAssignments={ASSIGN}
        context={CONTEXT}
        onClose={vi.fn()}
        onComplete={vi.fn()}
        {...props}
      />
    </MemoryRouter>,
  )
}

describe('TeachingProfileWizard', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    updateProfileFields.mockResolvedValue()
    svc.setDefaultAssignment.mockResolvedValue()
    svc.saveTeachingProfile.mockResolvedValue({})
  })

  it('opens on the school when the name is known, with the stepper', () => {
    renderWizard()
    expect(screen.getByText('Tell us about your school')).toBeInTheDocument()
    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })

  it('blocks Next until the school has a name and a level', () => {
    renderWizard({ initialProfile: {} })
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    expect(screen.getByRole('alert')).toHaveTextContent(/school’s name, and choose its level/i)
    // Still on the same step.
    expect(screen.getByText('Tell us about your school')).toBeInTheDocument()
  })

  it('resumes at the review step when school + assignments already exist', () => {
    renderWizard({ initialProfile: { schoolLevel: 'primary', academicYear: '2026' } })
    // Earliest incomplete required step → Review & default, not the first one.
    expect(screen.getByText('Choose your default teaching view')).toBeInTheDocument()
  })

  it('on exit with saved assignments, reassures they are already saved', async () => {
    const onClose = vi.fn()
    renderWizard({ onClose })
    fireEvent.click(screen.getByRole('button', { name: 'Exit setup' }))
    expect(await screen.findByText(/have already been saved/i)).toBeInTheDocument()
    // "Finish later" closes; "Continue setup" keeps the wizard.
    fireEvent.click(screen.getByRole('button', { name: 'Finish later' }))
    await waitFor(() => expect(onClose).toHaveBeenCalled())
  })

  it('one Escape closes the dialog on top, not the wizard as well', async () => {
    const onClose = vi.fn()
    renderWizard({ initialAssignments: [], onClose })
    fireEvent.change(screen.getByLabelText('School level'), { target: { value: 'primary' } })
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    fireEvent.click((await screen.findAllByRole('button', { name: /add .*(assignment|class|subject)/i }))[0])
    await waitFor(() => expect(screen.getAllByRole('dialog')).toHaveLength(2))
    fireEvent.keyDown(document, { key: 'Escape' })
    await waitFor(() => expect(screen.getAllByRole('dialog')).toHaveLength(1))
    expect(screen.getByText('What do you teach?')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Finish later' })).toBeNull()
    expect(onClose).not.toHaveBeenCalled()
  })

  it('asks for the name first in a new setup, and will not go on without it', async () => {
    renderWizard({ fromStart: true })
    const name = screen.getByLabelText(/Full name/)
    expect(name).toHaveValue('Grace Phiri')
    fireEvent.change(name, { target: { value: ' ' } })
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    expect(screen.getByRole('alert')).toHaveTextContent('Type your name.')
    fireEvent.change(name, { target: { value: 'Mrs Grace Phiri' } })
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    expect(screen.getByText('Tell us about your school')).toBeInTheDocument()
  })

  it('walks all five steps and saves the name and an active, onboarded profile', async () => {
    const onComplete = vi.fn()
    renderWizard({ fromStart: true, onComplete })
    fireEvent.change(screen.getByLabelText(/Full name/), { target: { value: 'Mrs Grace Phiri' } })
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    // School → choose level, then Next.
    fireEvent.change(screen.getByLabelText('School level'), { target: { value: 'primary' } })
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    // Teaching (assignment already present) → Next.
    expect(await screen.findByText('What do you teach?')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    // Current term → Next.
    expect(await screen.findByText('Confirm your current teaching period')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    // Review → Save.
    expect(await screen.findByText('Choose your default teaching view')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Save Teaching Profile/i }))

    await waitFor(() =>
      expect(svc.saveTeachingProfile).toHaveBeenCalledWith(
        'uid-1',
        expect.objectContaining({
          profileStatus: 'active',
          onboardingCompleted: true,
          calendarSource: 'national',
          defaultAssignmentId: 'a1',
        }),
      ),
    )
    expect(svc.setDefaultAssignment).toHaveBeenCalledWith('uid-1', 'a1', ['a1'])
    await waitFor(() => expect(onComplete).toHaveBeenCalledWith({ assignment: ASSIGN[0] }))
    expect(updateProfileFields).toHaveBeenCalledWith({ displayName: 'Mrs Grace Phiri' })
  })
})
