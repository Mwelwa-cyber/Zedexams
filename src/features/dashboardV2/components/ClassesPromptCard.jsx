import { Link } from 'react-router-dom'
import { ArrowRight, UsersRound } from 'lucide-react'

/**
 * Stands where the suggestions go until the teacher has added a class: every
 * suggestion is worked out from the grades and subjects in the Teaching
 * Profile, so without one there is nothing true to suggest.
 */
export default function ClassesPromptCard() {
  return (
    <section className="tdv2-card tdv2-classes" aria-labelledby="tdv2-classes-h" data-tour="ai-recs">
      <h2 className="tdv2-classes-title" id="tdv2-classes-h">
        <UsersRound size={20} strokeWidth={1.9} aria-hidden="true" />
        Tell us your classes
      </h2>
      <p className="tdv2-classes-text">
        Add the grades and subjects you teach. ZedExams then fills them in for you
        and suggests what to prepare next.
      </p>
      <Link to="/settings/teaching-profile" className="tdv2-btn-outline">
        Add my classes
        <ArrowRight size={16} strokeWidth={2} aria-hidden="true" />
      </Link>
    </section>
  )
}
