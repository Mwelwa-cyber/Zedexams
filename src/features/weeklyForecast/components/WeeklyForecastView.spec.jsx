import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import WeeklyForecastView from './WeeklyForecastView'
import WeeklyForecastEditableTable from './WeeklyForecastEditableTable'

describe('WeeklyForecastView heading', () => {
  it.each([['G4', 'Grade 4'], ['F1', 'Form 1'], ['ECE_N', 'Nursery'], ['5', 'Grade 5']])('names level %s as %s', (grade, label) => {
    render(<WeeklyForecastView forecast={{ header: { grade, subject: 'Mathematics', term: 1, year: 2026 }, days: [] }} />)
    expect(screen.getByText(`${label} MATHEMATICS Weekly Forecast`)).toBeInTheDocument()
  })
})

describe('WeeklyForecastView paper', () => {
  it('sets its own white paper and dark ink, so Night cannot repaint them', () => {
    const { container } = render(<WeeklyForecastView forecast={{ header: {}, days: [] }} />)
    const paper = container.querySelector('article')
    expect(paper.getAttribute('style')).toMatch(/background: rgb\(255, 255, 255\); color: rgb\(17, 17, 17\)/)
    expect(paper.className).not.toMatch(/bg-white|text-black|theme-/)
  })
})

describe('WeeklyForecastEditableTable', () => {
  it('names every box', () => {
    render(<WeeklyForecastEditableTable forecast={{ header: {}, days: [{ day: 'Monday', topic: 'Sets' }] }} onChange={() => {}} />)
    expect(screen.getByLabelText('TOPIC')).toHaveValue('Sets')
    screen.getAllByRole('textbox').forEach((box) => expect(box).toHaveAccessibleName())
  })
})
