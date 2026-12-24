// What scripts/cleanup-shared-plans.mjs decides. Run: npm run test:cleanup-shared-plans
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { planSharedPlan } from './cleanup-shared-plans.mjs'

const require = createRequire(import.meta.url)
const { buildSharedCopy, buildTemplateRecord } = require('../functions/teacherTools/lessonPlanTemplateBank.js')
const { contributorKey } = require('../functions/teacherTools/templateSharing.js')

const ann = { teacherNames: ['Ann Phiri'], schoolNames: ['Mchini Combined School'] }
const ben = { teacherNames: ['Ben Zulu'], schoolNames: [] }
const sources = new Map([
  ['a1', { uid: 'ann', identity: ann }],
  ['b1', { uid: 'ben', identity: ben }],
])
const plan = {
  header: { subject: 'Mathematics', topic: 'Fractions', grade: 'Grade 5' },
  lessonGoal: 'Learners name equal fractions. Ask Ann Phiri for the chart.',
  stages: [{ name: 'INTRODUCTION', teacher: 'Fold a strip.\nCall 0977110375.', pupils: 'Copy it.' }],
  remedialWork: 'Chanda stays behind.', evaluation: 'Half failed.',
}
// As the bank stored it before: only the header cleaned.
const old = {
  topic: 'Fractions', subtopic: '', subject: 'Mathematics', subjectKey: 'Mathematics', grade: 'Grade 5',
  curriculum: 'CBC', term: '', competency: '', specificOutcome: 'Set by Ben Zulu',
  dedupeKey: 'grade 5|mathematics|fractions|', title: 'Fractions', keywords: ['phiri'],
  preview: 'Learners name equal fractions. Ask Ann Phiri for the chart.', content: plan,
  aiRecommendations: ['Add homework', 'Remove the name Ann Phiri'],
  usageCount: 9, version: 2, sourceGenerationIds: ['a1', 'b1'],
  revisionHistory: [{ version: 1, sourceGenerationId: 'b1' }, { version: 2, sourceGenerationId: 'a1' }],
}

// Cleaned for every teacher whose plan went into it, and nothing else touched.
const { action, patch, unchecked } = planSharedPlan(old, sources)
assert.equal(action, 'clean')
assert.equal(unchecked, false)
assert.equal(patch.content.lessonGoal, 'Learners name equal fractions.')
assert.equal(patch.preview, 'Learners name equal fractions.')
assert.equal(patch.specificOutcome, '')
assert.deepEqual(patch.aiRecommendations, ['Add homework'])
assert.equal(patch.content.stages[0].teacher, 'Fold a strip.')
assert.doesNotMatch(JSON.stringify(patch), /phiri|zulu|chanda|failed|0977/i)
for (const key of ['usageCount', 'topic', 'title', 'dedupeKey', 'sourceGenerationIds']) assert.ok(!(key in patch), key)
assert.deepEqual(patch.contributorKeys, [contributorKey('ann'), contributorKey('ben')])
assert.deepEqual(patch.revisionHistory.map((e) => e.contributorKey), [contributorKey('ben'), contributorKey('ann')])

// A second run has nothing left to do.
const after = { ...old, ...patch }
assert.deepEqual(planSharedPlan(after, sources), { action: 'keep', patch: {}, unchecked: false })

// A copy made by today's code is already clean: same cleaning function.
const parts = { plan, inputs: {}, meta: {}, library: { syllabus: 'CBC' }, identity: ann }
const fresh = { ...buildTemplateRecord(parts), version: 1, sourceGenerationIds: ['a1'],
  revisionHistory: [{ version: 1, sourceGenerationId: 'a1' }] }
assert.equal(planSharedPlan(fresh, sources).action, 'link')
assert.deepEqual(fresh.content, buildSharedCopy(parts).content)

// The plan or account is gone: still cleaned, and counted; deleted only if asked.
const orphan = planSharedPlan(old, new Map([['b1', sources.get('b1')]]))
assert.equal(orphan.action, 'clean')
assert.equal(orphan.unchecked, true)
assert.ok(!('remedialWork' in orphan.patch.content))
assert.equal(planSharedPlan(old, new Map(), { removeUnchecked: true }).action, 'delete')
// Somebody only counted, not written in: their missing plan does not matter.
const counted = { ...old, revisionHistory: [{ version: 1, sourceGenerationId: 'a1' }] }
assert.equal(planSharedPlan(counted, new Map([['a1', sources.get('a1')]])).unchecked, false)

// A topic that names the school cannot be filed.
assert.equal(planSharedPlan({ ...old, topic: 'Life at Mchini Combined' }, sources).action, 'delete')

// It writes the bank and the backup, never a teacher's plan or account.
const text = readFileSync(new URL('./cleanup-shared-plans.mjs', import.meta.url), 'utf8')
const writes = text.match(/\b(?:tx|batch|ref|db)\.(?:set|update|delete|recursiveDelete)\([^\n]*/g)
assert.deepEqual(writes.map((w) => w.split(/[,{]/)[0].trim()), [
  "tx.set(db.collection('backups').doc('shared_plans').collection('docs').doc(`$",
  'tx.delete(ref)', 'tx.update(ref', 'db.recursiveDelete(ref)',
])

console.log('cleanup shared plans: all passed')
