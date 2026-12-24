/**
 * MarkScheduleView — the class mark schedule teachers compile
 * after a test cycle: one row per pupil with per-subject marks, an
 * auto-computed total, the class position (ties share a position), and
 * a suggested report comment per position band — the three things the
 * upcoming Mark Schedule studio automates.
 *
 * Shared by the Mark Schedule studio, the /teachers sample library
 * and (later) the teacher library detail view.
 *
 * Reads a `schedule` artifact:
 *   header   — { school, grade, term, year }
 *   subjects — [{ key, label, max }]
 *   pupils   — [{ sn, name, marks: { [key]: n }, total, position, comment }]
 *
 * `mode` is 'marks' (raw, out of each subject's max) or 'percent' —
 * the percentage view is DERIVED here from the same marks (each subject
 * converted to % of its max, plus an AVERAGE % column), demonstrating
 * the studio's switch-and-everything-recalculates behaviour. Positions
 * are the official ones from the raw totals in both views.
 *
 * Serif on white with a black grid, mirroring the other official
 * documents.
 */

import {
  NO_MARK, averagePercent, commentToPrint, hasAnyMark, hasMark, noMarkNote, percentFor, scheduleHeading,
} from '../../../shared/utils/markSchedule.js'

const DOC_FONT = { fontFamily: "Georgia, 'Times New Roman', serif" }
const TD = 'border border-current p-1.5 align-top'

export default function MarkScheduleView({ schedule, mode = 'marks' }) {
  if (!schedule) return null
  const h = schedule.header || {}
  const subjects = schedule.subjects || []
  const maxTotal = subjects.reduce((sum, s) => sum + (s.max || 0), 0)
  const isPercent = mode === 'percent'
  // Asked of the marks, like the downloads: a schedule saved earlier may hold
  // a total of 0 and a last place for a pupil who was absent.
  const place = (p) => (hasAnyMark(p.marks, subjects) ? p.position : NO_MARK)
  const totalOf = (p) => {
    if (!hasAnyMark(p.marks, subjects)) return NO_MARK
    return isPercent ? averagePercent(p.marks, subjects) : p.total
  }
  const note = noMarkNote(schedule.pupils, subjects)

  return (
    <article
      className="bg-white text-black rounded-xl border theme-border px-4 py-5 sm:px-6 text-[12px]"
      style={DOC_FONT}
    >
      {/* Document head */}
      <div className="text-center">
        <div className="text-base font-bold uppercase">{h.school}</div>
        <div className="mt-1 border-y border-current py-1 text-sm font-bold tracking-[0.12em] uppercase">
          {scheduleHeading(h)}
        </div>
      </div>

      {/* Schedule grid — the clean A4 schedule, no comment column: with
          five subjects (and classes of 80+) the page has no room for one. */}
      <div className="mt-4 overflow-x-auto">
        <table className="w-full border-collapse border border-current min-w-[620px]">
          <thead>
            <tr className="align-bottom">
              <th className={`${TD} font-bold text-left w-[5%]`}>SN</th>
              <th className={`${TD} font-bold text-left w-[26%]`}>PUPIL'S NAME</th>
              {subjects.map((s) => (
                <th key={s.key} className={`${TD} font-bold text-center`}>
                  {s.label}{isPercent && ' %'}
                </th>
              ))}
              <th className={`${TD} font-bold text-center`}>{isPercent ? 'AVERAGE %' : 'TOTAL'}</th>
              <th className={`${TD} font-bold text-center`}>POSITION</th>
            </tr>
            {/* Max-marks row, exactly like the printed schedule */}
            <tr className="italic">
              <td className={TD} />
              <td className={`${TD} text-right pr-2`}>Out of</td>
              {subjects.map((s) => (
                <td key={s.key} className={`${TD} text-center`}>{isPercent ? 100 : s.max}</td>
              ))}
              <td className={`${TD} text-center font-bold`}>{isPercent ? 100 : maxTotal}</td>
              <td className={TD} />
            </tr>
          </thead>
          <tbody>
            {(schedule.pupils || []).map((p) => (
              <tr key={p.sn}>
                <td className={`${TD} text-center`}>{p.sn}</td>
                <td className={`${TD} font-bold uppercase`}>{p.name}</td>
                {subjects.map((s) => (
                  <td key={s.key} className={`${TD} text-center`}>
                    {!hasMark(p.marks?.[s.key]) ? '' : isPercent ? percentFor(p.marks[s.key], s.max) : p.marks[s.key]}
                  </td>
                ))}
                <td className={`${TD} text-center font-bold`}>{totalOf(p)}</td>
                <td className={`${TD} text-center font-bold`}>{place(p)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {note && <p className="mt-2 text-[11px]">{note}</p>}

      {/* Page 2 — the report comments sheet. The schedule stays clean;
          the suggested comments print on their own sheet, one line per
          pupil, ready to copy into report books. */}
      <div className="mt-6 pt-5 border-t-2 border-dashed border-current">
        <div className="text-center">
          <div className="text-[10px] font-bold tracking-[0.2em] uppercase opacity-60">Page 2</div>
          <div className="mt-1 border-y border-current py-1 text-sm font-bold tracking-[0.12em] uppercase inline-block px-6">
            Report Comments Sheet
          </div>
        </div>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full border-collapse border border-current min-w-[520px]">
            <thead>
              <tr>
                <th className={`${TD} font-bold text-left w-[6%]`}>SN</th>
                <th className={`${TD} font-bold text-left w-[26%]`}>PUPIL'S NAME</th>
                <th className={`${TD} font-bold text-center w-[10%]`}>POSITION</th>
                <th className={`${TD} font-bold text-left`}>SUGGESTED COMMENT</th>
              </tr>
            </thead>
            <tbody>
              {(schedule.pupils || []).map((p) => (
                <tr key={p.sn}>
                  <td className={`${TD} text-center`}>{p.sn}</td>
                  <td className={`${TD} font-bold uppercase`}>{p.name}</td>
                  <td className={`${TD} text-center font-bold`}>{place(p)}</td>
                  <td className={TD}>{commentToPrint(p, subjects)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <p className="mt-3 text-[11px] italic opacity-75">
        {isPercent
          ? 'Every subject converts to a percentage of its maximum, with the average per pupil — switch views any time, nothing is retyped. Positions follow the official raw totals; ties share a position. '
          : 'Totals and positions are calculated automatically — ties share a position. '}
        Suggested comments print on their own sheet so the A4 schedule stays clean
        even for classes of 80+, ready to copy into report books. Every comment is
        editable.
      </p>
    </article>
  )
}
