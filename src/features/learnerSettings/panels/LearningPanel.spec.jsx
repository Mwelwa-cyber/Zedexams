/**
 * LearningPanel.spec — only controls something reads, and a subject pick the
 * learner can change after setup.
 */
import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'

let mockGrade = 7
const updateProfileFields = vi.fn().mockResolvedValue(undefined)
vi.mock('../../../contexts/AuthContext', () => ({
  useAuth: () => ({ userProfile: { id: 'u1', grade: mockGrade, learnerSubjects: ['english'] }, updateProfileFields }),
}))
vi.mock('../../../shared/components/LanguageToggle', () => ({ default: () => null }))

import LearningPanel from './LearningPanel'
import { SettingsSaveProvider } from '../components/SaveContext'

const section = { id: 'learning', label: 'Learning', icon: () => null, tone: 'purple' }

describe('LearningPanel', () => {
  it('draws no control that nothing reads', () => {
    render(<SettingsSaveProvider><LearningPanel section={section} /></SettingsSaveProvider>)
    for (const dead of ['Quiz difficulty', 'Default quiz mode', 'Timed quizzes', 'Text-to-speech', 'Reading speed', 'Auto-advance lessons']) {
      expect(screen.queryByText(dead)).toBeNull()
    }
  })

  it('draws no language section while English is the only finished language', () => {
    render(<SettingsSaveProvider><LearningPanel section={section} /></SettingsSaveProvider>)
    expect(screen.queryByText(/language/i)).toBeNull()
  })

  it('changes the subjects picked at setup', async () => {
    render(<SettingsSaveProvider><LearningPanel section={section} /></SettingsSaveProvider>)
    expect(screen.getByRole('switch', { name: /^English/ })).toHaveAttribute('aria-checked', 'true')
    fireEvent.click(screen.getByRole('switch', { name: /^Mathematics/ }))
    await waitFor(() => expect(updateProfileFields).toHaveBeenCalled(), { timeout: 2000 })
    expect(updateProfileFields.mock.calls[0][0]).toEqual({ learnerSubjects: ['english', 'mathematics'] })
  })

  it('shows a learner their own grade when it has not opened yet', () => {
    mockGrade = '12'
    render(<SettingsSaveProvider><LearningPanel section={section} /></SettingsSaveProvider>)
    expect(screen.getByRole('option', { name: 'Grade 12 (coming soon)' }).selected).toBe(true)
    expect(screen.getByRole('option', { name: 'Grade 7' })).toBeInTheDocument()
    mockGrade = 7
  })
})
