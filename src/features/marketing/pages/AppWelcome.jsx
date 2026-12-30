/**
 * AppWelcome: the first screen of the Android app for somebody who is not
 * signed in. The website's home page is long and is there to explain ZedExams
 * to a visitor; a person who installed the app wants to get in.
 *
 * App.jsx (RootRedirect) shows it on "/" in the app only, so the website never
 * draws it. It fits a 320x568 phone without scrolling, and it names no price
 * and no way of paying (Play rules, test:play-steering-copy). A tablet, an open
 * folding phone and a phone held sideways have a layout of their own
 * (appWelcome.css, smoke:app-welcome). Blop stands there, and on a phone held
 * upright, only where there is room.
 */
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import Logo from '../../../shared/components/Logo'
import BottomSheet from '../../../shared/components/BottomSheet'
import SupportLinks from '../../../shared/components/SupportLinks'
import BlopFriend from '../../../shared/characters/BlopFriend'
import { welcomeShown } from '../../../shared/utils/signedOutPage'
import '../../../shared/styles/learnerTheme.css'
import '../../../shared/styles/learnerPalette.css'
import '../styles/appWelcome.css'

export default function AppWelcome() {
  const [help, setHelp] = useState(false)
  useEffect(welcomeShown, [])
  return (
    <div className="lhx lhx-bare zx-welcome">
      <main className="zx-welcome-in">
        <div className="zx-welcome-top">
          <Logo size="lg" />
          <div className="zx-welcome-blop"><BlopFriend /></div>
          <h1>Past papers, quizzes and notes for Grade 7 learners. Lesson plans and tests for teachers.</h1>
        </div>
        <div className="lhx-btn-stack">
          <Link to="/register" className="lhx-btn lhx-btn-primary">Create account</Link>
          <Link to="/login" className="lhx-btn lhx-btn-second">Sign in</Link>
          <Link to="/papers" className="lhx-btn lhx-btn-quiet zx-welcome-papers">
            Past papers
            <small>Try questions without an account</small>
          </Link>
        </div>
        <nav aria-label="More" className="zx-welcome-more">
          <button type="button" onClick={() => setHelp(true)}>Help</button>
          <Link to="/privacy">Privacy</Link>
          <Link to="/child-safety">Child safety</Link>
        </nav>
      </main>
      <BottomSheet look="learner" open={help} onClose={() => setHelp(false)} title="Help">
        <div className="learner-palette">
          <p className="zx-welcome-help">Can’t sign in, or something is not working? Write to us.</p>
          <SupportLinks className="mt-3" />
        </div>
      </BottomSheet>
    </div>
  )
}
