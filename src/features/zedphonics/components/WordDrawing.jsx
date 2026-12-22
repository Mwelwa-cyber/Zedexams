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
  belt: (
    <>
      <path d="M6 40H94V62H6Z" fill="#a4611f" />
      <path d="M34 32H66V70H34Z" fill="#ffc542" />
      <path d="M43 41H57V61H43Z" fill="#a4611f" />
      <path d="M50 51H70M78 51H79M87 51H88" stroke="#2b2d51" strokeWidth={5} />
    </>
  ),
  blanket: (
    <>
      <path d="M12 16H88V76H12Z" fill="#6cb2ff" />
      <path d="M12 36H88M12 56H88M37 16V76M63 16V76" stroke="#ffffff" strokeWidth={6} />
      <path d="M12 16H88V76H12Z" />
      <path d="M18 76V88M30 76V88M42 76V88M54 76V88M66 76V88M78 76V88" />
    </>
  ),
  block: (
    <>
      <path d="M16 34L50 18L84 34L50 50Z" fill="#ffe08a" />
      <path d="M16 34L50 50V90L16 72Z" fill="#ffc542" />
      <path d="M84 34L50 50V90L84 72Z" fill="#ff8a3d" />
    </>
  ),
  bread: (
    <>
      <path d="M14 46C2 40 6 20 24 22H76C94 20 98 40 86 46V84H14Z" fill="#e0a868" />
      <path d="M32 32L38 44M48 32L54 44M64 32L70 44" stroke="#a4611f" />
    </>
  ),
  brick: (
    <>
      <path d="M8 44L28 28H92V58L72 74H8Z" fill="#c9502f" />
      <path d="M8 44H72V74M72 44L92 28" />
      <path d="M22 59H23M40 59H41M58 59H59" strokeWidth={9} />
    </>
  ),
  brush: (
    <>
      <path d="M44 8H56V48H44Z" fill="#c98a4b" />
      <path d="M28 48H72V64H28Z" fill="#2f7fe0" />
      <path d="M30 64H70L76 92H24Z" fill="#ffe08a" />
      <path d="M40 70L37 92M50 70V92M60 70L63 92" />
    </>
  ),
  cloud: (
    <>
      <path d="M26 76C4 76 4 48 24 48C24 26 54 20 60 40C78 32 90 46 82 56C100 58 96 76 80 76Z" fill="#d9e9ff" />
    </>
  ),
  crab: (
    <>
      <path d="M26 62L10 56M26 70L8 72M30 78L16 88M74 62L90 56M74 70L92 72M70 78L84 88" />
      <path d="M30 50C20 46 16 38 16 30M70 50C80 46 84 38 84 30" strokeWidth={6} />
      <path d="M16 32C2 26 6 8 20 10L16 20L26 16C32 26 26 34 16 32ZM84 32C98 26 94 8 80 10L84 20L74 16C68 26 74 34 84 32Z" fill="#ef5a5f" />
      <path d="M22 66C22 44 78 44 78 66C78 88 22 88 22 66Z" fill="#ef5a5f" />
      <path d="M42 50V40M58 50V40" />
      <path d="M42 38V39M58 38V39" strokeWidth={9} />
      <path d="M42 70Q50 77 58 70" />
    </>
  ),
  crown: (
    <>
      <path d="M12 78L8 28L30 48L50 16L70 48L92 28L88 78Z" fill="#ffc542" />
      <path d="M12 78H88V90H12Z" fill="#ff8a3d" />
      <path d="M50 62V63" stroke="#ef5a5f" strokeWidth={12} />
      <path d="M28 66V67M72 66V67" stroke="#2f7fe0" strokeWidth={9} />
    </>
  ),
  desk: (
    <>
      <path d="M14 44V90M86 44V90" strokeWidth={6} />
      <path d="M54 44H86V72H54Z" fill="#e0a868" />
      <path d="M54 58H86M68 51H72M68 65H72" />
      <path d="M6 34H94V44H6Z" fill="#c98a4b" />
      <path d="M22 34V24H46V34" fill="#6cb2ff" />
    </>
  ),
  drop: (
    <>
      <path d="M50 8C62 30 78 46 78 64C78 82 66 92 50 92C34 92 22 82 22 64C22 46 38 30 50 8Z" fill="#6cb2ff" />
      <path d="M34 64C34 72 38 78 45 80" stroke="#ffffff" strokeWidth={6} />
    </>
  ),
  flag: (
    <>
      <path d="M20 8V94" strokeWidth={6} />
      <path d="M22 14C40 4 56 26 88 14V56C56 68 40 46 22 56Z" fill="#ff8a3d" />
    </>
  ),
  fridge: (
    <>
      <path d="M24 6H76V90H24Z" fill="#d9e9ff" />
      <path d="M24 36H76" />
      <path d="M34 18V28M34 46V64" strokeWidth={6} />
      <path d="M32 90V96M68 90V96" />
    </>
  ),
  frog: (
    <>
      <path d="M22 62C2 60 4 90 26 88M78 62C98 60 96 90 74 88" fill="#2e9e5b" />
      <path d="M18 60C18 32 82 32 82 60C82 92 18 92 18 60Z" fill="#4fbf7a" />
      <path d="M22 28C22 12 44 12 44 28C44 44 22 44 22 28ZM56 28C56 12 78 12 78 28C78 44 56 44 56 28Z" fill="#ffffff" />
      <path d="M34 28V29M66 28V29" strokeWidth={9} />
      <path d="M32 62Q50 78 68 62" />
    </>
  ),
  glass: (
    <>
      <path d="M22 10H78L70 90H30Z" fill="#ffffff" />
      <path d="M25 40H75L70 90H30Z" fill="#a9d2ff" />
      <path d="M22 10H78L70 90H30Z" />
      <path d="M36 52L38 78" stroke="#ffffff" strokeWidth={5} />
    </>
  ),
  globe: (
    <>
      <path d="M16 42A32 32 0 1 0 80 42A32 32 0 1 0 16 42Z" fill="#6cb2ff" />
      <path d="M28 26C38 16 50 24 44 34C38 42 30 38 26 46C20 42 20 34 28 26ZM56 40C68 36 74 46 68 56C62 66 54 62 54 54Z" fill="#4fbf7a" />
      <path d="M72 10C96 26 96 60 70 76M48 80V90M30 92H66" />
    </>
  ),
  grapes: (
    <>
      <path d="M50 24V8M50 14C60 4 74 8 78 18C68 24 56 22 50 14Z" fill="#4fbf7a" />
      <path d="M18 34A11 11 0 1 0 40 34A11 11 0 1 0 18 34ZM39 34A11 11 0 1 0 61 34A11 11 0 1 0 39 34ZM60 34A11 11 0 1 0 82 34A11 11 0 1 0 60 34ZM28 53A11 11 0 1 0 50 53A11 11 0 1 0 28 53ZM50 53A11 11 0 1 0 72 53A11 11 0 1 0 50 53ZM39 72A11 11 0 1 0 61 72A11 11 0 1 0 39 72Z" fill="#b07be0" />
    </>
  ),
  grass: (
    <>
      <path d="M4 90C14 74 14 52 8 38C24 50 28 66 28 78C30 54 32 34 44 18C44 40 48 58 48 78C52 60 58 40 72 26C68 46 68 62 68 78C72 66 80 54 94 46C86 60 88 76 96 90Z" fill="#4fbf7a" />
    </>
  ),
  lamp: (
    <>
      <path d="M30 10H70L88 52H12Z" fill="#ffc542" />
      <path d="M46 52H54V82H46Z" fill="#c98a4b" />
      <path d="M26 82H74V92H26Z" fill="#c98a4b" />
    </>
  ),
  plate: (
    <>
      <path d="M8 50A42 42 0 1 0 92 50A42 42 0 1 0 8 50Z" fill="#ffffff" />
      <path d="M24 50A26 26 0 1 0 76 50A26 26 0 1 0 24 50Z" fill="#d9e9ff" />
    </>
  ),
  plum: (
    <>
      <path d="M50 28C76 14 92 36 88 58C84 80 66 92 50 92C34 92 16 80 12 58C8 36 24 14 50 28Z" fill="#8a4fc0" />
      <path d="M50 28C44 44 44 58 50 70" />
      <path d="M50 28C50 18 54 10 60 6M56 16C66 6 80 10 84 18C74 26 62 24 56 16Z" fill="#4fbf7a" />
    </>
  ),
  plus: (
    <>
      <path d="M38 10H62V38H90V62H62V90H38V62H10V38H38Z" fill="#4fbf7a" />
    </>
  ),
  present: (
    <>
      <path d="M14 44H86V92H14Z" fill="#6cb2ff" />
      <path d="M8 30H92V46H8Z" fill="#2f7fe0" />
      <path d="M43 30H57V92H43Z" fill="#ffc542" />
      <path d="M50 30C30 32 22 12 34 8C44 6 50 20 50 30C50 20 56 6 66 8C78 12 70 32 50 30Z" fill="#ffc542" />
    </>
  ),
  scarf: (
    <>
      <path d="M58 40H78V90H58Z" fill="#ef5a5f" />
      <path d="M58 72H78" stroke="#ffffff" strokeWidth={6} />
      <path d="M58 40H78V90H58Z" />
      <path d="M12 28C12 6 88 6 88 28C88 52 12 52 12 28Z" fill="#ef5a5f" />
      <path d="M28 27C30 17 70 17 72 27C68 35 32 35 28 27Z" fill="#ffffff" />
      <path d="M62 90V96M68 90V96M74 90V96" />
    </>
  ),
  screen: (
    <>
      <path d="M8 14H92V70H8Z" fill="#2b2d51" />
      <path d="M16 22H84V62H16Z" fill="#a9d2ff" />
      <path d="M44 70H56V84H44Z" fill="#cfd4ea" />
      <path d="M28 88H72" strokeWidth={7} />
    </>
  ),
  shelf: (
    <>
      <path d="M22 26H34V62H22Z" fill="#ef5a5f" />
      <path d="M34 18H46V62H34Z" fill="#ffc542" />
      <path d="M46 30H58V62H46Z" fill="#6cb2ff" />
      <path d="M64 60L74 26L86 30L76 62Z" fill="#4fbf7a" />
      <path d="M6 62H94V72H6Z" fill="#c98a4b" />
      <path d="M20 72V84L32 72M80 72V84L68 72" />
    </>
  ),
  shrub: (
    <>
      <path d="M50 92V70M50 84L36 72M50 80L62 70" strokeWidth={6} />
      <path d="M22 72C2 70 6 44 22 46C18 22 46 14 52 28C66 12 90 28 80 46C98 48 94 72 76 72Z" fill="#4fbf7a" />
      <path d="M34 44V45M56 40V41M68 56V57M42 60V61" stroke="#ef5a5f" strokeWidth={8} />
    </>
  ),
  sink: (
    <>
      <path d="M50 44V22C50 6 72 6 72 22" stroke="#2b2d51" strokeWidth={13} />
      <path d="M50 44V22C50 6 72 6 72 22" stroke="#cfd4ea" strokeWidth={7} />
      <path d="M72 30V36" stroke="#6cb2ff" strokeWidth={6} />
      <path d="M8 46H92C92 72 78 80 66 80H34C22 80 8 72 8 46Z" fill="#ffffff" />
      <path d="M8 46H92" strokeWidth={6} />
      <path d="M44 80V94H56V80" fill="#cfd4ea" />
    </>
  ),
  skirt: (
    <>
      <path d="M32 14H68L90 84H10Z" fill="#ff8fb6" />
      <path d="M40 26L30 84M50 26V84M60 26L70 84" />
      <path d="M32 14H68V26H32Z" fill="#b07be0" />
    </>
  ),
  sled: (
    <>
      <path d="M28 52V74M52 52V74M74 52V74" />
      <path d="M10 40H88V52H10Z" fill="#ef5a5f" />
      <path d="M8 76H84C98 76 98 54 86 52" strokeWidth={6} />
      <path d="M88 44L96 22" />
    </>
  ),
  slide: (
    <>
      <path d="M16 26V92M34 26V92M16 44H34M16 60H34M16 76H34" />
      <path d="M34 24C56 28 52 80 92 80V90C44 92 50 42 28 34Z" fill="#ffc542" />
      <path d="M16 26C16 10 34 10 34 24" />
    </>
  ),
  smile: (
    <>
      <path d="M10 50A40 40 0 1 0 90 50A40 40 0 1 0 10 50Z" fill="#ffc542" />
      <path d="M36 38V40M64 38V40" strokeWidth={9} />
      <path d="M28 56H72C70 78 30 78 28 56Z" fill="#ffffff" />
    </>
  ),
  spider: (
    <>
      <path d="M50 4V34" />
      <path d="M36 50L16 34L10 46M34 58L10 58L4 70M36 66L16 78L14 92M64 50L84 34L90 46M66 58L90 58L96 70M64 66L84 78L86 92" />
      <path d="M28 60C28 26 72 26 72 60C72 92 28 92 28 60Z" fill="#6b5aa8" />
      <path d="M42 56V57M58 56V57" stroke="#ffffff" strokeWidth={9} />
      <path d="M42 70Q50 76 58 70" stroke="#ffffff" />
    </>
  ),
  spoon: (
    <>
      <path d="M46 48H54V94H46Z" fill="#cfd4ea" />
      <path d="M50 6C66 6 70 22 68 34C66 46 58 52 50 52C42 52 34 46 32 34C30 22 34 6 50 6Z" fill="#cfd4ea" />
      <path d="M41 32C41 22 44 16 48 14" stroke="#ffffff" strokeWidth={5} />
    </>
  ),
  spring: (
    <>
      <path d="M28 14H72M72 14L28 28L72 42L28 56L72 70L28 84H72" stroke="#2b2d51" strokeWidth={11} />
      <path d="M28 14H72M72 14L28 28L72 42L28 56L72 70L28 84H72" stroke="#cfd4ea" strokeWidth={5} />
    </>
  ),
  square: (
    <>
      <path d="M16 16H84V84H16Z" fill="#6cb2ff" />
    </>
  ),
  star: (
    <>
      <path d="M50 6L63 36L95 39L71 60L78 92L50 75L22 92L29 60L5 39L37 36Z" fill="#ffc542" />
    </>
  ),
  straw: (
    <>
      <path d="M58 60L68 10L88 4" stroke="#2b2d51" strokeWidth={12} />
      <path d="M58 60L68 10L88 4" stroke="#ef5a5f" strokeWidth={6} />
      <path d="M22 34H76L70 94H28Z" fill="#ffe08a" />
      <path d="M24 48H74" />
    </>
  ),
  sweets: (
    <>
      <path d="M30 36L8 20V50Z" fill="#ff8fb6" />
      <path d="M66 36L88 20V50Z" fill="#ff8fb6" />
      <path d="M28 36A20 18 0 1 0 68 36A20 18 0 1 0 28 36Z" fill="#ef5a5f" />
      <path d="M40 28L54 46" stroke="#ffffff" strokeWidth={6} />
      <path d="M36 76L16 62V90ZM70 76L92 62V90Z" fill="#a9d2ff" />
      <path d="M34 76A18 15 0 1 0 72 76A18 15 0 1 0 34 76Z" fill="#2f7fe0" />
    </>
  ),
  tent: (
    <>
      <path d="M50 14L94 86H6Z" fill="#ff8a3d" />
      <path d="M50 38L70 86H30Z" fill="#2b2d51" />
      <path d="M50 14V4" />
    </>
  ),
  toast: (
    <>
      <path d="M18 46C4 38 10 14 28 16H72C90 14 96 38 82 46V88H18Z" fill="#c98a4b" />
      <path d="M27 42C16 36 22 25 32 26H68C78 25 84 36 73 42V79H27Z" fill="#ffe08a" />
    </>
  ),
  twelve: (
    <>
      <path d="M12 32L30 14V86M52 34C52 8 90 8 88 36C86 54 60 64 52 86H92" stroke="#2f7fe0" strokeWidth={13} />
    </>
  ),
  bike: (
    <>
      <path d="M6 66A17 17 0 1 0 40 66A17 17 0 1 0 6 66ZM60 66A17 17 0 1 0 94 66A17 17 0 1 0 60 66Z" fill="#d9e9ff" />
      <path d="M23 66L38 40H68L50 66ZM38 40L50 66M77 66L66 28" stroke="#ef5a5f" strokeWidth={6} />
      <path d="M58 26H74M30 32H44M37 32L39 40" strokeWidth={5} />
    </>
  ),
  bone: (
    <>
      <path d="M30 58C18 54 8 64 16 74C10 86 26 94 34 82L70 42C82 46 92 36 84 26C90 14 74 6 66 18Z" fill="#fff2d6" />
    </>
  ),
  cone: (
    <>
      <path d="M44 10H56L78 82H22Z" fill="#ff8a3d" />
      <path d="M38 30H62L67 46H33ZM30 58H70L74 70H26Z" fill="#ffffff" />
      <path d="M10 82H90V92H10Z" fill="#ff8a3d" />
    </>
  ),
  five: (
    <>
      <path d="M70 14H36L32 46C50 36 74 42 72 64C70 88 40 90 28 76" stroke="#8a4fc0" strokeWidth={14} />
    </>
  ),
  flute: (
    <>
      <path d="M8 74L80 14L92 28L20 88Z" fill="#ffc542" />
      <path d="M30 68V69M42 58V59M54 48V49M66 38V39" strokeWidth={8} />
      <path d="M20 64L32 78" />
    </>
  ),
  plane: (
    <>
      <path d="M44 44L26 12H38L66 44ZM44 56L26 88H38L66 56Z" fill="#6cb2ff" />
      <path d="M12 44L4 28H14L24 42Z" fill="#6cb2ff" />
      <path d="M12 42H76C90 42 96 46 96 50C96 54 90 58 76 58H20C14 58 12 50 12 42Z" fill="#ffffff" />
      <path d="M36 50V51M48 50V51M60 50V51" stroke="#2f7fe0" strokeWidth={7} />
      <path d="M80 44V50H94" />
    </>
  ),
  rope: (
    <>
      <path d="M74 90C96 66 88 20 50 20C14 20 12 74 48 74C78 74 72 40 50 40C36 40 36 56 48 56" stroke="#2b2d51" strokeWidth={15} />
      <path d="M74 90C96 66 88 20 50 20C14 20 12 74 48 74C78 74 72 40 50 40C36 40 36 56 48 56" stroke="#e0a868" strokeWidth={8} />
    </>
  ),
  rose: (
    <>
      <path d="M50 52V96" stroke="#2e9e5b" strokeWidth={6} />
      <path d="M50 78C62 62 76 62 84 68C76 82 62 84 50 78ZM50 88C38 72 24 72 16 78C24 92 38 94 50 88Z" fill="#4fbf7a" />
      <path d="M24 30C24 8 76 8 76 30C76 50 64 58 50 58C36 58 24 50 24 30Z" fill="#ef5a5f" />
      <path d="M40 32C40 22 60 22 60 32C60 42 46 42 46 34M30 42C38 52 62 52 70 42" />
    </>
  ),
  stone: (
    <>
      <path d="M8 78C6 56 20 34 42 28C64 22 90 44 92 78C92 86 10 88 8 78Z" fill="#b9bdd2" />
      <path d="M30 48C36 42 42 40 48 40M62 62H70M36 68H42" stroke="#ffffff" strokeWidth={5} />
    </>
  ),
  stove: (
    <>
      <path d="M12 26H88V92H12Z" fill="#cfd4ea" />
      <path d="M12 26H88V42H12Z" fill="#ffffff" />
      <path d="M26 34V35M42 34V35M58 34V35M74 34V35" stroke="#ef5a5f" strokeWidth={8} />
      <path d="M24 52H76V82H24Z" fill="#2b2d51" />
      <path d="M40 76C32 66 44 64 42 56C54 62 64 68 58 76Z" fill="#ff8a3d" />
      <path d="M22 22H42M58 22H78" strokeWidth={6} />
    </>
  ),
  tube: (
    <>
      <path d="M24 28L38 88H62L76 28Z" fill="#6cb2ff" />
      <path d="M20 18H80V30H20Z" fill="#2f7fe0" />
      <path d="M36 88H64V98H36Z" fill="#ef5a5f" />
      <path d="M36 46H64" stroke="#ffffff" strokeWidth={7} />
    </>
  ),
  bee: (
    <>
      <path d="M44 40C28 34 22 12 36 10C50 8 56 28 52 40Z" fill="#d9e9ff" />
      <path d="M56 40C52 24 64 6 76 14C86 22 72 40 60 42Z" fill="#d9e9ff" />
      <path d="M82 58A29 20 0 0 1 24 58A29 20 0 0 1 82 58Z" fill="#ffc542" />
      <path d="M44 41V75M60 41V75" strokeWidth={9} />
      <path d="M82 58L93 58M31 53V54" strokeWidth={6} />
      <path d="M30 44C26 34 20 32 14 34M27 48C20 42 14 42 9 46" />
      <path d="M27 64Q32 68 36 64" />
    </>
  ),
  feet: (
    <>
      <path d="M20 8H40V56C40 66 36 74 38 82C38 92 8 92 8 82C8 72 20 66 20 56Z" fill="#a4511b" />
      <path d="M60 8H80V56C80 66 92 72 92 82C92 92 62 92 62 82C64 74 60 66 60 56Z" fill="#a4511b" />
      <path d="M16 82V88M23 83V89M30 83V89M70 83V89M77 83V89M84 82V88" />
      <path d="M16 6H44V22H16ZM56 6H84V22H56Z" fill="#2f7fe0" />
    </>
  ),
  rain: (
    <>
      <path d="M26 52C10 52 8 32 24 30C24 12 50 8 56 22C72 14 84 26 78 34C94 36 92 52 78 52Z" fill="#cfd4ea" />
      <path d="M26 64L20 78M44 64L38 78M62 64L56 78M80 64L74 78M34 82L30 92M52 82L48 92M70 82L66 92" stroke="#2f7fe0" strokeWidth={6} />
    </>
  ),
  pie: (
    <>
      <path d="M12 54H88L78 84H22Z" fill="#cfd4ea" />
      <path d="M8 54C10 26 32 22 50 22C68 22 90 26 92 54Z" fill="#e0a868" />
      <path d="M36 34L32 44M50 32V43M64 34L68 44" />
      <path d="M8 54Q15 62 22 54Q29 62 36 54Q43 62 50 54Q57 62 64 54Q71 62 78 54Q85 62 92 54" fill="#c98a4b" />
      <path d="M40 14Q36 9 40 4M58 14Q54 9 58 4" stroke="#7c81ad" />
    </>
  ),
  tie: (
    <>
      <path d="M12 12L50 26L88 12L78 38L50 26L22 38Z" fill="#ffffff" />
      <path d="M42 24H58L62 38H38Z" fill="#ef5a5f" />
      <path d="M40 38H60L70 80L50 96L30 80Z" fill="#ef5a5f" />
      <path d="M37 56L58 44M33 72L64 54M40 84L67 68" stroke="#ffffff" strokeWidth={4} />
    </>
  ),
  boat: (
    <>
      <path d="M50 8V64" strokeWidth={5} />
      <path d="M55 12C76 24 84 42 84 56H55Z" fill="#ffc542" />
      <path d="M45 20C34 32 24 44 20 56H45Z" fill="#fff2d6" />
      <path d="M8 64H92C88 78 80 84 72 84H28C20 84 12 78 8 64Z" fill="#ef5a5f" />
      <path d="M4 90Q12 82 20 90Q28 98 36 90Q44 82 52 90Q60 98 68 90Q76 82 84 90Q90 96 96 90" stroke="#2f7fe0" strokeWidth={5} />
    </>
  ),
  snow: (
    <>
      <path d="M50 8V92M14 29L86 71M14 71L86 29" stroke="#2f7fe0" strokeWidth={6} />
      <path d="M38 14L50 26L62 14M38 86L50 74L62 86M14 43L30 38L26 22M86 57L70 62L74 78M26 78L30 62L14 57M74 22L70 38L86 43" stroke="#2f7fe0" strokeWidth={6} />
    </>
  ),
  food: (
    <>
      <path d="M96 60A46 26 0 0 1 4 60A46 26 0 0 1 96 60Z" fill="#ffffff" />
      <path d="M80 57A30 16 0 0 1 20 57A30 16 0 0 1 80 57Z" fill="#eef1ff" />
      <path d="M22 56C22 36 52 34 52 56C46 64 28 64 22 56Z" fill="#fff2d6" />
      <path d="M50 58C52 44 62 48 64 44C72 44 80 50 78 58C70 66 56 66 50 58Z" fill="#4fbf7a" />
      <path d="M36 66C38 58 54 58 58 66C52 72 42 72 36 66Z" fill="#c98a4b" />
      <path d="M36 28Q31 22 36 16M52 28Q47 22 52 16M68 28Q63 22 68 16" stroke="#7c81ad" />
    </>
  ),
  book: (
    <>
      <path d="M6 24V84H94V24Z" fill="#2f7fe0" />
      <path d="M50 26C40 14 22 14 12 18V76C24 72 40 72 50 82Z" fill="#ffffff" />
      <path d="M50 26C60 14 78 14 88 18V76C76 72 60 72 50 82Z" fill="#ffffff" />
      <path d="M20 32Q32 28 42 35M20 45Q32 41 42 48M20 58Q32 54 42 61M80 32Q68 28 58 35M80 45Q68 41 58 48M80 58Q68 54 58 61" stroke="#7c81ad" />
    </>
  ),
  foot: (
    <>
      <path d="M26 24H54V56C62 66 88 66 92 80C92 88 88 90 82 90H28C18 90 20 76 24 66C27 58 26 40 26 24Z" fill="#a4511b" />
      <path d="M20 8H60V28H20Z" fill="#2f7fe0" />
      <path d="M72 82V89M80 81V89M64 82V89" />
    </>
  ),
  boy: (
    <>
      <path d="M18 96C18 78 32 72 50 72C68 72 82 78 82 96Z" fill="#4fbf7a" />
      <path d="M42 62H58V78H42Z" fill="#a4511b" />
      <path d="M20 44C12 42 12 54 21 55M80 44C88 42 88 54 79 55" fill="#a4511b" />
      <path d="M78 42A28 30 0 0 1 22 42A28 30 0 0 1 78 42Z" fill="#a4511b" />
      <path d="M22 40C18 2 82 2 78 40C70 26 60 24 50 24C40 24 30 26 22 40Z" fill="#2b2d51" />
      <path d="M40 44V46M60 44V46" strokeWidth={7} />
      <path d="M40 57Q50 66 60 57" />
    </>
  ),
  toy: (
    <>
      <path d="M8 72V52H24L34 30H66L78 52H92V72Z" fill="#ef5a5f" />
      <path d="M33 52L40 37H48V52ZM54 37H62L69 52H54Z" fill="#d9e9ff" />
      <path d="M40 74A13 13 0 0 1 14 74A13 13 0 0 1 40 74Z" fill="#ffc542" />
      <path d="M86 74A13 13 0 0 1 60 74A13 13 0 0 1 86 74Z" fill="#ffc542" />
      <path d="M27 74V75M73 74V75" strokeWidth={7} />
      <path d="M92 62C98 62 98 50 96 44" />
    </>
  ),
  oil: (
    <>
      <path d="M40 8H60V20H40Z" fill="#ef5a5f" />
      <path d="M42 20H58V32C70 38 74 46 74 56V84C74 90 70 94 64 94H36C30 94 26 90 26 84V56C26 46 30 38 42 32Z" fill="#ffc542" />
      <path d="M26 56H74V80H26Z" fill="#ffffff" />
      <path d="M50 59C56 67 58 70 56 74C53 78 47 78 44 74C42 70 44 67 50 59Z" fill="#ffc542" />
    </>
  ),
  coin: (
    <>
      <path d="M90 50A40 40 0 0 1 10 50A40 40 0 0 1 90 50Z" fill="#ffc542" />
      <path d="M78 50A28 28 0 0 1 22 50A28 28 0 0 1 78 50Z" fill="#ffdf8f" />
      <path d="M44 40L52 34V66M42 66H62" strokeWidth={7} />
    </>
  ),
  saw: (
    <>
      <path d="M38 32L96 46V56L90 66L84 57L78 67L72 58L66 68L60 59L54 69L48 60L42 70L36 62Z" fill="#cfd4ea" />
      <path d="M8 34C10 26 34 24 40 30V66C30 74 14 74 8 64C14 54 14 44 8 34Z" fill="#c98a4b" />
      <path d="M20 40H29V58H20Z" fill="#ffffff" />
    </>
  ),
  paw: (
    <>
      <path d="M50 46C66 46 82 66 78 80C74 92 60 86 50 86C40 86 26 92 22 80C18 66 34 46 50 46Z" fill="#c98a4b" />
      <path d="M26 44A9 12 0 0 1 8 44A9 12 0 0 1 26 44Z" fill="#c98a4b" />
      <path d="M46 24A9 13 0 0 1 28 24A9 13 0 0 1 46 24Z" fill="#c98a4b" />
      <path d="M72 24A9 13 0 0 1 54 24A9 13 0 0 1 72 24Z" fill="#c98a4b" />
      <path d="M92 44A9 12 0 0 1 74 44A9 12 0 0 1 92 44Z" fill="#c98a4b" />
    </>
  ),
  draw: (
    <>
      <path d="M8 14H78V90H8Z" fill="#ffffff" />
      <path d="M18 74C22 46 32 46 36 62C40 78 48 74 50 66" stroke="#2f7fe0" strokeWidth={5} />
      <path d="M50 66L54 50L80 12L94 22L66 58Z" fill="#ffc542" />
      <path d="M50 66L54 50L66 58Z" fill="#fff2d6" />
      <path d="M80 12L86 4L98 13L94 22Z" fill="#ef5a5f" />
    </>
  ),
  launch: (
    <>
      <path d="M40 74C36 84 44 86 50 98C56 86 64 84 60 74Z" fill="#ffc542" />
      <path d="M34 48L16 66V80L36 70ZM66 48L84 66V80L64 70Z" fill="#ef5a5f" />
      <path d="M50 4C68 18 72 44 64 74H36C28 44 32 18 50 4Z" fill="#ffffff" />
      <path d="M50 4C58 10 62 18 65 27H35C38 18 42 10 50 4Z" fill="#ef5a5f" />
      <path d="M59 44A9 9 0 0 1 41 44A9 9 0 0 1 59 44Z" fill="#6cb2ff" />
    </>
  ),
  head: (
    <>
      <path d="M38 72H62V94H38Z" fill="#a4511b" />
      <path d="M14 48C4 46 4 60 15 62M86 48C96 46 96 60 85 62" fill="#a4511b" />
      <path d="M86 46A36 38 0 0 1 14 46A36 38 0 0 1 86 46Z" fill="#a4511b" />
      <path d="M14 44C10 -4 90 -4 86 44C76 26 64 22 50 22C36 22 24 26 14 44Z" fill="#2b2d51" />
      <path d="M37 47V49M63 47V49" strokeWidth={8} />
      <path d="M36 63Q50 75 64 63" />
    </>
  ),
  thread: (
    <>
      <path d="M28 24H72V78H28Z" fill="#b07be0" />
      <path d="M28 34L72 42M28 46L72 54M28 58L72 66" stroke="#ffffff" />
      <path d="M20 10H80V24H20ZM20 78H80V92H20Z" fill="#e0a868" />
      <path d="M72 72C90 74 94 60 88 48" stroke="#b07be0" strokeWidth={5} />
    </>
  ),
  down: (
    <>
      <path d="M50 94L84 58H64V8H36V58H16Z" fill="#ff8a3d" />
      <path d="M44 18V54" stroke="#ffffff" strokeWidth={5} />
    </>
  ),
  jar: (
    <>
      <path d="M28 26H72C82 34 84 42 84 52V84C84 90 80 94 74 94H26C20 94 16 90 16 84V52C16 42 18 34 28 26Z" fill="#d9e9ff" />
      <path d="M16 58H84V84C84 90 80 94 74 94H26C20 94 16 90 16 84Z" fill="#ef5a5f" />
      <path d="M24 10H76V26H24Z" fill="#ffc542" />
      <path d="M34 66H66V84H34Z" fill="#ffffff" />
    </>
  ),
  farm: (
    <>
      <path d="M4 84H96" />
      <path d="M12 84V44L34 20L56 44V84Z" fill="#ef5a5f" />
      <path d="M6 48L34 16L62 48" strokeWidth={6} />
      <path d="M24 84V58H44V84L24 58M44 58L24 84" fill="#ffffff" />
      <path d="M70 84V40C70 26 90 26 90 40V84Z" fill="#cfd4ea" />
      <path d="M70 52H90M70 66H90" />
    </>
  ),
  corn: (
    <>
      <path d="M50 4C68 14 72 40 66 70C62 84 38 84 34 70C28 40 32 14 50 4Z" fill="#ffc542" />
      <path d="M50 8V74M40 16V76M60 16V76M34 28H66M32 42H68M33 56H67" stroke="#e0a868" />
      <path d="M50 4C68 14 72 40 66 70C62 84 38 84 34 70C28 40 32 14 50 4Z" />
      <path d="M50 94C28 90 16 66 20 38C34 50 46 66 50 94Z" fill="#4fbf7a" />
      <path d="M50 94C72 90 84 66 80 38C66 50 54 66 50 94Z" fill="#4fbf7a" />
    </>
  ),
  fork: (
    <>
      <path d="M32 6V30C32 40 38 44 45 46V90C45 96 55 96 55 90V46C62 44 68 40 68 30V6H61V28H54V6H46V28H39V6Z" fill="#cfd4ea" />
    </>
  ),
  sport: (
    <>
      <path d="M92 50A42 42 0 0 1 8 50A42 42 0 0 1 92 50Z" fill="#ffffff" />
      <path d="M50 32L68 45L61 66H39L32 45Z" fill="#2b2d51" />
      <path d="M50 32V10M68 45L89 38M61 66L74 84M39 66L26 84M32 45L11 38" />
    </>
  ),
  turn: (
    <>
      <path d="M22 88V52C22 18 74 18 74 50" strokeWidth={22} />
      <path d="M22 88V52C22 18 74 18 74 50" stroke="#ff8a3d" strokeWidth={14} />
      <path d="M52 52H96L74 82Z" fill="#ff8a3d" />
    </>
  ),
  bird: (
    <>
      <path d="M84 34L98 40L84 46Z" fill="#ffc542" />
      <path d="M8 46L30 54C38 40 48 40 54 34C58 16 86 16 86 38C88 68 66 82 46 80C26 78 14 66 8 46Z" fill="#6cb2ff" />
      <path d="M32 58C42 48 58 50 62 56C58 72 40 72 32 58Z" fill="#2f7fe0" />
      <path d="M72 34V35" strokeWidth={8} />
      <path d="M44 80V94M56 79V94M38 94H48M50 94H62" />
    </>
  ),
  girl: (
    <>
      <path d="M28 20A13 13 0 0 1 2 20A13 13 0 0 1 28 20Z" fill="#2b2d51" />
      <path d="M98 20A13 13 0 0 1 72 20A13 13 0 0 1 98 20Z" fill="#2b2d51" />
      <path d="M18 96C18 78 32 72 50 72C68 72 82 78 82 96Z" fill="#ff8a3d" />
      <path d="M42 62H58V78H42Z" fill="#a4511b" />
      <path d="M20 44C12 42 12 54 21 55M80 44C88 42 88 54 79 55" fill="#a4511b" />
      <path d="M78 42A28 30 0 0 1 22 42A28 30 0 0 1 78 42Z" fill="#a4511b" />
      <path d="M22 40C18 2 82 2 78 40C72 28 60 26 50 16C40 26 28 28 22 40Z" fill="#2b2d51" />
      <path d="M22 26L30 30M78 26L70 30" stroke="#ef5a5f" strokeWidth={6} />
      <path d="M40 44V46M60 44V46" strokeWidth={7} />
      <path d="M40 57Q50 66 60 57" />
    </>
  ),
  under: (
    <>
      <path d="M6 26H94V38H6Z" fill="#e0a868" />
      <path d="M12 38H22V92H12ZM78 38H88V92H78Z" fill="#c98a4b" />
      <path d="M66 76A16 16 0 0 1 34 76A16 16 0 0 1 66 76Z" fill="#ef5a5f" />
      <path d="M36 70Q50 78 64 70" stroke="#ffffff" />
    </>
  ),
  river: (
    <>
      <path d="M4 40H96V94H4Z" fill="#4fbf7a" />
      <path d="M4 40L28 12L46 34L66 8L96 40Z" fill="#b9c0ec" />
      <path d="M46 40H60C52 52 76 58 80 70C82 80 78 88 76 94H20C28 78 44 74 42 62C40 54 40 48 46 40Z" fill="#6cb2ff" />
      <path d="M50 54Q56 58 60 63M46 78Q54 74 62 79M36 88Q46 84 54 89" stroke="#ffffff" />
    </>
  ),
  sister: (
    <>
      <path d="M8 96C8 76 18 70 34 70C50 70 60 76 60 96Z" fill="#b07be0" />
      <path d="M56 42A22 24 0 0 1 12 42A22 24 0 0 1 56 42Z" fill="#a4511b" />
      <path d="M12 60C4 8 64 8 56 60C58 44 50 32 34 30C18 32 10 44 12 60Z" fill="#2b2d51" />
      <path d="M27 44V45M41 44V45" strokeWidth={6} />
      <path d="M27 54Q34 60 41 54" />
      <path d="M56 96C56 84 64 80 76 80C88 80 96 84 96 96Z" fill="#ffc542" />
      <path d="M94 62A18 19 0 0 1 58 62A18 19 0 0 1 94 62Z" fill="#a4511b" />
      <path d="M58 60C56 38 96 38 94 60C86 52 66 52 58 60Z" fill="#2b2d51" />
      <path d="M70 64V65M82 64V65" strokeWidth={5} />
      <path d="M71 72Q76 76 81 72" />
    </>
  ),
  hair: (
    <>
      <path d="M50 4C92 0 104 44 88 84C74 92 26 92 12 84C-4 44 8 0 50 4Z" fill="#2b2d51" />
      <path d="M42 70H58V94H42Z" fill="#a4511b" />
      <path d="M74 50A24 27 0 0 1 26 50A24 27 0 0 1 74 50Z" fill="#a4511b" />
      <path d="M26 46C28 24 40 34 50 26C60 34 72 24 74 46C62 40 58 36 50 34C42 36 38 40 26 46Z" fill="#2b2d51" />
      <path d="M41 51V53M59 51V53" strokeWidth={7} />
      <path d="M41 63Q50 71 59 63" />
      <path d="M22 26C28 18 34 14 42 12M78 26C74 19 70 16 64 13" stroke="#7c81ad" />
    </>
  ),
  bear: (
    <>
      <path d="M36 22A14 14 0 0 1 8 22A14 14 0 0 1 36 22Z" fill="#a4511b" />
      <path d="M92 22A14 14 0 0 1 64 22A14 14 0 0 1 92 22Z" fill="#a4511b" />
      <path d="M90 52A40 38 0 0 1 10 52A40 38 0 0 1 90 52Z" fill="#a4511b" />
      <path d="M70 66A20 17 0 0 1 30 66A20 17 0 0 1 70 66Z" fill="#fff2d6" />
      <path d="M43 57H57L50 65Z" fill="#2b2d51" />
      <path d="M50 65V70M40 72Q50 80 60 72" />
      <path d="M33 42V44M67 42V44" strokeWidth={8} />
    </>
  ),
  hear: (
    <>
      <path d="M30 44C28 14 74 10 76 40C77 58 62 60 60 74C58 92 38 94 34 80" fill="#a4511b" />
      <path d="M42 44C42 28 62 28 62 42C62 54 50 50 50 64" />
      <path d="M20 34C16 42 16 50 20 58M9 28C3 40 3 52 9 64" stroke="#ff5c39" strokeWidth={5} />
    </>
  ),
  deer: (
    <>
      <path d="M38 34C24 30 18 20 20 6M26 25L12 20M62 34C76 30 82 20 80 6M74 25L88 20" stroke="#c98a4b" strokeWidth={6} />
      <path d="M32 44C18 34 10 38 6 44C14 54 24 54 32 52ZM68 44C82 34 90 38 94 44C86 54 76 54 68 52Z" fill="#e0a868" />
      <path d="M50 30C70 30 74 48 68 64C64 80 62 94 50 94C38 94 36 80 32 64C26 48 30 30 50 30Z" fill="#c98a4b" />
      <path d="M62 82C62 90 58 94 50 94C42 94 38 90 38 82C40 76 60 76 62 82Z" fill="#fff2d6" />
      <path d="M44 80H56L50 86Z" fill="#2b2d51" />
      <path d="M40 54V56M60 54V56" strokeWidth={8} />
    </>
  ),
  high: (
    <>
      <path d="M4 92L52 26L96 92Z" fill="#b9c0ec" />
      <path d="M36 48L52 26L67 48L58 44L52 52L45 44Z" fill="#ffffff" />
      <path d="M52 26V4" />
      <path d="M52 4L74 10L52 17Z" fill="#ef5a5f" />
      <path d="M12 72V36M4 44L12 34L20 44" stroke="#ff8a3d" strokeWidth={5} />
    </>
  ),
  night: (
    <>
      <path d="M6 6H94V94H6Z" fill="#2f3f8f" />
      <path d="M56 18C34 24 34 60 62 64C46 78 18 66 20 42C22 24 40 14 56 18Z" fill="#ffdf8f" />
      <path d="M74 20L77 27L84 28L79 33L80 40L74 36L68 40L69 33L64 28L71 27Z" fill="#ffc542" />
      <path d="M80 58V59M68 80V81M34 82V83M20 18V19" stroke="#ffffff" strokeWidth={6} />
    </>
  ),
  light: (
    <>
      <path d="M38 66C36 56 24 50 24 34C24 16 38 6 50 6C62 6 76 16 76 34C76 50 64 56 62 66Z" fill="#ffc542" />
      <path d="M42 66V48L36 38M58 66V48L64 38M42 48H58" stroke="#e04f22" />
      <path d="M36 68H64V78H36ZM40 78H60V86H40Z" fill="#cfd4ea" />
      <path d="M44 92H56" strokeWidth={6} />
      <path d="M12 12L18 18M4 38H13M88 12L82 18M96 38H87" stroke="#ff8a3d" strokeWidth={5} />
    </>
  ),
  right: (
    <>
      <path d="M94 50L58 16V36H8V64H58V84Z" fill="#6cb2ff" />
      <path d="M18 45H54" stroke="#ffffff" strokeWidth={5} />
    </>
  ),
  store: (
    <>
      <path d="M12 40H88V92H12Z" fill="#fff2d6" />
      <path d="M12 14H88L96 40H4Z" fill="#ffffff" />
      <path d="M12 14H27L22 40H4ZM42 14H58V40H40ZM73 14H88L96 40H78Z" fill="#ef5a5f" />
      <path d="M20 52H52V76H20Z" fill="#d9e9ff" />
      <path d="M62 52H80V92H62Z" fill="#c98a4b" />
      <path d="M67 72V73" strokeWidth={6} />
      <path d="M4 92H96" />
    </>
  ),
  score: (
    <>
      <path d="M22 70V94M78 70V94" strokeWidth={6} />
      <path d="M4 16H96V72H4Z" fill="#0e7a3e" />
      <path d="M20 32H38V44L22 58H38" stroke="#ffffff" strokeWidth={6} />
      <path d="M50 38V39M50 50V51" stroke="#ffffff" strokeWidth={7} />
      <path d="M66 36L74 30V58M66 58H82" stroke="#ffffff" strokeWidth={6} />
    </>
  ),
  cure: (
    <>
      <path d="M30 26H70C78 32 80 38 80 46V86C80 92 76 94 72 94H28C24 94 20 92 20 86V46C20 38 22 32 30 26Z" fill="#b07be0" />
      <path d="M32 6H68V26H32Z" fill="#ffffff" />
      <path d="M40 12V20M50 12V20M60 12V20" stroke="#7c81ad" />
      <path d="M20 48H80V82H20Z" fill="#ffffff" />
      <path d="M46 53H54V61H62V69H54V77H46V69H38V61H46Z" fill="#ef5a5f" />
    </>
  ),
  badge: (
    <>
      <path d="M36 56L26 94L42 86L50 96L58 86L74 94L64 56Z" fill="#2f7fe0" />
      <path d="M82 36A32 32 0 0 1 18 36A32 32 0 0 1 82 36Z" fill="#ffc542" />
      <path d="M50 16L56 29L70 30L60 40L63 54L50 47L37 54L40 40L30 30L44 29Z" fill="#ffffff" />
    </>
  ),
  bridge: (
    <>
      <path d="M4 78H96V94H4Z" fill="#6cb2ff" />
      <path d="M4 40H96V54H88V82H78C78 50 58 54 58 82H42C42 54 22 50 22 82H12V54H4Z" fill="#c98a4b" />
      <path d="M4 26H96M14 26V40M32 26V40M50 26V40M68 26V40M86 26V40" />
      <path d="M26 90H36M62 90H74" stroke="#ffffff" />
    </>
  ),
  match: (
    <>
      <path d="M20 94L62 38L70 44L30 98Z" fill="#e0a868" />
      <path d="M62 46C46 34 60 20 70 4C76 16 92 24 84 40C80 50 70 52 62 46Z" fill="#ff8a3d" />
      <path d="M66 44C60 36 68 32 72 24C76 32 80 36 76 42C73 46 69 46 66 44Z" fill="#ffc542" />
    </>
  ),
  pitch: (
    <>
      <path d="M4 18H96V82H4Z" fill="#4fbf7a" />
      <path d="M10 24H90V76H10ZM50 24V76M10 38H24V62H10M90 38H76V62H90" stroke="#ffffff" />
      <path d="M61 50A11 11 0 0 1 39 50A11 11 0 0 1 61 50Z" stroke="#ffffff" />
    </>
  ),
  knot: (
    <>
      <path d="M50 82C76 82 76 18 50 18" strokeWidth={16} />
      <path d="M50 82C76 82 76 18 50 18" stroke="#e0a868" strokeWidth={9} />
      <path d="M4 26C30 22 40 34 50 50C58 64 72 78 96 74" strokeWidth={16} />
      <path d="M4 26C30 22 40 34 50 50C58 64 72 78 96 74" stroke="#e0a868" strokeWidth={9} />
      <path d="M4 74C28 78 42 64 50 50C60 34 70 22 96 26" strokeWidth={16} />
      <path d="M4 74C28 78 42 64 50 50C60 34 70 22 96 26" stroke="#e0a868" strokeWidth={9} />
      <path d="M50 18C24 18 24 82 50 82" strokeWidth={16} />
      <path d="M50 18C24 18 24 82 50 82" stroke="#e0a868" strokeWidth={9} />
    </>
  ),
  lamb: (
    <>
      <path d="M34 70V92M46 72V92M62 72V92M74 70V92" strokeWidth={7} />
      <path d="M30 40C36 28 48 30 52 36C60 26 74 30 76 40C90 40 94 56 84 64C82 78 66 80 60 74C52 82 38 80 36 72C24 72 20 48 30 40Z" fill="#ffffff" />
      <path d="M12 34C16 24 34 24 38 34C40 50 34 62 25 62C16 62 10 50 12 34Z" fill="#ffd9b8" />
      <path d="M12 36C2 34 2 44 12 46M38 36C48 34 48 44 38 46" fill="#ffd9b8" />
      <path d="M20 42V43M30 42V43" strokeWidth={6} />
      <path d="M21 53Q25 56 29 53" />
    </>
  ),
  ghost: (
    <>
      <path d="M20 92V44C20 -2 80 -2 80 44V92L70 82L60 92L50 82L40 92L30 82Z" fill="#eef0ff" />
      <path d="M40 40V44M60 40V44" strokeWidth={9} />
      <path d="M42 60Q50 70 58 60Z" fill="#ef5a5f" />
    </>
  ),
  phone: (
    <>
      <path d="M28 6H72V94H28Z" fill="#2f7fe0" />
      <path d="M34 16H66V78H34Z" fill="#e4f3ff" />
      <path d="M46 86H54" stroke="#ffffff" strokeWidth={5} />
      <path d="M42 26H46M54 26H58M42 40H46M54 40H58M42 54H46M54 54H58" strokeWidth={8} stroke="#4fbf7a" />
    </>
  ),
  dolphin: (
    <>
      <path d="M50 26C52 14 60 8 70 8C66 16 68 24 72 32Z" fill="#4d8fe0" />
      <path d="M4 50C16 46 18 26 46 24C74 22 90 42 90 72L98 88L82 84L72 94C74 84 76 80 80 74C74 60 60 56 46 58C32 60 22 58 4 50Z" fill="#6cb2ff" />
      <path d="M46 58C48 70 56 74 62 74C60 68 60 62 62 58Z" fill="#4d8fe0" />
      <path d="M28 38V39" strokeWidth={7} />
      <path d="M8 50Q20 52 28 48" />
    </>
  ),
  sky: (
    <>
      <path d="M4 8H96V92H4Z" fill="#a9dcff" />
      <path d="M78 28A13 13 0 0 1 52 28A13 13 0 0 1 78 28Z" fill="#ffc542" />
      <path d="M18 66C8 66 8 50 20 50C22 38 42 38 44 48C56 44 62 66 48 66Z" fill="#ffffff" />
      <path d="M60 80C52 80 52 68 62 68C64 58 78 60 80 68C90 66 92 80 82 80Z" fill="#ffffff" />
    </>
  ),
  ice: (
    <>
      <path d="M14 34L46 20L80 32V72L48 88L14 74Z" fill="#c9ecff" />
      <path d="M14 34L48 46L80 32M48 46V88" />
      <path d="M22 48V62M58 54V70" stroke="#ffffff" strokeWidth={6} />
    </>
  ),
  face: (
    <>
      <path d="M12 46C4 44 4 60 14 60M88 46C96 44 96 60 86 60" fill="#a4511b" />
      <path d="M50 12C76 12 88 30 88 52C88 76 72 92 50 92C28 92 12 76 12 52C12 30 24 12 50 12Z" fill="#a4511b" />
      <path d="M12 44C12 -4 88 -4 88 44C74 28 26 28 12 44Z" fill="#2b2d51" />
      <path d="M36 50V53M64 50V53" strokeWidth={8} />
      <path d="M34 68Q50 84 66 68Z" fill="#ffffff" />
    </>
  ),
  gem: (
    <>
      <path d="M26 20H74L94 44L50 90L6 44Z" fill="#b07be0" />
      <path d="M26 20L36 44L50 20L64 44L74 20M6 44H94M36 44L50 90L64 44" />
    </>
  ),
  cage: (
    <>
      <path d="M16 84V44C16 4 84 4 84 44V84Z" fill="#fff2d6" />
      <path d="M44 62C44 50 60 48 64 58L72 60L64 64C62 74 44 74 38 78Z" fill="#ffc542" />
      <path d="M30 24V84M44 16V84M58 16V84M71 24V84" stroke="#8a8fb8" />
      <path d="M10 84H90V92H10ZM50 14V4" fill="#c98a4b" />
    </>
  ),
  page: (
    <>
      <path d="M20 6H62L82 26V94H20Z" fill="#ffffff" />
      <path d="M62 6V26H82Z" fill="#dfe3f5" />
      <path d="M32 42H70M32 54H70M32 66H70M32 78H54" stroke="#2f7fe0" />
    </>
  ),
  bottle: (
    <>
      <path d="M40 18H60V32C74 40 74 46 74 54V94H26V54C26 46 26 40 40 32Z" fill="#a9dcff" />
      <path d="M26 56H74V76H26Z" fill="#4fbf7a" />
      <path d="M38 6H62V18H38Z" fill="#ef5a5f" />
    </>
  ),
  camel: (
    <>
      <path d="M34 66V92M44 66V92M66 66V92M76 66V92" strokeWidth={8} />
      <path d="M8 18C12 12 24 12 26 20C26 36 28 46 34 44C40 22 52 22 56 40C60 22 74 22 78 42C86 46 88 58 84 70H30C18 66 16 44 16 30C8 30 4 24 8 18Z" fill="#e0a868" />
      <path d="M17 20V21" strokeWidth={6} />
      <path d="M85 54C92 58 92 66 90 72" />
    </>
  ),
  tunnel: (
    <>
      <path d="M4 92V50C4 -2 96 -2 96 50V92Z" fill="#4fbf7a" />
      <path d="M20 92V56C20 16 80 16 80 56V92Z" fill="#b9bed8" />
      <path d="M30 92V58C30 30 70 30 70 58V92Z" fill="#2b2d51" />
      <path d="M50 58V62M50 70V76M50 84V92" stroke="#ffc542" strokeWidth={5} />
    </>
  ),
  pencil: (
    <>
      <path d="M22 62L66 18L82 34L38 78Z" fill="#ffc542" />
      <path d="M66 18L74 10C80 6 94 20 90 26L82 34Z" fill="#ff8fa3" />
      <path d="M22 62L10 90L38 78Z" fill="#ffd9b8" />
      <path d="M10 90L16 76L24 84Z" fill="#2b2d51" />
      <path d="M30 70L74 26" />
    </>
  ),
  doughnut: (
    <>
      <path d="M92 50A42 42 0 0 1 8 50A42 42 0 0 1 92 50Z" fill="#e0a868" />
      <path d="M50 14C74 14 86 32 86 48C80 62 74 50 66 62C58 74 50 60 40 68C28 76 24 58 16 56C10 34 28 14 50 14Z" fill="#ff8fa3" />
      <path d="M62 46A12 12 0 0 1 38 46A12 12 0 0 1 62 46Z" fill="#ffffff" />
      <path d="M30 32L34 36M60 24L64 22M72 40L74 46M26 50L30 48M46 22L48 26" stroke="#ffffff" strokeWidth={5} />
    </>
  ),
  wall: (
    <>
      <path d="M4 20H96V84H4Z" fill="#e8825a" />
      <path d="M4 36H96M4 52H96M4 68H96M28 20V36M62 20V36M14 36V52M46 36V52M80 36V52M28 52V68M62 52V68M14 68V84M46 68V84M80 68V84" />
    </>
  ),
  swan: (
    <>
      <path d="M26 28C20 28 16 32 8 36C14 40 22 40 28 38Z" fill="#ff8a3d" />
      <path d="M24 34C18 14 46 8 48 28C50 44 34 52 38 62C50 50 76 48 94 44C94 70 80 84 56 84C32 84 22 72 26 58C30 48 38 40 36 30C34 26 30 30 30 36Z" fill="#ffffff" />
      <path d="M52 66C62 70 74 66 82 56" />
      <path d="M36 21V22" strokeWidth={6} />
      <path d="M4 88Q16 82 28 88T52 88T76 88T96 88" stroke="#2f7fe0" />
    </>
  ),
  worm: (
    <>
      <path d="M12 76C28 92 36 62 50 62C66 62 60 84 74 80C88 74 76 46 78 34" strokeWidth={21} />
      <path d="M12 76C28 92 36 62 50 62C66 62 60 84 74 80C88 74 76 46 78 34" stroke="#ff8fa3" strokeWidth={14} />
      <path d="M74 30V31M83 30V31" strokeWidth={5} />
      <path d="M75 39Q79 42 83 38" />
    </>
  ),
  world: (
    <>
      <path d="M92 50A42 42 0 0 1 8 50A42 42 0 0 1 92 50Z" fill="#6cb2ff" />
      <path d="M44 24C56 20 70 28 74 38C70 44 76 48 68 58C64 68 62 78 56 76C50 68 54 58 46 54C34 52 32 34 44 24Z" fill="#4fbf7a" />
      <path d="M14 34C22 30 28 38 22 46C20 54 14 52 9 48Z" fill="#4fbf7a" />
    </>
  ),
  treasure: (
    <>
      <path d="M12 46C12 10 88 10 88 46Z" fill="#c98a4b" />
      <path d="M18 46Q26 34 34 44Q42 32 50 42Q58 32 66 44Q74 34 82 46Z" fill="#ffc542" />
      <path d="M8 46H92V90H8Z" fill="#c98a4b" />
      <path d="M8 58H92M24 46V90M76 46V90" />
      <path d="M42 52H58V70H42Z" fill="#ffc542" />
      <path d="M50 59V63" strokeWidth={5} />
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
