#!/usr/bin/env node
/**
 * repair-forms-syllabus-rows.mjs
 * ==============================
 * Corrections to the CBC Forms 1-4 syllabus data, each checked against the
 * official CDC PDF (Drive folder "New Syllabus"):
 *
 *   AGRICULTURAL-SCIENCE-O-LEVEL-SYLLABUS-FORM-1-4.pdf, Form 3
 *     The SUB-TOPIC cells were shifted one row down the sheet, so every topic
 *     listed the wrong sub-topic ("3.2 Climate-Smart Agriculture" held "Soil
 *     Fertility"; "3.6 Farm Management" held "Pasture Management") while the
 *     competence codes beside them were right. Each sub-topic is restored from
 *     its own competence code (3.3.1.1 -> 3.3.1 Farm Power, ...). Topic 3.1 had
 *     no name: the PDF prints "3.1.0 SOIL SCIENCE".
 *
 *   BIOLOGY-SYLABUS-O-LEVEL-FORM-1-4.pdf, Form 2
 *     Topic "2.4" had no name ("2.4.0 Continuity of Life"); "2.5 Coordination"
 *     is "2.5.0 Coordination and Response". Four sub-topics the PDF prints in
 *     full were missing from the sheet and are restored: 2.1.2, 2.1.3, 2.6.1,
 *     2.6.2. (2.2.4, 2.3.2.1 and 2.5.1 are also missing but their tables run
 *     across a page break, so they are NOT guessed here — see the report.)
 *
 * Idempotent. Both data copies are kept byte-identical (run `npm run
 * sync:syllabus-data` semantics: public/ is canonical). Dry-run by default;
 * pass --apply to write.
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const APPLY = process.argv.includes('--apply')
const FILES = ['public/syllabi/curriculum-data.json', 'functions/data/curriculum-data.json']

const AGRI = 'Agricultural Science Syllabus (Forms 1-4)'
const BIO = 'Biology Syllabus (Forms 1-4)'

const compCode = (row) => /^\s*(\d+(?:\.\d+){3})/.exec(row.cells['SPECIFIC COMPETENCES'] || '')?.[1] || ''

// competence code -> the sub-topic it belongs to (PDF Form 3 Agricultural Science)
const AGRI_F3_SUBTOPIC = {
  '3.1.1.1': '3.1.1 Soil Fertility',
  '3.2.1.1': '3.2.1 Climate-Smart Agriculture Practices',
  '3.3.1.1': '3.3.1 Farm Power',
  '3.3.2.1': '3.3.2 Brick Laying and Workshop Tools',
  '3.3.3.1': '3.3.3 Farm Structures',
  '3.4.1.1': '3.4.1 Fruit and Tuber Crop Production',
  '3.4.1.2': '3.4.1 Fruit and Tuber Crop Production',
  '3.5.1.1': '3.5.1 Pasture Management',
  '3.5.2.1': '3.5.2 Ruminant Animal Production',
  '3.5.2.2': '3.5.2 Ruminant Animal Production',
  '3.6.1.1': '3.6.1 Agricultural Economics',
}

const dataRow = (topic, sub, comp, acts, std) => ({
  type: 'data',
  cells: {
    TOPIC: topic, 'SUB-TOPIC': sub, 'SPECIFIC COMPETENCES': comp,
    'LEARNING ACTIVITIES': acts.map((a) => `• ${a}`).join('\n'),
    'EXPECTED STANDARD': std,
  },
})

const BIO_F2_NEW = {
  // after the 2.1.1 row
  '2.1.1.1': [
    dataRow('', '2.1.2 Limits of Science', '2.1.2.1 Identify the limits of science', [
      'Explaining the limits of science (laws, language, tools, dynamic nature of elements, inconsistence of elements)',
      'Classifying limits of science (beliefs, natural laws, ecological laws)',
    ], 'Limits of science identified accordingly'),
    dataRow('', '2.1.3 Scientific Ethics', '2.1.3.1 Evaluate ethics of scientific research', [
      'Determining scientific ethics of a given research (consent, no discrimination, honesty, confidentiality)',
      'Applying the ethics of scientific research',
    ], 'Scientific ethics evaluated appropriately'),
  ],
}
const BIO_F2_ECOLOGY = [
  dataRow('2.6 Ecological Relationships and Evolution', '2.6.1 Classification of Organisms',
    '2.6.1.1 Classify different organisms into kingdoms', [
      'Exploring the local environment to collect different living organisms',
      'Grouping organisms into specific kingdoms-(Archea-bacteria, Eubacteria, Fungi, Protista, Plantae and Animalia)',
      'Analysing characteristics of organisms in each kingdom',
      'Evaluating the importance of classifying organisms',
    ], 'Different organisms classified into kingdoms accordingly'),
  dataRow('', '2.6.2 Feeding Relationships and Energy Flow',
    '2.6.2.1 Demonstrate understanding of feeding relationships and energy flow in the ecosystem', [
      'Illustrating the flow of energy along food chains and food webs (ultimate source of energy- the sun, non-cyclical nature of energy flow)',
      'Designing a food chain based on living organisms in the local environment',
      'Designing a food web based on living organisms in the local environment',
      'Distinguishing a food chain from a food web',
      'Predicting effects of a disturbance in food chains and food webs (decrease/increase in population of predators/ prey ….)',
    ], 'Understanding of feeding relationships and energy flow in the ecosystem demonstrated accordingly'),
]

function repair(data, log) {
  // ── Agricultural Science, Form 3 ──
  const agri = data[AGRI]?.['Form 3']?.rows
  if (agri) {
    for (const r of agri) {
      if (r.type !== 'data') continue
      const want = AGRI_F3_SUBTOPIC[compCode(r)]
      if (want && r.cells['SUB-TOPIC'] !== want) {
        log.push(`Agri F3 ${compCode(r)}: sub-topic "${r.cells['SUB-TOPIC']}" -> "${want}"`)
        r.cells['SUB-TOPIC'] = want
      }
      if (r.cells.TOPIC === '3.1') { r.cells.TOPIC = '3.1 Soil Science'; log.push('Agri F3: topic "3.1" -> "3.1 Soil Science"') }
    }
  }
  // ── Biology, Form 2 ──
  const bio = data[BIO]?.['Form 2']?.rows
  if (bio) {
    for (const r of bio) {
      if (r.cells.TOPIC === '2.4') { r.cells.TOPIC = '2.4 Continuity of Life'; log.push('Bio F2: topic "2.4" -> "2.4 Continuity of Life"') }
      if (r.cells.TOPIC === '2.5 Coordination') { r.cells.TOPIC = '2.5 Coordination and Response'; log.push('Bio F2: "2.5 Coordination" -> "2.5 Coordination and Response"') }
    }
    const have = new Set(bio.map(compCode))
    for (const [after, rows] of Object.entries(BIO_F2_NEW)) {
      const idx = bio.findIndex((r) => compCode(r) === after)
      const fresh = rows.filter((r) => !have.has(compCode(r)))
      if (idx >= 0 && fresh.length) { bio.splice(idx + 1, 0, ...fresh); fresh.forEach((r) => log.push(`Bio F2: added ${compCode(r)}`)) }
    }
    const i263 = bio.findIndex((r) => compCode(r) === '2.6.3.1')
    const fresh = BIO_F2_ECOLOGY.filter((r) => !have.has(compCode(r)))
    if (i263 >= 0 && fresh.length) {
      // the 2.6 topic label moves to the first row of the topic
      bio[i263].cells.TOPIC = ''
      bio.splice(i263, 0, ...fresh)
      fresh.forEach((r) => log.push(`Bio F2: added ${compCode(r)}`))
    }
  }
}

let outputs = new Map()
for (const f of FILES) {
  const path = join(ROOT, f)
  const raw = readFileSync(path, 'utf8')
  const data = JSON.parse(raw)
  const log = []
  repair(data, log)
  const indent = /^\{\n\s+"/.test(raw) ? 2 : 0
  outputs.set(f, { log, json: JSON.stringify(data, null, indent) + (raw.endsWith('\n') ? '\n' : '') })
  console.log(`${f}: ${log.length} change(s)`)
  for (const l of log) console.log('  ' + l)
}
if (APPLY) {
  for (const [f, { json }] of outputs) writeFileSync(join(ROOT, f), json)
  console.log('written')
} else console.log('dry run — pass --apply to write')
