/**
 * PaperPatternsPanel — the answer key and the topic order, read at a glance,
 * each with the one-tap fix beside it.
 *
 * Lives inside the Paper health panel because that is where a teacher goes to
 * ask "is this paper ready?", and a key that runs B, B, B, B is part of the
 * answer. The decisions are the pure modules' (answerKeyBalance, topicSpread);
 * this renders them and hands the two buttons back to the studio.
 */

import Icon from './studioIcons'

function KeyStrip({ analysis }) {
  const runNumbers = new Set(analysis.runs.flatMap((r) => r.numbers))
  return (
    <ol className="sv-key-strip" aria-label="Answer key in question order">
      {analysis.sequence.map((s) => (
        <li
          key={s.key || s.number}
          className={runNumbers.has(s.number) ? 'in-run' : undefined}
          title={s.movable ? `Question ${s.number}: ${s.letter}` : `Question ${s.number}: ${s.letter} (kept in place)`}
        >
          <span className="sv-key-num">{s.number}</span>
          <span className="sv-key-letter">{s.letter}</span>
        </li>
      ))}
    </ol>
  )
}

export default function PaperPatternsPanel({ answerKey, topics, onSpreadAnswers, onMixTopics }) {
  const showKey = answerKey && answerKey.total > 0
  const showTopics = topics && topics.checkable
  if (!showKey && !showTopics) return null

  return (
    <section className="sv-health-group sv-patterns" aria-label="Answer key and topic order">
      <h4><Icon name="key" size={14} /> Answer key and topic order</h4>

      {showKey && (
        <div className="sv-pattern-row">
          <div className="sv-pattern-text">
            <strong>
              {answerKey.balanced ? 'Answer key is spread out' : 'Answer key has a pattern'}
            </strong>
            <span className="sv-pattern-counts">
              {answerKey.letters.map((l) => `${l} ${answerKey.counts[l] || 0}`).join(' · ')}
            </span>
          </div>
          <KeyStrip analysis={answerKey} />
          {!answerKey.balanced && (
            <div className="sv-pattern-action">
              <button
                type="button"
                className="sv-btn sv-btn-outline sv-btn-sm"
                onClick={onSpreadAnswers}
                disabled={!onSpreadAnswers || answerKey.movableCount === 0}
              >
                <Icon name="reset" size={14} /> Spread the answers
              </button>
              <small>
                {answerKey.movableCount === 0
                  ? 'Every question with a pattern is fixed in place (locked, scanned, or its letters matter).'
                  : 'Swaps the right answer with another option. Nothing else changes, and Undo puts it back.'}
              </small>
            </div>
          )}
        </div>
      )}

      {showTopics && (
        <div className="sv-pattern-row">
          <div className="sv-pattern-text">
            <strong>{topics.mixed ? 'Topics are mixed' : 'Some neighbours share a topic'}</strong>
            {!topics.mixed && (
              <span className="sv-pattern-counts">
                {topics.runs.slice(0, 3).map((r) => `Q${r.numbers[0]}–${r.numbers[r.numbers.length - 1]} ${r.topic}`).join(' · ')}
                {topics.runs.length > 3 ? ' …' : ''}
              </span>
            )}
          </div>
          {!topics.mixed && (
            <div className="sv-pattern-action">
              <button
                type="button"
                className="sv-btn sv-btn-outline sv-btn-sm"
                onClick={onMixTopics}
                disabled={!onMixTopics}
              >
                <Icon name="layoutRows" size={14} /> Mix the topics
              </button>
              <small>
                Re-orders questions inside each section. Passages, page breaks and locked
                questions stay put. Do this before spreading the answers.
              </small>
            </div>
          )}
        </div>
      )}
    </section>
  )
}
