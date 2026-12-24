import { paperGradeLabel, subjectLabel } from './paperTaxonomy.js'
import { toolLabel } from './dashboardV2Data.js'

// Plain words for an `agentJobs` document: what it is, what came out of it and
// what went wrong. Used by the AI agents pages and by AI Company. Pure.

const REPORT_NAMES = {
  'nightly-smoke': 'Nightly check',
  'weekly-cbc-audit': 'Weekly syllabus check',
  'hourly-monitor': 'Site check',
  'hourly-reconcile': 'Payment check',
  'support-triage': 'Messages sorted',
  'content-auto-publish': 'Automatic publishing',
  'weekly-product-signal': 'What to build next',
  'weekly-retention-scan': 'Quiet learners',
  'hourly-supervisor': 'Check of the agents',
  'ai-cost-daily-summary': 'Daily AI cost',
  'daily-streak-reminder': 'Learner reminders',
}

const NOT_ROSTER = { 'ai-cost-daily-summary': 'Cost summary', 'daily-reminder': 'Reminders' }

/** The name to print for a job whose agent is not in the agents list. */
export const extraAgentName = (agentId) => NOT_ROSTER[agentId] || 'Automatic job'

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`
const len = (v) => (Array.isArray(v) ? v.length : Number(v) || 0)

/** A scheduled report, not something that can be published. */
export const isReportJob = (job) => Boolean(job?.input?.runType) || job?.department !== 'content'

function briefOf(job) {
  const input = job?.input || {}
  const nested = input.brief && typeof input.brief === 'object' ? input.brief : {}
  const own = Object.entries(input).filter(([, v]) => v !== '' && v != null)
  return { ...nested, ...Object.fromEntries(own) }
}

/** "Lesson Plan: Types of Soil", or the report's name. Never an id or a code. */
export function jobTitle(job) {
  const b = briefOf(job)
  if (b.runType) return REPORT_NAMES[b.runType] || 'Report'
  const words = typeof b.brief === 'string' ? b.brief.trim() : ''
  const what = b.topic || words || (b.subject ? subjectLabel(b.subject, b.grade) : '')
  if (b.tool) return what ? `${toolLabel(b.tool)}: ${what}` : toolLabel(b.tool)
  return what || 'Job'
}

/** "Grade 6 · Integrated Science", '' for a report. */
export function jobClass(job) {
  const b = briefOf(job)
  if (b.runType) return ''
  return [b.grade && paperGradeLabel(b.grade), b.subject && subjectLabel(b.subject, b.grade)]
    .filter(Boolean).join(' · ')
}

/** One line saying what came out, '' when there is nothing to say. */
export function jobResult(job) {
  const o = job?.output || {}
  if (job?.status === 'failed') return failureWords(job.error).short
  if (o.vigil) {
    if (o.vigil.ok) return 'Everything is working'
    return plural(o.vigil.counts?.total ?? len(o.vigil.failures), 'problem')
  }
  if (o.till) {
    const parts = []
    if (len(o.till.recovered)) parts.push(`${plural(len(o.till.recovered), 'payment')} recovered`)
    if (len(o.till.amountMismatches)) parts.push(`${len(o.till.amountMismatches)} paid the wrong amount`)
    if (len(o.till.errors)) parts.push(`${plural(len(o.till.errors), 'payment')} could not be checked`)
    return parts.join(', ') || 'No payment was stuck'
  }
  if (o.echo) {
    const high = o.echo.byPriority?.high || 0
    if (!o.echo.processed) return 'No new messages'
    return `${plural(o.echo.processed, 'message')}${high ? `, ${high} urgent` : ''}`
  }
  if (o.compass) return plural(len(o.compass.backlog), 'idea')
  if (o.anchor) return o.anchor.atRisk ? `${plural(o.anchor.atRisk, 'learner')} went quiet` : 'Nobody new went quiet'
  if (o.quill) return o.quill.ok ? 'Everything is working' : plural(len(o.quill.regressions), 'problem')
  if (o.gate) return `${len(o.gate.autoApproved)} published, ${len(o.gate.held)} held back`
  if (o.marshal) return o.marshal.healthy ? 'Every agent ran on time' : 'Something needs a look'
  if (o.cala && typeof o.cala.sampleSize === 'number') {
    return o.cala.drifted ? `${plural(o.cala.drifted, 'document')} to check` : 'No problems found'
  }
  if (Number.isFinite(o.summary?.totalCostUsd)) return `$${o.summary.totalCostUsd.toFixed(2)} spent`
  return ''
}

const STATUS_WORDS = {
  queued: 'Waiting to start',
  running: 'Working',
  awaiting_approval: 'Needs you',
  approved: 'Approved',
  rejected: 'Rejected',
  done: 'Done',
  failed: 'Failed',
}

export function jobStatusWords(job) {
  if (isStuck(job)) return 'Stuck'
  if (isReportJob(job)) {
    if (job?.status === 'awaiting_approval') return 'To read'
    if (job?.status === 'approved') return 'Read'
  }
  return STATUS_WORDS[job?.status] || 'Unknown'
}

export function tsMs(ts) {
  if (!ts) return 0
  const t = ts.toDate ? ts.toDate().getTime() : new Date(ts).getTime()
  return Number.isFinite(t) ? t : 0
}

const WORKING_MS = 30 * 60 * 1000
const isOpen = (job) => job?.status === 'queued' || job?.status === 'running'

/** Started or moved in the last half hour. Anything older has stopped. */
export function isWorking(job, now = Date.now()) {
  return isOpen(job) && now - Math.max(tsMs(job.updatedAt), tsMs(job.createdAt)) < WORKING_MS
}

export function isStuck(job, now = Date.now()) {
  return isOpen(job) && !isWorking(job, now)
}

/** Why a job failed: `short` for a list, `text` for its own page. */
export function failureWords(error) {
  const s = String(error || '')
  const paused = s.match(/\b(Aria|Cala|Reva|Pubo) is paused/)
  if (paused) {
    return { short: `${paused[1]} is paused`, text: `${paused[1]} was paused, so this job stopped. Press Resume on ${paused[1]}’s page first.` }
  }
  if (/quota|daily|limit reached|resource.exhausted/i.test(s)) {
    return { short: 'Daily AI limit reached', text: 'The daily AI limit was reached. It starts again tomorrow.' }
  }
  if (/not found in|syllabus|\bKB\b/i.test(s)) {
    return { short: 'Topic not in the syllabus list', text: 'The topic was not found in the checked syllabus list. Check how the topic is written.' }
  }
  if (/took too long|time.?out|timed out|overloaded|\b429\b|\b5\d\d\b|network|ECONN/i.test(s)) {
    return { short: 'The AI was too slow', text: 'The AI was busy or took too long.' }
  }
  if (/api.?key|authentication|\b401\b/i.test(s)) {
    return { short: 'The AI could not be reached', text: 'ZedExams could not sign in to the AI. This needs a technical fix.' }
  }
  if (/could not be read|empty|no draft|JSON/i.test(s)) {
    return { short: 'The answer could not be used', text: 'The AI answered, but the answer could not be used.' }
  }
  return { short: 'It stopped with an error', text: 'The job stopped with an error.' }
}

const CHECK_NOTES = {
  'Topic not found in verified CBC KB.': 'The topic is not in the checked syllabus list.',
  'KB entry has no outcomes defined.': 'The syllabus list has no outcomes for this topic yet.',
  'Outcome not covered in draft.': 'The draft does not cover this outcome.',
  'Code not present in KB entry.': 'This outcome is not in the syllabus for this topic.',
}
/** The syllabus check's own notes, in plain words. */
export const checkNote = (note) => CHECK_NOTES[note] || note || ''
