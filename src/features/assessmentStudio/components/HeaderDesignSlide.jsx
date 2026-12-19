import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import Icon from './studioIcons'
import { PaperBlock } from '../../../engines/paper-render/PaperBlocks'
import { buildPaperHeadBlocks } from '../../../utils/assessmentPaperLayout'
import {
  HEADER_ACCENTS,
  HEADER_DESIGNS,
  DEFAULT_HEADER_DESIGN,
  headerDesignLabel,
  headerStyleFromForm,
  resolveTitleAlign,
} from '../../../utils/paperHeaderDesign'
import '../styles/paperPages.css'
import '../styles/headerDesign.css'

/* ==================================================================
 * HEADER DESIGN — choose the look of the top of page 1, and edit it
 *
 * Two steps in one slide-over:
 *
 *   'design' — the four headers (the current grey band, A, B and D) as radio
 *              cards, each drawn from THIS paper's own details.
 *   'edit'   — the badge, the wording, the title position and the line colour,
 *              with a preview that follows every change.
 *
 * Nothing touches the paper until "Use this design" / "Save header": the slide
 * works on a DRAFT of the seven fields it owns and hands them back in one
 * `onApply`. Closing the slide any other way discards the draft, so a teacher
 * can look through the designs without changing their paper.
 *
 * The thumbnails are not pictures. Each is the real header — the same blocks
 * `buildPaperLayout` puts on the paper, drawn by the same `PaperBlock` the
 * preview uses — on a small scaled sheet. What a card shows is what prints.
 * ================================================================== */

// The seven form fields this slide edits. Everything else on the form is left
// exactly as it is.
function draftFromForm(form = {}) {
  return {
    headerDesign: form.headerDesign || DEFAULT_HEADER_DESIGN,
    headerTitleAlign: form.headerTitleAlign || 'auto',
    headerAccent: form.headerAccent || 'black',
    headerShowBadge: form.headerShowBadge !== false,
    schoolName: form.schoolName || '',
    motto: form.motto || '',
    schoolLogoUrl: form.schoolLogoUrl || '',
  }
}

// An A4 sheet's width in CSS pixels (210mm at 96 per inch). The thumbnail's
// sheet is laid out at this real width and scaled down to its box.
const SHEET_WIDTH_PX = (210 * 96) / 25.4

/**
 * The scale that makes a full-width sheet exactly fill the box `ref` is on.
 *
 * Measured rather than fixed, because the slide is 440px wide on a desktop and
 * the width of the screen on a phone — a fixed scale either wastes the desktop
 * or runs off a small phone. `fallback` is what is used before the first
 * measurement, and for good where nothing can be measured (jsdom).
 */
function useFitScale(fallback) {
  const ref = useRef(null)
  const [scale, setScale] = useState(fallback)
  useEffect(() => {
    const el = ref.current
    if (!el) return undefined
    const measure = () => {
      const width = el.clientWidth
      if (width > 0) setScale(Math.min(1, width / SHEET_WIDTH_PX))
    }
    measure()
    if (typeof ResizeObserver === 'undefined') return undefined
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    return () => observer.disconnect()
  }, [])
  return [ref, scale]
}

/**
 * The top of page 1, drawn small. `cropMm` is how much of the page, measured
 * down from its top edge, the box shows. `aria-hidden`: the card's own label
 * names the design, and a screen reader gains nothing from the school name
 * read four times over.
 */
function HeaderThumb({ paper, designId, totalMarks, cropMm }) {
  const [ref, scale] = useFitScale(0.42)
  const blocks = useMemo(
    () => buildPaperHeadBlocks(
      { ...paper, headerStyle: { ...paper.headerStyle, design: designId } },
      { totalMarks },
    ),
    [paper, designId, totalMarks],
  )
  return (
    <div
      ref={ref}
      className="sv-hd-thumb"
      style={{ height: `calc(${cropMm}mm * ${scale})` }}
      aria-hidden="true"
    >
      <div className="pp-sheet studio-v2 sv-hd-thumb-sheet" style={{ transform: `scale(${scale})` }}>
        <div className="pp-sheet-body sv-paper">
          {blocks.map((block) => <PaperBlock key={block.kind} block={block} />)}
        </div>
      </div>
    </div>
  )
}

function HeaderDesignPanel({ form, assessment, totalMarks, profileBadgeUrl, onApply, onClose }) {
  const [draft, setDraft] = useState(() => draftFromForm(form))
  const [step, setStep] = useState('design')
  const set = (key, value) => setDraft((current) => ({ ...current, [key]: value }))

  // Escape closes the slide. Listened for in the CAPTURE phase and stopped
  // there, because the paper-details drawer this slide can open over listens
  // for Escape too — one press should close the thing on top, not both.
  useEffect(() => {
    const onKey = (e) => {
      if (e.key !== 'Escape') return
      e.stopPropagation()
      onClose()
    }
    document.addEventListener('keydown', onKey, true)
    return () => document.removeEventListener('keydown', onKey, true)
  }, [onClose])

  // The paper as it would be with the draft applied — what every preview draws.
  const paper = useMemo(() => ({
    ...assessment,
    schoolName: draft.schoolName,
    motto: draft.motto,
    schoolLogoUrl: draft.schoolLogoUrl,
    headerStyle: headerStyleFromForm(draft),
  }), [assessment, draft])

  const [headerBlock] = useMemo(
    () => buildPaperHeadBlocks(paper, { totalMarks }),
    [paper, totalMarks],
  )
  const isCurrent = draft.headerDesign === DEFAULT_HEADER_DESIGN
  const titleAlign = resolveTitleAlign(paper.headerStyle)
  const hasBadge = Boolean(draft.schoolLogoUrl)

  if (step === 'edit') {
    return (
      <>
        <div className="sv-slideover-head">
          <button
            type="button"
            className="sv-icon-btn sv-icon-btn-sm"
            onClick={() => setStep('design')}
            aria-label="Back to header designs"
          ><Icon name="back" size={20} /></button>
          <h3 className="serif">Edit header<small>{headerDesignLabel(draft.headerDesign)}</small></h3>
        </div>
        <div className="sv-slideover-body">
          <section className="sv-hd-preview" aria-label="Preview of the top of page 1">
            <div className="sv-hd-preview-label">Preview · top of page 1</div>
            <HeaderThumb paper={paper} designId={draft.headerDesign} totalMarks={totalMarks} cropMm={96} />
          </section>

          <div className="sv-block-cat">School badge</div>
          {hasBadge ? (
            <div className="sv-hd-badge-row">
              <img className="sv-hd-badge-thumb" src={draft.schoolLogoUrl} alt="School badge" />
              <label className="sv-hd-check">
                <input
                  type="checkbox"
                  checked={draft.headerShowBadge}
                  onChange={(e) => set('headerShowBadge', e.target.checked)}
                />
                <span>Show the badge on this paper</span>
              </label>
            </div>
          ) : (
            <div className="sv-hd-badge-row">
              <span className="sv-hd-badge-empty" aria-hidden="true">Badge</span>
              {profileBadgeUrl ? (
                <div className="sv-hd-badge-text">
                  <p>No badge on this paper yet.</p>
                  <button
                    type="button"
                    className="sv-btn sv-btn-outline sv-btn-sm"
                    onClick={() => setDraft((current) => ({
                      ...current, schoolLogoUrl: profileBadgeUrl, headerShowBadge: true,
                    }))}
                  >Use my school badge</button>
                </div>
              ) : (
                <p className="sv-hd-badge-text">
                  No badge yet. Add it once in{' '}
                  <Link to="/settings?tab=school">School details</Link>
                  {' '}and it will be offered here.
                </p>
              )}
            </div>
          )}

          <div className="sv-block-cat">Wording</div>
          <div className="sv-hd-fields">
            <div className="sv-field">
              <label htmlFor="sv-hd-school">School name</label>
              <input
                id="sv-hd-school"
                type="text"
                value={draft.schoolName}
                maxLength={200}
                onChange={(e) => set('schoolName', e.target.value)}
                placeholder="e.g. Jemareen Academy"
              />
            </div>
            <div className="sv-field">
              <label htmlFor="sv-hd-motto">Motto line (optional)</label>
              <input
                id="sv-hd-motto"
                type="text"
                value={draft.motto}
                maxLength={160}
                onChange={(e) => set('motto', e.target.value)}
              />
            </div>
            <dl className="sv-hd-fixed">
              <div><dt>Test line</dt><dd>{headerBlock.title}</dd></div>
              <div><dt>Subject</dt><dd>{headerBlock.subject || 'Not set'}</dd></div>
            </dl>
            <p className="sv-hd-note">
              The test line and the subject come from the paper details (level, test type,
              term, year and subject), so the header always matches how the paper is filed.
            </p>
          </div>

          <div className="sv-block-cat">Look</div>
          {isCurrent ? (
            <p className="sv-hd-note">
              The grey band keeps its own look. Choose design A, B or D to set the title
              position and the line colour.
            </p>
          ) : (
            <div className="sv-hd-fields">
              <div className="sv-hd-look-row">
                <span className="sv-hd-look-label" id="sv-hd-align-label">Title position</span>
                <div className="sv-seg" role="group" aria-labelledby="sv-hd-align-label">
                  {[['left', 'Left'], ['centre', 'Centre']].map(([value, label]) => (
                    <button
                      key={value}
                      type="button"
                      className={`sv-seg-btn ${titleAlign === value ? 'on' : ''}`}
                      aria-pressed={titleAlign === value}
                      onClick={() => set('headerTitleAlign', value)}
                    >{label}</button>
                  ))}
                </div>
              </div>
              <div className="sv-hd-look-row">
                <span className="sv-hd-look-label" id="sv-hd-accent-label">Line colour</span>
                <div className="sv-hd-swatches" role="group" aria-labelledby="sv-hd-accent-label">
                  {HEADER_ACCENTS.map((accent) => {
                    const on = draft.headerAccent === accent.id
                    return (
                      <button
                        key={accent.id}
                        type="button"
                        className={`sv-hd-swatch ${on ? 'on' : ''}`}
                        aria-pressed={on}
                        aria-label={`Line colour: ${accent.label}`}
                        title={accent.label}
                        onClick={() => set('headerAccent', accent.id)}
                      >
                        <span className="sv-hd-swatch-dot" style={{ background: accent.hex }}>
                          {on && <Icon name="check" size={14} />}
                        </span>
                      </button>
                    )
                  })}
                </div>
              </div>
              <p className="sv-hd-note">
                The colour is used for the lines only. Text stays black, and every colour is
                dark enough to print clearly on a black and white printer.
              </p>
            </div>
          )}
        </div>
        <div className="sv-slideover-foot">
          <button type="button" className="sv-btn sv-btn-outline" onClick={() => setStep('design')}>
            Change design
          </button>
          <button type="button" className="sv-btn sv-btn-primary sv-hd-main" onClick={() => onApply(draft)}>
            <Icon name="check" size={14} /> Save header
          </button>
        </div>
      </>
    )
  }

  return (
    <>
      <div className="sv-slideover-head">
        <button type="button" className="sv-icon-btn sv-icon-btn-sm" onClick={onClose} aria-label="Close">
          <Icon name="remove" size={20} />
        </button>
        <h3 className="serif">Header design<small>What prints at the top of page 1</small></h3>
      </div>
      <div className="sv-slideover-body">
        <div className="sv-hd-list" role="radiogroup" aria-label="Header design">
          {HEADER_DESIGNS.map((design) => {
            const on = draft.headerDesign === design.id
            return (
              <label key={design.id} className={`sv-hd-card ${on ? 'on' : ''}`}>
                <span className="sv-hd-card-head">
                  <input
                    type="radio"
                    name="sv-header-design"
                    value={design.id}
                    checked={on}
                    onChange={() => set('headerDesign', design.id)}
                  />
                  <span className="sv-hd-card-text">
                    <strong>{design.letter} · {design.name}</strong>
                    <small>{design.hint}</small>
                  </span>
                </span>
                <HeaderThumb paper={paper} designId={design.id} totalMarks={totalMarks} cropMm={82} />
              </label>
            )
          })}
        </div>
        <p className="sv-hd-note">
          Designs A, B and D print in plain black and white. The school badge is optional.
        </p>
      </div>
      <div className="sv-slideover-foot">
        <button type="button" className="sv-btn sv-btn-outline" onClick={() => setStep('edit')}>
          <Icon name="edit" size={14} /> Edit header
        </button>
        <button type="button" className="sv-btn sv-btn-primary sv-hd-main" onClick={() => onApply(draft)}>
          <Icon name="check" size={14} /> Use this design
        </button>
      </div>
    </>
  )
}

/**
 * The slide-over shell. The panel inside is mounted only while the slide is
 * open, so every opening starts from the paper's current header rather than
 * from whatever was left in the draft the last time.
 */
export function HeaderDesignSlide({ open, onClose, form, assessment, totalMarks = 0, profileBadgeUrl = '', onApply }) {
  return (
    <aside
      className={`sv-slideover sv-hd-slide ${open ? 'open' : ''}`}
      role="dialog"
      aria-modal="true"
      aria-label="Header design"
      aria-hidden={!open}
    >
      {open && (
        <HeaderDesignPanel
          form={form}
          assessment={assessment}
          totalMarks={totalMarks}
          profileBadgeUrl={profileBadgeUrl}
          onApply={onApply}
          onClose={onClose}
        />
      )}
    </aside>
  )
}

export default HeaderDesignSlide
