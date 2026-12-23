/**
 * The birds game: what the birds carry. One group per stage, each with only
 * the sounds of its own stage, in parts short enough for one sitting.
 *
 * A part is a line of sounds to find, in order. `ea:ee` is ea as the lesson ee
 * teaches it (sea). What follows the bar only flies past. For every sound the
 * other birds are the rest of its part, less any that could be right by ear:
 * another spelling of the same sound, letters that also make it in another
 * lesson, or a sound too close to it (CLOSE).
 */
import { ALPHABET, STAGES, lessonFor, lessonSlot, soundSlot, wordSlot } from './zedphonicsContent.js'

const PARTS = {
  1: ['s a t p i n c m', 'o d g k e r', 'h b u f l j', 'v w x y z qu:q'],
  2: ['mat cat pin dog red pen', 'sun hat bug van zip leg'],
  3: ['sh ch ck ng th th:th-voice wh', 'ss ff ll zz', 'bb dd gg mm nn pp rr tt'],
  4: ['bl cl fl gl pl sl', 'br cr dr fr gr pr tr', 'sc sk sm sn sp st sw tw', 'nd nt ft mp nk nch', 'lt lp lf lk ld ct pt xt', 'str spl spr scr squ shr thr'],
  5: ['e_e a_e i_e o_e u_e'],
  6: ['e:e-he o:o-go i:i-find', 'ee ea:ee ie:ee ay ai:ay ie | oa oo oi aw', 'oa ow:oa oe:oa oo ue:oo ew:oo oo:oo-short | ai ie oi aw', 'ow ou:ow oi oy:oi aw au:aw ea:ea-short | ew', 'u:u-put ew:ew-new ui:ui-fruit ou:ui-fruit ey:ey-they ea:ey-they eigh:ey-they'],
  7: ['ar or er ur:er ir:er er:er-end | oor our', 'oor our:oor oar:oor | ar er ir', 'ear:ear-learn or:or-doctor ar:or-doctor | oor our ir'],
  8: ['air igh ear dge tch', 'are:air ore eer:ear ure ear:air | igh tch dge', 'ere:ere-there eir:ere-there | igh tch dge'],
  9: ['kn gn:kn wr mb gh gu:gh ph', 've tion le el:le-more al:le-more il:le-more | mb gh wr', 'ce:c-soft c:c-soft g:g-soft ge:g-soft ey:y-end y:y-fly y:y-end | tion ve', 'ough a:a-ball a:a-want o:o-mother or:or-worm ar:a-ball s:s-treasure | y ge le', 'a:a-baby u:u-music s:s-nose se:s-nose ze:s-nose se:se-horse ch:ch-school ch:ch-chef gu:gu-penguin | wr mb', 'al:al-walk augh:al-walk ough:al-walk ou:ou-young y:y-gym gh:gh-laugh wh:wh-who st:st-listen sc:st-listen', 'ture ti:ti-ci ci:ti-ci sion sion:ssion ssion | kn wr ge ph'],
  10: ['s:s-cats es ing ed:ed-t er:er-quick est | un ly', 's:s-dogs ed:ed-d ed:ed-id | ing ful re', 'ly ful less ness ment y:y-rainy | un ing', 'un:un-happy re dis mis | ing ness ful'],
}

/** What a group wears on its button. */
const SHOW = ['s a t', 'mat', 'sh ch', 'st fl', 'a_e', 'ai ee', 'ar er', 'igh', 'kn wr', 'ing un']

// Pairs a young ear mixes up, or that many people say alike.
const CLOSE = [
  [soundSlot('sc'), soundSlot('sk')],
  [soundSlot('a', 'short'), soundSlot('u', 'short')],
  [soundSlot('oo'), soundSlot('oo', 'short')],
  [soundSlot('aw'), soundSlot('or')],
  [soundSlot('aw'), soundSlot('o', 'short')],
  [soundSlot('or'), soundSlot('o', 'short')],
  [soundSlot('or'), soundSlot('o', 'long')],
  [soundSlot('or'), soundSlot('ure')],
  [soundSlot('er'), soundSlot('er-end')],
  [soundSlot('air'), soundSlot('ear')],
  [soundSlot('zh'), soundSlot('j')],
  [soundSlot('sion'), soundSlot('tion')],
  [soundSlot('ture'), soundSlot('ure')],
]
const alike = (a, b) => a === b || CLOSE.some((pair) => pair.includes(a) && pair.includes(b))

/** Every sound these letters make in the alphabet and in the lessons up to a stage, as recordings. */
function soundsOf(text, stage) {
  const lessons = STAGES.filter((s) => s.n <= stage && s.n !== 2).flatMap((s) => s.groups.flatMap((g) => g.sounds)).map(lessonFor)
  const own = lessons.filter((l) => (l.spellings ? l.spellings.some((x) => x.text === text) : (l.shown || l.sound) === text))
  const letter = ALPHABET.find((a) => a.letter === text)
  return [...new Set([...own.map(lessonSlot), ...(letter?.sounds || []).map(({ kind }) => soundSlot(text, kind))])]
}

function partOf(line, stage) {
  const [find, past = []] = line.split(' | ').map((half) => half.split(' '))
  const texts = [...new Set([...find, ...past].map((item) => item.split(':')[0]))]
  return find.map((item) => {
    const [t, sound = t] = item.split(':')
    const at = texts.indexOf(t)
    const rest = [...texts.slice(at + 1), ...texts.slice(0, at)]
    if (stage === 2) return { t, slot: wordSlot(t), word: true, o: rest }
    const lesson = lessonFor(sound)
    const slot = lessonSlot(lesson)
    // The same letters in another lesson with another sound: say which one this is.
    const like = stage > 1 && soundsOf(t, stage).length > 1
      ? lesson.spellings?.find((x) => x.text === t).word || lesson.like || lesson.words[0].text
      : ''
    return { t, sound, slot, ...(like && { like }), o: rest.filter((other) => !soundsOf(other, stage).some((s) => alike(s, slot))) }
  })
}

/**
 * The ten groups. A turn is { t, slot, like, word, o }: the letters to find,
 * the recording of their sound, a word that says which sound when the letters
 * have two, whether they are a whole word, and what the other birds carry.
 */
export const BIRD_GROUPS = Object.freeze(STAGES.map(({ n, name }) => ({
  n,
  name,
  show: SHOW[n - 1],
  parts: PARTS[n].map((line) => partOf(line, n)),
})))

export const birdGroup = (n) => BIRD_GROUPS.find((g) => g.n === n) || null
