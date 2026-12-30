/**
 * What the sheet check found, said where the teacher is about to download.
 *
 * A sheet with a stopping fault (a question missing, marks that do not add up,
 * an answer printed) must not reach learners as a finished PDF. The Word copy
 * stays open, because Word is where a teacher can put the fault right by hand.
 */

import { sbaSheetFaults } from '../../../shared/utils/sbaTaskToPaper'

export default function SbaSheetCheck({ task, onMakeAgain }) {
  const { stops, looks } = sbaSheetFaults(task)
  if (!stops.length && !looks.length) return null
  const stopped = stops.length > 0
  return (
    <div
      role={stopped ? 'alert' : 'status'}
      data-testid={stopped ? 'sba-sheet-stopped' : 'sba-sheet-look'}
      className={`text-sm rounded-lg border px-3 py-2 space-y-1 ${stopped
        ? 'bg-red-50 border-red-200 text-red-800' : 'bg-amber-50 border-amber-200 text-amber-800'}`}
    >
      <p className="font-bold">
        {stopped ? 'This sheet is not ready for learners' : 'Check this before you mark'}
      </p>
      <ul className="list-disc pl-5">
        {[...stops, ...looks].map((message) => <li key={message}>{message}</li>)}
      </ul>
      {stopped && (
        <p>
          The PDF is off until this is put right. Make the task again, or download the Word copy and correct it there.
        </p>
      )}
      {stopped && onMakeAgain && (
        <button type="button" onClick={onMakeAgain} className="studio-btn-ghost">Make it again</button>
      )}
    </div>
  )
}
