/**
 * gradeTermPlan — which topics a grade covers in which term.
 *
 * WHY THIS FILE EXISTS. The learner Subject screen has a Term 1/2/3
 * switcher, and until now it derived a topic's term from the term tags on
 * that topic's QUIZZES. Nothing is term-tagged, so every tab showed the same
 * list and the switcher looked broken.
 *
 * WHERE THE DATA COMES FROM, exactly. The ECZ 2013 syllabus
 * (`public/syllabi/curriculum-data-2013.json`) carries Grade 7 for all seven
 * subjects, but it has no term column — TOPIC, SUB-TOPIC, SPECIFIC OUTCOMES,
 * CONTENT, SKILLS, VALUES and nothing else. Allocating a syllabus across
 * three terms is the school's scheme of work, not the syllabus, so there was
 * nothing in the repo to read and inventing one would have put a fabricated
 * syllabus in front of a child.
 *
 * The allocation below is the owner's own, transcribed from the learner
 * prototype (`ENG_TERMS` and `SCI_TERMS` in prototype v16) — the two subjects
 * the prototype works end to end. It is not derived, inferred or generated:
 * each row is a topic the owner placed in a term, with the icon and strand
 * they gave it. It cross-checks against the 2013 syllabus ordering (Science
 * runs 7.1 Human Body → 7.6 Materials and Energy across the year, and every
 * planned title matches a real sub-topic in the catalogue).
 *
 * Science was later re-allocated by the owner against the textbook's
 * contents page: topics 1 to 3 in Term 1, topic 4 in Term 2, topic 5 in
 * Term 3, so every Science sub-topic now has a term.
 *
 * WHAT IS DELIBERATELY ABSENT. The other five Grade 7 subjects. They are
 * not guessed into a term HERE:
 * this file is the owner's stated allocation, and anything added to it
 * inherits that authority. Sub-topics this plan leaves unplaced show on every
 * tab and the screen says how many there are. Subjects with no plan at all
 * fall through to `config/termDivision`, which divides the published
 * catalogue into three consecutive slices and is labelled on screen as a
 * SUGGESTED split — a weaker claim, made deliberately, because it is pacing
 * rather than the owner's word. Adding a subject here is a data edit, not a
 * code change, and it overrides the derived split for that subject.
 *
 * Pure data + pure lookups: no DOM, no React, no Firebase.
 */

/**
 * The curriculum strands a topic can belong to.
 *
 * English uses the 2013 syllabus's four language components; Integrated
 * Science uses its five Grade 7 topics, which are exactly the entries in
 * `TOPICS.science[7]` — so a Science row's strand IS its parent topic in the
 * catalogue, and the row itself is the sub-topic.
 */
export const STRAND_LABELS = Object.freeze({
  speaking: 'Speaking',
  reading: 'Reading',
  writing: 'Writing',
  structure: 'Structure',
  'human-body': 'Human Body',
  health: 'Health',
  environment: 'Environment',
  'plants-animals': 'Plants & Animals',
  'materials-energy': 'Materials & Energy',
})

const ENGLISH_7 = [
  // Term 1 — every row has its note (Dec 2026, written from the 2013
  // syllabus's Grade 7 outcomes; numbered 1.x for Term 1).
  { term: 1, title: 'Conversation & Polite Requests', icon: '🗣️', strand: 'speaking', note: '1.1 Conversation and Polite Requests' },
  { term: 1, title: 'Stories — Legends & Myths', icon: '🦁', strand: 'speaking', note: '1.2 Legends and Myths' },
  { term: 1, title: 'Intensive Reading', icon: '🔍', strand: 'reading', note: '1.3 Intensive Reading' },
  { term: 1, title: 'Nouns', icon: '🏷️', strand: 'structure', note: '1.4 Nouns' },
  { term: 1, title: 'Adjectives — Comparing Things', icon: '⚖️', strand: 'structure', note: '1.5 Adjectives: Comparing Things' },
  { term: 1, title: 'Punctuation', icon: '✏️', strand: 'structure', note: '1.6 Punctuation' },
  { term: 1, title: 'Dictation & Spelling', icon: '🔤', strand: 'writing', note: '1.7 Dictation and Spelling' },
  // Tenses had no row, so the old catalogue heading "Tenses & Sentence
  // Structure" showed on every tab as "Note coming soon" (Dec 2026).
  { term: 1, title: 'Tenses & Sentence Structure', icon: '⏰', strand: 'structure', note: '1.8 Tenses and Sentence Structure' },
  // Term 2 — every row has its note (Dec 2026, from the 2013 syllabus's
  // Grade 7 outcomes; numbered 2.x). Conjunctions keeps its reference note.
  { term: 2, title: 'Debate', icon: '🎤', strand: 'speaking', note: '2.1 Debate' },
  { term: 2, title: 'Figures of Speech — Riddles, Proverbs & Idioms', icon: '🧩', strand: 'speaking', note: '2.2 Figures of Speech: Riddles, Proverbs and Idioms' },
  { term: 2, title: 'Reading Aloud', icon: '📢', strand: 'reading', note: '2.3 Reading Aloud' },
  { term: 2, title: 'Using References — Dictionary & Index', icon: '📚', strand: 'reading', note: '2.4 Using References: Dictionary and Index' },
  { term: 2, title: 'Formal Letters', icon: '✉️', strand: 'writing', note: '2.5 Formal Letters' },
  { term: 2, title: 'Adverbs', icon: '🏃', strand: 'structure', note: '2.6 Adverbs' },
  { term: 2, title: 'Conjunctions — Joining Words', icon: '🔗', strand: 'structure', note: 'Conjunctions — the joining words 🔗' },
  { term: 3, title: 'Drama & Messages', icon: '🎭', strand: 'speaking', note: '3.1 Drama and Messages' },
  { term: 3, title: 'Extensive Reading', icon: '📚', strand: 'reading', note: '3.2 Extensive Reading' },
  { term: 3, title: 'Interpreting Charts, Maps & Graphs', icon: '📊', strand: 'reading', note: '3.3 Interpreting Charts, Maps and Graphs' },
  { term: 3, title: 'Guided Essays', icon: '📝', strand: 'writing', note: '3.4 Guided Essays' },
  { term: 3, title: 'Notices, Adverts & Summary', icon: '📋', strand: 'writing', note: '3.5 Notices, Adverts and Summary' },
  { term: 3, title: 'Active & Passive Voice', icon: '🔄', strand: 'structure', note: '3.6 Active and Passive Voice' },
  { term: 3, title: 'Direct & Indirect Speech', icon: '💬', strand: 'structure', note: '3.7 Direct and Indirect Speech' },
  // Exam revision closes the year (Dec 2026), replacing the old catalogue
  // heading that showed on every tab with no note.
  { term: 3, title: 'Exam Skills & Revision', icon: '🎯', strand: 'reading', note: '3.8 Exam Skills and Revision' },
]

// `note` names the published note this row opens.
//
// It is stated rather than guessed because guessing is genuinely
// ambiguous here: "Fruits & Seeds as Food" (Term 1, Health — fruit as
// food) and "Fruits & Seeds" (Term 2, Plants — dispersal) are different
// topics whose titles share every meaningful word, and no title-similarity
// score can separate them. Left to the matcher, both rows opened the same
// note and one of them was the wrong one. A `seedKey` would be tighter
// still; the title is what a teacher publishing through the admin tools
// actually controls, so the matcher stays as the fallback.
const SCIENCE_7 = [
  // The owner's allocation, by the textbook's five topics (Dec 2026): Term 1
  // is topics 1 to 3, Term 2 is topic 4, Term 3 is topic 5. Rows run in the
  // book's order. The prototype's earlier plan put Topic 3 in Term 2 and
  // left Topic 5's last three sub-topics out, so they showed on every tab.
  // Term 1 — 1 The human body, 2 Health, 3 The environment
  { term: 1, title: 'The Digestive System', icon: '🍽️', strand: 'human-body', note: '1.1 The Digestive System' },
  { term: 1, title: 'Diseases — Viruses & Bacteria', icon: '🦠', strand: 'health', note: '2.1 Diseases' },
  { term: 1, title: 'Fruits & Seeds as Food', icon: '🍊', strand: 'health', note: '2.2 Fruits' },
  { term: 1, title: 'Separating Substances', icon: '⚗️', strand: 'environment', note: '3.1 Separating Substances' },
  { term: 1, title: 'Water Supply System', icon: '💧', strand: 'environment', note: '3.2 Water Supply Systems' },
  // Term 2 — 4 Plants and animals
  { term: 2, title: 'The Flower', icon: '🌸', strand: 'plants-animals', note: '4.1 The Flower' },
  { term: 2, title: 'Pollination & Fertilisation', icon: '🐝', strand: 'plants-animals', note: '4.2 Pollination and Fertilisation' },
  { term: 2, title: 'Fruits & Seeds', icon: '🍎', strand: 'plants-animals', note: '4.3 Fruits and Seeds' },
  { term: 2, title: 'Seed Dispersal', icon: '🌬️', strand: 'plants-animals', note: '4.4 Seed Dispersal' },
  { term: 2, title: 'Plant Propagation', icon: '🌱', strand: 'plants-animals', note: '4.5 Propagation' },
  // Term 3 — 5 Materials and energy
  { term: 3, title: 'Energy', icon: '⚡', strand: 'materials-energy', note: '5.1 Energy' },
  { term: 3, title: 'Electric Circuits', icon: '🔌', strand: 'materials-energy', note: '5.2 Electric Current and Circuits' },
  { term: 3, title: 'Lightning', icon: '🌩️', strand: 'materials-energy', note: '5.3 Lightning' },
  { term: 3, title: 'The Solar System', icon: '🪐', strand: 'materials-energy', note: '5.4 The Solar System' },
  { term: 3, title: 'Metals and Non-metals', icon: '🔩', strand: 'materials-energy', note: '5.5 Metals and Non-metals' },
  { term: 3, title: 'Mining', icon: '⛏️', strand: 'materials-energy', note: '5.6 Mining' },
]

/**
 * grade → subjectId → the plan.
 *
 * Keyed by the SUBJECT ID, never the label: "Integrated Science"
 * lower-cased is not "science", and comparing a label to an id is the bug
 * that silently dropped every multi-word subject from the Notes hub.
 */
export const GRADE_TERM_PLAN = Object.freeze({
  7: Object.freeze({
    english: Object.freeze(ENGLISH_7),
    science: Object.freeze(SCIENCE_7),
  }),
})

/**
 * grade → subjectId → sub-topic → the notes that teach it, for a sub-topic the
 * notes teach in several parts or under another name.
 *
 * Social Studies has no term plan above, so its rows are the catalogue's
 * sub-topics divided across the year (`config/termDivision`). Five of those
 * headings share no words with their notes ("World Farming Regions" is taught
 * in five notes, "5.1 The Prairies" to "5.5 The Veld"), so twelve notes were
 * shown as "Note coming soon". This says only which note belongs to which
 * heading. It places nothing in a term: each note's row stays in the term the
 * divided catalogue already gave its heading, and the screen still calls that
 * a suggested split.
 *
 * One note: the row keeps the syllabus's name. Several: one row for each note,
 * named after it. Values are published note titles, exactly.
 */
export const SUBTOPIC_PARTS = Object.freeze({
  7: Object.freeze({
    'social-studies': Object.freeze({
      'Democratic Governance': ['1.1 What is Democracy?'],
      'Organs of Government': ['1.2 How Government Works', '1.3 What Government Does'],
      'The Family': ['4.1 Family Ties', '4.2 Parents and Children'],
      'World Farming Regions': [
        '5.1 The Prairies', '5.2 The Pampas', '5.3 The Downs', '5.4 The Steppes', '5.5 The Veld',
      ],
      'Transport and Communication Services Among SADC and COMESA': [
        '6.1 Building Africa Together', '6.2 Transport Systems', '6.3 Communication Systems',
      ],
    }),
  }),
})

/** A plan's rows with each sub-topic in {@link SUBTOPIC_PARTS} opened into its notes. */
export function withSubtopicParts(plan, subjectId, grade) {
  const parts = SUBTOPIC_PARTS[Number(grade)]?.[subjectId]
  if (!parts || !Array.isArray(plan)) return plan
  return plan.flatMap((row) => {
    const notes = parts[row.title]
    if (!notes) return [row]
    if (notes.length === 1) return [{ ...row, note: notes[0] }]
    return notes.map((note) => ({ ...row, title: stripLeadingNumber(note), note }))
  })
}

/** The plan for this subject+grade, or null when none is published. */
export function getTermPlan(subjectId, grade) {
  const n = Number(grade)
  if (!Number.isInteger(n)) return null
  const plan = GRADE_TERM_PLAN[n]?.[subjectId]
  return Array.isArray(plan) && plan.length > 0 ? plan : null
}

/** Just this term's entries, in plan order. */
export function planTopicsForTerm(plan, term) {
  const t = Number(term)
  return (Array.isArray(plan) ? plan : []).filter((row) => row.term === t)
}

/**
 * The four tag colours, and which strand wears which.
 *
 * Four, not nine: the prototype gives English's four components a colour
 * each and then reuses those same four for Science's five topics, so the
 * palette is a fixed set of tone classes rather than one per strand.
 */
export const STRAND_TONES = Object.freeze({
  speaking: 'speak',
  reading: 'read',
  writing: 'write',
  structure: 'struct',
  'human-body': 'speak',
  health: 'read',
  environment: 'write',
  'plants-animals': 'read',
  'materials-energy': 'struct',
})

/** Human label for a strand tag; unknown strands render as themselves. */
export function strandLabel(strand) {
  return STRAND_LABELS[strand] || String(strand || '')
}

/** Tone class suffix for a strand tag. Unknown strands get the neutral one. */
export function strandTone(strand) {
  return STRAND_TONES[strand] || 'struct'
}

/**
 * Catalogue entries the plan does not place in any term.
 *
 * Returned rather than hidden: these are real syllabus content (none for
 * Grade 7 today, but a plan can fall behind the catalogue), and dropping them to make the tabs look tidy
 * would remove curriculum from a child's screen. The caller shows them on
 * every tab and says how many there are.
 *
 * Matching is loose on purpose — the plan's titles are the owner's wording
 * ("Electric Circuits") and the catalogue's are the syllabus's ("Electric
 * Current and Circuits"). An exact match would report almost everything as
 * unplaced and duplicate the whole list onto all three tabs.
 */
export function unplacedCatalogueTopics(plan, catalogueTopics) {
  const rows = Array.isArray(plan) ? plan : []
  if (rows.length === 0) return []
  const planned = rows.map((r) => tokens(r.title))
  return (Array.isArray(catalogueTopics) ? catalogueTopics : [])
    .filter((name) => !planned.some((p) => overlaps(p, tokens(name))))
}

/**
 * Do these two strings name the same topic?
 *
 * The same comparison `unplacedCatalogueTopics` runs, exported because the
 * subject screen needs it for a second job: finding the NOTE a topic row
 * opens. Three vocabularies describe one topic and none of them agree —
 * the term plan says "Electric Circuits", the syllabus catalogue says
 * "Electric Current and Circuits", and the published note is titled
 * "5.2 Electric Current and Circuits". Matching on equality, or on
 * `title.includes(topic)`, found the note for some rows and not others,
 * so tapping "Diseases — Viruses & Bacteria" or "Plant Propagation" said
 * "Note coming soon" about a note that was sitting in the library.
 *
 * Leading section numbers are dropped before comparing, because "1.1" is
 * the note's filing, not part of what it is about.
 */
export function titlesMatch(a, b) {
  return overlaps(tokens(stripLeadingNumber(a)), tokens(stripLeadingNumber(b)))
}

/**
 * The BEST title match among candidates, not the first.
 *
 * First-match is not good enough here and the failure is subtle: Term 2's
 * "Fruits & Seeds" (a Plants and Animals topic about dispersal) matches
 * both "4.3 Fruits and Seeds" and "2.2 Fruits" — the latter being the
 * Health note about fruit as food — and array order decided which the
 * learner got. Score by how much of the two titles actually coincides and
 * the right one wins on its own merits.
 *
 * @param {Array} candidates
 * @param {string} target
 * @param {(c:any)=>string} getTitle
 */
export function bestTitleMatch(candidates, target, getTitle) {
  const want = tokens(stripLeadingNumber(target))
  if (want.size === 0) return null
  let best = null
  // -Infinity, not 0: `overlaps` has already decided a candidate is a
  // match, so the score only ranks the survivors. Starting at 0 threw away
  // every legitimate-but-lopsided pair — "Diseases — Viruses & Bacteria"
  // against the note titled just "2.1 Diseases" scores 0 and was silently
  // dropped, which reads to the learner as "Note coming soon".
  let bestScore = -Infinity
  for (const c of Array.isArray(candidates) ? candidates : []) {
    const have = tokens(stripLeadingNumber(getTitle(c)))
    if (!overlaps(want, have)) continue
    let shared = 0
    for (const w of have) if (want.has(w)) shared += 1
    // Reward coincidence, penalise the extra words neither side shares —
    // "Fruits" (1 shared, 0 spare) must lose to "Fruits and Seeds"
    // (2 shared, 0 spare) rather than win on being shorter.
    const score = shared * 2 - (want.size - shared) - (have.size - shared)
    if (score > bestScore) { bestScore = score; best = c }
  }
  return best
}

function stripLeadingNumber(value) {
  return String(value || '').replace(/^\s*\d+(\.\d+)*\s*/, '')
}

const STOP = new Set(['the', 'a', 'an', 'and', 'of', 'in', 'to', 'as', 'for', 'or'])

function tokens(value) {
  return new Set(
    String(value || '')
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((w) => w && !STOP.has(w))
      // Singular/plural only. The owner writes "Water Supply System" and the
      // syllabus writes "Water Supply Systems"; without this the row reads as
      // unplaced and duplicates onto all three tabs. Deliberately not a real
      // stemmer — a 4-character floor keeps it off "as"/"is"/"gas".
      .map((w) => (w.length > 3 && w.endsWith('s') ? w.slice(0, -1) : w)),
  )
}

/** Two titles describe the same topic when either one's words cover the other. */
function overlaps(a, b) {
  if (a.size === 0 || b.size === 0) return false
  let shared = 0
  for (const w of b) if (a.has(w)) shared += 1
  return shared === Math.min(a.size, b.size)
}
