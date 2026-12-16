// node src/utils/csvCell.test.js
import assert from 'node:assert/strict'
import { csvCell, neutraliseFormula } from './csvCell.js'

let passed = 0
const t = (name, fn) => { fn(); passed++; console.log('ok -', name) }

t('plain text is unchanged', () => {
  assert.equal(csvCell('Mahenga Mwelwa'), 'Mahenga Mwelwa')
})
t('empty and missing values become empty cells', () => {
  assert.equal(csvCell(''), '')
  assert.equal(csvCell(null), '')
  assert.equal(csvCell(undefined), '')
})
t('commas, quotes and line breaks are quoted', () => {
  assert.equal(csvCell('Banda, J'), '"Banda, J"')
  assert.equal(csvCell('say "hi"'), '"say ""hi"""')
  assert.equal(csvCell('a\nb'), '"a\nb"')
  assert.equal(csvCell('a\rb'), '"a\rb"')
})
t('a name that starts like a formula is written as text', () => {
  assert.equal(csvCell('=1+1'), "'=1+1")
  assert.equal(csvCell('+260971234567'), "'+260971234567")
  assert.equal(csvCell('-2+3'), "'-2+3")
  assert.equal(csvCell('@SUM(A1)'), "'@SUM(A1)")
  assert.equal(csvCell('\t=1'), "'\t=1")
})
t('a formula with a comma is guarded and quoted', () => {
  assert.equal(
    csvCell('=HYPERLINK("http://x","Click")'),
    `"'=HYPERLINK(""http://x"",""Click"")"`,
  )
})
t('real numbers are left as numbers', () => {
  assert.equal(csvCell(-5), '-5')
  assert.equal(csvCell(0), '0')
  assert.equal(neutraliseFormula(-12.5), -12.5)
})
t('a sign later in the text is fine', () => {
  assert.equal(csvCell('Grade 7 = top'), 'Grade 7 = top')
  assert.equal(csvCell('a@b.com'), 'a@b.com')
})

console.log(`\n${passed} passed`)
