/**
 * NoteBar: the bar that stays at the top of a note while it scrolls. A way back
 * and a way home, which section the learner is in, and the reading settings.
 *
 * Tapping the section opens the list of sections (a sheet), to look back at one
 * or see what is still to come. On a computer that list is always on the left
 * (NoteSidePanel), so the button is not drawn there.
 */
import { useState } from 'react'
import BottomSheet from '../../../shared/components/BottomSheet'
import LearnerBackButton, { HomeButton } from '../../../shared/components/LearnerBackButton'
import { SectionList } from './NoteSidePanel'

export default function NoteBar({
  backLabel, onBack, sections, open, current = 0, onPick, greyLine = '', children,
}) {
  const [listOpen, setListOpen] = useState(false)
  const total = sections.length
  const now = sections.find((s) => s.number === current)

  const pick = (n) => {
    setListOpen(false)
    onPick(n)
  }

  return (
    <header className="lhx-note-top">
      <div className="lhx-note-top-in">
        {/* On a phone "Back" is enough: a subject's whole name took three lines. */}
        <LearnerBackButton label={backLabel} short={backLabel === 'Back to Home' ? '' : 'Back'} onClick={onBack} />
        {backLabel !== 'Back to Home' && <HomeButton to="/" />}
        <span className="lhx-note-top-gap" />
        {total > 1 && (
          <button
            type="button"
            className="lhx-note-where"
            aria-haspopup="dialog"
            aria-label={now
              ? `Section ${current} of ${total}, ${now.label}. See all the sections`
              : `See all ${total} sections`}
            onClick={() => setListOpen(true)}
          >
            <span className="lhx-note-where-words">
              <small>{now ? 'Section' : 'Sections'}</small>
              <b>{now ? `${current} of ${total}` : `1 to ${total}`}</b>
            </span>
            {now && <span className="lhx-note-where-name">{now.label}</span>}
            <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true">
              <path d="M2.5 5l4.5 4.5L11.5 5" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
        )}
        {children}
      </div>
      <BottomSheet look="learner" open={listOpen} onClose={() => setListOpen(false)} title="In this note">
        <SectionList sections={sections} open={open} current={current} onPick={pick} />
        {greyLine && <p className="lhx-note-where-line">{greyLine}</p>}
      </BottomSheet>
    </header>
  )
}
