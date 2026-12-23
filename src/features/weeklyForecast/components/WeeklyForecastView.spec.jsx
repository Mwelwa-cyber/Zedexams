import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import WeeklyForecastView from './WeeklyForecastView'

describe('WeeklyForecastView heading', () => {
  it.each([['G4', 'Grade 4'], ['F1', 'Form 1'], ['ECE_N', 'Nursery'], ['5', 'Grade 5']])('names level %s as %s', (grade, label) => {
    render(<WeeklyForecastView forecast={{ header: { grade, subject: 'Mathematics', term: 1, year: 2026 }, days: [] }} />)
    expect(screen.getByText(`${label} MATHEMATICS Weekly Forecast`)).toBeInTheDocument()
  })
})
