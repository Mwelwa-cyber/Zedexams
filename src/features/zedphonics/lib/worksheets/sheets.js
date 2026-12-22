/**
 * The worksheets a teacher can download, as data. Each `kind` is one layout in
 * sheetDraw.js; a new sheet is a new line here.
 *
 * The words in BOOK_2 come from the owner's own book, My Daily Phonics, Book 2.
 * They are for the worksheets only, never the lessons.
 */
const split = (words) => words.split(' ')

/* ── Letter group 1: trace, then copy and colour ───────────────── */

const LETTERS = [
  ['s', 'sun', 'sock'],
  ['a', 'ant', 'apple'],
  ['t', 'tap', 'tomato'],
  ['p', 'pot', 'pig'],
  ['i', 'insect', 'igloo'],
  ['n', 'net', 'nest'],
  ['c', 'cat', 'cup', [96, 40]],
  ['m', 'mango', 'moon', [96, 40]],
]

const letterSheets = ([letter, word, colour, card]) => [
  {
    id: `trace-${letter}`, kind: 'trace', letter, word, card,
    name: `Trace the letter ${letter}`, about: 'Trace the small and the big letter, then write it.',
    title: 'Trace the letter', ask: 'Say the sound. Trace the letters, starting from the top.', foot: `Letter group 1: ${letter}, trace`,
  },
  {
    id: `copy-${letter}`, kind: 'copy', letter, word: colour,
    name: `Copy and colour: ${letter}`, about: `Copy the letter, then colour the ${colour}.`,
    title: 'Copy and colour', ask: 'Trace the first letter. Copy it along the line.', foot: `Letter group 1: ${letter}, copy and colour`,
  },
]

const wordSheet = (end, words, pictures) => ({
  id: `words-${end}`, kind: 'words', words: split(words), pictures: split(pictures),
  name: `Words with ${end}`, about: 'Read, trace and copy the words, then colour.',
  title: `Words with ${end}`, ask: 'Read the word. Trace it, then copy it on the line.', foot: `Letter group 1: words with ${end}`,
})

/* ── More for letter group 1 ───────────────────────────────────── */

const matchSheet = (n, group, pictures, sounds) => ({
  id: `match-${n}`, kind: 'match', pictures: split(pictures), sounds: split(sounds),
  name: `Match: ${group}`, about: 'Draw a line from the picture to its first sound.',
  title: 'Match', ask: 'Say the name of each picture. Draw a line to the sound it starts with.', foot: `Letter group 1: match ${n}`,
})

const circleSheet = (n, group, rows) => ({
  id: `circle-${n}`, kind: 'circle', rows: rows.map(split),
  name: `Circle: ${group}`, about: 'Circle the two pictures that start with the sound.',
  title: 'Circle the pictures', ask: 'Say the sound. Circle the two pictures that start with it.', foot: `Letter group 1: circle ${n}`,
})

const BOX = {
  id: 'box-1', kind: 'box', items: ['sock s t p', 'ant m a n', 'tent c i t', 'pan p s m', 'igloo a i c', 'net t n s', 'cap c p a', 'mat i n m'].map(split),
  name: 'Colour the box', about: 'Colour the box with the first sound.',
  title: 'Colour the box', ask: 'Say the name of the picture. Colour the box with its first sound.', foot: 'Letter group 1: colour the box',
}

const MISSING = {
  id: 'missing-1', kind: 'missing', words: split('cat tap pin mat pan map cap man'),
  name: 'Missing letter', about: 'Write the first letter, then the whole word.',
  title: 'Missing letter', ask: 'Say the word. Write the first letter, then write the whole word.', foot: 'Letter group 1: missing letter',
}

const DRAW = {
  id: 'draw-1', kind: 'draw', words: split('cat tap pin map man cap'),
  name: 'Read and draw', about: 'Read the word, then draw it.',
  title: 'Read and draw', ask: 'Read the word. Then draw it in the box.', foot: 'Letter group 1: read and draw',
}

/* ── Digraphs, vowel teams and the short stories ───────────────── */

const FINISH = {
  id: 'finish-digraphs', kind: 'finish', sounds: split('sh ch th'), words: split('ship fish chin bath shed chips moth chick'),
  name: 'Finish the word: sh, ch, th', about: 'Choose the sound, then write the word.',
  title: 'Finish the word', ask: 'Is it sh, ch or th? Finish the word, then write it.', foot: 'Digraphs: sh, ch and th',
}

const MAKE = {
  id: 'make-ee', kind: 'make', sound: 'ee', words: ['bee b ee', 'tree tr ee', 'feet f ee t', 'sheep sh ee p', 'wheel wh ee l', 'queen qu ee n'].map(split),
  name: 'Make words with ee', about: 'Join the parts, then write the word.',
  title: 'Make words with ee', ask: 'Slide the parts together. Say the word, then write it.', foot: 'Vowel teams: make words with ee',
}

const storySheet = (id, title, group, picture, lines, finish) => ({
  id: `story-${id}`, kind: 'story', picture, lines, finish,
  name: title, about: `After letter group ${group}. Read, then finish three sentences.`,
  title, ask: 'Read the story. Then finish each sentence with the right word.', foot: `Short story: after letter group ${group}`,
})

const SAM = storySheet('sam', 'Sam the cat', 1, 'cat',
  ['Sam sat in a tin.', 'The tin is on a mat.', 'Sam can nap.'],
  [['Sam sat in a', 'tin', 'cap'], ['The tin is on a', 'map', 'mat'], ['Sam can', 'nap', 'tap']])

const TED = storySheet('ted', 'Ted and the dog', 2, 'man',
  ['Ted met a dog.', 'The dog is in a pit.', 'The dog can dig.'],
  [['Ted met a', 'pig', 'dog'], ['The dog is in a', 'pit', 'pot'], ['The dog can', 'nap', 'dig']])

/* ── My Daily Phonics, Book 2 ──────────────────────────────────── */

const BOOK_2 = [
  { id: 'sh', sound: 'sh', picture: 'ship',
    words: 'shop ship shut shed shell shot shelf fish cash dish wish shy rush shin shape shoe shout shrub',
    tricky: 'the is for he we market',
    sentences: ['The fish is on the dish.', 'The shop is shut.', 'Shh, the sheep is sleeping.', 'He has a rash on his shin.', 'We rush to the shop but the shop is shut.', 'She shops for fresh fish in the market.'],
    copy: 'ship shop fish', sentence: 'The shop is shut.' },
  { id: 'ch', sound: 'ch', picture: 'chick',
    words: 'chop chip chin chat chant check chalk chill chick chess chicken chest rich pinch bench chubby chips inch bunch much',
    tricky: 'you the were he is play',
    sentences: ['Do you play chess?', 'I will sit on the bench.', 'He is a rich man.', 'Sit on the bench.', 'The chub swam in the pond.', 'The chips were salty and crisp.'],
    copy: 'chin chop rich', sentence: 'Sit on the bench.' },
  { id: 'ck', sound: 'ck', picture: 'duck',
    words: 'back rock sock duck neck rocket lock suck check block pick snack stick track chicken lick luck kick brick sack',
    tricky: 'wore the door his cream like down cone',
    sentences: ['Jack picked up a small stick.', 'She wore a red sock on her left foot.', 'The truck drove down the track.', 'The clock on the wall is ticking.', 'The lock on the door is broken.', 'Nick likes to lick his ice cream cone.'],
    copy: 'duck sock back', sentence: 'The lock on the door is broken.' },
  { id: 'ng', sound: 'ng', picture: 'ring',
    words: 'song long ring sing wing wrong lung hang ping strong gang rang sang string swing hung king bang fling',
    tricky: 'wore every took his phone outside',
    sentences: ['The king wore a gold ring on his finger.', 'I heard a bang outside the door.', 'He took a long walk through the park.', 'She likes to sing every morning.', 'He took a deep breath to fill his lung.', 'The phone started to ring, and I picked it up.'],
    copy: 'ring king long', sentence: 'She likes to sing every morning.' },
  { id: 'wh', sound: 'wh', picture: 'wheel',
    words: 'what when why white who whip whistle where whack whisper wheat whale wheel whiz whole whisk whose while',
    tricky: 'your are wore began after she',
    sentences: ['What is your name?', 'Where are you going?', 'Why did the cat climb the tree?', 'She wore a white dress to the wedding.', 'Whose coat is this on the chair?', 'He began to wheeze after running up the stairs.'],
    copy: 'when whip wheel', sentence: 'What is your name?' },
  { id: 'kn', sound: 'kn', picture: 'knife',
    words: 'knew know knit kneel knight knuckle knot knee knoll known knob knife knock',
    tricky: 'your are wore began after answer',
    sentences: ['She knocks on the door.', 'She hurt her knee while playing soccer.', 'He used a sharp knife to cut the vegetables.', 'Do you know the answer to this question?', 'The kids knew not to run in class.', 'The door knob is loose and needs to be fixed.'],
    copy: 'knot knit knee', sentence: 'She knocks on the door.' },
  { id: 'ea-long', sound: 'ea', as: 'seat', name: 'long ea', picture: 'peach',
    words: 'eat heat seat beat clean stream meat peace cream peach reach teach heal read treat dream speak mean leave',
    tricky: 'love young your couldn\'t before please',
    sentences: ['Please take a seat at the table.', 'She loves to teach young children.', 'I like to read before going to bed.', 'Don\'t leave your books on the floor.', 'He gave the dog a treat for being good.', 'He tried to reach the top shelf but couldn\'t.'],
    copy: 'eat seat meat', sentence: 'I like to read before going to bed.' },
  { id: 'ea-short', sound: 'ea', as: 'bread', name: 'short ea', picture: 'bread',
    words: 'head bread leather read meant instead feather weather thread breath heavy dead heaven sweat breakfast health',
    tricky: 'busy warm sew couldn\'t put use was',
    sentences: ['She put a hat on her head to stay warm.', 'I baked a loaf of bread this morning.', 'He meant to call you, but he got busy.', 'She used a thread to sew the button back on.', 'The suitcase was too heavy to carry alone.', 'I read the book last night and couldn\'t put it down.'],
    copy: 'head bread dead', sentence: 'She put a hat on her head to stay warm.' },
  { id: 'qu', sound: 'qu', picture: 'queen',
    words: 'queen quick quiet',
    copy: 'queen quick quiet' },
]

const bookSheets = ({ id, sound, as, name = sound, picture, words, tricky, sentences, copy, sentence }) => [
  {
    id: `read-${id}`, kind: 'read', sound, as, picture, words: split(words), tricky: tricky && split(tricky), sentences,
    name: `Read the words: ${name}`, about: sentences ? 'The words, the tricky words and the practice sentences.' : 'The words from the book, and a picture to colour.',
    title: 'Read the words', ask: `Say the sound. Then read the words${sentences ? ', and the sentences' : ''}.`, foot: `My Daily Phonics, Book 2: ${name}`,
  },
  {
    id: `copywords-${id}`, kind: 'copywords', sound, words: split(copy), sentence,
    name: `Copy the words: ${name}`, about: sentence ? 'Copy three words and one sentence.' : 'Copy the three words.',
    title: 'Copy the words', ask: 'Read each word. Copy it on the lines.', foot: `My Daily Phonics, Book 2: ${name}, copy`,
  },
]

/* ── What a teacher picks from ─────────────────────────────────── */

const MATCHES = [
  matchSheet(1, 's, a, t, p', 'sun tap ant pig', 'a p t s'),
  matchSheet(2, 'i, n, c, m', 'nest cup mango insect', 'c i n m'),
]
const CIRCLES = [
  circleSheet(1, 's, a, t, p', ['s sun pig cat sock', 'a tent ant mango apple', 't tap moon nose tomato', 'p cup pot pig ant']),
  circleSheet(2, 'i, n, c, m', ['i insect sock cap ink', 'n nest pot nose cat', 'c apple cup cat tomato', 'm mango pig sun moon']),
]

/** `shown` is on the button; `reading` ones are letters, set in the reading letters. */
export const SHEET_GROUPS = Object.freeze([
  { title: 'Letter group 1', topics: LETTERS.map((row) => ({ id: row[0], shown: row[0], say: `the sound ${row[0]}`, reading: true, sheets: letterSheets(row) })) },
  {
    title: 'Words from letter group 1',
    topics: [wordSheet('at', 'at cat pat mat sat', 'cat mat'), wordSheet('in', 'in pin tin', 'pin tin')]
      .map((sheet) => ({ id: sheet.id.slice(6), shown: sheet.id.slice(6), say: `words with ${sheet.id.slice(6)}`, reading: true, sheets: [sheet] })),
  },
  {
    title: 'More for letter group 1',
    topics: [
      { id: 'match', shown: 'Match', sheets: MATCHES },
      { id: 'circle', shown: 'Circle', sheets: CIRCLES },
      { id: 'box', shown: 'Colour the box', sheets: [BOX] },
      { id: 'missing', shown: 'Missing letter', sheets: [MISSING] },
      { id: 'draw', shown: 'Read and draw', sheets: [DRAW] },
    ],
  },
  { title: 'Digraphs and vowel teams', topics: [{ id: 'finish', shown: 'Finish the word', sheets: [FINISH] }, { id: 'make', shown: 'Make words', sheets: [MAKE] }] },
  { title: 'Short stories', topics: [{ id: 'sam', shown: 'Sam the cat', sheets: [SAM] }, { id: 'ted', shown: 'Ted and the dog', sheets: [TED] }] },
  {
    title: 'My Daily Phonics, Book 2',
    topics: BOOK_2.map((row) => ({ id: row.id, shown: row.name || row.sound, say: row.as ? `${row.sound}, as in ${row.as}` : `the sound ${row.sound}`, reading: !row.name, sheets: bookSheets(row) })),
  },
])

export const SHEET_TOPICS = Object.freeze(SHEET_GROUPS.flatMap((group) => group.topics))
export const SHEETS = Object.freeze(SHEET_TOPICS.flatMap((topic) => topic.sheets))
export const topicFor = (id) => SHEET_TOPICS.find((topic) => topic.id === id) || SHEET_TOPICS[0]
