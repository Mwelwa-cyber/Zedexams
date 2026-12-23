/** The last step: Zed cheers and the child sees every sound they know, or the words they read. */
export default function DoneStep({ line, items }) {
  return (
    <div className="zph-done">
      <img src="/images/characters/poses/zed-celebrate.webp" alt="Zed celebrating" />
      <div>
        <h2>Well done!</h2>
        <p>{line}</p>
        <div className={`zph-done-sounds ${items.length > 16 ? 'is-lots' : items.length > 8 || items.join('').length > 22 ? 'is-many' : ''}`}>
          {items.map((s) => <span key={s} className="zph-reading">{s}</span>)}
        </div>
      </div>
    </div>
  )
}
