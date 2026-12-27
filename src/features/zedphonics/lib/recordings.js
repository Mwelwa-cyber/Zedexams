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
 * Whole words with a recording (2026-12-27): every word of the alphabet, the
 * lessons of all ten stages, the stories and the everyday words, 874 in all, in
 * the made voice the owner chose word by word. A word that is not here is still
 * read by the device's own voice. A file is the word in small letters, with a
 * dash for a space or an apostrophe.
 */
const SPOKEN = [
  'a', 'act', 'actor', 'add', 'after', 'all', 'am', 'an', 'and', 'ant', 'ape', 'apple', 'are', 'as', 'at', 'axe',
  'babies', 'baby', 'bad', 'badge', 'bag', 'ball', 'bank', 'be', 'bear', 'because', 'bed', 'bedroom', 'bee',
  'before', 'beg', 'bell', 'belt', 'bench', 'bend', 'big', 'bike', 'bin', 'bird', 'bit', 'black', 'blanket', 'bled',
  'blob', 'block', 'blue', 'board', 'boat', 'bone', 'bonnet', 'book', 'boss', 'bottle', 'bought', 'box', 'boxes',
  'boy', 'brag', 'branch', 'bread', 'break', 'brick', 'bridge', 'bring', 'broke', 'brother', 'brown', 'brush', 'bug',
  'bump', 'bun', 'bunch', 'bus', 'but', 'button', 'buzz', 'by', 'cage', 'cake', 'called', 'came', 'camel', 'camp',
  'can', 'cannot', 'can’t', 'cap', 'car', 'careful', 'careless', 'carrot', 'castle', 'cat', 'catch', 'cats',
  'caught', 'cent', 'chair', 'cheese', 'chef', 'chemist', 'chief', 'child', 'chin', 'chip', 'chips', 'chop', 'chute',
  'city', 'clap', 'class', 'cleaned', 'clip', 'clock', 'cloud', 'club', 'coffee', 'coin', 'cold', 'come', 'common',
  'cone', 'cooked', 'corn', 'cotton', 'cough', 'could', 'cousin', 'cow', 'crab', 'crack', 'crept', 'cried', 'crisp',
  'crop', 'cross', 'crown', 'crumb', 'crystal', 'cub', 'cube', 'cuff', 'cup', 'cure', 'cut', 'cute', 'dad',
  'darkness', 'day', 'decision', 'deer', 'desk', 'did', 'didn’t', 'dig', 'dip', 'discussion', 'dish', 'dishes',
  'dislike', 'displease', 'distrust', 'division', 'do', 'doctor', 'dog', 'dogs', 'doll', 'dollar', 'dolphin',
  'don’t', 'door', 'dot', 'double', 'dough', 'doughnut', 'down', 'drag', 'draw', 'dress', 'drip', 'drive', 'drop',
  'drum', 'dry', 'duck', 'ducks', 'duct', 'dusk', 'dust', 'eagle', 'earth', 'eat', 'echo', 'edge', 'egg', 'eight',
  'elephant', 'elf', 'endless', 'enough', 'eve', 'every', 'face', 'fact', 'fan', 'farm', 'faster', 'fastest', 'fat',
  'fed', 'feet', 'fell', 'felt', 'few', 'find', 'first', 'fish', 'fist', 'five', 'fix', 'fizz', 'flag', 'flat',
  'flew', 'flies', 'flip', 'flock', 'floor', 'flute', 'fly', 'fog', 'food', 'foot', 'football', 'for', 'fork',
  'four', 'fox', 'foxes', 'freeze', 'fresh', 'fridge', 'frill', 'frock', 'frog', 'from', 'fruit', 'full', 'fun',
  'funny', 'future', 'fuzz', 'game', 'gasp', 'gate', 'gem', 'get', 'ghost', 'gift', 'giraffe', 'girl', 'give',
  'glad', 'glass', 'globe', 'gloss', 'glum', 'gnat', 'go', 'goat', 'goats', 'golf', 'good', 'got', 'grab', 'grapes',
  'graph', 'grass', 'great', 'grin', 'group', 'grow', 'grub', 'guava', 'guess', 'guest', 'gulp', 'gym', 'had',
  'hair', 'hammock', 'hand', 'happen', 'happy', 'has', 'hat', 'have', 'he', 'head', 'hear', 'heard', 'heart', 'held',
  'help', 'helped', 'helpful', 'helpless', 'hen', 'her', 'here', 'hi', 'hidden', 'high', 'hill', 'hills', 'him',
  'his', 'hit', 'home', 'hop', 'hoping', 'hopping', 'horse', 'hot', 'house', 'huff', 'hug', 'human', 'hunt', 'hut',
  'i', 'ice', 'ice cream', 'if', 'igloo', 'illness', 'in', 'insect', 'is', 'isn’t', 'it', 'its', 'it’s', 'i’m',
  'jam', 'jar', 'jaw', 'jazz', 'jet', 'job', 'jog', 'joy', 'jug', 'juice', 'jump', 'jumped', 'jumping', 'just',
  'kept', 'key', 'kick', 'kid', 'kids', 'kind', 'kinder', 'kindest', 'kindly', 'kindness', 'king', 'kiss', 'kit',
  'kite', 'kitten', 'knee', 'knock', 'knot', 'lady', 'lamb', 'lamp', 'landed', 'lap', 'laugh', 'launch', 'leaf',
  'learn', 'led', 'left', 'leg', 'lie', 'light', 'like', 'limb', 'lion', 'lip', 'listen', 'little', 'log', 'long',
  'look', 'lotion', 'love', 'lucky', 'lunch', 'lunches', 'machine', 'made', 'magic', 'make', 'making', 'man',
  'mango', 'mansion', 'many', 'map', 'mask', 'mat', 'match', 'me', 'measure', 'melt', 'men', 'mess', 'met', 'milk',
  'mint', 'misplace', 'misread', 'miss', 'mission', 'misspell', 'misuse', 'mix', 'monkey', 'moon', 'mop', 'more',
  'moth', 'mother', 'mouse', 'much', 'mud', 'mug', 'music', 'must', 'mute', 'my', 'myth', 'name', 'nap', 'nation',
  'nature', 'near', 'neck', 'needed', 'nest', 'net', 'never', 'new', 'next', 'night', 'no', 'nod', 'nose', 'not',
  'now', 'nugget', 'nut', 'ocean', 'octopus', 'odd', 'of', 'off', 'oil', 'old', 'on', 'one', 'or', 'orange', 'out',
  'over', 'pact', 'page', 'pan', 'paper', 'parrot', 'pat', 'patient', 'paw', 'payment', 'pedal', 'peg', 'pen',
  'pencil', 'penguin', 'pens', 'pension', 'people', 'phone', 'pick', 'picture', 'pie', 'pig', 'pin', 'pink', 'pit',
  'pitch', 'plan', 'plane', 'planted', 'plate', 'play', 'played', 'playful', 'playing', 'pleasure', 'plug', 'plum',
  'plus', 'pod', 'pond', 'pop', 'pot', 'potion', 'pour', 'pram', 'present', 'press', 'prize', 'prod', 'prop',
  'prune', 'puff', 'pull', 'pupil', 'puppet', 'puppies', 'puppy', 'pure', 'push', 'put', 'puzzle', 'quail', 'queen',
  'quicker', 'quickest', 'quickly', 'quit', 'quiz', 'rabbit', 'raft', 'rag', 'rain', 'rainbow', 'rained', 'rainy',
  'ran', 'rat', 'read', 'reading', 'red', 'refill', 'replay', 'retell', 'reuse', 'ribbon', 'rich', 'ride', 'riding',
  'right', 'ring', 'risk', 'river', 'rock', 'rod', 'rope', 'rose', 'rough', 'rub', 'rubbish', 'rude', 'rule', 'run',
  'running', 'rush', 'sad', 'sadly', 'sadness', 'said', 'sam', 'sand', 'sandy', 'sat', 'saw', 'say', 'scab', 'scalp',
  'scam', 'scan', 'scarf', 'school', 'scissors', 'score', 'scrap', 'screen', 'script', 'scrub', 'scruff', 'scuff',
  'sea', 'see', 'self', 'shade', 'shape', 'share', 'she', 'shed', 'sheep', 'shelf', 'shell', 'shine', 'ship', 'shoe',
  'shop', 'shred', 'shrink', 'shrub', 'shrug', 'silk', 'sing', 'singing', 'sink', 'sip', 'sister', 'sit', 'sits',
  'sitting', 'six', 'skate', 'skid', 'skill', 'skin', 'skip', 'skirt', 'sky', 'slam', 'sled', 'sleeve', 'slept',
  'slide', 'slip', 'slowly', 'slug', 'smash', 'smell', 'smile', 'smiling', 'smog', 'smoke', 'smug', 'snack', 'snake',
  'snap', 'sniff', 'snow', 'snug', 'so', 'social', 'sock', 'socks', 'soft', 'some', 'son', 'song', 'soup', 'special',
  'spell', 'spider', 'spill', 'spin', 'splash', 'splat', 'splint', 'split', 'spoon', 'sport', 'spot', 'sprig',
  'spring', 'sprint', 'sprung', 'square', 'squash', 'squid', 'squint', 'squish', 'star', 'stars', 'statement',
  'station', 'stem', 'step', 'stew', 'stick', 'stone', 'stop', 'store', 'stove', 'strap', 'straw', 'stress',
  'string', 'strong', 'sudden', 'suit', 'sulk', 'summit', 'sun', 'sunset', 'swan', 'sweets', 'swell', 'swim',
  'swimming', 'swing', 'swish', 'table', 'tag', 'tail', 'talk', 'tall', 'taller', 'tallest', 'tap', 'tape', 'ted',
  'ten', 'tennis', 'tent', 'text', 'than', 'that', 'that’s', 'the', 'their', 'them', 'theme', 'then', 'there',
  'these', 'they', 'thick', 'thin', 'thing', 'think', 'this', 'though', 'thought', 'thread', 'three', 'thrill',
  'throb', 'thrush', 'thrust', 'thumb', 'tie', 'tilt', 'time', 'tin', 'tip', 'to', 'toast', 'toe', 'tomato', 'took',
  'top', 'touch', 'toy', 'tractor', 'train', 'trap', 'treasure', 'treatment', 'tree', 'trim', 'trip', 'truck', 'tub',
  'tube', 'tunnel', 'turn', 'twelve', 'twig', 'twin', 'twist', 'two', 'umbrella', 'under', 'unhappy', 'uniform',
  'unit', 'unkind', 'unlock', 'unzip', 'up', 'use', 'useful', 'useless', 'van', 'vest', 'vet', 'vision', 'volcano',
  'wag', 'walk', 'wall', 'want', 'wanted', 'warm', 'was', 'wash', 'washed', 'watch', 'we', 'web', 'weight', 'weld',
  'well', 'went', 'wept', 'were', 'wet', 'whack', 'whale', 'what', 'what’s', 'wheel', 'when', 'where', 'which',
  'whip', 'whistle', 'who', 'whole', 'whose', 'wig', 'will', 'win', 'windy', 'wing', 'wisp', 'with', 'word', 'work',
  'world', 'worm', 'would', 'wrap', 'wreck', 'wrist', 'yam', 'yarn', 'yelp', 'yes', 'yet', 'yoghurt', 'you', 'young',
  'your', 'zap', 'zebra', 'zigzag', 'zip', 'zoo',
]
/**
 * Words a lesson says that are not lesson words of their own (2026-12-27): the
 * words on the rule cards, and the word a longer word is built on, as fast in
 * faster. Same voice, same folder.
 */
const SPOKEN_TOO = [
  'back', 'bow', 'call', 'cape', 'care', 'clean', 'cook', 'cry', 'dark', 'end', 'fast', 'fill', 'grape',
  'hope', 'ill', 'is not', 'it is', 'land', 'lock', 'luck', 'need', 'pay', 'place', 'plant', 'please', 'quick',
  'room', 'set', 'slid', 'slop', 'slope', 'slow', 'state', 'tell', 'treat', 'trust', 'wind',
]
const word = (text) => `/sounds/zedphonics/words/${text.replace(/[ ’]/g, '-')}.mp3`
const WORDS = Object.fromEntries([...SPOKEN, ...SPOKEN_TOO].map((text) => [`word:${text}`, word(text)]))
/** A beginning or ending as it sounds inside a word: es as in foxes. ed, est and un are still to come. */
const part = (name) => `/sounds/zedphonics/parts/${name}.mp3`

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
  'sound:ing': part('ing'), 'sound:es': part('es'), 'sound:ly': part('ly'), 'sound:ful': part('ful'), 'sound:less': part('less'),
  'sound:ness': part('ness'), 'sound:ment': part('ment'), 'sound:re': part('re'), 'sound:dis': part('dis'), 'sound:mis': part('mis'),
  ...WORDS,
  // The word I is asked for both as written and in small letters, and the quick
  // check asks for a picture by its file name.
  'word:I': word('i'),
  'word:I’m': word('i’m'),
  'word:icecream': word('ice cream'),
})

/** The cheer after a right answer, for the games to use. Nothing plays it yet. */
export const CHEERS = Object.freeze({ hooray: at('hooray') })

export const recordingFor = (slot) => RECORDINGS[slot] || null
