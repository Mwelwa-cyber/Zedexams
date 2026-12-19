/**
 * ClassListMobileList — the class list on a phone.
 *
 * NOT the desktop table squeezed down (§12). A ten-column table on a 360px
 * screen is either unreadably small or a horizontal scroll a thumb cannot
 * aim at, so the phone gets its own shape: one card per learner with their
 * initials, name and the one line that identifies them. Tapping the card
 * opens the learner to edit; everything else is behind a full-width action
 * sheet with 48px targets.
 *
 * The same windowing as the table, for the same reason — these are the
 * cheapest phones the product supports and 120 cards is a lot of DOM.
 */

import { memo, useCallback, useRef, useState } from 'react'
import { learnerInitials, learnerMissingFields, windowRange } from '../../../utils/classListCore'
import { isActiveLearner } from '../../../utils/learnerStatus'
import { GENDER_LABEL, StatusBadge } from './ClassListTable'
import { Check, MoreVertical } from '../../../shared/icons/classListIcons'

const CARD_HEIGHT = 72
const VIEWPORT = 560

/**
 * The line under the name. Says what is MISSING when something is, because on
 * a phone that is the one thing about this learner a teacher can act on; says
 * who they are (admission number, girl or boy) when nothing is.
 */
function factsLine(learner) {
  const missing = learnerMissingFields(learner)
  if (missing.length) {
    const labels = missing.map((f) => f.label.toLowerCase())
    const text = labels.length === 1
      ? `${missing[0].label} missing`
      : `Missing: ${labels.join(', ')}`
    return { text, missing: true }
  }
  return {
    text: [learner.admissionNumber, GENDER_LABEL[learner.gender]].filter(Boolean).join(' · '),
    missing: false,
  }
}

const LearnerCard = memo(function LearnerCard({
  learner, position, selecting, selected, onToggleSelect, onEdit, onOpenMenu,
}) {
  const number = learner.learnerNumber || position
  const facts = factsLine(learner)
  // "Active" is the ordinary case and says nothing; the badge is kept for the
  // learners a teacher has to treat differently.
  const showBadge = learner.needsReview || !isActiveLearner(learner)

  return (
    <li
      style={{ height: CARD_HEIGHT }}
      className={`flex items-center gap-2 pl-3 pr-1 border-b theme-border ${selected ? 'theme-bg-subtle' : ''} ${learner.needsReview ? 'bg-amber-50/50' : ''}`}
    >
      {selecting && (
        <button
          type="button"
          onClick={() => onToggleSelect(learner.id)}
          aria-pressed={selected}
          aria-label={`${selected ? 'Deselect' : 'Select'} ${learner.fullName}`}
          className={`shrink-0 w-11 h-11 rounded-radius-sm grid place-items-center border ${
            selected ? 'theme-accent-fill theme-on-accent border-transparent' : 'theme-border theme-text-muted'
          }`}
        >
          {selected ? <Check size={18} aria-hidden="true" /> : <span className="text-sm font-black tabular-nums">{number}</span>}
        </button>
      )}

      <button
        type="button"
        onClick={() => onEdit(learner)}
        aria-label={`Edit ${learner.fullName}`}
        className="flex-1 min-w-0 h-full flex items-center gap-3 text-left"
      >
        {!selecting && (
          <span aria-hidden="true"
            className="shrink-0 w-10 h-10 rounded-full grid place-items-center theme-bg-subtle theme-text text-[13px] font-black">
            {learnerInitials(learner.fullName)}
          </span>
        )}
        <span className="flex-1 min-w-0">
          <span className="block theme-text font-bold text-[15px] leading-tight truncate">
            <span className="theme-text-muted font-bold tabular-nums">{number}.</span> {learner.fullName}
          </span>
          <span className="flex items-center gap-1.5 mt-0.5 min-w-0">
            <span className={`text-xs truncate ${facts.missing ? 'text-amber-700 font-bold' : 'theme-text-muted'}`}>
              {facts.text || '—'}
            </span>
            {showBadge && <span className="shrink-0"><StatusBadge learner={learner} compact /></span>}
          </span>
        </span>
      </button>

      <button
        type="button"
        onClick={() => onOpenMenu(learner)}
        aria-label={`Actions for ${learner.fullName}`}
        className="shrink-0 w-11 h-11 grid place-items-center rounded-radius-sm theme-text-muted active:theme-bg-subtle"
      >
        <MoreVertical size={18} aria-hidden="true" />
      </button>
    </li>
  )
})

export default function ClassListMobileList({
  rows, rangeStart, selecting, selectedIds, onToggleSelect, onEdit, onOpenMenu,
}) {
  const scrollRef = useRef(null)
  const [scrollTop, setScrollTop] = useState(0)
  const onScroll = useCallback((e) => setScrollTop(e.currentTarget.scrollTop), [])

  const win = windowRange({
    total: rows.length,
    rowHeight: CARD_HEIGHT,
    viewportHeight: VIEWPORT,
    scrollTop,
  })
  const mounted = rows.slice(win.startIndex, win.endIndex)

  return (
    <div
      ref={scrollRef}
      onScroll={onScroll}
      className="theme-card border theme-border rounded-radius-lg overflow-y-auto"
      style={{ maxHeight: VIEWPORT }}
    >
      <ul aria-label="Learners">
        {win.paddingTop > 0 && <li aria-hidden="true" style={{ height: win.paddingTop }} />}
        {mounted.map((learner, i) => (
          <LearnerCard
            key={learner.id}
            learner={learner}
            position={rangeStart + win.startIndex + i}
            selecting={selecting}
            selected={selectedIds.has(learner.id)}
            onToggleSelect={onToggleSelect}
            onEdit={onEdit}
            onOpenMenu={onOpenMenu}
          />
        ))}
        {win.paddingBottom > 0 && <li aria-hidden="true" style={{ height: win.paddingBottom }} />}
      </ul>
    </div>
  )
}
