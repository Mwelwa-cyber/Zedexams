/**
 * The voice slots. Every sound and word Zedphonics can say has an id
 * (`sound:t`, `sound:a:short`, `word:sat`). To give one a voice, add a
 * line here pointing at its file; no screen changes. A whole word goes in
 * the SPOKEN list below.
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

/**
 * Whole words with a recording (2026-12-27): the alphabet's pictures, the words
 * of stages 1 to 3, the stories and the everyday words, 337 in all, in the made
 * voice the owner chose. A word that is not here is still read by the device's
 * own voice, as before. A file is the word in small letters, a space as a dash.
 */
const SPOKEN = [
  'a', 'add', 'after', 'all', 'am', 'an', 'and', 'ant', 'ape', 'apple', 'are', 'as', 'at', 'axe', 'bad', 'bag',
  'ball', 'be', 'because', 'bed', 'before', 'beg', 'bell', 'big', 'bin', 'bit', 'bonnet', 'boss', 'box', 'bug',
  'bun', 'bus', 'but', 'button', 'buzz', 'by', 'cake', 'came', 'can', 'cannot', 'cap', 'car', 'carrot', 'cat',
  'chair', 'cheese', 'chin', 'chips', 'chop', 'city', 'clock', 'coffee', 'come', 'common', 'cotton', 'could', 'cow',
  'cross', 'cub', 'cuff', 'cup', 'cut', 'dad', 'day', 'did', 'dig', 'dip', 'dish', 'do', 'dog', 'doll', 'dot',
  'down', 'dress', 'drum', 'duck', 'eagle', 'egg', 'elephant', 'every', 'fan', 'fat', 'fed', 'first', 'fish', 'fix',
  'fizz', 'fly', 'fog', 'for', 'fox', 'from', 'fun', 'fuzz', 'gate', 'get', 'giraffe', 'go', 'goat', 'good', 'got',
  'had', 'hammock', 'happen', 'has', 'hat', 'have', 'he', 'heart', 'help', 'hen', 'her', 'here', 'hidden', 'hill',
  'him', 'his', 'hit', 'hop', 'hot', 'house', 'huff', 'hug', 'hut', 'i', 'ice cream', 'if', 'igloo', 'in', 'insect',
  'is', 'it', 'jam', 'jazz', 'jet', 'job', 'jog', 'jug', 'juice', 'just', 'key', 'kick', 'kid', 'king', 'kiss',
  'kit', 'kite', 'kitten', 'lap', 'leaf', 'led', 'leg', 'like', 'lion', 'lip', 'little', 'log', 'long', 'look',
  'made', 'make', 'man', 'mango', 'many', 'map', 'mat', 'me', 'men', 'mess', 'met', 'miss', 'mix', 'monkey', 'moon',
  'mop', 'moth', 'much', 'mud', 'mug', 'my', 'nap', 'neck', 'nest', 'net', 'new', 'no', 'nod', 'not', 'now',
  'nugget', 'nut', 'ocean', 'octopus', 'odd', 'of', 'off', 'on', 'one', 'or', 'orange', 'out', 'over', 'pan',
  'parrot', 'pat', 'peg', 'pen', 'people', 'pig', 'pin', 'pit', 'play', 'pod', 'pop', 'pot', 'puff', 'puppet', 'put',
  'puzzle', 'quail', 'queen', 'quit', 'quiz', 'rabbit', 'rag', 'rainbow', 'ran', 'rat', 'red', 'ribbon', 'rich',
  'ring', 'rock', 'rod', 'rub', 'rubbish', 'run', 'rush', 'sad', 'said', 'sam', 'sat', 'see', 'she', 'shed', 'sheep',
  'shell', 'ship', 'shoe', 'shop', 'sing', 'sip', 'sit', 'six', 'snake', 'so', 'sock', 'some', 'song', 'sudden',
  'summit', 'sun', 'swing', 'tag', 'tap', 'ted', 'ten', 'tennis', 'that', 'the', 'their', 'them', 'then', 'there',
  'they', 'thick', 'thin', 'thing', 'this', 'three', 'thumb', 'time', 'tin', 'tip', 'to', 'tomato', 'took', 'top',
  'tree', 'truck', 'tub', 'two', 'umbrella', 'under', 'uniform', 'up', 'use', 'van', 'vest', 'vet', 'volcano', 'wag',
  'want', 'was', 'watch', 'we', 'web', 'well', 'went', 'were', 'wet', 'whack', 'whale', 'what', 'wheel', 'when',
  'where', 'which', 'whip', 'who', 'wig', 'will', 'win', 'wing', 'with', 'would', 'yam', 'yarn', 'yes', 'yet',
  'yoghurt', 'you', 'your', 'zap', 'zebra', 'zigzag', 'zip',
]
const word = (text) => `/sounds/zedphonics/words/${text.replace(/ /g, '-')}.mp3`
const WORDS = Object.fromEntries(SPOKEN.map((text) => [`word:${text}`, word(text)]))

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
  ...WORDS,
  // The word I is asked for both as written and in small letters, and the quick
  // check asks for a picture by its file name.
  'word:I': word('i'),
  'word:icecream': word('ice cream'),
})

/** The cheer after a right answer, for the games to use. Nothing plays it yet. */
export const CHEERS = Object.freeze({ hooray: at('hooray') })

export const recordingFor = (slot) => RECORDINGS[slot] || null
