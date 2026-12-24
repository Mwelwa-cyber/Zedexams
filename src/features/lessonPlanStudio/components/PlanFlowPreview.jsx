import { useMemo } from 'react'
import { useLessonPlanDocumentCss } from '../hooks/useLessonPlanDocumentCss'
import './planFlow.css'

/**
 * Put each stage table in a box of its own that slides sideways. Only the
 * document's own tables: a sum or a matching exercise inside a cell is a table
 * too, and slides with the one it sits in.
 */
function withSlidingTables(html) {
  const holder = document.createElement('template')
  holder.innerHTML = html
  const tables = holder.content.querySelectorAll('.lp-table, .stage-table')
  if (tables.length) {
    const hint = document.createElement('p')
    hint.className = 'lp-flow-hint'
    hint.textContent = 'Slide a table sideways to see all of it.'
    tables[0].before(hint)
  }
  tables.forEach((table) => {
    const box = document.createElement('div')
    box.className = 'lp-flow-table'
    // Reachable without a finger: a box that scrolls has to take focus.
    box.tabIndex = 0
    box.setAttribute('role', 'group')
    box.setAttribute('aria-label', 'Lesson stages')
    table.replaceWith(box)
    box.append(table)
  })
  return holder.innerHTML
}

/**
 * PlanFlowPreview — the lesson plan at a size a phone can show, not as A4
 * sheets. The words are the same `renderPlanHtml` output the sheets are filled
 * with, so nothing on the plan (a previous-syllabus plan's outcomes, a picture
 * in a stage) is missing here.
 */
export default function PlanFlowPreview({ html, format }) {
  useLessonPlanDocumentCss(format)
  const flowing = useMemo(() => withSlidingTables(html), [html])
  return (
    <div className="lp-flow" data-testid="plan-flow">
      {/* renderPlanHtml escapes every value it prints. */}
      <div dangerouslySetInnerHTML={{ __html: flowing }} />
    </div>
  )
}
