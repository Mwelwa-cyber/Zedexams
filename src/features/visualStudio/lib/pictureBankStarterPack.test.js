// Node test for the picture-bank starter pack data.
// Run: node src/utils/pictureBankStarterPack.test.js

import assert from 'node:assert'
import { STARTER_PACK, STARTER_SUBJECTS } from './pictureBankStarterPack.js'
import { cameFrom, detailsReady, findPictures, missingStarters, roughCost, startingDetails } from './pictureBankCore.js'

let passed = 0
function ok(name, cond) {
  assert.ok(cond, name)
  passed += 1
  console.log(`  ok  ${name}`)
}

console.log('pictureBankStarterPack')

{
  ok(`pack has a useful size (${STARTER_PACK.length} ≥ 35)`, STARTER_PACK.length >= 35)

  const names = new Set()
  const subjects = new Set(STARTER_SUBJECTS)
  const providers = new Set(['recraft', 'kie', 'openai'])
  for (const item of STARTER_PACK) {
    assert.ok(item.name && item.name.length <= 120, `bad name: ${item.name}`)
    const lower = item.name.toLowerCase()
    assert.ok(!names.has(lower), `duplicate name: ${item.name}`)
    names.add(lower)
    assert.ok(item.prompt && item.prompt.length >= 30, `prompt too thin: ${item.name}`)
    assert.ok(Array.isArray(item.keywords) && item.keywords.length >= 2,
      `needs ≥2 keywords: ${item.name}`)
    assert.ok(subjects.has(item.subject), `unknown subject ${item.subject}: ${item.name}`)
    assert.ok(providers.has(item.provider), `unknown provider ${item.provider}: ${item.name}`)
  }
  ok('every item has a unique name, rich prompt, keywords, valid subject + provider', true)

  ok('the asked-for example exists ("domestic animals" search will hit)',
    STARTER_PACK.some((i) => i.keywords.includes('domestic animals')))
  ok('science figures cover the real papers (ear, skin, seedling)',
    ['Human ear, labelled', 'Skin cross-section', 'Bean seedling stages']
      .every((n) => names.has(n.toLowerCase())))
}

{
  assert.equal(roughCost(40), 'about $1.60 to $2.40')
  const [one, two] = STARTER_PACK
  const left = missingStarters([{ nameLower: one.name.toLowerCase(), status: 'staged' }, { name: two.name, status: 'active' }])
  ok('a starter picture still waiting to be checked is not made (and paid for) twice', left.length === STARTER_PACK.length - 2)

  const cut = { name: 'Extracted image 1', keywords: [], subject: 'mathematics' }
  assert.deepEqual(startingDetails(cut), { name: '', keywords: '', subject: 'mathematics' })
  ok('a file name is not a name', !detailsReady(startingDetails(cut)))
  ok('a picture made with AI keeps its name and words', detailsReady(startingDetails({ ...cut, name: 'Ear', keywords: ['ear'] })))
  assert.equal(startingDetails({ ...cut, aiSuggestedName: 'Leaf', aiSuggestedKeywords: ['leaf', 'plant'] }).keywords, 'leaf, plant')
  assert.equal(cameFrom({ source: 'ai', sourceNote: 'AI-generated: a long prompt' }), 'Made with AI')

  const rows = [
    { name: 'Goat', status: 'active', subject: 'integrated_science', keywords: ['farm'] },
    { name: 'Cow', status: 'active', subject: '_generic', keywords: ['farm', 'milk'] },
    { name: 'Farm map', status: 'staged', subject: '_generic', keywords: ['farm'] },
  ]
  assert.deepEqual(findPictures(rows, { words: 'farm' }).map((p) => p.name), ['Cow', 'Goat'])
  assert.deepEqual(findPictures(rows, { words: 'milk farm' }).map((p) => p.name), ['Cow'])
  ok('a search needs every word and never shows a waiting picture', findPictures(rows, { subject: '_generic' }).length === 1)
}

console.log(`pictureBankStarterPack: ${passed} checks passed`)
