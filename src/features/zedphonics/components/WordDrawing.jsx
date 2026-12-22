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
  shell: (
    <>
      <path d="M50 86C28 86 8 62 12 40C16 20 34 12 50 12C66 12 84 20 88 40C92 62 72 86 50 86Z" fill="#ffb7a0" />
      <path d="M50 82V18M43 82L26 26M57 82L74 26M37 80L14 46M63 80L86 46" />
      <path d="M36 80H64V92H36Z" fill="#ff8a3d" />
    </>
  ),
  sheep: (
    <>
      <path d="M34 72V90M62 72V90" strokeWidth={8} />
      <path d="M24 72C10 72 6 58 14 52C8 40 20 30 32 36C36 24 54 24 60 34C70 28 82 38 78 48C88 54 84 72 70 70C62 78 52 76 48 72C42 78 30 78 24 72Z" fill="#ffffff" />
      <path d="M66 50A12 14 0 1 0 90 50A12 14 0 1 0 66 50Z" fill="#5f6592" />
      <path d="M80 46V47" stroke="#ffffff" strokeWidth={5} />
    </>
  ),
  shoe: (
    <>
      <path d="M12 32H38C42 46 52 52 66 54C80 56 88 62 88 76H12Z" fill="#2f7fe0" />
      <path d="M8 74H92V86H8Z" fill="#ffffff" />
      <path d="M44 42L36 50M52 49L45 57M62 53L56 62" stroke="#ffffff" />
    </>
  ),
  ship: (
    <>
      <path d="M8 60H92L78 86H22Z" fill="#ef5a5f" />
      <path d="M26 42H74V60H26Z" fill="#ffffff" />
      <path d="M36 20H48V42H36ZM56 20H68V42H56Z" fill="#ffc542" />
      <path d="M38 51V52M50 51V52M62 51V52" strokeWidth={6} />
      <path d="M4 92Q14 86 24 92Q34 98 44 92Q54 86 64 92Q74 98 84 92Q90 88 96 92" stroke="#2f7fe0" strokeWidth={5} />
    </>
  ),
  chair: (
    <>
      <path d="M24 10H34V92H24Z" fill="#c98a4b" />
      <path d="M66 60H76V92H66Z" fill="#c98a4b" />
      <path d="M34 18H62V30H34ZM34 36H62V46H34Z" fill="#e0a868" />
      <path d="M62 14H70V56H62Z" fill="#c98a4b" />
      <path d="M20 52H82V64H20Z" fill="#e0a868" />
    </>
  ),
  cheese: (
    <>
      <path d="M8 54L70 22C84 24 92 38 92 54Z" fill="#ffe08a" />
      <path d="M8 54H92V84H8Z" fill="#ffc542" />
      <path d="M21 68A7 7 0 1 0 35 68A7 7 0 1 0 21 68ZM51 74A5 5 0 1 0 61 74A5 5 0 1 0 51 74ZM66 66A8 7 0 1 0 82 66A8 7 0 1 0 66 66Z" fill="#e59a1f" />
    </>
  ),
  clock: (
    <>
      <path d="M8 50A42 42 0 1 0 92 50A42 42 0 1 0 8 50Z" fill="#6cb2ff" />
      <path d="M18 50A32 32 0 1 0 82 50A32 32 0 1 0 18 50Z" fill="#ffffff" />
      <path d="M50 50V28M50 50L66 58" strokeWidth={6} />
      <path d="M50 21V23M50 77V79M21 50H23M77 50H79" strokeWidth={5} />
    </>
  ),
  truck: (
    <>
      <path d="M4 26H60V70H4Z" fill="#4fbf7a" />
      <path d="M60 40H78L94 56V70H60Z" fill="#ffc542" />
      <path d="M68 46H76L84 56H68Z" fill="#d9ecff" />
      <path d="M13 74A11 11 0 1 0 35 74A11 11 0 1 0 13 74ZM63 74A11 11 0 1 0 85 74A11 11 0 1 0 63 74Z" fill="#4a4d75" />
      <path d="M24 73V75M74 73V75" stroke="#ffffff" strokeWidth={6} />
    </>
  ),
  duck: (
    <>
      <path d="M10 58C22 60 36 58 46 50H70C88 54 90 70 82 80C70 90 34 90 22 80C14 74 10 66 10 58Z" fill="#ffc542" />
      <path d="M47 32A19 19 0 1 0 85 32A19 19 0 1 0 47 32Z" fill="#ffc542" />
      <path d="M82 28L97 34L83 41Z" fill="#ff8a3d" />
      <path d="M69 27V28" strokeWidth={7} />
      <path d="M34 66Q48 78 62 66" />
    </>
  ),
  sock: (
    <>
      <path d="M36 8H68V50C68 58 62 62 54 66L34 78C20 86 8 74 16 62C20 56 36 52 36 42Z" fill="#ef5a5f" />
      <path d="M36 8H68V22H36Z" fill="#ffffff" />
      <path d="M40 32H64M40 41H64" stroke="#ffffff" />
    </>
  ),
  king: (
    <>
      <path d="M24 40H76V62C76 80 64 92 50 92C36 92 24 80 24 62Z" fill="#a4511b" />
      <path d="M16 12L34 24L50 6L66 24L84 12L78 42H22Z" fill="#ffc542" />
      <path d="M26 66C34 72 42 64 50 70C58 64 66 72 74 66C74 82 64 92 50 92C36 92 26 82 26 66Z" fill="#2b2d51" />
      <path d="M40 53V54M60 53V54" strokeWidth={7} />
      <path d="M44 78Q50 82 56 78" stroke="#ffffff" />
    </>
  ),
  swing: (
    <>
      <path d="M6 92L22 10H78L94 92" strokeWidth={7} />
      <path d="M36 12V68M64 12V68" stroke="#7a4a1e" />
      <path d="M28 66H72V76H28Z" fill="#ef5a5f" />
    </>
  ),
  ring: (
    <>
      <path d="M24 64A26 26 0 1 0 76 64A26 26 0 1 0 24 64Z" strokeWidth={13} />
      <path d="M24 64A26 26 0 1 0 76 64A26 26 0 1 0 24 64Z" stroke="#ffc542" strokeWidth={6} />
      <path d="M50 40L32 22L40 10H60L68 22Z" fill="#9fd0ff" />
      <path d="M32 22H68M44 10L42 22L50 40L58 22L56 10" />
    </>
  ),
  thumb: (
    <>
      <path d="M34 46C44 40 48 28 48 14C48 6 62 6 64 18C66 28 62 38 60 42H82C92 42 92 54 84 56C92 58 90 68 82 70C88 74 84 82 76 82C80 88 74 92 68 92H46C40 92 36 88 34 86Z" fill="#a4511b" />
      <path d="M10 42H34V92H10Z" fill="#2f7fe0" />
      <path d="M66 56H82M66 70H80M64 82H74" />
    </>
  ),
  three: (
    <>
      <path d="M32 26A18 18 0 1 0 68 26A18 18 0 1 0 32 26Z" fill="#ef5a5f" />
      <path d="M8 70A18 18 0 1 0 44 70A18 18 0 1 0 8 70Z" fill="#6cb2ff" />
      <path d="M56 70A18 18 0 1 0 92 70A18 18 0 1 0 56 70Z" fill="#ffc542" />
    </>
  ),
  wheel: (
    <>
      <path d="M8 50A42 42 0 1 0 92 50A42 42 0 1 0 8 50Z" fill="#4a4d75" />
      <path d="M22 50A28 28 0 1 0 78 50A28 28 0 1 0 22 50Z" fill="#d9ecff" />
      <path d="M50 22V78M22 50H78M30 30L70 70M70 30L30 70" />
      <path d="M42 50A8 8 0 1 0 58 50A8 8 0 1 0 42 50Z" fill="#ffc542" />
    </>
  ),
  whale: (
    <>
      <path d="M6 58C6 36 28 30 48 34C66 38 72 52 82 50C78 40 76 30 80 24C86 26 88 32 88 36C92 32 96 32 98 34C98 46 94 58 86 66C78 80 56 86 38 84C18 82 6 74 6 58Z" fill="#6cb2ff" />
      <path d="M10 66C24 76 48 76 62 66" />
      <path d="M24 52V53" strokeWidth={7} />
      <path d="M36 28V18M36 18Q34 8 24 12M36 18Q38 8 48 12" stroke="#2f7fe0" />
    </>
  ),
  dress: (
    <>
      <path d="M34 8L42 18H58L66 8L74 14L64 40L86 90H14L36 40L26 14Z" fill="#f08fa8" />
      <path d="M36 40H64" />
      <path d="M28 74H72M22 84H78" stroke="#ffffff" />
    </>
  ),
  cross: (
    <>
      <path d="M24 8L50 34L76 8L92 24L66 50L92 76L76 92L50 66L24 92L8 76L34 50L8 24Z" fill="#ef5a5f" />
    </>
  ),
  coffee: (
    <>
      <path d="M70 48H78C94 48 94 74 78 74H70" strokeWidth={10} />
      <path d="M70 48H78C94 48 94 74 78 74H70" stroke="#ffffff" strokeWidth={4} />
      <path d="M14 40H72V72C72 82 64 88 56 88H30C22 88 14 82 14 72Z" fill="#ffffff" />
      <path d="M14 40A29 7 0 1 0 72 40A29 7 0 1 0 14 40Z" fill="#7a4a1e" />
      <path d="M32 26Q26 20 32 14Q38 8 32 4M52 26Q46 20 52 14Q58 8 52 4" stroke="#8a90b8" />
    </>
  ),
  hill: (
    <>
      <path d="M2 90C18 40 34 26 48 26C64 26 82 46 98 90Z" fill="#4fbf7a" />
      <path d="M62 30V14" strokeWidth={5} />
      <path d="M52 12A10 9 0 1 0 72 12A10 9 0 1 0 52 12Z" fill="#2e9e5b" />
      <path d="M30 60L34 54L38 60M56 72L60 66L64 72M66 54L70 48L74 54" />
    </>
  ),
  puzzle: (
    <>
      <path d="M10 34H34C28 22 34 10 44 10C54 10 60 22 54 34H78V56C90 50 98 56 98 66C98 76 90 82 78 76V94H10Z" fill="#b07be0" />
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
