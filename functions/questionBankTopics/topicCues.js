/**
 * Words that say plainly which syllabus topic a question is on. The syllabus
 * itself names topics ("Fractions") but not the words a question uses for them
 * ("improper", "numerator"), so matching its words alone finds about half.
 *
 * `[label, pattern]`: the label must be a topic of that subject's syllabus
 * (topicMatchCore.js skips one that is not), or be listed in OWN_TOPICS.
 * A question that fits two labels is left for a person (except in Mathematics
 * and the Special Papers, where the first that fits is taken). Written against the Grade 4 to 7 (2013) syllabus.
 */

/** Topics the syllabus tables leave out, or bury in a longer line. Offered in the box as well. */
const OWN_TOPICS = Object.freeze({
  // Special Papers 1 and 2 test reasoning and have no syllabus: filed by the kind of question.
  "special-paper": [
    "Picture Series", "Number Series", "Letter Series", "Odd One Out", "Word Patterns", "Alphabetical Order",
    "Word Relationships", "What a Thing Always Has", "Codes", "Reasoning Problems",
  ],
  "english": ["Spelling", "Sentence Order", "Prepositions", "Pronouns"],
});

const CUES = Object.freeze({
  // In order: the first that fits. "Average speed" is measurement, "profit percentage" is commercial arithmetic.
  "mathematics": [
    ["Sets", /venn|\bsets?\b(?! square)|∪|∩|⊂|∈|empty set|subset/i],
    ["Relations and Mappings", /\bmapping|one[- ]to[- ](one|many)|arrow diagram/i],
    ["Measurement", /\b(perimeter|area|volume|capacity|speed|km\/h|how (long|far) (did|will|does)|hours? minutes?|distance)\b/i],
    ["Statistics", /\b(average|mean|median|mode|range|pie[- ]?chart|bar (graph|chart)|line graph|pictograph|frequency|tally)\b/i],
    ["Social and Commercial Arithmetic", /\b(profit|loss|discount|bill|budget|invoice|receipt|commission|simple interest|hire purchase|selling price|cost price|change (did|will)|foreign currency|exchange rate|wages?|salary)\b/i],
    ["Percentages", /\bpercent(age)?s?\b/i],
    ["Ratio and Proportion", /\bratios?\b|proportion|\bshared? .* in the/i],
    ["Number Bases", /\bbase (two|five|eight|ten|\d+)\b|in binary/i],
    ["Index Notation", /index (form|notation)|expanded (form|notation)|\bsquare root|power of/i],
    ["Approximation", /\bround(ed)? off|nearest (ten|hundred|thousand|whole|metre|kilo)|approximat|estimate|\b(express|write|give)\b.* to (\d|one|two|three) decimal places?/i],
    // A shopping bill and a rounding question also say "litres", so these units count only after those.
    ["Measurement", /\b(litres?|millilitres?|grams)\b/i],
    ["Prime Factors", /\bprime\b/i],
    ["Factors and Multiples", /\b(hcf|lcm|highest common factor|lowest common multiple|least common multiple|multiples? of|factors? of)\b/i],
    ["Number and Sequences", /\bsequence|next number|number pattern/i],
    ["Inequations", /\binequ|solution set/i],
    ["Integers", /\bintegers?\b|number line|temperature (rose|dropped|fell)/i],
    ["Linear Equations in One Variable", /find the value of [a-z]\b|solve for|\bequation/i],
    ["Plane Shapes", /\b(angles?|triangle|quadrilateral|pentagon|hexagon|heptagon|octagon|rhombus|trapezium|parallelogram|polygon|perpendicular|parallel lines|line of symmetry|lines of symmetry|circle|radius|diameter)\b/i],
    ["Solid Shapes", /\b(vertices|vertex|faces|edges|pyramid|prism|cylinder|cone|net of)\b/i],
    ["Decimals", /\bdecimals?\b/i],
    ["Fractions", /\bfractions?\b|numerator|denominator/i],
  ],
  "english": [
    ["Punctuation", /punctuat/i],
    ["Spelling", /correctly spelt|correct spelling|\bspelt\b|spelling/i],
    ["Sentence Order", /sentences in the best order|best order/i],
    ["Synonyms and Antonyms", /right meaning of the underlined|opposite (of|in meaning)|\b(synonym|antonym)|same meaning as/i],
    ["Intensive Reading", /\b(according to|in|from) the (text|passage|story|notice|poem|paragraph|letter|advert)|in paragraph|of the (story|passage)|this (notice|passage|story)|in the (text|passage|story) means/i],
    ["Using References", /guide words|dictionary|index of a book|telephone directory|encyclop/i],
    ["Active and Passive Voice", /passive voice|active voice/i],
    ["Direct and Indirect Speech", /(direct|indirect|reported) speech/i],
    ["Conjunctions", /conjunction/i],
  ],
  "integrated-science": [
    ["The Human Body", /\b(blood|platelets?|haemoglobin|plasma|heart|digesti(on|ve)|alimentary|intestines?|oesophagus|stomach|saliva|skin|epidermis|dermis|puberty|menstrua\w*|pregnan\w*|sperm|ovum|womb|eardrum|cochlea|retina|cornea|the eye|the ear|teenage)\b/i],
    ["Health", /\b(diseases?|vitamins?|deficiency|scurvy|rickets|kwashiorkor|marasmus|malaria|cholera|typhoid|tuberculosis|hiv|aids|stis?|drugs?|dagga|mandrax|cocaine|heroin|alcohol|smoking|tobacco|nutrients? .*body|balanced diet|ventilat\w*|medicines?)\b/i],
    ["The Environment", /\b(fertili[sz]ers?|manure|soils?|mulching|erosion|water cycle|condensation|filtration|distillation|decant\w*|chlorination|separate (a |the )?(mixture|sand|salt|water)|forests?|deforestation|afforestation|game management|water supply)\b/i],
    ["Plants and Animals", /\b(photosynthesis|transpiration|osmosis|germinat\w*|pollinat\w*|petals?|sepals?|stamens?|stigma|flowers?|seeds?|leaf|leaves|roots?|chlorophyll|invertebrates?|vertebrates?|mammals?|reptiles?|amphibians?|insects?|livestock|parasites?|non[- ]flowering|propagat\w*)\b/i],
    ["Materials and Energy", /\b(circuit|conductors?|insulators?|electric\w*|fuse|magnet\w*|gravity|friction|pressure|forces?|sound|pitch|echo|lightning|planets?|solar system|eclipse|metals?|copper|ore|mining|heat|temperature|thermometer|states of matter|gas [a-d]\b|component of air)\b/i],
  ],
  "social-studies": [
    ["Governance", /\b(constitution|parliament|president|minister|ministry|judiciary|legislature|executive|cabinet|democra(cy|cies|ts?|tic(?! republic))|elections?|vot(e|ers?|ing)|human rights?|bill of rights|gender|republican|bye-?laws?|councill?ors?|speaker of)\b/i],
    ["The World", /\b(continents?|oceans?|rift valley|desert|mountain ranges?|latitude|longitude|equator|tropic of|physical features?|plateau|(lake|river|mountain) marked)\b/i],
    ["World Challenges", /\b(population|corruption|food shortages?|famine|pollution|global warming|hiv|aids|refugees?|terrorism|poverty|recycl\w*)\b/i],
    ["Religion", /\b(bible|jesus|god|christians?|churches|church|muslims?|islam|hindus?|martyrs?|religio\w*|qur'?an|prophet|family planning)\b/i],
    ["Farming", /\b(farming region|commercial farm\w*|subsistence|cash crops?|irrigation|plantation|wheat|prairies|ranching)\b/i],
    ["Transport and Communication", /\b(transport\w*|road (safety|signs?|users?)|pedestrians?|railway|airports?|sadc|comesa|traffic|highway|harbour)\b/i],
    ["Weather and Climate", /\b(rain ?gauge|thermometer|barometer|anemometer|wind vane|humidity|climate|isobars?|weather)\b/i],
  ],
  "home-economics": [
    ["Needlework", /\b(stitch(es)?|seams?|hems?|needles?|thimble|sewing|fabric|pleats?|darts?|yokes?|bobbin|garments?|embroider\w*|pin cushion)\b/i],
    ["Laundry", /\b(laundry|washing clothes|iron(ing)?\b|starch(ing)?|detergent|stains?|bleach\w*)\b/i],
    ["Hospitality", /\b(guests?|table ?(setting|laying|cloth)|lay(ing)? (the|a) table|serviettes?|visitors?|flower arrangement)\b/i],
    ["Personal Hygiene", /\b(personal hygiene|brushing teeth|sanitary (pads?|towels?)|bathing|body odou?r)\b/i],
    ["Sanitation", /\b(refuse|drains?|drainage|kitchen sink|pit latrine|toilet|rubbish|litter)\b/i],
    ["The Kitchen", /\b(kitchen (equipment|utensils?)|blender|refrigerator|cooker|stove)\b/i],
    ["Food Preparation", /\b(cooking methods?|boiling|frying|baking|roasting|steaming|stewing|recipe|scones?)\b/i],
  ],
  "expressive-arts": [
    ["Drawing and Colouring", /\b(primary colou?rs?|secondary colou?rs?|tertiary|colou?r wheel|still[- ]life|perspective|portrait|shading|imaginative drawing)\b/i],
    ["Notation", /\b(crotchet|quavers?|minim|semibreve|treble|clef|stave|staff notation|time signature|tonic sol-?fa)\b/i],
    ["Swimming", /\b(swimm\w*|(breast|back|butterfly|front crawl) ?stroke|crawl|stroke)\b/i],
    ["Educational Gymnastics", /\b(gymnast\w*|cartwheel|forward roll|headstand|handstand|somersault|vault)\b/i],
    ["Sports Skills Development", /\b(netball|football|volleyball|basketball|handball|athletics|relay|javelin|shot put|long jump|high jump|dribbl\w*|referee|goalkeeper)\b/i],
    ["Lettering and Poster Work", /\b(poster|lettering)\b/i],
    ["Health and Fitness Management", /\b(circuit training|physical fitness)\b/i],
    ["Crafts", /\b(weav(e|ing)|plait(s|ed|ing)?|collage|mosaic|montage|pottery|moulding|papier|basket(ry)?|modelling|carving)\b/i],
  ],
  "technology-studies": [
    ["The Internet", /\b(internet|website|web ?page|url|browser|e-?mails?|online|artificial intelligence|cyber\w*|social media)\b/i],
    ["Energy", /\b(solar|hydro\w*|thermal|bulb|battery|batteries|fuse|circuit(?! training)|renewable|source of (electric )?energy|generator|dynamo)\b/i],
    ["Entrepreneurship", /\b(business|entrepreneur\w*|profit|customers?|marketing|start[- ]?up capital|costing|services properly|brand)\b/i],
    ["Calculator", /\b(spread ?sheet|formula bar|cell reference|worksheet|excel|calculator)\b/i],
    ["Tools", /\b(hammer|saw|chisel|spanner|pliers|screwdriver|nailing|nails?|try square|mallet|vice)\b/i],
    ["Safety", /\b(first[- ]aid|(adhesive|sticking) (plaster|bandage|dressing)|burn dressing)\b/i],
    ["Graphics", /\b(graphic package|paint program|drawing package|graphics?)\b/i],
    ["Materials", /\b(plywood|hardwood|softwood|plastics?|adhesives?(?! (plaster|bandage|dressing))|sandpaper|varnish|timber)\b/i],
  ],
  "zambian-language": [
    ["Comprehension", /werengani nkhani/i],
    ["Sentence Construction", /dongosolo labwino|m'ndandanda/i],
  ],
});

/** Special Papers 1 and 2: the first that fits. */
const SPECIAL_KINDS = Object.freeze([
  ["Alphabetical Order", /alphabetical order/i],
  ["Odd One Out", /which (one )?is different|odd one out|does not belong/i],
  ["What a Thing Always Has", /\balways ha(s|ve)\b/i],
  ["Word Relationships", /\bis to\b.{1,40}\bas\b/i],
  ["Codes", /\bif\b.{0,40}\b(is|to)\b.{0,12}\d{4,}|\d{4,}\s*,?\s*(is|then)\b/i],
  ["Word Patterns", /word pattern|which word (must|will|completes?)|complete the pattern\?.*[a-z]{3,}\s*[–-]\s*[a-z]{2,}|words? complete the pattern/i],
  ["Letter Series", /which letters?|(next|series|pattern)\b[^0-9]*\?[^0-9]*\b[A-Z]{1,4}\s*[,–-]\s*[A-Z]{1,4}\b/],
  ["Number Series", /(next|series|pattern)\b.*\d/i],
  ["Picture Series", /which one comes next|comes next/i],
]);

/** Subjects whose cues are in order: the first that fits is taken. */
const FIRST_WINS = Object.freeze(["mathematics", "special-paper"]);

module.exports = {FIRST_WINS, OWN_TOPICS, CUES, SPECIAL_KINDS};
