/**
 * Small drawings for words that have no picture yet. Our own outlines, on the
 * same 100 by 100 square; a real picture replaces one in zedphonicsContent.js.
 */
const INK = { stroke: '#2b2d51', strokeWidth: 3.5, strokeLinejoin: 'round', strokeLinecap: 'round' }

const ARMS = 'M32 56C28 72 20 78 10 74M42 60C42 78 36 88 25 90M58 60C58 78 64 88 75 90M68 56C72 72 80 78 90 74'

const DRAWINGS = {
  city: (
    <>
      <path d="M8 90V44h22v46z" fill="#6cb2ff" />
      <path d="M30 90V14h26v76z" fill="#ffc542" />
      <path d="M56 90V34h36v56z" fill="#ef5a5f" />
      <path d="M38 26h2M47 26h2M38 40h2M47 40h2M38 54h2M47 54h2M15 56h2M22 56h2M15 70h2M22 70h2M66 47h3M79 47h3M66 61h3M79 61h3" strokeWidth={6} />
      <path d="M38 90V72h10v18M68 90V74h12v16" fill="#ffffff" />
      <path d="M4 90h92" />
    </>
  ),
  egg: (
    <>
      <path d="M50 10C72 10 86 42 86 60C86 80 70 92 50 92C30 92 14 80 14 60C14 42 28 10 50 10Z" fill="#fff2d6" />
      <path d="M31 48C33 37 37 30 43 25" stroke="#ffffff" strokeWidth={6} />
    </>
  ),
  gate: (
    <>
      <path d="M18 34H82V43H18ZM18 52H82V61H18ZM18 70H82V79H18Z" fill="#e0a868" />
      <path d="M18 72L76 34H82V41L24 79H18Z" fill="#e0a868" />
      <path d="M8 20H18V90H8ZM82 20H92V90H82Z" fill="#c98a4b" />
      <path d="M4 90H96" />
    </>
  ),
  octopus: (
    <>
      <path d={ARMS} strokeWidth={14} />
      <path d={ARMS} stroke="#b07be0" strokeWidth={7} />
      <path d="M50 8C70 8 78 24 76 40C75 52 70 62 50 62C30 62 25 52 24 40C22 24 30 8 50 8Z" fill="#b07be0" />
      <path d="M41 34V35M59 34V35" strokeWidth={8} />
      <path d="M42 46Q50 53 58 46" />
    </>
  ),
  sitting: (
    <>
      <path d="M22 66h34v6H22zM28 72v18M50 72v18" fill="#c98a4b" />
      <path d="M34 40h16v26H34z" fill="#ff8a3d" />
      <path d="M36 60h34v10H36z" fill="#2f7fe0" />
      <path d="M62 68h10v20H62z" fill="#2f7fe0" />
      <path d="M62 88h18M46 46l16 10" />
      <circle cx="42" cy="24" r="15" fill="#a4511b" />
      <path d="M27 22c2-18 28-18 30 0-8-6-22-6-30 0z" fill="#2b2d51" />
      <path d="M44 25v1M52 25v1M44 31q5 4 9 0" />
    </>
  ),
  pin: (
    <>
      <path d="M61 27 16 88l4 3 46-61" fill="#cfd4ea" />
      <circle cx="70" cy="20" r="13" fill="#ef5a5f" />
      <path d="M66 16q3-4 7-3" stroke="#ffffff" />
    </>
  ),
  mat: (
    <>
      <path d="M22 32h56l16 38H6z" fill="#ff8a3d" />
      <path d="M30 42h40l9 18H21z" fill="#ffe1a8" />
      <path d="M6 70v8M17 70v8M28 70v8M39 70v8M50 70v8M61 70v8M72 70v8M83 70v8M94 70v8M22 32v-6M36 32v-6M50 32v-6M64 32v-6M78 32v-6" />
    </>
  ),
  map: (
    <>
      <path d="M8 24l28-10 28 10 28-10v62L64 86 36 76 8 86z" fill="#d6f0dd" />
      <path d="M36 14v62M64 24v62" />
      <path d="M16 66q6-14 14-10M42 56q8-6 10-16M58 36q10 0 10 8" strokeDasharray="5 6" />
      <path d="M74 48l10 10M84 48 74 58" stroke="#d13b3f" />
    </>
  ),
}

export default function WordDrawing({ name }) {
  return (
    <svg className="zph-pic" viewBox="0 0 100 100" fill="none" aria-hidden="true" {...INK}>
      {DRAWINGS[name]}
    </svg>
  )
}

export const DRAWING_NAMES = Object.keys(DRAWINGS)
