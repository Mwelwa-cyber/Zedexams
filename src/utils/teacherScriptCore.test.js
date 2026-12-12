/**
 * teacherScriptCore tests — every item gets words to say, oral items are
 * flagged and checklisted, and the Word document carries both parts.
 *
 * Run: node src/utils/teacherScriptCore.test.js
 */

import assert from 'node:assert/strict'
import { Packer } from 'docx'
import { unzipSync, strFromU8 } from 'fflate'
import { buildTeacherScript, offersTeacherScript, MAX_CHECKLIST_ITEMS } from './teacherScriptCore.js'
import { buildTeacherScriptDocument } from './teacherScriptDocx.js'

let passed = 0
async function test(name, fn) {
  try {
    await fn()
    passed += 1
  } catch (err) {
    console.error(`✗ ${name}\n  ${err.message}`)
    process.exitCode = 1
  }
}

const questions = [
  { text: 'Sound out the alphabet.', oral: true, marks: 2 },
  { text: 'Trace the lines.', marks: 3 },
  { text: '<p>Count from 1 to 50.</p>', oral: true, teacherScript: 'Point to each number and count with me.', marks: 2 },
]

await test('every item gets the words to say, in paper order', () => {
  const s = buildTeacherScript(questions)
  assert.deepEqual(s.items.map((i) => i.number), [1, 2, 3])
  assert.equal(s.items[0].say, 'Sound out the alphabet.')
  assert.equal(s.items[1].written, true)
})

await test("the teacher's own wording wins over the printed text", () => {
  assert.equal(buildTeacherScript(questions).items[2].say, 'Point to each number and count with me.')
})

await test('oral items are listed for the checklist', () => {
  const s = buildTeacherScript(questions)
  assert.deepEqual(s.oralItems.map((i) => i.number), [1, 3])
  assert.equal(s.checklistTruncated, false)
})

await test('a checklist never runs off the page', () => {
  const many = Array.from({ length: MAX_CHECKLIST_ITEMS + 3 }, (_, i) => ({ text: `Item ${i}`, oral: true }))
  const s = buildTeacherScript(many)
  assert.equal(s.checklistItems.length, MAX_CHECKLIST_ITEMS)
  assert.equal(s.checklistTruncated, true)
})

await test('the script is offered for early years, or any paper with an oral item', () => {
  assert.equal(offersTeacherScript({ questions: [{ text: 'x' }], earlyYears: true }), true)
  assert.equal(offersTeacherScript({ questions: [{ text: 'x', oral: true }] }), true)
  assert.equal(offersTeacherScript({ questions: [{ text: 'x' }] }), false)
})

await test('the Word document carries the script and the checklist', async () => {
  const doc = buildTeacherScriptDocument({ title: 'Reception Literacy', schoolName: 'Jemareen Academy', grade: 'ECE_R' }, questions)
  const xml = strFromU8(unzipSync(new Uint8Array(await Packer.toBuffer(doc)))['word/document.xml'])
  assert.ok(xml.includes("TEACHER'S SCRIPT") || xml.includes('TEACHER&apos;S SCRIPT'))
  assert.ok(xml.includes('Sound out the alphabet.'))
  assert.ok(xml.includes('WATCH AND TICK'))
  assert.ok(xml.includes('CLASS CHECKLIST'))
  assert.ok(xml.includes('>Q1<') && xml.includes('>Q3<'))
  assert.ok(!xml.includes('>Q2<'), 'a written item is not on the oral checklist')
})

console.log(`teacherScriptCore: ${passed} passed`)
