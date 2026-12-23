/**
 * An update writes only the fields it was given. Run: npm run test:patch-schema
 */
import assert from 'node:assert/strict'
import { quizUpdateSchema } from './quiz.js'
import { rosterEntryUpdateSchema } from './rosterEntry.js'
import { classRegisterUpdateSchema } from './classRegister.js'
import { classRecordUpdateSchema } from './classRecord.js'
import { visualAssetUpdateSchema } from './visualAsset.js'
import { diagramAssetUpdateSchema } from './diagramAsset.js'

const cases = [
  ['quiz', quizUpdateSchema, { isPublished: true }],
  ['roster entry', rosterEntryUpdateSchema, { needsReview: false }],
  ['class register', classRegisterUpdateSchema, { status: 'archived' }],
  ['class record', classRecordUpdateSchema, { title: 'Test 1' }],
  ['visual asset', visualAssetUpdateSchema, { reviewNotes: 'ok' }],
  ['diagram asset', diagramAssetUpdateSchema, { instruction: 'Label it' }],
]

for (const [name, schema, patch] of cases) {
  assert.deepEqual(schema.parse(patch), patch, `${name}: parse() added fields nobody asked to change`)
  assert.deepEqual(schema.safeParse(patch).data, patch, `${name}: safeParse() added fields nobody asked to change`)
  assert.deepEqual(schema.parse({ status: undefined, ...patch }).status, patch.status, `${name}: undefined is not a value`)
  assert.deepEqual(schema.parse({}), {}, `${name}: an empty patch must stay empty`)
}

// Still validates, coerces and passes unknown fields through.
assert.equal(rosterEntryUpdateSchema.safeParse({ order: -1 }).success, false)
assert.equal(rosterEntryUpdateSchema.parse({ status: 'inactive' }).status, 'withdrawn')
assert.deepEqual(quizUpdateSchema.parse({ reviewCount: 2 }), { reviewCount: 2 })

console.log(`patch schemas: ${cases.length} update schemas write only what they are given`)
