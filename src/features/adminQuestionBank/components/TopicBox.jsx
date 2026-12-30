import { gradeChoices, gradeName } from '../../../utils/topicGrade'

const BOX = 'min-h-[40px] w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-800'

const GRADES = Array.from({ length: 12 }, (_, i) => `G${i + 1}`)
const FORMS = ['F1', 'F2', 'F3', 'F4']
const TAUGHT = { old: GRADES, new: [...GRADES.slice(0, 6), ...FORMS] }
const NO_GRADE = { old: '', new: '' }

/** The grade a topic is taught in, once it is picked: only where the syllabus has it in one grade. */
const onlyGrade = grades => ({
  old: grades?.old?.length === 1 ? grades.old[0] : '',
  new: grades?.new?.length === 1 ? grades.new[0] : '',
})

function GradePick({ label, value, all, maybe, onPick }) {
  return (
    <label className="space-y-1 text-xs font-bold text-gray-700">
      <span>{label}</span>
      <select className={BOX} value={value} onChange={e => onPick(e.target.value)}>
        <option value="">{maybe?.length ? `Not clear: ${gradeChoices(maybe)}` : 'Not given'}</option>
        {all.map(g => <option key={g} value={g}>{gradeName(g)}</option>)}
      </select>
    </label>
  )
}

/**
 * A topic and a sub-topic to type or pick, and the grade the topic is taught in
 * under each syllabus. `topics` is the syllabus list to pick from
 * ([{ label, subtopics, grades }]); anything else may be typed.
 */
export default function TopicBox({ id, topic, subtopic, topicGrade = NO_GRADE, topics = [], onChange }) {
  const find = label => topics.find(t => t.label.toLowerCase() === label.trim().toLowerCase())
  const picked = find(topic)
  const grades = { ...NO_GRADE, ...topicGrade }
  return (
    <div className="grid gap-2 sm:grid-cols-2">
      <label className="space-y-1 text-xs font-bold text-gray-700">
        <span>Topic</span>
        <input
          className={BOX} value={topic} maxLength={80} list={`topics-${id}`} placeholder="Type or pick a topic"
          onChange={e => onChange({ topic: e.target.value, subtopic: '', topicGrade: onlyGrade(find(e.target.value)?.grades) })}
        />
      </label>
      <label className="space-y-1 text-xs font-bold text-gray-700">
        <span>Sub-topic (optional)</span>
        <input
          className={BOX} value={subtopic} maxLength={80} list={`subtopics-${id}`}
          onChange={e => onChange({ topic, subtopic: e.target.value, topicGrade: grades })}
        />
      </label>
      {[['old', 'Topic’s grade, old syllabus'], ['new', 'Topic’s grade, new syllabus']].map(([key, label]) => (
        <GradePick
          key={key} label={label} value={grades[key]} all={TAUGHT[key]} maybe={picked?.grades?.[key]}
          onPick={g => onChange({ topic, subtopic, topicGrade: { ...grades, [key]: g } })}
        />
      ))}
      <datalist id={`topics-${id}`}>{topics.map(t => <option key={t.label} value={t.label} />)}</datalist>
      <datalist id={`subtopics-${id}`}>{(picked?.subtopics || []).map(s => <option key={s} value={s} />)}</datalist>
    </div>
  )
}
