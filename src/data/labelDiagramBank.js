/**
 * Grade 7 labelling diagrams — the content behind the Label It game
 * (`type: 'label_diagram'`, src/features/games/components/LabelItGame.jsx).
 *
 * A diagram is one picture with empty boxes. The learner puts each name in
 * its box, by dragging it or by tapping the name and then the box.
 *
 *   id         stable key; never reuse one for a different picture
 *   title      what the learner reads on the card
 *   subject    'social' | 'science' (colours the card, nothing else)
 *   kind       'map'     — drawn from src/data/zambiaGeography.js
 *              'picture' — a picture file under public/
 *   boxWidth   a box's width, in % of the picture; its height and text size
 *              follow from where the boxes sit (labelItCore.slotLayout), and
 *              test:label-it checks no two overlap on a 320px phone
 *   items      one per box:
 *     id       stable key
 *     label    the name the learner places
 *     map:     at   — what the box points at: { lake }, { falls }, { province },
 *                     { town } or { river, waypoint } (ids from zambiaGeography.js)
 *              box  — where the box's centre sits, in the map's padded viewBox
 *                     (MAP_VIEWBOX below)
 *     picture: x, y — the box's centre as a 0–1 fraction of the picture
 *   questions  (map only) asked after the map is labelled, in the style of the
 *              last part of the ECZ Grade 7 Social Studies paper: "Study the map
 *              of Zambia below and answer questions 56 to 60." Each carries
 *              `exam` when its wording copies an ECZ past-paper question (the
 *              learner sees "Like the exam"), and nothing when it is our own.
 *   letters    (map only) the letters those questions refer to, placed the way
 *              the exam map places them
 *
 * The two pictures are the unlabelled diagrams from the Grade 7 Science notes
 * (notes 1.1 and 4.1), with the same box positions the notes' own
 * label-the-diagram block uses (src/features/notes/seed/grade7Seed.json).
 *
 * Rules every diagram must pass (labelItCore.isValidDiagram, run by
 * scripts/test-label-it.mjs and test:learner-grade-games): unique ids and
 * labels, boxes inside the picture, every map `at` found in the dataset, and
 * every question with four options and an answer among them.
 */

/** The map's viewBox: the dataset's 0 0 100 81.5 with 4 units of room on every side, so a box near the border is not cut off. */
export const MAP_VIEWBOX = Object.freeze({ x: -4, y: -4, w: 108, h: 89.5 })

export const LABEL_DIAGRAMS = [
  {
    id: 'zambia_map',
    title: 'Map of Zambia',
    subject: 'social',
    kind: 'map',
    prompt: 'Put each name in the right box on the map.',
    alt: 'A map of Zambia with its provinces, lakes and rivers, and six empty label boxes',
    boxWidth: 25,
    items: [
      { id: 'bangweulu', label: 'Lake Bangweulu', at: { lake: 'bangweulu' }, box: [45, 21] },
      { id: 'northern', label: 'Northern Province', at: { province: 'no' }, box: [88, 21] },
      { id: 'kariba', label: 'Lake Kariba', at: { lake: 'kariba' }, box: [70, 79] },
      { id: 'victoria', label: 'Victoria Falls', at: { falls: 'victoria' }, box: [14, 77] },
      { id: 'zambezi', label: 'Zambezi River', at: { river: 'zambezi', waypoint: 5 }, box: [13, 42] },
      { id: 'lusaka', label: 'Lusaka', at: { town: 'Lusaka' }, box: [74, 62] },
    ],
    letters: [
      { letter: 'P', at: { lake: 'bangweulu' } },
      { letter: 'C', at: { province: 'no' } },
      { letter: 'L', at: { lake: 'kariba' } },
      // Raised off the falls so the letter does not hide the falls mark.
      { letter: 'M', at: { falls: 'victoria' }, lift: 5 },
    ],
    questions: [
      {
        id: 'lake_p',
        exam: 'ECZ 2024, question 59',
        question: 'The lake marked P is …',
        options: ['Bangweulu', 'Mweru', 'Mweru-wantipa', 'Tanganyika'],
        answer: 'Bangweulu',
        why: 'P is Lake Bangweulu. The Chambeshi River flows into it and the Luapula flows out.',
      },
      {
        id: 'province_c',
        exam: 'ECZ 2017, question 58',
        question: 'Name the province marked C.',
        options: ['Eastern', 'Luapula', 'Muchinga', 'Northern'],
        answer: 'Northern',
        why: 'C is Northern Province. Its main town is Kasama.',
      },
      {
        id: 'falls_m',
        exam: 'ECZ 2024, question 60',
        question: 'The waterfalls at M are the …',
        options: ['Chishimba', 'Kalambo', 'Mambilima', 'Victoria'],
        answer: 'Victoria',
        why: 'M is Victoria Falls, also called Mosi-oa-Tunya, on the Zambezi River.',
      },
      {
        // The question is the exam's; the answers are our own.
        id: 'lake_l_use',
        exam: 'ECZ 2024, question 56',
        question: 'The importance of the lake labelled L is …',
        options: ['making electricity', 'copper mining', 'growing cotton', 'cattle ranching'],
        answer: 'making electricity',
        why: 'L is Lake Kariba. Water flowing through Kariba Dam is used to make electricity.',
      },
      {
        id: 'm_to_p',
        question: 'You travel from the waterfalls at M to the lake at P. Which direction are you going?',
        options: ['North-east', 'North-west', 'South-east', 'South-west'],
        answer: 'North-east',
        why: 'P is above M and to its right on the map, so you go north-east.',
      },
      {
        id: 'lake_l_river',
        question: 'Lake L was made by people. Which river was dammed to make it?',
        options: ['Kafue', 'Luangwa', 'Luapula', 'Zambezi'],
        answer: 'Zambezi',
        why: 'Lake Kariba was made by damming the Zambezi. The dam was finished in 1959.',
      },
    ],
  },
  {
    id: 'flower',
    title: 'Parts of a flower',
    subject: 'science',
    kind: 'picture',
    prompt: 'Label the parts of the flower.',
    src: '/notes/g7-sci-4-1-label.jpg',
    width: 1400,
    height: 817,
    alt: 'A flower cut open down the middle, with ten empty label boxes',
    boxWidth: 22,
    items: [
      { id: 'stigma', label: 'Stigma', x: 0.703, y: 0.053 },
      { id: 'style', label: 'Style', x: 0.248, y: 0.217 },
      { id: 'anther', label: 'Anther', x: 0.801, y: 0.224 },
      { id: 'petal', label: 'Petal', x: 0.89, y: 0.348 },
      { id: 'filament', label: 'Filament', x: 0.89, y: 0.455 },
      { id: 'sepal', label: 'Sepal', x: 0.89, y: 0.576 },
      { id: 'receptacle', label: 'Receptacle', x: 0.89, y: 0.703 },
      { id: 'stalk', label: 'Flower stalk', x: 0.89, y: 0.83 },
      { id: 'ovary', label: 'Ovary', x: 0.113, y: 0.54 },
      { id: 'ovule', label: 'Ovule', x: 0.143, y: 0.664 },
    ],
  },
  {
    id: 'digestive',
    title: 'Digestive system',
    subject: 'science',
    kind: 'picture',
    prompt: 'Label the parts of the digestive system.',
    src: '/notes/g7-sci-1-1-label.jpg',
    width: 520,
    height: 542,
    alt: 'The human digestive system with eleven empty label boxes',
    boxWidth: 28,
    items: [
      { id: 'mouth', label: 'Mouth', x: 0.187, y: 0.188 },
      { id: 'salivary', label: 'Salivary glands', x: 0.796, y: 0.179 },
      { id: 'oesophagus', label: 'Oesophagus', x: 0.844, y: 0.352 },
      { id: 'liver', label: 'Liver', x: 0.143, y: 0.489 },
      { id: 'stomach', label: 'Stomach', x: 0.845, y: 0.53 },
      { id: 'gall', label: 'Gall bladder', x: 0.143, y: 0.594 },
      { id: 'pancreas', label: 'Pancreas', x: 0.845, y: 0.591 },
      { id: 'small', label: 'Small intestine', x: 0.131, y: 0.726 },
      { id: 'large', label: 'Large intestine', x: 0.841, y: 0.733 },
      { id: 'rectum', label: 'Rectum', x: 0.848, y: 0.849 },
      { id: 'anus', label: 'Anus', x: 0.846, y: 0.913 },
    ],
  },
]
