/**
 * Static roster of ZedExams AI agents.
 *
 * The single source of truth for the /admin/agents UI. Server-side
 * dispatcher logic lives in functions/agents/ and reads this same shape
 * indirectly via the agentId field on agentJobs documents.
 *
 * Adding an agent? Update ORG.md too, then drop a .claude/agents/<id>.md
 * definition. See docs/AGENTS.md.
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
    id: 'aria',
    name: 'Aria',
    role: 'Content Author',
    department: 'content',
    mission: 'Drafts CBC-aligned lesson plans, worksheets, schemes, rubrics, flashcards, and notes from a brief.',
    inputs: 'tool, grade, subject, topic, term, brief',
    outputs: 'agentJobs.output.draft (matches teacherTools schema)',
    wraps: 'functions/teacherTools/generate*.js runners',
    runtime: ['subagent', 'cloud-function'],
    invocation: 'Use the content-author subagent in Claude Code, or POST to agentJobs from a teacher brief form.',
  },
  {
    id: 'cala',
    name: 'Cala',
    role: 'CBC Alignment Officer',
    department: 'content',
    mission: 'Verifies a draft against the verified Zambian CBC knowledge base; flags drift, attaches citations.',
    inputs: 'Aria draft + grade, topic',
    outputs: '{ aligned, citations, gaps, drift }',
    wraps: 'functions/teacherTools/cbcKnowledge.js (resolveCbcContext)',
    runtime: ['subagent', 'cloud-function', 'github-action'],
    invocation: 'Use the cbc-alignment subagent after Aria produces a draft.',
  },
  {
    id: 'reva',
    name: 'Reva',
    role: 'Content Reviewer',
    department: 'content',
    mission: 'Pedagogy + tone + age-appropriateness review. Suggests edits, never auto-applies.',
    inputs: 'Aligned draft from Cala',
    outputs: '{ verdict, severity, edits, summary }',
    wraps: 'functions/aiService.js (callAnthropic)',
    runtime: ['subagent', 'cloud-function'],
    invocation: 'Use the content-reviewer subagent after Cala passes a draft.',
  },
  {
    id: 'qix',
    name: 'Qix',
    role: 'Question Bank Reviewer',
    department: 'content',
    mission: 'Reviews every captured question for the Central Question Bank — dedup, answer/curriculum/grade/quality checks — and gates it into the Master Bank.',
    inputs: 'A questionBank/{id} doc (status pending_review)',
    outputs: '{ reviewStatus, masterEligible, duplicateOf, aiReview }',
    wraps: 'functions/agents/questionReview.js + questionDedupCore.js (Haiku)',
    runtime: ['cloud-function'],
    invocation: 'Auto-runs in the background whenever a teacher creates/imports a question. Verdicts surface in /admin/question-review.',
  },
  {
    id: 'pubo',
    name: 'Pubo',
    role: 'Publisher',
    department: 'content',
    mission: 'Only agent allowed to publish. On admin approval, writes the final artifact to aiGenerations.',
    inputs: 'Approved agentJobs doc',
    outputs: 'New aiGenerations doc + publishedRefs',
    wraps: 'aiGenerations admin-SDK write path',
    runtime: ['subagent', 'cloud-function'],
    invocation: 'Auto-runs when an admin clicks Approve in /admin/agents.',
  },
  {
    id: 'gate',
    name: 'Gate',
    role: 'Content Auto-Publish Gate',
    department: 'content',
    mission: 'Auto-approves content jobs parked at awaiting_approval that clear a strict bar (Cala aligned + no gaps, Reva verdict approve), flipping them to approved so the existing dispatcher fires Pubo. OFF by default.',
    inputs: 'cron (every 30m) + content agentJobs at status awaiting_approval',
    outputs: 'status → approved on clean jobs (fires Pubo) + agentJobs rollup (output.gate)',
    wraps: 'functions/agents/runners/gate.js (deterministic, no LLM)',
    runtime: ['cloud-function'],
    invocation: 'Cron: every 30 minutes (contentAutoPublish). Only acts when agentControl/content.autoPublish === true. Reports to /admin/agents.',
  },
  {
    id: 'quill',
    name: 'Quill',
    role: 'QA Smoke Runner',
    department: 'qaEng',
    mission: 'Refreshes auth + authoring QA reports nightly; surfaces regressions as queued jobs.',
    inputs: 'cron schedule',
    outputs: '.auth-qa-report.json, .authoring-qa-report.json (local run outputs, gitignored since Phase 6) + summary job',
    wraps: 'scripts/check-file-integrity.mjs, scripts/test-question-schema.mjs, npm run smoke',
    runtime: ['subagent', 'cloud-function'],
    invocation: 'Cron: nightly 02:00 Africa/Lusaka. Manually: invoke the qa-smoke subagent.',
  },
  {
    id: 'rex',
    name: 'Rex',
    role: 'Code Reviewer',
    department: 'qaEng',
    mission: 'Reviews PR diffs for repo conventions, schema/rule changes, secrets, and Anthropic cost regressions.',
    inputs: 'PR diff (from gh pr diff)',
    outputs: 'Review notes back to the caller',
    wraps: '.claude/agents/code-reviewer.md',
    runtime: ['subagent'],
    invocation: 'On demand: invoke the code-reviewer subagent with a diff. The per-PR GitHub Action was removed — it billed the API on every push while duplicating checks that required CI already enforces deterministically.',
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
    id: 'mendi',
    name: 'Mendi',
    role: 'Bug Fixer',
    department: 'qaEng',
    mission: 'Reproduces a reported bug, fixes the root cause, adds a regression test, verifies lint/build/tests, and opens a draft PR. Never pushes to main.',
    inputs: 'A bug-labelled issue (or /mendi comment)',
    outputs: 'Draft PR with the fix + regression test',
    wraps: 'anthropics/claude-code-action via GitHub Action; .claude/agents/bug-fixer.md',
    runtime: ['subagent', 'github-action'],
    invocation: 'Auto when an issue gets the `bug` label, or a maintainer comments /mendi. Manually: invoke the bug-fixer subagent in Claude Code.',
  },
  {
    id: 'vigil',
    name: 'Vigil',
    role: 'Site Monitor',
    department: 'qaEng',
    mission: 'Every hour checks pages, Firebase, images, and quizzes; reports failures, suggests fixes, and escalates via email + a GitHub bug issue (which Mendi can pick up).',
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
    id: 'dawn',
    name: 'Dawn',
    role: 'Morning Briefing',
    department: 'qaEng',
    mission: 'On demand: reads the repo and researches the market, then writes a morning briefing — likely bugs to fix, polish to ship, competitive findings, and a ranked "Top 3 to do today" — and emails it.',
    inputs: 'admin "Run Dawn now" button (runDawnBriefing callable)',
    outputs: 'briefing email + agentJobs rollup (output.dawn)',
    wraps: 'functions/agents/runners/dawn.js (Claude Managed Agent via the Anthropic API)',
    runtime: ['cloud-function'],
    invocation: 'On-demand: "Run Dawn now" in /admin/agents (runDawnBriefing); a poller (deliverDawnBriefings, every 5m) delivers the finished briefing.',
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
    id: 'compass',
    name: 'Compass',
    role: 'Product Signal',
    department: 'content',
    mission: 'Weekly: aggregates recent quiz and exam attempts into a ranked "what to build next" backlog — grade/subject areas with demand but weak mastery.',
    inputs: 'cron (Mondays) + results/ and exam_attempts/',
    outputs: 'agentJobs rollup (output.compass) — ranked build backlog',
    wraps: 'functions/agents/runners/compass.js (deterministic, no LLM)',
    runtime: ['cloud-function'],
    invocation: 'Cron: Mondays 06:00 (weeklyProductSignal). Reports to /admin/agents.',
  },
  {
    id: 'anchor',
    name: 'Anchor',
    role: 'Retention Scout',
    department: 'growth',
    mission: 'Weekly: surfaces learners who were engaged then went quiet 14–45 days ago, ranked by win-back value, with a drafted nudge. Read-only — never messages learners.',
    inputs: 'cron (Mondays) + learnerStats/',
    outputs: 'agentJobs rollup (output.anchor) — at-risk cohort + draft nudges',
    wraps: 'functions/agents/runners/anchor.js (deterministic, no LLM)',
    runtime: ['cloud-function'],
    invocation: 'Cron: Mondays 07:00 (weeklyRetentionScan). Reports to /admin/agents.',
  },
  {
    id: 'posta',
    name: 'Posta',
    role: 'Email Writer',
    department: 'growth',
    mission: 'Daily: drafts welcome emails for new learners and teachers, come-back reminders for quiet ones, and two teacher-only emails (a "how is it going?" feedback email a week after sign-up, and "we miss you" when a teacher has not used the app for 14+ days, at most once every 60 days). Each draft waits in /admin/email-drafts for an admin to approve, edit or reject, unless an admin has switched Auto on. Learners under 18 are never emailed themselves: their emails go to the parent\'s email (from the consent request or a linked parent account), worded for a parent. Honours every opt-out, and every email carries an unsubscribe link.',
    inputs: 'cron (daily) + users/ + parentLinks/ + Anchor\'s at-risk cohort (learnerStats/)',
    outputs: 'emailDrafts/ queue; sends through the site SMTP sender only once approved',
    wraps: 'functions/emailAgent/ (deterministic templates, no LLM)',
    runtime: ['cloud-function'],
    invocation: 'Cron: daily 08:00 (emailAgentDailyDraft) + "Draft new emails now" in /admin/email-drafts. Manual by default; Auto only when agentControl/emailAgent.autoSend is true.',
  },
]

// Agents nothing on the server can pause: they run on GitHub, in a Claude Code
// session, or only when a person presses a button. Every other agent checks
// agentControl/{id}.paused before it works, so only those get a Pause button.
const NOT_PAUSABLE = new Set(['rex', 'ledger', 'mendi', 'dawn', 'vex'])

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
