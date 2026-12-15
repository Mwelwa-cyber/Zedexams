/**
 * ProportionLab — the proportion explorer card (`proportionlab` blocks).
 *
 * One rule, shown three ways that move together: a slider for the first
 * quantity, a table whose highlighted column follows the slider, and a
 * graph whose dot slides along the line (direct) or the curve (inverse).
 * Under it, the check line that IS the topic: "36 ÷ 3 = 12" stays 12 for
 * direct proportion, "300 × 20 = 6 000" stays 6 000 for inverse.
 *
 * Like the other interactive maths cards it is an ordinary light card on
 * the reader's own page (lined, plain or squares), coloured through the
 * --lhx-* tokens so it follows Midnight, and it never paints the page.
 * The slider is a real <input type="range">, so arrow keys and screen
 * readers work; the − / + buttons are there for small fingers.
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import { InlineText } from './ReaderBlock'
import {
  fillTemplate, formatNumber, graphGeometry, labValues, proportionValue, ruleLine, withUnit,
} from './proportionCore'

const W = 320
const H = 230

export default function ProportionLab({ block, onWord }) {
  const xs = useMemo(() => labValues(block), [block])
  const startIndex = Math.max(0, xs.indexOf(block.start))
  const [i, setI] = useState(startIndex)
  const wrapRef = useRef(null)
  // On a phone the table is wider than the card: keep the highlighted
  // column in view by scrolling the table itself, never the page.
  useEffect(() => {
    const wrap = wrapRef.current
    const cell = wrap?.querySelector('td.is-now')
    if (!wrap || !cell) return
    const left = cell.offsetLeft
    const right = left + cell.offsetWidth
    if (left < wrap.scrollLeft + 80) wrap.scrollLeft = Math.max(0, left - 80)
    else if (right > wrap.scrollLeft + wrap.clientWidth) wrap.scrollLeft = right - wrap.clientWidth
  }, [i])
  const geo = useMemo(() => graphGeometry(block, { width: W, height: H }), [block])
  if (xs.length === 0 || !Number.isFinite(block.k)) return null

  const idx = Math.min(Math.max(0, i), xs.length - 1)
  const x = xs[idx]
  const y = proportionValue(block.mode, block.k, x)
  const xAxis = block.x || {}
  const yAxis = block.y || {}
  const inverse = block.mode === 'inverse'
  const point = geo.points[idx]
  const say = block.say ? fillTemplate(block.say, { x, y, k: block.k }, block) : ''

  return (
    <div className="lhx-gs-card lhx-pl-card">
      <div className="lhx-gs-tag">{inverse ? '🔄 EXPLORE · INVERSE PROPORTION' : '📈 EXPLORE · DIRECT PROPORTION'}</div>
      {block.title ? <div className="lhx-fb-eq"><InlineText text={block.title} onWord={onWord} /></div> : null}
      {block.lead ? <p className="lhx-gs-lead"><InlineText text={block.lead} onWord={onWord} /></p> : null}

      <div className="lhx-pl-slide">
        <button
          type="button"
          className="lhx-pl-step"
          aria-label={`Fewer ${xAxis.label || ''}`.trim()}
          disabled={idx === 0}
          onClick={() => setI(idx - 1)}
        >−</button>
        <input
          type="range"
          className="lhx-pl-range"
          min={0}
          max={xs.length - 1}
          step={1}
          value={idx}
          aria-label={xAxis.label || 'First quantity'}
          aria-valuetext={`${withUnit(x, xAxis)}, ${withUnit(y, yAxis)}`}
          onChange={(e) => setI(Number(e.target.value))}
        />
        <button
          type="button"
          className="lhx-pl-step"
          aria-label={`More ${xAxis.label || ''}`.trim()}
          disabled={idx === xs.length - 1}
          onClick={() => setI(idx + 1)}
        >+</button>
      </div>

      <div className="lhx-pl-now" role="status" aria-live="polite">
        <span><small>{xAxis.label}</small><b>{withUnit(x, xAxis)}</b></span>
        <span className="lhx-pl-arrow" aria-hidden="true">→</span>
        <span><small>{yAxis.label}</small><b>{withUnit(y, yAxis)}</b></span>
      </div>
      {say ? <p className="lhx-fb-say" style={{ marginTop: 0 }}><InlineText text={say} onWord={onWord} /></p> : null}

      <div className="lhx-note-table-wrap lhx-pl-tablewrap" ref={wrapRef}>
        <table className="lhx-note-table lhx-pl-table">
          <tbody>
            <tr>
              <th scope="row">{xAxis.label}</th>
              {xs.map((v, j) => (
                <td key={v} className={j === idx ? 'is-now' : ''}>
                  <button type="button" onClick={() => setI(j)} aria-label={`Show ${withUnit(v, xAxis)}`}>{formatNumber(v, { money: !!xAxis.money })}</button>
                </td>
              ))}
            </tr>
            <tr>
              <th scope="row">{yAxis.label}</th>
              {xs.map((v, j) => (
                <td key={v} className={j === idx ? 'is-now' : ''}>{formatNumber(proportionValue(block.mode, block.k, v), { money: !!yAxis.money })}</td>
              ))}
            </tr>
          </tbody>
        </table>
      </div>

      <div className="lhx-pl-rule">
        <span>{inverse ? 'Multiply them:' : 'Divide them:'}</span> <b>{ruleLine(block, x)}</b>
        <small>{inverse ? 'The product is the same in every column.' : 'The answer is the same in every column.'}</small>
      </div>

      {block.graph !== false && (
        <figure className="lhx-pl-graph">
          <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={inverse
            ? `Graph of ${yAxis.label} against ${xAxis.label}: a curve that falls steeply, then flattens out, and never touches either axis.`
            : `Graph of ${yAxis.label} against ${xAxis.label}: a straight line through the origin.`}
          >
            {geo.yTicks.map((t) => (
              <g key={`y${t}`}>
                <line x1={geo.pad.left} x2={W - geo.pad.right} y1={geo.sy(t)} y2={geo.sy(t)} className="lhx-pl-grid" />
                <text x={geo.pad.left - 6} y={geo.sy(t) + 4} textAnchor="end" className="lhx-pl-tick">{formatNumber(t)}</text>
              </g>
            ))}
            {geo.xTicks.map((t) => (
              <g key={`x${t}`}>
                <line y1={geo.pad.top} y2={H - geo.pad.bottom} x1={geo.sx(t)} x2={geo.sx(t)} className="lhx-pl-grid" />
                <text x={geo.sx(t)} y={H - geo.pad.bottom + 15} textAnchor="middle" className="lhx-pl-tick">{formatNumber(t)}</text>
              </g>
            ))}
            <line x1={geo.pad.left} x2={W - geo.pad.right} y1={geo.sy(0)} y2={geo.sy(0)} className="lhx-pl-axis" />
            <line x1={geo.sx(0)} x2={geo.sx(0)} y1={geo.pad.top} y2={geo.sy(0)} className="lhx-pl-axis" />
            <text x={(geo.pad.left + W - geo.pad.right) / 2} y={H - 4} textAnchor="middle" className="lhx-pl-axlab">{xAxis.label}</text>
            <path d={geo.path} className={inverse ? 'lhx-pl-curve is-inverse' : 'lhx-pl-curve'} />
            {geo.points.map((p) => <circle key={p.x} cx={p.cx} cy={p.cy} r={3.5} className="lhx-pl-pt" />)}
            {point && (
              <g>
                <line x1={point.cx} x2={point.cx} y1={point.cy} y2={geo.sy(0)} className="lhx-pl-guide" />
                <line x1={geo.sx(0)} x2={point.cx} y1={point.cy} y2={point.cy} className="lhx-pl-guide" />
                <circle cx={point.cx} cy={point.cy} r={7} className="lhx-pl-now-dot" />
              </g>
            )}
          </svg>
          <figcaption className="lhx-note-figcap">
            {yAxis.label} (up) against {xAxis.label} (across). {inverse
              ? 'A curve: it falls fast, then flattens, and never touches the axes.'
              : 'A straight line that starts at the origin (0, 0).'}
          </figcaption>
        </figure>
      )}
    </div>
  )
}
