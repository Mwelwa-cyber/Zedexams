/** The book did not open: a bad line, or a book this account does not have. */
export default function BookMissing({ status, onRetry, onLeave }) {
  const missing = status === 'missing'
  return (
    <div className="tbk-card tbk-missing" role="alert">
      <p><b>{missing ? 'This book is not open to you yet.' : 'The book did not load. Check your connection.'}</b></p>
      <p className="tbk-acts">
        {missing ? null : <button type="button" className="tbk-btn is-go" onClick={onRetry}>Try again</button>}
        <button type="button" className="tbk-btn" onClick={onLeave}>Go back</button>
      </p>
    </div>
  )
}
