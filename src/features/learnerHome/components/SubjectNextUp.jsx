/**
 * The "Next up" card on a subject's own page, and on the same subject's page
 * under Study notes. The whole card answers a tap; it has one button.
 *
 * `topic` is `{ name, strand?, status }`; `status` 'in-progress' reads
 * "Continue", anything else "Start".
 */
import '../learnerSubject.css'

export default function SubjectNextUp({ topic, onOpen }) {
  const action = topic.status === 'in-progress' ? 'Continue' : 'Start'
  return (
    <section className="lhx-card lhx-subj-next" aria-labelledby="lhx-subj-next-k">
      <div className="lhx-subj-next-main">
        <p id="lhx-subj-next-k" className="lhx-kicker">Next up</p>
        <p className="lhx-subj-next-name">{topic.name}</p>
      </div>
      <button
        type="button"
        className="lhx-btn lhx-btn-primary lhx-subj-next-btn"
        aria-label={`${action}: ${[topic.name, topic.strand].filter(Boolean).join(' — ')}`}
        onClick={() => onOpen(topic)}
      >
        {action}
      </button>
    </section>
  )
}
