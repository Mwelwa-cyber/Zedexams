import assert from 'node:assert/strict'
import {
  checkNote, extraAgentName, failureWords, isReportJob, isStuck, isWorking, jobClass, jobResult, jobStatusWords, jobTitle,
} from './agentJobWords.js'

// A brief that is a group of fields never prints as "[object Object]".
const lesson = { department: 'content', input: { brief: { tool: 'lesson_plan', grade: 'G6', subject: 'integrated_science', topic: 'Types of Soil' } } }
assert.equal(jobTitle(lesson), 'Lesson Plan: Types of Soil')
assert.equal(jobClass(lesson), 'Grade 6 · Integrated Science')
assert.equal(jobTitle({ input: { brief: {}, tool: 'worksheet', topic: 'Fractions', subtopic: '' } }), 'Worksheet: Fractions')
assert.equal(jobTitle({ input: { brief: 'A test on maps' } }), 'A test on maps')
assert.equal(jobTitle({}), 'Job')

// A report says what it found instead of a job code.
const site = { department: 'qaEng', status: 'awaiting_approval', input: { runType: 'hourly-monitor' }, output: { vigil: { ok: false, counts: { total: 1 } } } }
assert.equal(jobTitle(site), 'Site check')
assert.equal(jobResult(site), '1 problem')
assert.equal(jobStatusWords(site), 'To read')
assert.equal(jobStatusWords({ ...lesson, status: 'awaiting_approval' }), 'Needs you')
assert.equal(jobResult({ output: { till: { recovered: [], errors: [1, 2] } } }), '2 payments could not be checked')
assert.equal(jobResult({ output: { till: { checked: 4 } } }), 'No payment was stuck')
assert.equal(isReportJob(site), true)
assert.equal(isReportJob(lesson), false)
assert.equal(isReportJob({ department: 'content', input: { runType: 'weekly-product-signal' } }), true)
assert.equal(extraAgentName('ai-cost-daily-summary'), 'Cost summary')

// Only a job that moved in the last half hour is "working".
const now = Date.parse('2026-12-24T10:00:00Z')
const at = (min) => new Date(now - min * 60_000)
assert.equal(isWorking({ status: 'running', createdAt: at(90), updatedAt: at(5) }, now), true)
assert.equal(isStuck({ status: 'queued', createdAt: at(31) }, now), true)
assert.equal(isStuck({ status: 'queued', createdAt: at(29) }, now), false)
assert.equal(isStuck({ status: 'done', createdAt: at(3000) }, now), false)

for (const [error, short] of [
  ['Aria is paused (agentControl/aria.paused = true).', 'Aria is paused'],
  ['Aria: Daily AI limit reached.', 'Daily AI limit reached'],
  ['Cala: Topic not found in verified CBC KB.', 'Topic not in the syllabus list'],
  ['Aria could not write this worksheet. The AI took too long.', 'The AI was too slow'],
  ['Reva: the review could not be read.', 'The answer could not be used'],
  ['TypeError: x is undefined', 'It stopped with an error'],
]) {
  const w = failureWords(error)
  assert.equal(w.short, short, error)
  assert.doesNotMatch(w.text, /agentControl|KB|TypeError|ANTHROPIC/)
}
assert.equal(checkNote('Topic not found in verified CBC KB.'), 'The topic is not in the checked syllabus list.')
assert.equal(checkNote('Something new'), 'Something new')
console.log('agentJobWords: ok')
