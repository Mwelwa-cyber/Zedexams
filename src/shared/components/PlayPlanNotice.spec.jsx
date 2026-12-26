import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import PlayPlanNotice from './PlayPlanNotice'

const link = () => screen.queryByRole('link', { name: 'Open Google Play subscriptions' })

describe('PlayPlanNotice', () => {
  it('tells a person with a Google Play plan to cancel it there', () => {
    render(<PlayPlanNotice profile={{ subscriptionProvider: 'google_play', googlePlayAutoRenewing: true }} />)
    expect(screen.getByText(/does not stop by itself/i)).toBeInTheDocument()
    expect(link()).toHaveAttribute('href', 'https://play.google.com/store/account/subscriptions')
  })

  // A website plan can be the running one while an old Google Play plan still renews.
  it('also when another plan is the one running now', () => {
    render(<PlayPlanNotice profile={{ subscriptionProvider: 'lenco', googlePlayAutoRenewing: true }} />)
    expect(link()).toBeInTheDocument()
  })

  it.each([
    ['no plan', {}],
    ['a website plan', { subscriptionProvider: 'lenco' }],
    ['a cancelled Google Play plan', { subscriptionProvider: 'google_play', googlePlayAutoRenewing: false }],
    ['a profile that is not loaded', null],
  ])('draws nothing for %s', (_name, profile) => {
    const { container } = render(<PlayPlanNotice profile={profile} />)
    expect(container).toBeEmptyDOMElement()
  })

  it('asks on a page that cannot know who is reading', () => {
    render(<PlayPlanNotice />)
    expect(screen.getByText(/Do you pay through Google Play\?/)).toBeInTheDocument()
    expect(link()).toBeInTheDocument()
  })
})
