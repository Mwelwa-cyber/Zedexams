import { CloseIcon, SpeakerIcon } from '../Icons'

const COLOURS = ['#e8457a', '#f0702e', '#2f9e5b', '#2d7fd1', '#7a4fd0']
const Name = () => <span className="zph-name" aria-hidden="true">{[...'Zedphonics'].map((c, i) => <i key={i} style={{ color: COLOURS[i % COLOURS.length] }}>{c}</i>)}</span>

/** The thin line along the top: the name, what this screen is, its title to hear, and the way out. */
export default function LookTop({ leave, onLeave, say, onSay, children }) {
  return (
    <div className="zph-look-top">
      <Name />
      <div className="zph-look-middle">{children}</div>
      <div className="zph-look-ways">
        <button type="button" className="zph-round" aria-label={`Hear: ${say}`} onClick={onSay}><SpeakerIcon /></button>
        <button type="button" className="zph-round" aria-label={leave} onClick={onLeave}><CloseIcon /></button>
      </div>
    </div>
  )
}
