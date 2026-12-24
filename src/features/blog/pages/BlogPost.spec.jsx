import { describe, expect, it, vi } from 'vitest'
import { createEvent, fireEvent, render, screen } from '@testing-library/react'
import { HelmetProvider } from 'react-helmet-async'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'

vi.mock('../../../contexts/AuthContext', () => ({ useAuth: () => ({ currentUser: null, userProfile: null }) }))

import BlogPost from './BlogPost'
import { listAllPosts } from '../services/blogPosts'

function Where() {
  return <p data-testid="where">{useLocation().pathname}</p>
}
function open(slug) {
  return render(
    <HelmetProvider>
      <MemoryRouter initialEntries={[`/blog/${slug}`]}>
        <Where />
        <Routes>
          <Route path="/blog/:slug" element={<BlogPost />} />
          <Route path="*" element={null} />
        </Routes>
      </MemoryRouter>
    </HelmetProvider>,
  )
}
const where = () => screen.getByTestId('where').textContent

/** Clicks a link and says whether the app kept the click for itself. */
function click(link, init) {
  const event = createEvent.click(link, { button: 0, ...init })
  let taken
  // jsdom cannot follow a link, so stop it after the page has had its say.
  const after = (e) => { taken = e.defaultPrevented; e.preventDefault() }
  window.addEventListener('click', after)
  fireEvent(link, event)
  window.removeEventListener('click', after)
  return taken
}

const LEARNER = 'ecz-grade-7-past-papers-guide'
const bodyLink = () => document.querySelector('.blog-prose a[href="/papers"]')

describe('links inside a blog post', () => {
  it('open inside the app on a plain click', () => {
    open(LEARNER)
    expect(click(bodyLink())).toBe(true)
    expect(where()).toBe('/papers')
  })

  it('are left to the browser for a new tab, a file, a download, another site or a place on the page', () => {
    open(LEARNER)
    const link = bodyLink()
    for (const init of [{ ctrlKey: true }, { metaKey: true }, { shiftKey: true }, { button: 1 }]) {
      expect(click(link, init)).toBe(false)
    }
    link.setAttribute('target', '_blank')
    expect(click(link)).toBe(false)
    link.removeAttribute('target')
    link.setAttribute('download', '')
    expect(click(link)).toBe(false)
    link.removeAttribute('download')
    for (const href of ['/files/plan.pdf', 'https://www.exams-council.org.zm/', `#top`]) {
      link.setAttribute('href', href)
      // The test page itself sits at "/", which is where "#top" points.
      expect(click(link)).toBe(false)
    }
    expect(where()).toBe(`/blog/${LEARNER}`)
  })
})

describe('the end of a post', () => {
  it('sends a learner or parent to past papers', () => {
    open(LEARNER)
    expect(screen.getByRole('link', { name: 'Try a Grade 7 past paper free' })).toHaveAttribute('href', '/papers')
  })
  it('sends a teacher to the teacher page', () => {
    open('class-register-on-your-phone')
    expect(screen.getByRole('link', { name: 'Make a lesson plan free' })).toHaveAttribute('href', '/teachers')
  })
})

describe('what the posts tell people', () => {
  it('names no page or button the site does not have', () => {
    for (const post of listAllPosts()) {
      expect(post.body, post.slug).not.toMatch(/quizzes hub|explain this answer|grade hub|\/dashboard|topic chip|Grades 4–7/i)
    }
  })
})
