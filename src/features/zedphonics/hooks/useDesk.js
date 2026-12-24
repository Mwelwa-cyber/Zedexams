import { useLocation } from 'react-router-dom'
import { ADMIN_DESK, TEACHER_DESK, ZEDPHONICS_BASE } from '../lib/paths'

/** What the guide and the cards say about the lessons' own screens. */
const OF_THE_LESSONS = / On (?:our later slides, st shares|the slide they share) one line\./
const whole = (text) => text
const withoutLessons = (text) => text.replace(OF_THE_LESSONS, '')

/**
 * The paths of the teacher's pages, for the address this one is open at. `open` is
 * every teacher's: the lessons, the stories, My class and the phonics notes are not
 * open to them yet, so those pages leave out every way into one, and `worded` every
 * mention of a lesson's screen.
 */
export default function useDesk() {
  const open = !useLocation().pathname.startsWith(ZEDPHONICS_BASE)
  return { open, worded: open ? withoutLessons : whole, ...(open ? TEACHER_DESK : ADMIN_DESK) }
}
