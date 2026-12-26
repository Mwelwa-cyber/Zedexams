/** What the studio's Home says about each paper: only what is known to be true. */
import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { HomeView } from './AssessmentHomeView.jsx'

const home = (recentPapers, more) => render(
  <HomeView {...more} recentPapers={recentPapers} onNewPaper={vi.fn()} onOpenPaper={vi.fn()} onCreateWithAi={vi.fn()} onTemplate={vi.fn()} onLibrary={vi.fn()} />,
)

describe('HomeView', () => {
  it('never calls a paper ready: its questions have not been checked here', () => {
    home([{ id: 'a', title: 'Maths test', questionCount: 20, totalMarks: 40, duration: 60 }])
    expect(screen.getByText('20 questions · 40 marks · 60 min')).toBeInTheDocument()
    expect(screen.queryByText(/^ready$/i)).toBeNull()
    expect(screen.queryByText(/needs review/i)).toBeNull()
  })

  it('does not say there are no papers while they are still loading', () => {
    home([], { recentLoading: true })
    expect(screen.getByRole('status')).toHaveTextContent('Loading your papers…')
    expect(screen.queryByText(/No papers yet/)).toBeNull()
    expect(screen.queryByText('Recent papers')).toBeNull()
  })

  it('counts one as one, and an empty paper as empty', () => {
    home([{ id: 'a', questionCount: 1, totalMarks: 1 }, { id: 'b', questionCount: 0 }])
    expect(screen.getByText('1 question · 1 mark')).toBeInTheDocument()
    expect(screen.getByText('No questions yet')).toBeInTheDocument()
  })

  it('marks an imported paper that still needs checking', () => {
    home([{ id: 'a', questionCount: 3, importStatus: 'needs_review' }])
    expect(screen.getByText('Needs review')).toBeInTheDocument()
  })
})
