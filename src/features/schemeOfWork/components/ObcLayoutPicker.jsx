/**
 * The two looks of an OBC scheme of work, side by side: without and with the
 * syllabus's Content columns. Each has a small drawing of its page, so the
 * teacher can match it to what their school asks for. Used before a scheme is
 * made and again on a finished one.
 */

import { useId } from 'react'
import { schemeColumns } from '../../../shared/utils/schemeFormat'

const OPTIONS = [
  { value: 'plain', title: 'Standard', hint: 'Topic, specific outcomes, methods, T/L aids and reference.' },
  { value: 'content', title: 'With Knowledge, Skills and Values', hint: 'The same, with the syllabus’s Content heading beside the outcomes.' },
]

const NAMES = { week: 'WK', specificCompetences: 'OUTCOMES', tlAids: 'AIDS', references: 'REF' }
const PAGE = { width: 300, head: 26, row: 14, rows: 3 }

/** The page in little. Columns are as wide as their names, so every name is readable. */
function MiniPage({ layout }) {
  const columns = schemeColumns('obc', layout).map((c) => ({ ...c, name: NAMES[c.key] || c.label }))
  const unit = (PAGE.width - 2) / columns.reduce((n, c) => n + c.name.length + 1, 0)
  const fontSize = Math.min(7, unit / 0.7)
  let x = 1
  const cells = columns.map((col) => {
    const width = (col.name.length + 1) * unit
    const cell = { ...col, x, width }
    x += width
    return cell
  })
  const content = cells.filter((c) => c.group)
  const height = PAGE.head + PAGE.row * PAGE.rows + 2
  const mid = (c) => c.x + c.width / 2
  return (
    <svg viewBox={`0 0 ${PAGE.width} ${height}`} aria-hidden="true" className="block w-full rounded" style={{ background: '#fff' }}>
      {content.length > 0 && (
        <rect x={content[0].x} y="1" width={content.reduce((n, c) => n + c.width, 0)} height={height - 2} fill="#fde68a" />
      )}
      <g stroke="#111" strokeWidth="0.8" fill="none">
        <rect x="1" y="1" width={PAGE.width - 2} height={height - 2} />
        {Array.from({ length: PAGE.rows }, (_, i) => (
          <line key={i} x1="1" x2={PAGE.width - 1} y1={PAGE.head + 1 + i * PAGE.row} y2={PAGE.head + 1 + i * PAGE.row} />
        ))}
        {cells.slice(1).map((c) => (
          <line key={c.key} x1={c.x} x2={c.x} y1={c.group && c.key !== content[0].key ? 14 : 1} y2={height - 1} />
        ))}
        {content.length > 0 && (
          <line x1={content[0].x} x2={content[0].x + content.reduce((n, c) => n + c.width, 0)} y1="14" y2="14" />
        )}
      </g>
      <g fill="#111" fontFamily="system-ui, sans-serif" fontWeight="700" textAnchor="middle">
        {content.length > 0 && <text x={mid(content[1])} y="10.5" fontSize="8">CONTENT</text>}
        {cells.map((c) => (
          <text key={c.key} x={mid(c)} y={c.group ? 22.5 : 16} fontSize={fontSize}>{c.name}</text>
        ))}
      </g>
      <g stroke="#9ca3af" strokeWidth="1.6" strokeLinecap="round">
        {cells.flatMap((c) => Array.from({ length: PAGE.rows }, (_, i) => {
          const y = PAGE.head + 1 + PAGE.row * (i + 0.5)
          const length = (c.width - 7) * (i % 2 ? 0.65 : 1)
          return <line key={`${c.key}-${i}`} x1={c.x + 3.5} x2={c.x + 3.5 + length} y1={y} y2={y} />
        }))}
      </g>
    </svg>
  )
}

export default function ObcLayoutPicker({ value, onChange, legend, note }) {
  const name = useId()
  return (
    <fieldset className="min-w-0">
      <legend className="text-sm font-bold mb-2" style={{ color: 'var(--zt-text)' }}>{legend}</legend>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {OPTIONS.map((opt) => {
          const on = opt.value === value
          return (
            <label
              key={opt.value}
              className="block rounded-xl border-2 p-3 cursor-pointer focus-within:ring-2"
              style={{ borderColor: on ? 'var(--zt-accent)' : 'var(--zt-line)', background: 'var(--zt-card)' }}
            >
              <span className="flex items-center gap-2 mb-2" style={{ minHeight: 24 }}>
                <input
                  type="radio"
                  name={name}
                  value={opt.value}
                  checked={on}
                  onChange={() => onChange(opt.value)}
                  className="w-4 h-4 flex-shrink-0"
                  style={{ accentColor: 'var(--zt-accent)' }}
                  aria-labelledby={`${name}-${opt.value}`}
                  aria-describedby={`${name}-${opt.value}-hint`}
                />
                <span id={`${name}-${opt.value}`} className="text-sm font-black" style={{ color: 'var(--zt-text)' }}>{opt.title}</span>
              </span>
              <MiniPage layout={opt.value} />
              <span id={`${name}-${opt.value}-hint`} className="block text-xs mt-2" style={{ color: 'var(--zt-text-muted)' }}>{opt.hint}</span>
            </label>
          )
        })}
      </div>
      {note && <p className="text-xs mt-2" style={{ color: 'var(--zt-text-muted)' }}>{note}</p>}
    </fieldset>
  )
}
