import { pictureUrl } from '../../lib/zedphonicsContent'

/** The moving pictures on the four doors, drawn by us in the mockup's shapes. */
const FRIENDS = '/images/characters/zed-zara-reading.webp'
const TORTOISE = pictureUrl('tortoise')
const HARE = pictureUrl('hare')

/** `zph-go` moves only while its door's turn is on (--run). */
const go = (name, seconds, after = 0) => ({ animationName: `zph-go-${name}`, animationDuration: `${seconds}s`, ...(after && { animationDelay: `${after}s` }) })

const Scene = ({ children }) => <svg className="zph-door-scene" viewBox="0 -64 200 400" fill="none">{children}</svg>
const Letter = ({ x, y, size, fill = '#1f2350', children }) => (
  <text x={x} y={y} textAnchor="middle" fontFamily="Andika, Nunito, sans-serif" fontWeight="700" fontSize={size} fill={fill}>{children}</text>
)

/** A star with four points. */
export function Twinkle({ x, y, r, fill = '#ffe9a3', after = 0 }) {
  const n = r * 0.18
  return <path className="zph-go" style={go('twinkle', 2.6, after)} fill={fill} d={`M${x} ${y - r}Q${x + n} ${y - n} ${x + r} ${y}Q${x + n} ${y + n} ${x} ${y + r}Q${x - n} ${y + n} ${x - r} ${y}Q${x - n} ${y - n} ${x} ${y - r}Z`} />
}

/** The pencil, with its point at 0, 0. */
export const Pencil = ({ scale = 1 }) => (
  <g transform={`rotate(32) scale(${scale})`}>
    <path d="M0 0L-8 -18H8Z" fill="#ffdcae" /><path d="M0 0L-3 -7H3Z" fill="#1f2350" />
    <path d="M-8 -18H8V-68H-8Z" fill="#ff7a45" /><path d="M-2.7 -18H2.7V-68H-2.7Z" fill="#ff9d70" />
    <path d="M-8 -68H8V-76H-8Z" fill="#e4e7fb" /><rect x="-8" y="-88" width="16" height="13" rx="5" fill="#ff8fa8" />
  </g>
)

/** An animal or Zed and Zara, standing on the ground of the picture. */
const Friend = ({ src, className, moves, children }) => (
  <span className={`zph-door-friend ${className}`} data-moves={moves}>
    {children(<img src={src} alt="" draggable="false" />)}
  </span>
)

export const LearnScene = () => (
  <>
    <Scene>
      <circle cx="150" cy="22" r="24" fill="#ffe680" />
      <path className="zph-go" style={go('drift', 11)} d="M22 66a13 13 0 0 1 1-26 20 20 0 0 1 38-4 14 14 0 0 1 9 30z" fill="#fff" opacity=".9" />
      <ellipse cx="40" cy="290" rx="110" ry="42" fill="#6fcb7b" /><ellipse cx="170" cy="300" rx="110" ry="40" fill="#84d98e" /><path d="M0 296H200V340H0Z" fill="#84d98e" />
      {[['s', 48, 172, 20], ['a', 98, 134, 23], ['t', 150, 166, 20]].map(([letter, x, y, r], i) => (
        <g key={letter} className="zph-go" style={go('bubble', 7, i * 0.9)}><circle cx={x} cy={y} r={r} fill="#fff" /><Letter x={x} y={y + r * 0.38} size={r * 1.35}>{letter}</Letter></g>
      ))}
    </Scene>
    <Friend src={TORTOISE} className="is-tortoise" moves="hop">
      {(img) => <span className="zph-go" style={go('walk', 9)}><span className="zph-go" style={go('step', 1.1)}>{img}</span></span>}
    </Friend>
  </>
)

export const SoundScene = () => (
  <>
    <Scene>
      <circle cx="100" cy="40" r="30" fill="#fff0b8" />
      <ellipse cx="30" cy="300" rx="100" ry="34" fill="#ffc04f" /><path d="M0 300Q100 280 200 300V340H0Z" fill="#ffae42" />
      {['m', 'a', 't'].map((letter, i) => (
        <g key={letter} className="zph-go" style={go('tile', 6, i * 0.9)}><rect x={22 + i * 54.5} y="118" width="47" height="56" rx="14" fill="#fff" /><Letter x={45.5 + i * 54.5} y="160" size="42">{letter}</Letter></g>
      ))}
      <path d="M25 198H175" stroke="#fff" strokeWidth="10" strokeLinecap="round" />
      <path className="zph-go" style={{ ...go('fill', 6), transformOrigin: '0 50%' }} d="M25 198H175" stroke="#ff5c39" strokeWidth="10" strokeLinecap="round" />
      <circle className="zph-go" style={go('knob', 6)} cx="25" cy="198" r="13" fill="#ff5c39" stroke="#fff" strokeWidth="5" />
    </Scene>
    <Friend src={HARE} className="is-hare" moves="hop">
      {(img) => <span className="zph-go" style={go('run', 6)}><span className="zph-go" style={go('bound', 0.9)}>{img}</span></span>}
    </Friend>
  </>
)

// The big s the pencil writes.
const BIG_S = 'M135.8 164.8C123.5 144.3 68.2 144.3 68.2 175.1C68.2 207.9 139.9 195.6 139.9 228.4C139.9 261.2 78.4 261.2 62 236.6'

export const WriteScene = () => (
  <Scene>
    <circle cx="168" cy="40" r="16" fill="#e4daff" /><circle cx="34" cy="20" r="10" fill="#e4daff" /><path d="M0 286H200V340H0Z" fill="#a58cf7" />
    <g transform="rotate(-4 100 210)">
      <rect x="30" y="118" width="140" height="180" rx="16" fill="#8b70e6" /><rect x="30" y="112" width="140" height="180" rx="16" fill="#fff" />
      <path d="M42 150H158M42 254H158" stroke="#d5d9f3" strokeWidth="2.5" strokeDasharray="3 7" strokeLinecap="round" />
    </g>
    <path d={BIG_S} stroke="#e9e3ff" strokeWidth="24" strokeLinecap="round" />
    <path className="zph-go" style={{ ...go('ink', 6), animationTimingFunction: 'linear' }} d={BIG_S} pathLength="1" strokeDasharray="1 2" stroke="#ff7a45" strokeWidth="17" strokeLinecap="round" />
    <g className="zph-go zph-door-pen" style={{ ...go('pen', 6), animationTimingFunction: 'linear' }}><g className="zph-from-point" data-moves="shake"><Pencil scale={1.05} /></g></g>
  </Scene>
)

const STARS = [[28, 96, 9, 0], [170, 104, 11, 0.8], [100, 92, 7, 1.4, '#fff'], [36, 30, 12, 0.5, '#fff'], [150, 16, 9, 1.9], [92, -10, 8, 1.1], [180, 58, 6, 0.3, '#fff']]

export const StoriesScene = () => (
  <>
    <Scene>
      <circle cx="100" cy="206" r="78" fill="#fff3c9" />
      {STARS.map(([x, y, r, after, fill]) => <Twinkle key={x} x={x} y={y} r={r} after={after} fill={fill} />)}
      <path d="M0 300Q100 276 200 300V340H0Z" fill="#25226b" />
      {[['#ff8fb1', 84], ['#6cb2ff', 104], ['#ffc531', 122]].map(([fill, x], i) => <circle key={x} className="zph-go" style={go('rise', 3.6, i * 1.2)} cx={x} cy="232" r="4" fill={fill} />)}
    </Scene>
    <Friend src={FRIENDS} className="is-friends" moves="shake">
      {(img) => <span className="zph-go" style={go('sway', 4.5)}>{img}</span>}
    </Friend>
  </>
)

/** The friend at the left of the page behind a door. */
export const Pal = ({ door }) => {
  if (door === 'write') {
    return (
      <span className="zph-pal-pic" data-moves="hop">
        <svg viewBox="-20 -92 100 104" fill="none"><g className="zph-go zph-from-point" style={go('wiggle', 1.6)}><Pencil scale={1.02} /></g></svg>
      </span>
    )
  }
  const [src, how] = { sound: [HARE, go('bound', 1.1)], stories: [FRIENDS, go('sway', 4.5)] }[door] || [TORTOISE, go('step', 1.6)]
  return <span className="zph-pal-pic" data-moves={door === 'stories' ? 'shake' : 'hop'}><img className="zph-go" style={how} src={src} alt="" draggable="false" /></span>
}
