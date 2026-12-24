/** Grey lines where a card's contents will be, while they load. */
export default function CardPlaceholder({ label = 'Loading…', lines = 3 }) {
  return (
    <div className="tdv2-placeholder" role="status">
      <span className="sr-only">{label}</span>
      {Array.from({ length: lines }, (_, i) => (
        <span key={i} className="zx-sk" aria-hidden="true" />
      ))}
    </div>
  )
}
