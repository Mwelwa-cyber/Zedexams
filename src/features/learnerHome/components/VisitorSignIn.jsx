/**
 * The way in for somebody using the public learner pages without an account.
 * Every link names the page they are on, so signing in or joining brings them
 * back to it (utils/returnTo.js).
 */
import { Link, useLocation } from 'react-router-dom'
import { joinLink } from '../../../utils/returnTo'
import './visitorSignIn.css'

function useJoinLinks() {
  const { pathname, search } = useLocation()
  const here = `${pathname}${search}`
  return { signIn: joinLink('/login', here), join: joinLink('/register', here) }
}

/** The side menu's two buttons (computer). */
export function VisitorSideButtons() {
  const { signIn, join } = useJoinLinks()
  return (
    <div className="zs-visitor-side">
      <Link to={join} className="lhx-btn lhx-btn-second lhx-btn-block lhx-btn-sm">Create free account</Link>
      <Link to={signIn} className="lhx-btn lhx-btn-quiet lhx-btn-block lhx-btn-sm">Sign in</Link>
    </div>
  )
}

/** The logo and one small Sign in, at the top of the page (phone). */
export function VisitorTopRow() {
  const { signIn } = useJoinLinks()
  return (
    <header className="zs-visitor-top">
      <Link to="/" aria-label="ZedExams home"><img src="/zedexams-logo.webp?v=2" alt="" height="30" /></Link>
      <Link to={signIn} className="lhx-btn lhx-btn-second lhx-btn-sm">Sign in</Link>
    </header>
  )
}
