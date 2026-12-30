const BOX = 'min-h-[40px] w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-800'

/**
 * A topic and a sub-topic to type or pick. `topics` is the syllabus list to pick
 * from ([{ label, subtopics }]); anything else may be typed.
 */
export default function TopicBox({ id, topic, subtopic, topics = [], onChange }) {
  const picked = topics.find(t => t.label.toLowerCase() === topic.trim().toLowerCase())
  return (
    <div className="grid gap-2 sm:grid-cols-2">
      <label className="space-y-1 text-xs font-bold text-gray-700">
        <span>Topic</span>
        <input
          className={BOX} value={topic} maxLength={80} list={`topics-${id}`} placeholder="Type or pick a topic"
          onChange={e => onChange({ topic: e.target.value, subtopic: '' })}
        />
      </label>
      <label className="space-y-1 text-xs font-bold text-gray-700">
        <span>Sub-topic (optional)</span>
        <input
          className={BOX} value={subtopic} maxLength={80} list={`subtopics-${id}`}
          onChange={e => onChange({ topic, subtopic: e.target.value })}
        />
      </label>
      <datalist id={`topics-${id}`}>{topics.map(t => <option key={t.label} value={t.label} />)}</datalist>
      <datalist id={`subtopics-${id}`}>{(picked?.subtopics || []).map(s => <option key={s} value={s} />)}</datalist>
    </div>
  )
}
