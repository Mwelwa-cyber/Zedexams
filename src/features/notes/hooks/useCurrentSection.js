// src/features/notes/hooks/useCurrentSection.js
//
// Which section of the note the learner is reading: the last heading that has
// passed under the bar at the top. 0 is the part before section 1.
//
// Worked out from where the headings really are, on scroll, so it is right
// going up as well as down. An IntersectionObserver only knows about headings
// that are on the screen, and halfway through a long section there are none.

import { useEffect, useState } from 'react'

// A heading the learner jumped to rests 68px down (reader.css); the line sits
// a little under it.
const LINE = 110

/** @param sections `[{ number, id }]`, the ones on the page now. */
export function useCurrentSection(sections) {
  const [current, setCurrent] = useState(0)

  useEffect(() => {
    if (!sections.length) { setCurrent(0); return undefined }
    let frame = 0
    const read = () => {
      frame = 0
      const doc = document.documentElement
      // At the very end a short last section never reaches the line.
      const atEnd = window.scrollY > 0 && window.innerHeight + window.scrollY >= doc.scrollHeight - 2
      const line = atEnd ? window.innerHeight * 0.6 : LINE
      let now = 0
      for (const s of sections) {
        const top = document.getElementById(s.id)?.getBoundingClientRect().top
        if (top != null && top <= line) now = s.number
      }
      setCurrent(now)
    }
    const ask = () => { if (!frame) frame = requestAnimationFrame(read) }
    read()
    window.addEventListener('scroll', ask, { passive: true })
    window.addEventListener('resize', ask)
    return () => {
      if (frame) cancelAnimationFrame(frame)
      window.removeEventListener('scroll', ask)
      window.removeEventListener('resize', ask)
    }
  }, [sections])

  return current
}
