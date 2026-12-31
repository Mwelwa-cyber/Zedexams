/**
 * Which sub-topic, and so which grade, a question is on, where the syllabus's
 * own words are too few to tell: `5.7.3` is "add … fractions with different
 * denominators", and a question only shows the fractions.
 *
 * `[test, old, new]`: the sub-topic's number in the old and in the new syllabus.
 * '' is "not taught in that one", undefined "it does not say". The first that
 * fits is taken. topics.test.js checks every number against the real tables.
 */

const said = (re) => (q) => re.test(`${q.told} ${q.stem}`);
const about = (re) => (q) => re.test(`${q.told} ${q.stem} ${q.answer}`);

const FRACTION = /(\d+)\s*\/\s*(\d+)/g;
/** The sum a question shows: its fractions' lower numbers, the decimals, and the signs between numbers. */
function sum({stem}) {
  const text = stem.replace(/\b\d{1,2}\/\d{1,2}\/\d{2,4}\b/g, " ");
  const lower = [...text.matchAll(FRACTION)].map((m) => m[2]);
  const bare = text.replace(FRACTION, "9");
  const signs = [...bare.matchAll(/[\d)]\s*([+×x*÷−–-]|(?:\s(?:of|plus|minus|times)\s))\s*(?=[\d(])/gi)].map((m) => m[1].trim().toLowerCase());
  const has = (...some) => signs.some((s) => some.includes(s));
  return {
    lower, places: [...text.matchAll(/\d+\.(\d+)/g)].map((m) => m[1].length),
    adds: has("+", "−", "–", "-", "plus", "minus"), times: has("×", "x", "*", "of", "times"), divides: has("÷"),
  };
}
const fractions = (test) => (q) => {
  const s = sum(q);
  return s.lower.length > 0 && !s.places.length && test(s);
};
const decimals = (test) => (q) => {
  const s = sum(q);
  return s.places.length > 0 && !s.lower.length && test(s);
};

const MATHEMATICS = [
  // Sets
  [said(/how many subsets|number of (all )?(the )?subsets/i), "6.2.3", "6.1.1"],
  [said(/(list|write|find)\b.*\bsub-?sets\b/i), "5.5.1", "6.1.1"],
  [said(/equivalent sets?/i), "4.1.1", undefined],
  [said(/venn/i), "6.2.1", "5.1.1"],
  [said(/∩|∪|\bintersection\b|\bunion\b|\b[A-Z]\s?[nU]\s?[A-Z]\b(?=.*\bset)/), "6.2.2", "4.1.1"],
  // Number
  [said(/\bbase (two|five|eight|ten|\d+)\b|binary/i), "7.7.3", ""],
  [said(/roman (numeral|numeration)|\bin roman\b|hindu[- ]?arabic/i), "5.1.2", "5.2.1"],
  [said(/index (form|notation)|in expanded form.*\^|power of/i), "6.1.2", "6.2.1"],
  [said(/perfect squares?|\bsquare (root|of|number)|\bcube (root|of|number)|\bcubed\b/i), "7.8.2", "6.2.2"],
  [said(/\bprime\b|composite number/i), "6.3.2", "5.2.2"],
  [said(/\b(hcf|highest common factor|greatest common)\b/i), "5.6.2", "4.2.2"],
  [said(/\b(lcm|(lowest|least) common multiple)\b/i), "5.6.4", "4.2.2"],
  [said(/\b(factors?|multiples?) of\b/i), "5.6.1", "4.2.2"],
  [said(/round(ed)?( it)? off|nearest (ten|hundred|thousand|whole|unit|metre|kilo)|to \w+ decimal places?/i), "6.6.1", "6.5.1"],
  [said(/\bintegers?\b|below zero|temperature (rose|dropped|fell)/i), "7.6.4", "6.4.1"],
  [said(/inequation|inequalit|solution set|[a-z]\s*[<>≤≥]\s*\d|\d\s*[<>≤≥]\s*[a-z]\b/i), "7.9.2", "6.7.1"],
  [said(/find the value of [a-z]\b|solve (for|the equation)|\blinear equation/i), "6.10.2", "6.7.1"],
  [said(/(next|missing) (number|term)|\bsequence\b/i), "7.8.5", "6.2.2"],
  // Money and shares
  [said(/exchange rate|foreign currenc|us ?\$|\bdollars?\b|\brands?\b|\bpula\b/i), "7.5.1", "6.8.1"],
  [said(/profit|\bloss\b|discount|simple interest|selling price|cost price/i), "6.8.3", "6.8.1"],
  [said(/(electricity|water|household|shopping) bill|\bbudget/i), "5.9.1", undefined],
  [(q) => /\bratios?\b|in the proportion|shared? .* in the/i.test(q.stem), "6.7.4", "6.6.1"],
  [said(/\bpercent(age)?s?\b|\d\s?%/i), "7.3.4", "6.3.1"],
  // Shapes and measures
  [said(/circumference|area of (the|a) circle|circular/i), "7.11.1", ""],
  [said(/surface area|(sum|total length) of (all )?(the )?edges/i), "6.12.2", "6.9.1"],
  [said(/km\/h|\bspeed\b/i), undefined, "6.9.1"],
  [said(/(lines?|axis|axes) of symmetry|symmetrical/i), "7.10.1", "5.6.1"],
  [said(/cylinder|triangular prism/i), "7.12.1", "5.6.2"],
  [said(/\b(vertices|vertex|edges|faces)\b.*\b(cube|cuboid)|\b(cube|cuboid).*\b(vertices|vertex|edges|faces)\b|net of a (cube|cuboid)/i), "5.11.1", "4.6.2"],
  [said(/\bvolume\b/i), "5.12.8", "5.7.1"],
  [said(/(area|perimeter) of (the|a|this)?\s*(triangle|trapezium|parallelogram|rhombus|composite)/i), "5.12.3", "5.7.1"],
  [said(/area of (the|a|this)?\s*(rectang\w+|square)/i), "4.11.6", "4.7.1"],
  [said(/complementary|supplementary/i), undefined, "5.5.1"],
  [said(/(right|acute|obtuse|reflex|straight) angles?|(type|kind|name) of (the )?angle|protractor/i), "4.9.2", "4.5.1"],
  [said(/\b(pentagon|hexagon)\b/i), "6.11.1", "4.6.1"],
  [said(/parallel lines|perpendicular|trapezium|rhombus|parallelogram|\b(radius|diameter)\b/i), "5.10.1", "4.6.1"],
  [said(/(isosceles|equilateral) triangle/i), "4.10.2", undefined],
  [said(/how long did|(started|began|left) at .*(ended|finished|arrived|closed)|time taken|duration/i), "4.11.1", "4.7.1"],
  // Data
  [said(/\b(mode|median|mean)\b/i), "7.13.3", "6.10.1"],
  [said(/pie[- ]?chart/i), "7.13.1", "5.8.1"],
  [said(/stem[- ]?(and[- ])?leaf/i), "5.13.1", "5.8.1"],
  [said(/pictograph|pictogram|frequency table/i), "7.13.2", undefined],
  // Decimals, by the sum shown
  [decimals((s) => s.divides), undefined, undefined], // by a whole number or a decimal: a person looks
  [decimals((s) => s.times && s.places.length > 1), "6.5.3", "5.3.2"],
  [decimals((s) => s.times), "5.8.4", "4.3.2"],
  [decimals((s) => s.adds && Math.max(...s.places) > 2), "6.5.2", "5.3.2"],
  [decimals((s) => s.adds), "5.8.3", "4.3.2"],
  // Fractions, by the sum shown
  [fractions((s) => [s.adds, s.times, s.divides].filter(Boolean).length > 1), "7.1.1", "6.3.1"],
  [fractions((s) => s.divides), "6.4.5", "6.3.1"],
  [fractions((s) => s.times), "6.4.2", "5.3.1"],
  [fractions((s) => s.adds && new Set(s.lower).size > 1), "5.7.3", "5.3.1"],
  [fractions((s) => s.adds && s.lower.length > 1), "4.8.5", "4.3.1"],
  [said(/improper fractions?|mixed (number|fraction)/i), "4.8.4", "4.3.1"],
];

const SCIENCE = [
  [about(/\b(digest\w*|alimentary|oesophagus|stomach|saliva|villi|bile|enzymes?|(small|large) intestines?)\b/i), "7.1.1", "6.1.1"],
  [about(/\b(platelets?|haemoglobin|plasma|(red|white) blood cells?|blood)\b(?!.*\bheart\b)/i), "6.1.1", "4.1.2"],
  [about(/\b(auricle|ventricle|atrium|pulse rate|the heart)\b/i), "5.1.1", "4.1.2"],
  [about(/\b(cornea|retina|iris of|eyeball|eardrum|cochlea|epidermis|dermis|sweat gland)\b/i), "4.1.1", ""],
  [about(/\b(puberty|menstrua\w*)\b/i), "5.1.2", "5.1.2"],
  [about(/\bpregnan\w*/i), "6.1.2", "6.1.2"],
  [about(/\b(trachea|bronchi|lungs?|diaphragm)\b/i), "", "4.1.1"],
  [about(/water cycle|condensation|evaporation.*rain|rain.*evaporation/i), "6.3.1", "5.3.2"],
  [about(/photosynthesis|make (their|its) own food|chlorophyll/i), "6.4.1", undefined],
  [about(/\b(pollinat\w*|petals?|stamens?|anthers?|stigma|sepals?|ovules?|pollen)\b/i), "7.4.1", "6.4.1"],
  [about(/seed dispersal|dispers(ed|al)/i), "7.4.4", undefined],
  [about(/\b(series|parallel) circuit|electric(al)? circuit|\bfuse\b|\bammeter\b|dry cells?/i), "7.5.2", "5.5.2"],
  [about(/lightning/i), "7.5.4", undefined],
  [about(/solar system|\beclipse|\bplanets?\b|orbit|\brevolution of the earth|rotat\w+ .*earth/i), "7.5.5", "6.5.3"],
  [about(/filtration|decant\w*|distillation|insoluble|filtrate|residue|separat\w+ .*(mixture|salt|sand|water|iron)/i), "7.3.1", "5.5.4"],
  [about(/chlorinat\w*|water (supply|treatment)/i), "7.3.2", "6.3.2"],
  [about(/\bferns?\b|\bmoss|non-?flowering/i), "5.4.1", undefined],
  [about(/\binsects?\b|invertebrate|\bspiders?\b/i), "5.4.2", "4.4.1"],
  [about(/(?<!in)vertebrates?\b|amphibian|reptile|mammal/i), "6.4.3", "5.4.2"],
  [about(/\bmagnet\w*/i), "4.5.3", undefined],
  [about(/\b(sound|echo|vibrat\w+)\b/i), "6.5.2", "6.5.5"],
  [about(/\b(levers?|pulley|wedge|inclined plane|simple machine|fulcrum|pivot)\b/i), "5.5.5", undefined],
  [about(/scurvy|rickets|kwashiorkor|marasmus|beriberi|night blindness|deficiency disease/i), "6.2.1", "6.2.1"],
  [about(/\bmalaria\b/i), "5.2.3", "5.2.5"],
  [about(/fertili[sz]ers?|compost|manure/i), "5.3.2", "5.4.1"],
];

const SOCIAL_STUDIES = [
  [about(/\b(parliament|national assembly|judiciary|legislature|the executive|cabinet|court of)\b/i), "7.1.2", "6.2.2"],
  [about(/\bministr(y|ies) of\b|government ministr/i), "7.1.3", "6.2.3"],
  [about(/\bconstitution\b|bill of rights|referendum/i), "7.1.4", "6.2.4"],
  [about(/\bdemocra\w*/i), "7.1.1", "6.2.1"],
  [about(/child (labour|abuse)/i), "7.1.1", undefined],
  [about(/\bcontinents?\b/i), "7.2.1", "6.8.1"],
  [about(/population (growth|increase)|rapid population/i), "7.3.1", "6.9.1"],
  [about(/\bcorrupt\w*|\bbrib\w+/i), "7.3.2", "5.3.2"],
  [about(/food shortages?|food security|famine/i), "7.3.3", "6.9.3"],
  [about(/rural[- ](to[- ])?urban|\bmigrat\w+ .*(town|cit(y|ies))/i), "5.4.1", "6.9.2"],
  [about(/\b(prairies?|pampas|steppes?|downs|veld)\b/i), "7.5.1", ""],
  [about(/\b(sadc|comesa)\b/i), "7.6.1", "6.4.1"],
  [about(/gender (roles?|equality|discrimination)/i), "5.2.1", "5.3.4"],
  [about(/entrepreneur\w*/i), "5.5.1", undefined],
];

const cues = (rows) => rows.map(([fits, old, now]) => ({fits, old, new: now}));
const CUES_BY_SUBJECT = {"mathematics": cues(MATHEMATICS), "integrated-science": cues(SCIENCE), "social-studies": cues(SOCIAL_STUDIES)};

/** What the new syllabus calls a topic of the old one, or files it under. */
const SAME_IN_NEW = {
  health: ["Nutrition and Health"],
  thehumanbody: ["Human Body"],
  numbersandnotation: ["Numbers"], factorsandmultiples: ["Numbers"], primefactors: ["Numbers"], numberandsequences: ["Index Notation"],
  decimals: ["Fractions"], percentages: ["Fractions"], planeshapes: ["Shapes", "Angles"], solidshapes: ["Shapes"],
  approximation: ["Estimation and Approximations"], socialandcommercialarithmetic: ["Financial Arithmetic"],
  linearequationsinonevariable: ["Equations and Inequations"], inequations: ["Equations and Inequations"],
  theworld: ["The World"], worldchallenges: ["African Challenges"], environment: ["The Environment"],
  usingreferences: ["Reference Books", "Using References"], intensivereading: ["Reading Comprehension"],
  synonymsandantonyms: ["Word Relationships"],
};

module.exports = {CUES_BY_SUBJECT, SAME_IN_NEW};
