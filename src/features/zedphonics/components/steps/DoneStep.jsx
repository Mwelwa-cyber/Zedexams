/** The last step: Zed cheers and the child sees every sound they know. */
export default function DoneStep({ sounds }) {
  return (
    <div className="zph-done">
      <img src="/images/characters/poses/zed-celebrate.webp" alt="Zed celebrating" />
      <div>
        <h2>Well done!</h2>
        <p>You know {sounds.length} {sounds.length === 1 ? 'sound' : 'sounds'}</p>
        <div className={`zph-done-sounds ${sounds.length > 16 ? 'is-lots' : sounds.length > 8 ? 'is-many' : ''}`}>
          {sounds.map((s) => <span key={s} className="zph-reading">{s}</span>)}
        </div>
      </div>
    </div>
  )
}
