/**
 * The voice slots. Every sound and word Zedphonics can say has an id
 * (`sound:t`, `sound:a:short`, `word:sat`). To give one a voice, add a
 * line here pointing at its file; no screen changes.
 *
 *   'sound:t': '/sounds/zedphonics/t.mp3',
 *
 * Until then a single letter sound stays SILENT and the screen says a recording
 * is to come. It must never fall back to the device voice: speech engines read
 * "t" as "tee" and "s" as "ess", which teaches the wrong thing.
 *
 * The alphabet's sounds (2026-12) are the owner's own pick, sound by sound,
 * from two made voices; r is the owner's own recording. Where two
 * letters share a sound they share its file (k and hard c, soft c and s,
 * soft g and j, the o in monkey and short u, the y in fly and long i).
 * The same goes for later spellings: ck, ss, ff, ll, zz, wh and the gh in ghost.
 */
const at = (name) => `/sounds/zedphonics/${name}.mp3`

export const RECORDINGS = Object.freeze({
  'sound:s': at('s'),
  'sound:a:short': at('a'),
  'sound:t': at('t'),
  'sound:p': at('p'),
  'sound:i:short': at('i'),
  'sound:n': at('n'),
  'sound:c:hard': at('c'),
  'sound:k': at('c'),
  'sound:m': at('m'),
  'sound:o:short': at('o'),
  'sound:d': at('d'),
  'sound:g:hard': at('g'),
  'sound:e:short': at('e'),
  'sound:r': at('r'),
  'sound:h': at('h'),
  'sound:b': at('b'),
  'sound:u:short': at('u'),
  'sound:f': at('f'),
  'sound:l': at('l'),
  'sound:j': at('j'),
  'sound:v': at('v'),
  'sound:w': at('w'),
  'sound:x': at('x'),
  'sound:y:at-the-start': at('y'),
  'sound:z': at('z'),
  'sound:q': at('qu'),
  // The other sounds the alphabet warm-up shows for a letter.
  'sound:a:long': at('long-a'),
  'sound:e:long': at('long-e'),
  'sound:i:long': at('long-i'),
  'sound:o:long': at('long-o'),
  'sound:u:long': at('long-u'),
  'sound:c:soft': at('s'),
  'sound:g:soft': at('j'),
  'sound:o:unusual': at('u'),
  'sound:y:at-the-end': at('long-i'),
  // Later sounds (2026-12-27), the owner's pick again.
  'sound:sh': at('sh'),
  'sound:ch': at('ch'),
  'sound:th': at('th'),
  'sound:th-voice': at('th-voice'),
  'sound:ng': at('ng'),
  'sound:oo': at('oo'),
  'sound:oo:short': at('oo-short'),
  'sound:ow': at('ow'),
  'sound:oi': at('oi'),
  'sound:aw': at('aw'),
  'sound:ar': at('ar'),
  'sound:or': at('or'),
  'sound:er': at('er'),
  'sound:er-end': at('er-end'),
  'sound:air': at('air'),
  'sound:ear': at('ear'),
  'sound:ure': at('ure'),
  'sound:zh': at('zh'),
  'sound:tion': at('tion'),
  'sound:sion': at('sion'),
  'sound:ture': at('ture'),
  'sound:le': at('le'),
  'sound:gu': at('gu'),
  // Spellings that say a sound the alphabet already has share its file.
  'sound:ck': at('c'),
  'sound:ss': at('s'),
  'sound:ff': at('f'),
  'sound:ll': at('l'),
  'sound:zz': at('z'),
  'sound:wh': at('w'),
  'sound:g': at('g'),
  // Blends (2026-12-27), the owner's pick. br, cr, dr, fr, gr, pr, scr and thr are the
  // owner's own recording.
  'sound:bl': at('bl'), 'sound:fl': at('fl'), 'sound:gl': at('gl'), 'sound:pl': at('pl'), 'sound:sl': at('sl'), 'sound:tr': at('tr'),
  'sound:sk': at('sk'), 'sound:sm': at('sm'), 'sound:sn': at('sn'), 'sound:sp': at('sp'), 'sound:st': at('st'), 'sound:sw': at('sw'),
  'sound:tw': at('tw'), 'sound:nd': at('nd'), 'sound:nt': at('nt'), 'sound:ft': at('ft'), 'sound:mp': at('mp'), 'sound:nk': at('nk'),
  'sound:lt': at('lt'), 'sound:lp': at('lp'), 'sound:lf': at('lf'), 'sound:lk': at('lk'), 'sound:ld': at('ld'), 'sound:ct': at('ct'),
  'sound:pt': at('pt'), 'sound:xt': at('xt'), 'sound:nch': at('nch'), 'sound:str': at('str'), 'sound:spl': at('spl'), 'sound:spr': at('spr'),
  'sound:squ': at('squ'), 'sound:cl': at('cl'), 'sound:shr': at('shr'),
  'sound:br': at('br'), 'sound:cr': at('cr'), 'sound:dr': at('dr'), 'sound:fr': at('fr'), 'sound:gr': at('gr'), 'sound:pr': at('pr'),
  'sound:scr': at('scr'), 'sound:thr': at('thr'),
  // sc says the same sound as sk.
  'sound:sc': at('sk'),
})

/** The cheer after a right answer, for the games to use. Nothing plays it yet. */
export const CHEERS = Object.freeze({ hooray: at('hooray') })

export const recordingFor = (slot) => RECORDINGS[slot] || null
