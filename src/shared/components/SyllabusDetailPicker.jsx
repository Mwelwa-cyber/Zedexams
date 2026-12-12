import { useEffect } from 'react'
import { useSyllabusSelection } from '../hooks/useSyllabusSelection.js'

/**
 * Competence + learning-activity picker for a chosen sub-topic.
 *
 * Reports the resolved selection through `onChange` (see syllabusSelection.js
 * for its shape). With one competence there is nothing to choose, so only the
 * activities are shown; with none, the component renders nothing.
 */
export default function SyllabusDetailPicker({
  subject, grade, topic, subtopic, curriculumMode = 'cbc',
  onChange,
  showStandard = true,
  className = '',
}) {
  const { selection, loading, error, pickCompetence, toggle, selectAll } =
    useSyllabusSelection({ subject, grade, topic, subtopic, curriculumMode })

  // Hand the resolved selection upward whenever it changes.
  useReportSelection(selection, onChange)

  if (loading) return <p className="text-xs text-slate-500">Loading competences…</p>
  if (error || !selection) return null
  const { competences, competence, allActivities, activities, standard } = selection

  return (
    <div className={className}>
      {competences.length > 1 && (
        <fieldset className="mb-3">
          <legend className="studio-label">Specific competence</legend>
          {competences.map((c) => (
            <label key={c.text} className="flex items-start gap-2 py-1 text-sm">
              <input
                type="radio"
                name="syllabus-competence"
                checked={c.text === competence.text}
                onChange={() => pickCompetence(c.text)}
              />
              <span>{c.text}</span>
            </label>
          ))}
        </fieldset>
      )}
      {allActivities.length > 0 && (
        <fieldset>
          <legend className="studio-label">
            Learning activities ({activities.length}/{allActivities.length})
          </legend>
          {allActivities.map((a) => (
            <label key={a} className="flex items-start gap-2 py-1 text-sm">
              <input type="checkbox" checked={activities.includes(a)} onChange={() => toggle(a)} />
              <span>{a}</span>
            </label>
          ))}
          <button type="button" className="text-xs underline mt-1" onClick={selectAll}>
            Select all
          </button>
        </fieldset>
      )}
      {showStandard && standard && (
        <p className="text-xs text-slate-600 mt-2">
          <strong>Expected standard:</strong> {standard.replace(/^•\s*/gm, '')}
        </p>
      )}
    </div>
  )
}

function useReportSelection(selection, onChange) {
  useEffect(() => { if (onChange) onChange(selection) }, [selection]) // eslint-disable-line react-hooks/exhaustive-deps
}
