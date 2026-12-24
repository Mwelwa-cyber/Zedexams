import { useEffect, useMemo, useRef, useState } from 'react'
import { renderPlanHtml } from '../../../shared/utils/renderPlanHtml'
import { buildMetaRevealSteps, buildBodyRevealSteps } from '../lib/lessonRevealSteps'
import '../styles/studioParts.css'

/** How far the bar goes before the plan has arrived: never near the end. */
const WAITING_PCT = 40

/**
 * The part of the document filled last: the progression row for a stage, the
 * line above the progression table while the fields fill in, null while only
 * the header is being typed (the top of the page is the right place then).
 */
function lastFilledPart(root, stepId) {
  if (!stepId) return null
  const stage = /^stage-(\d+)$/.exec(stepId)
  if (stage) {
    const rows = root.querySelectorAll('.lp-table tbody > tr, .stage-block')
    return rows[Math.min(Number(stage[1]), rows.length - 1)] || null
  }
  return root.querySelector('.progression-title')
}

/**
 * LiveLessonPlanPreview — the "writing itself" preview for the Lesson Plan
 * Studio. Instead of a spinner or a bare "Preparing lesson plan…" card, it
 * renders the REAL lesson-plan document (via renderPlanHtml + /studio/lesson.css)
 * and builds it up in front of the teacher:
 *
 *   1. Generating (planJson == null): the school name, teacher, class, subject,
 *      topic, sub-topic, date and duration type into the document header one by
 *      one (all from the form the teacher already filled in — honest, not
 *      invented), with the empty progression table already laid out beneath.
 *   2. Revealing (planJson arrives): each section of the body appears in order —
 *      general competences → specific competence → goal → rationale → prior
 *      knowledge → materials → then the progression table fills stage by stage
 *      (introduction, development, learner tasks, assessment, conclusion).
 *   3. Complete: onComplete() fires and the parent swaps in the static preview
 *      with the Edit / Save / Download / Print toolbar.
 *
 * Every frame is a subset of the real result the model returned; the last frame
 * is the plan verbatim. Respects prefers-reduced-motion by jumping to the end.
 *
 * Props:
 *   meta            — render meta (school, teacherName, grade, subject, …) from the form
 *   curriculumMode  — 'cbc' | 'previous'
 *   planJson        — null while generating; the parsed plan once it lands
 *   onComplete      — called once, after the final section is revealed
 *   onStop          — optional; shows "Stop waiting" while generating
 */
export default function LiveLessonPlanPreview({
  meta = {},
  curriculumMode = 'cbc',
  planJson = null,
  onComplete,
  onStop,
  // Overridable for tests / reduced-motion tuning.
  headerStepMs = 320,
  bodyStepMs = 620,
}) {
  const reduced = usePrefersReducedMotion()
  const scrollerRef = useRef(null)
  const docRef = useRef(null)

  // Header fill-in snapshots (used while generating and as the stable header
  // once the body reveals).
  const metaSteps = useMemo(() => buildMetaRevealSteps(meta), [meta])
  const fullMeta = metaSteps[metaSteps.length - 1] || meta

  // Body reveal steps — only once the plan lands.
  const bodySteps = useMemo(
    () => (planJson ? buildBodyRevealSteps(planJson, curriculumMode) : null),
    [planJson, curriculumMode],
  )

  const generating = !planJson

  // ── Header fill-in timer (generating phase) ────────────────────────────────
  const [headerIdx, setHeaderIdx] = useState(0)
  useEffect(() => {
    if (!generating) return undefined
    setHeaderIdx(0)
    if (reduced || metaSteps.length <= 1) {
      setHeaderIdx(metaSteps.length - 1)
      return undefined
    }
    const id = setInterval(() => {
      setHeaderIdx((i) => {
        if (i >= metaSteps.length - 1) {
          clearInterval(id)
          return i
        }
        return i + 1
      })
    }, headerStepMs)
    return () => clearInterval(id)
  }, [generating, reduced, metaSteps.length, headerStepMs])

  // ── Body reveal timer (revealing phase) ────────────────────────────────────
  const [bodyIdx, setBodyIdx] = useState(0)
  const completedRef = useRef(false)
  const onCompleteRef = useRef(onComplete)
  useEffect(() => { onCompleteRef.current = onComplete })

  useEffect(() => {
    if (!bodySteps || bodySteps.length === 0) return undefined
    completedRef.current = false
    if (reduced) {
      setBodyIdx(bodySteps.length - 1)
      return undefined
    }
    setBodyIdx(0)
    const id = setInterval(() => {
      setBodyIdx((i) => {
        if (i >= bodySteps.length - 1) {
          clearInterval(id)
          return i
        }
        return i + 1
      })
    }, bodyStepMs)
    return () => clearInterval(id)
  }, [bodySteps, reduced, bodyStepMs])

  // Hand off once the final frame is on screen: a short beat after the last
  // section reveals, call onComplete exactly once. Kept separate from the tick
  // timer so completion is driven purely by "we reached the last step".
  useEffect(() => {
    if (!bodySteps || completedRef.current) return undefined
    if (bodyIdx < bodySteps.length - 1) return undefined
    const t = setTimeout(() => {
      if (completedRef.current) return
      completedRef.current = true
      if (typeof onCompleteRef.current === 'function') onCompleteRef.current()
    }, reduced ? 30 : 450)
    return () => clearTimeout(t)
  }, [bodyIdx, bodySteps, reduced])

  // ── Compute the HTML for the current frame ─────────────────────────────────
  const { html, statusLabel, stepId } = useMemo(() => {
    if (generating) {
      const stepMeta = metaSteps[Math.min(headerIdx, metaSteps.length - 1)] || meta
      return {
        html: renderPlanHtml({}, stepMeta, curriculumMode),
        statusLabel: 'Writing your lesson plan',
        stepId: '',
      }
    }
    const step = bodySteps[Math.min(bodyIdx, bodySteps.length - 1)]
    return {
      html: renderPlanHtml(step.plan, fullMeta, curriculumMode),
      statusLabel: step.label,
      stepId: step.id,
    }
  }, [generating, metaSteps, headerIdx, bodySteps, bodyIdx, fullMeta, meta, curriculumMode])

  const isFinalFrame = !generating && bodyIdx >= (bodySteps?.length || 1) - 1
  const share = generating
    ? ((headerIdx + 1) / Math.max(metaSteps.length, 1)) * WAITING_PCT
    : WAITING_PCT + ((bodyIdx + 1) / Math.max(bodySteps.length, 1)) * (100 - WAITING_PCT)
  const pct = Math.max(6, Math.round(share))

  // Keep the part being written in view. The table's empty rows are already
  // below it, so the end of the document is NOT where the writing is.
  useEffect(() => {
    const scroller = scrollerRef.current
    const part = docRef.current ? lastFilledPart(docRef.current, isFinalFrame ? '' : stepId) : null
    if (!scroller || !part) return
    const box = scroller.getBoundingClientRect()
    const rect = part.getBoundingClientRect()
    const above = rect.top - box.top + scroller.scrollTop
    // Show all of it when it fits, otherwise its start.
    const top = Math.max(0, Math.min(above - 12, above + rect.height + 16 - scroller.clientHeight))
    try {
      scroller.scrollTo({ top, behavior: reduced ? 'auto' : 'smooth' })
    } catch {
      scroller.scrollTop = top
    }
  }, [html, stepId, isFinalFrame, reduced])

  return (
    <div className="lp-live w-full" data-testid="live-lesson-preview" data-phase={generating ? 'generating' : 'revealing'}>
      {/* Live status header */}
      <div className="lp-live-bar">
        <div className="lp-live-status">
          <span className="lp-live-dot" aria-hidden="true" />
          <span className="lp-live-label">
            {statusLabel}
            {!isFinalFrame && <span className="lp-live-ellipsis" aria-hidden="true" />}
          </span>
        </div>
        {typeof onStop === 'function' && generating && (
          <button type="button" onClick={onStop} className="lp-live-stop">
            Stop waiting
          </button>
        )}
      </div>
      <div className="lp-live-track" aria-hidden="true">
        <div className="lp-live-fill" style={{ width: `${pct}%` }} />
      </div>

      {/* The document, building itself */}
      <div ref={scrollerRef} className="lp-live-scroller">
        <div className="doc-wrap lp-live-doc-wrap mx-auto w-full max-w-[794px]">
          {/* Safe: renderPlanHtml() output is HTML-escaped, never raw user input. */}
          <div className={`doc lp-live-doc${isFinalFrame ? '' : ' lp-live-writing'}`}>
            <div ref={docRef} dangerouslySetInnerHTML={{ __html: html }} />
            {!isFinalFrame && <span className="lp-live-caret" aria-hidden="true" />}
          </div>
        </div>
      </div>

      <p className="lp-live-foot" role="status" aria-live="polite">
        {generating
          ? 'This can take a minute or two.'
          : 'Your plan is written. Here it comes, part by part.'}
      </p>
    </div>
  )
}

function usePrefersReducedMotion() {
  const [reduced, setReduced] = useState(false)
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return undefined
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)')
    const onChange = () => setReduced(mq.matches)
    onChange()
    if (mq.addEventListener) mq.addEventListener('change', onChange)
    else mq.addListener(onChange)
    return () => {
      if (mq.removeEventListener) mq.removeEventListener('change', onChange)
      else mq.removeListener(onChange)
    }
  }, [])
  return reduced
}
