/**
 * The Grade 7 spelling words that have a recording bundled with the site.
 *
 * Each word below has a file at `public/spelling/audio/<word>.mp3`, spoken in
 * the Mahenga voice (ElevenLabs, model eleven_v4) the same way the flower note
 * was recorded. The files ship with the site, so a learner hears the word with
 * no Firestore read and no Google speech call, and the Android app plays them
 * from its own copy.
 *
 * WHY A LIST AND NOT "EVERY BANK WORD". A word added to the bank later has no
 * file until somebody records it. Guessing the path for it would hand the
 * player a 404, which it would treat as a broken clip; the list makes "no
 * recording yet" an empty string instead, and the game falls back as before.
 *
 * Generated from the recordings; 879 words, lowercase, sorted.
 */
export const RECORDED_SPELLING_WORDS = new Set([
  'abstract', 'accept', 'accident', 'accommodate', 'accommodation', 'accurate',
  'accuse', 'achieve', 'achievement', 'across', 'actually', 'addition', 'address',
  'adjective', 'adjust', 'admission', 'admit', 'admitting', 'adverb', 'advertise',
  'advice', 'advise', 'affect', 'aggressive', 'agreement', 'agriculture', 'aisle',
  'algebra', 'allow', 'allowed', 'aloud', 'already', 'although', 'ambition',
  'ancient', 'anniversary', 'announce', 'annoy', 'annual', 'answer', 'antique',
  'antonym', 'apologise', 'apostrophe', 'apparent', 'appeal', 'applause', 'application',
  'applied', 'appoint', 'appreciate', 'appreciation', 'appropriate', 'approve',
  'argument', 'arrange', 'arrangement', 'arrest', 'arrival', 'ascend', 'assess',
  'assign', 'assistant', 'associate', 'assure', 'attach', 'attack', 'attempt',
  'attention', 'attitude', 'attract', 'attraction', 'aunt', 'autumn', 'average',
  'bacteria', 'balloon', 'bare', 'bargain', 'basket', 'battle', 'bear', 'beautiful',
  'beautifully', 'because', 'beginner', 'beginning', 'beginnings', 'belief',
  'believe', 'berry', 'biscuit', 'blanket', 'blast', 'blend', 'blew', 'blue',
  'board', 'bored', 'borrow', 'bottle', 'bought', 'boundary', 'brake', 'brand',
  'break', 'breakfast', 'brief', 'brisk', 'brought', 'buffalo', 'build', 'building',
  'built', 'buried', 'bury', 'business', 'busy', 'butter', 'button', 'caffeine',
  'calf', 'calm', 'campaign', 'capacity', 'captain', 'carbohydrate', 'carefully',
  'carriage', 'carried', 'carrot', 'carrying', 'cashier', 'castle', 'catalogue',
  'category', 'cattle', 'caught', 'ceiling', 'celebrate', 'celebration', 'cell',
  'certain', 'chalk', 'challenge', 'changeable', 'channel', 'chant', 'character',
  'chemist', 'cheque', 'chief', 'chocolate', 'christmas', 'circuit', 'circulation',
  'circumference', 'citizen', 'citizenship', 'clamp', 'climb', 'coarse', 'cobalt',
  'coffee', 'collar', 'colleague', 'collection', 'college', 'colour', 'column',
  'comb', 'comfortable', 'comment', 'committed', 'committee', 'committing',
  'common', 'communicate', 'community', 'compact', 'competition', 'completely',
  'compound', 'comprehension', 'conceive', 'conclusion', 'condemn', 'condensation',
  'condition', 'conflict', 'conjunction', 'connection', 'conscience', 'consideration',
  'contact', 'contest', 'contrast', 'contribution', 'controlled', 'controlling',
  'copied', 'copper', 'copying', 'correct', 'correction', 'cough', 'could',
  'council', 'counsel', 'counterfeit', 'country', 'couple', 'courage', 'courageous',
  'courageously', 'course', 'cousin', 'cricket', 'crisp', 'criticise', 'crumb',
  'crust', 'culture', 'cupboard', 'currency', 'current', 'curtain', 'cylinder',
  'damp', 'daughter', 'dear', 'debt', 'deceive', 'decimal', 'decision', 'decorate',
  'decoration', 'deer', 'definitely', 'definition', 'democracy', 'denied',
  'denominator', 'dentist', 'descend', 'description', 'desert', 'design', 'desk',
  'desperate', 'dessert', 'detect', 'development', 'device', 'devise', 'diameter',
  'dictionary', 'diesel', 'difference', 'different', 'difficult', 'digestion',
  'dinner', 'direct', 'direction', 'disappear', 'disappoint', 'disappointment',
  'discipline', 'discussion', 'disease', 'disgust', 'distribution', 'district',
  'division', 'dollar', 'double', 'doubt', 'drift', 'dropping', 'drought',
  'dusk', 'dutiful', 'easier', 'easiest', 'economy', 'ecosystem', 'education',
  'effect', 'efficient', 'effort', 'eight', 'either', 'elaborate', 'election',
  'electrician', 'electricity', 'element', 'embarrass', 'employment', 'encourage',
  'encouragement', 'energy', 'enjoyment', 'enough', 'entirely', 'environment',
  'equation', 'equipment', 'escarpment', 'especially', 'estimate', 'evaporation',
  'exact', 'examination', 'excellent', 'except', 'exercise', 'exhaust', 'expand',
  'expansion', 'expect', 'expert', 'explanation', 'export', 'expression', 'extend',
  'extension', 'extract', 'extraordinary', 'extremely', 'fair', 'famine', 'fare',
  'fascinate', 'fasten', 'favourite', 'feather', 'february', 'fertiliser',
  'field', 'fierce', 'filtration', 'finally', 'flour', 'flourish', 'flower',
  'folk', 'for', 'forfeit', 'forgetting', 'forth', 'four', 'fourth', 'friction',
  'friend', 'friendship', 'frightening', 'frost', 'general', 'generally', 'geometry',
  'germination', 'ghost', 'glisten', 'gnat', 'gnaw', 'government', 'gradient',
  'grammar', 'grand', 'grant', 'grasp', 'gravity', 'great', 'grief', 'guard',
  'guess', 'guest', 'guide', 'guilty', 'habitat', 'half', 'handkerchief', 'handsome',
  'happen', 'happier', 'happiest', 'happiness', 'heal', 'health', 'hear', 'heavier',
  'heaviest', 'heavy', 'heel', 'height', 'heir', 'here', 'heritage', 'hole',
  'honest', 'honey', 'honour', 'hopefully', 'hoping', 'hopping', 'hour', 'hurried',
  'hurry', 'hygiene', 'hymn', 'identified', 'illness', 'imagination', 'immediate',
  'immediately', 'immunity', 'impact', 'import', 'impression', 'improvement',
  'independence', 'industry', 'infection', 'information', 'injection', 'innocent',
  'insect', 'inspect', 'install', 'instead', 'institution', 'instruct', 'integer',
  'intelligent', 'interested', 'interesting', 'interrupt', 'invest', 'invitation',
  'irregular', 'irrelevant', 'irrigation', 'island', 'journal', 'journey',
  'judgement', 'knee', 'knew', 'knife', 'knight', 'knit', 'knock', 'knot',
  'know', 'knowledge', 'knuckle', 'laboratory', 'ladder', 'lamb', 'laugh',
  'laughter', 'league', 'leather', 'leisure', 'lesson', 'library', 'licence',
  'license', 'likely', 'limb', 'listen', 'literature', 'livestock', 'lonely',
  'lovely', 'machine', 'magician', 'magnet', 'mail', 'maintenance', 'male',
  'manageable', 'management', 'mansion', 'market', 'marriage', 'married', 'mask',
  'mathematician', 'mattress', 'measure', 'measurement', 'meat', 'meet', 'memorable',
  'merciful', 'message', 'microscope', 'migration', 'million', 'minister',
  'minute', 'mirror', 'mischief', 'mischievous', 'miserable', 'mixture', 'moderate',
  'molecule', 'money', 'monkey', 'mountain', 'movement', 'multiplication',
  'multiplied', 'multiply', 'muscle', 'muscles', 'musician', 'narrative', 'narrow',
  'natural', 'naturally', 'necessary', 'neighbour', 'neighbourhood', 'neither',
  'niece', 'night', 'nineteen', 'ninety', 'northern', 'noticeable', 'numb',
  'numerator', 'nutrient', 'nutrition', 'object', 'occasion', 'occasional',
  'occasionally', 'occupation', 'occupied', 'occurred', 'occurrence', 'ocean',
  'official', 'often', 'once', 'operation', 'opponent', 'opportunity', 'opposite',
  'optician', 'ordinary', 'organisation', 'organise', 'outrageous', 'pair',
  'palm', 'paragraph', 'parallel', 'parallelogram', 'parliament', 'particular',
  'passed', 'passenger', 'past', 'pattern', 'payment', 'peace', 'pear', 'pension',
  'people', 'perceive', 'percentage', 'perfect', 'perimeter', 'permission',
  'permit', 'permitted', 'photosynthesis', 'physician', 'piece', 'pierce',
  'plain', 'plane', 'planet', 'plank', 'planned', 'planning', 'plant', 'plateau',
  'pleasure', 'plentiful', 'plumber', 'politician', 'pollination', 'pollution',
  'population', 'position', 'possess', 'possession', 'possible', 'poultry',
  'pour', 'powerful', 'practice', 'practise', 'precipitation', 'predict', 'preferred',
  'prefix', 'preposition', 'prescription', 'president', 'pressure', 'priest',
  'primary', 'principal', 'principle', 'printer', 'privilege', 'profession',
  'professional', 'professor', 'profit', 'project', 'pronoun', 'pronunciation',
  'proportion', 'protection', 'protest', 'province', 'provision', 'psalm',
  'punctuation', 'punishment', 'qualification', 'qualified', 'question', 'questionnaire',
  'queue', 'quotient', 'radius', 'rarely', 'ratio', 'ready', 'realise', 'reasonable',
  'receipt', 'receive', 'recognise', 'recommend', 'rectangle', 'referred',
  'reflect', 'reflection', 'refreshment', 'reign', 'rein', 'relief', 'relieve',
  'remainder', 'replied', 'republic', 'requirement', 'resign', 'respect', 'respiration',
  'responsibility', 'restaurant', 'restrict', 'retrieve', 'review', 'revision',
  'revolution', 'rhinoceros', 'rhyme', 'rhythm', 'right', 'risk', 'role', 'roll',
  'rough', 'running', 'rustle', 'safety', 'sail', 'sale', 'salmon', 'sandwich',
  'sanitation', 'satisfied', 'savannah', 'scene', 'scenery', 'scent', 'school',
  'science', 'scissors', 'scratch', 'secretary', 'seen', 'seize', 'seizure',
  'select', 'sell', 'separate', 'sequence', 'several', 'shallow', 'shelf',
  'shield', 'shift', 'shopping', 'should', 'siege', 'sign', 'sincerely', 'situation',
  'skeleton', 'society', 'solemn', 'solution', 'southern', 'sovereign', 'species',
  'spelling', 'splash', 'splendid', 'splinter', 'spring', 'sprint', 'stamp',
  'statement', 'stationary', 'stationery', 'steal', 'steel', 'stopping', 'straight',
  'street', 'strength', 'stretch', 'studied', 'studying', 'submit', 'submitted',
  'subtle', 'subtly', 'subtract', 'subtraction', 'success', 'successful', 'sudden',
  'sufficient', 'sugar', 'suggest', 'summary', 'supplied', 'support', 'suppose',
  'sure', 'surround', 'swift', 'swimming', 'sword', 'syllable', 'symmetry',
  'synonym', 'tail', 'tale', 'talk', 'task', 'taught', 'technician', 'technique',
  'television', 'temperature', 'tension', 'terrible', 'their', 'there', 'thermometer',
  'thief', 'thistle', 'thorough', 'though', 'thought', 'threat', 'threw', 'through',
  'thrust', 'thumb', 'tomb', 'tomorrow', 'tongue', 'touch', 'tough', 'tradition',
  'traffic', 'transferred', 'transmit', 'transport', 'trapezium', 'travelled',
  'travelling', 'treasure', 'treatment', 'trend', 'triangle', 'tributary',
  'tried', 'tries', 'trouble', 'truly', 'trumpet', 'trust', 'trying', 'tunnel',
  'twist', 'umbrella', 'unique', 'unnecessary', 'useful', 'using', 'usually',
  'vaccine', 'valley', 'valuable', 'vast', 'vegetable', 'vehicle', 'veil',
  'vein', 'view', 'village', 'vitamin', 'vocabulary', 'waist', 'walk', 'waste',
  'weak', 'wealth', 'weather', 'wedding', 'wednesday', 'week', 'weight', 'weird',
  'whether', 'which', 'whisk', 'whistle', 'whole', 'winning', 'witch', 'women',
  'wonderful', 'worried', 'worry', 'would', 'wrap', 'wreck', 'wrestle', 'wrestler',
  'wretched', 'wriggle', 'wrist', 'write', 'written', 'wrong', 'yield', 'yolk',
  'young', 'your',
])

/** The folder the recordings are served from, relative to the site root. */
export const SPELLING_AUDIO_PATH = '/spelling/audio/'

function currentOrigin() {
  try {
    return globalThis.location?.origin || ''
  } catch {
    return ''
  }
}

/**
 * The bundled recording for a word, as an absolute https URL, or '' when the
 * word has none.
 *
 * ABSOLUTE AND HTTPS because `isPlayableAudioUrl` in spellingSpeech.js only
 * plays `https://` URLs — the rule that stops an admin-typed field pointing the
 * player somewhere odd. The live site and the Android app (https://localhost)
 * both pass; a plain-http dev server gets '' and falls back to speech, which
 * is what it did before these files existed.
 *
 * @param {string} word
 * @param {{ origin?: string }} [opts] origin to build on; defaults to the page's
 */
export function bundledAudioUrl(word, { origin = currentOrigin() } = {}) {
  const slug = String(word || '').trim().toLowerCase()
  if (!slug || !RECORDED_SPELLING_WORDS.has(slug)) return ''
  const base = String(origin || '').replace(/\/+$/, '')
  if (!/^https:\/\/[^/]+$/i.test(base)) return ''
  return `${base}${SPELLING_AUDIO_PATH}${slug}.mp3`
}
