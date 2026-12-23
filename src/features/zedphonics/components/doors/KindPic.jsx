const INK = { stroke: '#2b2d51', strokeWidth: 2.6, strokeLinejoin: 'round', strokeLinecap: 'round' }
const link = (x, colour, width) => <rect x={x} y="22" width="32" height="20" rx="10" stroke={colour} strokeWidth={width} />

/**
 * Our own small picture for each kind of sound. None of them shows a word from
 * a lesson: that would give the word away.
 */
const PICS = [
  // A speech bubble with a sound in it.
  <><path d="M12 10h40a6 6 0 0 1 6 6v22a6 6 0 0 1-6 6H30L18 55V44h-6a6 6 0 0 1-6-6V16a6 6 0 0 1 6-6z" fill="#6cb2ff" {...INK} /><path d="M20 23v8M28 18v18M36 21v12M44 24v6" stroke="#fff" strokeWidth="4" strokeLinecap="round" /></>,
  // Three beads on a string: three sounds, one after the other.
  <><path d="M3 24Q32 46 61 24" {...INK} /><circle cx="15" cy="32" r="8.5" fill="#ef5a5f" {...INK} /><circle cx="32" cy="36" r="8.5" fill="#ffc542" {...INK} /><circle cx="49" cy="32" r="8.5" fill="#8fcf4a" {...INK} /></>,
  // Two links that hold on to each other.
  <>{link(6, '#2b2d51', 10)}{link(6, '#ff8a3d', 5)}{link(27, '#2b2d51', 10)}{link(27, '#6cb2ff', 5)}<path d="M29 22a10 10 0 0 1 9 10" stroke="#2b2d51" strokeWidth="10" /><path d="M27.5 22h.5a10 10 0 0 1 10 10v1" stroke="#ff8a3d" strokeWidth="5" /></>,
  // A playground slide: the sounds slide together.
  <><path d="M14 56V14M26 56V14M14 26h12M14 36h12M14 46h12" {...INK} /><path d="M12 13h16c3 0 5 2 6 5 4 14 9 27 25 29v8C37 54 30 40 26 22H12z" fill="#8fcf4a" {...INK} /></>,
  // The red cap that magic e wears.
  <><path d="M10 40c0-15 9-24 21-24s20 9 20 22c-14-4-28-4-41 2z" fill="#ef5a5f" {...INK} /><path d="M51 38c6 1 10 4 11 8-9-3-34-5-50 1-4-2-4-6-2-7 13-6 27-6 41-2z" fill="#c94046" {...INK} /><circle cx="31" cy="15" r="3" fill="#fff" {...INK} /></>,
  // A ball: a team plays together.
  <><circle cx="32" cy="32" r="23" fill="#fff" {...INK} /><path d="M32 22l9 6.5-3.5 10.5h-11L23 28.5z" fill="#2b2d51" {...INK} /><path d="M32 22V9.5M41 28.5l12.5-4M37.5 39l7.5 11M26.5 39L19 50M23 28.5l-12.5-4" {...INK} /></>,
  // A wheel that turns in the wind.
  <><path d="M32 28v32" {...INK} /><path d="M32 27C32 14 40 8 47 8c0 10-5 17-15 19z" fill="#ef5a5f" {...INK} /><path d="M32 27c13 0 19 8 19 15-10 0-17-5-19-15z" fill="#ffc542" {...INK} /><path d="M32 27c0 13-8 19-15 19 0-10 5-17 15-19z" fill="#8fcf4a" {...INK} /><path d="M32 27C19 27 13 19 13 12c10 0 17 5 19 15z" fill="#6cb2ff" {...INK} /><circle cx="32" cy="27" r="3.5" fill="#fff" {...INK} /></>,
  // Three balloons: three letters together.
  <><path d="M18 31q6 14 14 27M32 27v31M46 31q-6 14-14 27" {...INK} /><ellipse cx="16" cy="21" rx="10" ry="12" fill="#ffc542" {...INK} /><ellipse cx="48" cy="21" rx="10" ry="12" fill="#6cb2ff" {...INK} /><ellipse cx="32" cy="16" rx="10.5" ry="12.5" fill="#ef5a5f" {...INK} /></>,
  // A mask: the same sound, dressed another way.
  <><path d="M5 24c9-7 18-7 27-2 9-5 18-5 27 2 1 12-5 22-14 22-6 0-10-4-13-9-3 5-7 9-13 9C10 46 4 36 5 24z" fill="#a98be8" {...INK} /><ellipse cx="20" cy="32" rx="6" ry="4.5" fill="#fff" {...INK} /><ellipse cx="44" cy="32" rx="6" ry="4.5" fill="#fff" {...INK} /></>,
  // A young plant: a word grows at its ends.
  <><path d="M32 46V22" {...INK} /><path d="M32 30C32 19 24 12 12 13c0 11 8 18 20 17z" fill="#8fcf4a" {...INK} /><path d="M32 24C32 13 40 6 52 7c0 11-8 18-20 17z" fill="#2ec06a" {...INK} /><path d="M17 44h30l-4 14H21z" fill="#ff8a3d" {...INK} /></>,
]

export default function KindPic({ stage }) {
  return <svg className="zph-kind-pic" viewBox="0 0 64 64" fill="none" aria-hidden="true">{PICS[stage - 1]}</svg>
}
