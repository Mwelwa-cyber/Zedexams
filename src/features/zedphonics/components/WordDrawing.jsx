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
  bag: (
    <>
      <path d="M34 34V26C34 10 66 10 66 26V34" stroke="#7a4a1e" strokeWidth={6} />
      <path d="M16 34H84L90 88H10Z" fill="#e0a868" />
      <path d="M15 46H85" />
      <path d="M44 40H56V54H44Z" fill="#ffc542" />
    </>
  ),
  bed: (
    <>
      <path d="M8 26H18V86H8ZM82 44H92V86H82Z" fill="#c98a4b" />
      <path d="M18 58H82V74H18Z" fill="#fff2d6" />
      <path d="M20 46Q20 42 24 42H38Q42 42 42 46V58H20Z" fill="#ffffff" />
      <path d="M42 48H78Q82 48 82 52V68H42Z" fill="#6cb2ff" />
      <path d="M47 57H77" stroke="#ffffff" />
    </>
  ),
  bus: (
    <>
      <path d="M6 28Q6 20 14 20H84Q94 20 94 32V74H6Z" fill="#ffc542" />
      <path d="M14 30H28V46H14ZM34 30H48V46H34ZM54 30H68V46H54ZM74 30H88V74H74Z" fill="#d9ecff" />
      <path d="M11 56H69" stroke="#ef5a5f" strokeWidth={5} />
      <path d="M16 76A10 10 0 1 0 36 76A10 10 0 1 0 16 76Z" fill="#4a4d75" />
      <path d="M58 76A10 10 0 1 0 78 76A10 10 0 1 0 58 76Z" fill="#4a4d75" />
    </>
  ),
  cup: (
    <>
      <path d="M72 38H80C96 38 96 66 80 66H68" strokeWidth={9} />
      <path d="M72 38H80C96 38 96 66 80 66H68" stroke="#6cb2ff" strokeWidth={3} />
      <path d="M16 26H74V60C74 78 62 86 45 86C28 86 16 78 16 60Z" fill="#6cb2ff" />
      <path d="M21 38H69" stroke="#ffffff" strokeWidth={5} />
    </>
  ),
  heart: (
    <>
      <path d="M50 88C20 66 8 50 8 34C8 10 40 8 50 28C60 8 92 10 92 34C92 50 80 66 50 88Z" fill="#ef5a5f" />
      <path d="M22 36C22 29 26 25 31 24" stroke="#ffffff" strokeWidth={6} />
    </>
  ),
  house: (
    <>
      <path d="M18 46H82V88H18Z" fill="#ffe1a8" />
      <path d="M6 50L50 12L94 50Z" fill="#ef5a5f" />
      <path d="M42 62H58V88H42Z" fill="#c98a4b" />
      <path d="M24 58H36V70H24ZM64 58H76V70H64Z" fill="#6cb2ff" />
      <path d="M4 88H96" />
    </>
  ),
  jet: (
    <>
      <path d="M40 44L22 14H34L62 44Z" fill="#9fd0ff" />
      <path d="M12 48L6 24H18L30 44Z" fill="#ef5a5f" />
      <path d="M12 44H76C88 44 94 50 94 55C94 60 88 64 76 64H26C16 64 10 56 12 44Z" fill="#ffffff" />
      <path d="M42 56L26 86H38L66 56Z" fill="#9fd0ff" />
      <path d="M32 51V52M48 51V52M64 51V52" strokeWidth={6} />
      <path d="M78 45L82 53H93" />
    </>
  ),
  jug: (
    <>
      <path d="M70 34C96 28 96 74 70 68" strokeWidth={10} />
      <path d="M70 34C96 28 96 74 70 68" stroke="#7fd0a0" strokeWidth={4} />
      <path d="M14 14L26 32L20 74Q20 88 34 88H60Q74 88 74 74L68 32V14Z" fill="#7fd0a0" />
      <path d="M29 50H65" stroke="#ffffff" strokeWidth={5} />
    </>
  ),
  log: (
    <>
      <path d="M20 34H80C98 34 98 78 80 78H20Z" fill="#c98a4b" />
      <path d="M6 56A14 22 0 1 0 34 56A14 22 0 1 0 6 56Z" fill="#f3d3a2" />
      <path d="M14 56A6 10 0 1 0 26 56A6 10 0 1 0 14 56Z" />
      <path d="M46 46H64M52 58H80M44 68H60" stroke="#7a4a1e" />
    </>
  ),
  up: (
    <>
      <path d="M50 6L84 42H64V92H36V42H16Z" fill="#4fbf7a" />
      <path d="M44 46V82" stroke="#ffffff" strokeWidth={5} />
    </>
  ),
  fox: (
    <>
      <path d="M14 10L36 30H64L86 10L88 52L50 90L12 52Z" fill="#ff8a3d" />
      <path d="M12 52L34 50L50 74L66 50L88 52L50 90Z" fill="#ffffff" />
      <path d="M22 24L23 38L32 32ZM78 24L77 38L68 32Z" fill="#2b2d51" />
      <path d="M38 40V41M62 40V41" strokeWidth={8} />
      <path d="M45 84H55L50 90Z" fill="#2b2d51" strokeWidth={5} />
    </>
  ),
  six: (
    <>
      <path d="M9 32A11 11 0 1 0 31 32A11 11 0 1 0 9 32Z" fill="#ef5a5f" />
      <path d="M39 32A11 11 0 1 0 61 32A11 11 0 1 0 39 32Z" fill="#ffc542" />
      <path d="M69 32A11 11 0 1 0 91 32A11 11 0 1 0 69 32Z" fill="#6cb2ff" />
      <path d="M9 68A11 11 0 1 0 31 68A11 11 0 1 0 9 68Z" fill="#4fbf7a" />
      <path d="M39 68A11 11 0 1 0 61 68A11 11 0 1 0 39 68Z" fill="#b07be0" />
      <path d="M69 68A11 11 0 1 0 91 68A11 11 0 1 0 69 68Z" fill="#ff8a3d" />
    </>
  ),
  vest: (
    <>
      <path d="M28 10H38C38 34 62 34 62 10H72C72 28 76 38 86 42V90H14V42C24 38 28 28 28 10Z" fill="#6cb2ff" />
      <path d="M22 80H78" stroke="#ffffff" />
    </>
  ),
  web: (
    <>
      <path d="M50 50L93 68M50 50L68 93M50 50L32 93M50 50L7 68M50 50L7 32M50 50L32 7M50 50L68 7M50 50L93 32M91 67Q72 72 67 91Q50 82 33 91Q28 72 9 67Q18 50 9 33Q28 28 33 9Q50 18 67 9Q72 28 91 33Q82 50 91 67M79 62Q66 66 62 79Q50 72 38 79Q34 66 21 62Q28 50 21 38Q34 34 38 21Q50 28 62 21Q66 34 79 38Q72 50 79 62M67 57Q59 59 57 67Q50 63 43 67Q41 59 33 57Q37 50 33 43Q41 41 43 33Q50 37 57 33Q59 41 67 43Q63 50 67 57" stroke="#7d86ad" strokeWidth={2} />
      <path d="M52 58L40 50M52 62L38 62M54 66L42 76M72 58L84 50M72 62L86 62M70 66L82 76" strokeWidth={3} />
      <path d="M50 62A12 12 0 1 0 74 62A12 12 0 1 0 50 62Z" fill="#b07be0" />
      <path d="M58 60V61M66 60V61" strokeWidth={5} />
    </>
  ),
  zigzag: (
    <>
      <path d="M8 66L26 30L44 66L62 30L80 66L92 42" strokeWidth={15} />
      <path d="M8 66L26 30L44 66L62 30L80 66L92 42" stroke="#ffc542" strokeWidth={8} />
    </>
  ),
  bin: (
    <>
      <path d="M20 30H80L74 90H26Z" fill="#9fb3d9" />
      <path d="M12 20H88V30H12Z" fill="#7d93c0" />
      <path d="M42 20V12H58V20M38 42L41 78M50 42V78M62 42L59 78" />
    </>
  ),
  hut: (
    <>
      <path d="M22 48H78V90H22Z" fill="#e0a868" />
      <path d="M50 8L94 52H6Z" fill="#c98a4b" />
      <path d="M50 10V24M36 30L30 44M50 34V46M64 30L70 44" stroke="#7a4a1e" />
      <path d="M42 62H58V90H42Z" fill="#7a4a1e" />
      <path d="M4 90H96" />
    </>
  ),
  leg: (
    <>
      <path d="M32 8H60C62 30 58 44 58 66C74 70 86 74 88 86H36C28 86 28 78 30 66C34 44 30 30 32 8Z" fill="#a4511b" />
      <path d="M28 8H64V24H28Z" fill="#2f7fe0" />
      <path d="M74 78V84M82 80V84" />
    </>
  ),
  mop: (
    <>
      <path d="M46 6H54V56H46Z" fill="#c98a4b" />
      <path d="M34 54H66V64H34Z" fill="#6cb2ff" />
      <path d="M34 64H66L80 92H20Z" fill="#fff2d6" />
      <path d="M40 66L32 90M50 66V90M60 66L68 90" />
    </>
  ),
  mug: (
    <>
      <path d="M70 36H78C96 36 96 70 78 70H70" strokeWidth={10} />
      <path d="M70 36H78C96 36 96 70 78 70H70" stroke="#ef5a5f" strokeWidth={4} />
      <path d="M16 22H70V86H16Z" fill="#ef5a5f" />
      <path d="M24 40H62M24 68H62" stroke="#ffffff" strokeWidth={5} />
    </>
  ),
  nut: (
    <>
      <path d="M36 8C54 4 64 20 60 34C58 42 62 46 70 52C86 64 84 90 64 94C44 97 32 82 36 66C38 56 34 52 27 44C16 30 20 12 36 8Z" fill="#e0a868" />
      <path d="M36 20L40 24M48 18L46 24M34 34L40 36M48 34L50 40M48 56L54 60M66 62L64 68M46 72L52 74M62 80L58 84M72 74L72 78" stroke="#a86b2d" />
    </>
  ),
  pan: (
    <>
      <path d="M66 50L94 38" strokeWidth={13} />
      <path d="M66 50L94 38" stroke="#c98a4b" strokeWidth={6} />
      <path d="M8 56A32 26 0 1 0 72 56A32 26 0 1 0 8 56Z" fill="#4a4d75" />
      <path d="M18 56A22 17 0 1 0 62 56A22 17 0 1 0 18 56Z" fill="#8a90b8" />
    </>
  ),
  pig: (
    <>
      <path d="M22 34L18 12L40 22ZM78 34L82 12L60 22Z" fill="#f08fa8" />
      <path d="M12 54A38 36 0 1 0 88 54A38 36 0 1 0 12 54Z" fill="#ffb3c4" />
      <path d="M34 64A16 12 0 1 0 66 64A16 12 0 1 0 34 64Z" fill="#f08fa8" />
      <path d="M44 63V66M56 63V66" strokeWidth={6} />
      <path d="M34 42V43M66 42V43" strokeWidth={8} />
    </>
  ),
  rod: (
    <>
      <path d="M10 92L70 10" strokeWidth={7} />
      <path d="M10 92L28 67" stroke="#c98a4b" strokeWidth={10} />
      <path d="M70 10C86 24 84 40 84 54" strokeWidth={2} />
      <path d="M84 54C96 62 96 76 84 84L76 94H92L84 84C72 76 72 62 84 54Z" fill="#6cb2ff" />
      <path d="M84 64V65" strokeWidth={5} />
    </>
  ),
  tub: (
    <>
      <path d="M8 46H92V54H8Z" fill="#ffffff" />
      <path d="M14 54H86C86 74 78 82 66 82H34C22 82 14 74 14 54Z" fill="#6cb2ff" />
      <path d="M28 82L24 92M72 82L76 92" strokeWidth={6} />
      <path d="M22 40A7 7 0 1 0 36 40A7 7 0 1 0 22 40ZM36 32A9 9 0 1 0 54 32A9 9 0 1 0 36 32ZM54 39A7 7 0 1 0 68 39A7 7 0 1 0 54 39Z" fill="#d9ecff" />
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
