/**
 * Static roster of ZedExams AI agents.
 *
 * The single source of truth for the /admin/agents UI. The server
 * side lives in functions/agents/ and names an agent by the agentId field on
 * its agentJobs documents.
 *
 * Adding an agent? Update ORG.md and companyOrg.js too. See
 * docs/AGENTS.md.
 */

export const DEPARTMENTS = {
  content: { id: 'content',  label: 'Content',         emoji: 'AC' },
  qaEng:   { id: 'qaEng',    label: 'QA / Engineering', emoji: 'QE' },
  revenue: { id: 'revenue',  label: 'Revenue',          emoji: 'RV' },
  support: { id: 'support',  label: 'Support',          emoji: 'SU' },
  growth:  { id: 'growth',   label: 'Growth',           emoji: 'GR' },
}

export const AGENTS = [
  {
    id: 'qix',
    name: 'Qix',
    role: 'Question Bank Reviewer',
    department: 'content',
    mission: 'Reviews every captured question for the Central Question Bank — dedup, answer/curriculum/grade/quality checks — and gates it into the Master Bank.',
    inputs: 'A questionBank/{id} doc (status pending_review)',
    outputs: '{ reviewStatus, masterEligible, duplicateOf, aiReview }',
    wraps: 'functions/agents/questionReview.js + questionDedupCore.js + questionSweep.js (Haiku)',
    runtime: ['cloud-function'],
    invocation: 'Auto-runs in the background whenever a teacher creates/imports a question, and every 30 minutes on the waiting list while Auto-approve is on. Verdicts surface in /admin/question-review.',
  },
  {
    id: 'ledger',
    name: 'Ledger',
    role: 'Release Notes',
    department: 'qaEng',
    mission: 'Once a day, assembles a CHANGELOG PR from the PRs that landed on main. Deterministic — no model call.',
    inputs: 'git log --first-parent since the changelog was last written',
    outputs: 'Draft CHANGELOG PR',
    wraps: '@octokit/rest + scripts/agents/releaseNotesCore.mjs',
    runtime: ['subagent', 'github-action'],
    invocation: 'Cron: daily 22:00 Africa/Lusaka (agent-release-notes.yml), plus workflow_dispatch. Manually: invoke the release-notes subagent.',
  },
  {
    id: 'vigil',
    name: 'Vigil',
    role: 'Site Monitor',
    department: 'qaEng',
    mission: 'Every hour checks pages, Firebase, images, and quizzes; reports failures, suggests fixes, and escalates via email + a GitHub bug issue.',
    inputs: 'cron schedule (hourly)',
    outputs: 'agentJobs rollup (output.vigil) + alert email + bug issues',
    wraps: 'functions/agents/runners/monitor.js; Anthropic Haiku for fix suggestions',
    runtime: ['cloud-function'],
    invocation: 'Cron: every hour. Reports to /admin/agents; alerts OPS_ALERT_EMAILS and files bug issues on failure.',
  },
  {
    id: 'marshal',
    name: 'Marshal',
    role: 'Operations Supervisor',
    department: 'qaEng',
    mission: 'The watchdog-of-watchdogs. Every hour confirms each scheduled agent that writes a predictable rollup actually ran in its window, and surfaces stuck jobs, tripped breakers, and recent failures into a single company-health verdict.',
    inputs: 'cron (hourly) + agentJobs rollups, agentControl breakers, stuck jobs',
    outputs: 'company-health verdict for /admin/company + agentJobs rollup (output.marshal), filed as awaiting_approval when something is wrong',
    wraps: 'functions/agents/runners/marshal.js (deterministic, no LLM)',
    runtime: ['cloud-function'],
    invocation: 'Cron: every hour (hourlyAgentSupervisor). Surfaces to the /admin/company HQ and /admin/agents.',
  },
  {
    id: 'vex',
    name: 'Vex',
    role: 'Quiz Verifier',
    department: 'qaEng',
    mission: 'Synchronous pre-publish quality check on quizzes — answer accuracy, grade fit, clarity, grammar, options, and CBC alignment. Blocks publishing on critical errors, warns on minor issues.',
    inputs: 'quizId, questions[], meta { grade, subject, topic, subtopic, difficulty }',
    outputs: '{ verdict, overallScore, scores, summary, blockers[], warnings[] }',
    wraps: 'functions/agents/runners/vex.js (Anthropic Haiku, synchronous callable)',
    runtime: ['subagent', 'cloud-function'],
    invocation: 'Auto when an admin clicks Verify & publish in the quiz editor. Not queued — direct callable, no agentJobs writes.',
  },
  {
    id: 'till',
    name: 'Till',
    role: 'Revenue Reconciler',
    department: 'revenue',
    mission: 'Hourly: re-queries Lenco for stale pending payments and activates paid-but-stuck buyers a dropped webhook left behind. Idempotent — never double-grants.',
    inputs: 'cron (hourly) + payments stuck at status "pending"',
    outputs: 'agentJobs rollup (output.till) + activated subscriptions',
    wraps: 'functions/agents/runners/till.js; subscriptionActivation.js',
    runtime: ['cloud-function'],
    invocation: 'Cron: every hour (hourlyRevenueReconcile). Reports to /admin/agents.',
  },
  {
    id: 'echo',
    name: 'Echo',
    role: 'Support Triage',
    department: 'support',
    mission: 'Every 2h: sweeps new feedback + the public contact form, classifies and prioritises each, and drafts a reply. Drafts only — never sends.',
    inputs: 'cron (every 2h) + feedback/ and contactMessages/',
    outputs: 'echo* fields on each doc + agentJobs rollup (output.echo)',
    wraps: 'functions/agents/runners/echo.js; Anthropic Haiku for reply drafts',
    runtime: ['cloud-function'],
    invocation: 'Cron: every 2 hours (supportTriage). Reports to /admin/agents.',
  },
  {
    id: 'bonga',
    name: 'Bonga',
    role: 'WhatsApp Reply Agent',
    department: 'support',
    // Off until an admin turns it on (agentControl/bonga.enabled).
    startsOff: true,
    beforeTurningOn: 'Before you turn it on: the Privacy, Child Safety and learner Help pages must say that ready-written answers are sent on WhatsApp and a person answers the rest. Then connect the WhatsApp number to the site and turn this on together: while the number is connected and this is off, ordinary messages reach nobody.',
    mission: 'Off until you turn it on. Answers parents and teachers who write to the ZedExams WhatsApp number. It asks who is writing first, sends ready answers on joining, prices, paying, past papers and signing in without using AI, and passes a message to a person when they ask. Learners are sent to the notes and quizzes.',
    inputs: 'inbound WhatsApp messages (Meta webhook)',
    outputs: 'auto-sent WhatsApp reply + whatsappConversations/{phone} log + a row in Reports when somebody asks for a person + whatsappChats (read on /admin/whatsapp-chats, deleted after 30 days)',
    wraps: 'functions/index.js apiWhatsAppWebhook + functions/agents/runners/bongaAnswers.js (no AI) + functions/agents/runners/bonga.js (Anthropic Haiku, only when agentControl/bonga.aiReplies is true)',
    runtime: ['cloud-function'],
    invocation: 'When agentControl/bonga.enabled is true: on every inbound WhatsApp message, auto-sends within the 24h window. Off by default.',
  },
  {
    id: 'posta',
    name: 'Posta',
    role: 'Email Writer',
    department: 'growth',
    mission: 'Daily: drafts welcome emails for new learners and teachers, come-back reminders for quiet ones, and two teacher-only emails (a "how is it going?" feedback email a week after sign-up, and "we miss you" when a teacher has not used the app for 14+ days, at most once every 60 days). Three days before each Zambian public holiday it drafts one greeting for all teachers and one for all learners, which Auto never sends. Each draft waits in /admin/email-drafts for an admin to approve, edit or reject, unless an admin has switched Auto on. Learners under 18 are never emailed themselves: their emails go to the parent\'s email (from the consent request or a linked parent account), worded for a parent. Honours every opt-out, and every email carries an unsubscribe link.',
    inputs: 'cron (daily) + users/ + parentLinks/ + learners who went quiet (learnerStats/)',
    outputs: 'emailDrafts/ queue; sends through the site SMTP sender only once approved',
    wraps: 'functions/emailAgent/ (deterministic templates, no LLM)',
    runtime: ['cloud-function'],
    invocation: 'Cron: daily 08:00 (emailAgentDailyDraft) + "Draft new emails now" in /admin/email-drafts. Manual by default; Auto only when agentControl/emailAgent.autoSend is true.',
  },
]

// Agents nothing on the server can pause: they run on GitHub or only
// when a person presses a button. Every other agent checks
// agentControl/{id}.paused before it works, so only those get a Pause button.
const NOT_PAUSABLE = new Set(['ledger', 'vex'])

/** An agent that waits to be turned on, and has not been. */
export function isAgentOff(agent, control) {
  return Boolean(agent?.startsOff) && control?.enabled !== true
}

export function isAgentPausable(agentId) {
  return !NOT_PAUSABLE.has(agentId)
}

export const AGENTS_BY_ID = Object.fromEntries(AGENTS.map(a => [a.id, a]))

export const JOB_STATUSES = [
  'queued',
  'running',
  'awaiting_approval',
  'approved',
  'rejected',
  'done',
  'failed',
]

export function agentsForDepartment(deptId) {
  return AGENTS.filter(a => a.department === deptId)
}
