/**
 * companyOrg.js
 *
 * Presentational metadata for the ZedExams "AI Company" — the org chart
 * the /admin/company HQ dashboard renders. This is a faithful snapshot of
 * the agents that actually run in functions/agents/* (see ORG.md), grouped
 * by the same `department` values their agentJobs / cron jobs are tagged
 * with: content | qaEng | revenue | support | growth.
 *
 * Pure data — no Firestore, no side effects. Live status (paused / active)
 * is layered on at render time from the agentControl collection.
 */

export const DEPARTMENTS = [
  {
    id: 'content',
    name: 'Content',
    blurb: 'Checks new questions before they reach the shared question bank.',
    accent: 'emerald',
  },
  {
    id: 'qaEng',
    name: 'QA & Engineering',
    blurb: 'Keeps quality, site health and the codebase honest before anything reaches a learner.',
    accent: 'blue',
  },
  {
    id: 'revenue',
    name: 'Revenue',
    blurb: 'Reconciles mobile-money payments so every kwacha earned is actually captured.',
    accent: 'amber',
  },
  {
    id: 'support',
    name: 'Support',
    blurb: 'Triages learner & teacher messages and drafts replies for a human to send.',
    accent: 'violet',
  },
  {
    id: 'growth',
    name: 'Growth',
    blurb: 'Welcomes new people and writes to the ones who went quiet.',
    accent: 'rose',
  },
]

// runsVia: how the agent is triggered.
//   queue   — runs by itself when a new document lands
//   cron    — scheduled Cloud Function
//   sync    — synchronous callable (instant feedback)
//   ci      — GitHub Action (runs outside the agentJobs queue)
// spend: rough AI-cost weight for the org view — none | low | med | high.
export const AGENTS = [
  // ── Content ──────────────────────────────────────────────────────────
  { id: 'qix', name: 'Qix', title: 'Question Bank Reviewer', dept: 'content',
    model: 'Haiku 4.5', runsVia: 'queue', cadence: 'On every new question', spend: 'low',
    mission: 'Checks each new question before it can reach the shared question bank.' },

  // ── QA & Engineering ─────────────────────────────────────────────────
  { id: 'vex', name: 'Vex', title: 'Quiz Verifier', dept: 'qaEng',
    model: 'Haiku 4.5', runsVia: 'sync', cadence: 'On Verify & publish', spend: 'low',
    mission: 'Grammarly-style instant pre-publish quality score on quizzes; blocks on critical errors.' },
  { id: 'vigil', name: 'Vigil', title: 'Site Monitor', dept: 'qaEng',
    model: 'Haiku 4.5', runsVia: 'cron', cadence: 'Hourly', spend: 'low',
    mission: 'Sweeps pages, Firebase, images and quizzes; on failure suggests a fix and raises the alarm.' },
  { id: 'ledger', name: 'Ledger', title: 'Release Notes', dept: 'qaEng',
    model: 'Deterministic', runsVia: 'ci', cadence: 'Daily · 22:00', spend: 'none',
    mission: 'Assembles a daily CHANGELOG entry from the PRs that landed on main. No model call.' },
  { id: 'marshal', name: 'Marshal', title: 'Operations Supervisor', dept: 'qaEng',
    model: 'Deterministic', runsVia: 'cron', cadence: 'Hourly', spend: 'none',
    mission: 'Checks every scheduled agent actually ran on time; flags stuck jobs, tripped breakers and failures into one health verdict.' },

  // ── Revenue ──────────────────────────────────────────────────────────
  { id: 'till', name: 'Till', title: 'Revenue Reconciler', dept: 'revenue',
    model: 'Deterministic', runsVia: 'cron', cadence: 'Hourly', spend: 'none',
    mission: 'Re-checks stale mobile-money payments with Lenco and activates the ones that actually succeeded.',
    fundsRevenue: true },

  // ── Support ──────────────────────────────────────────────────────────
  { id: 'echo', name: 'Echo', title: 'Support Triage', dept: 'support',
    model: 'Haiku 4.5', runsVia: 'cron', cadence: 'Every 2 hrs', spend: 'low',
    mission: 'Classifies and prioritises feedback + contact messages and drafts a reply (never sends).' },

  { id: 'bonga', name: 'Bonga', title: 'WhatsApp Reply Agent', dept: 'support',
    model: 'Haiku 4.5', runsVia: 'sync', cadence: 'On every WhatsApp message', spend: 'low',
    startsOff: true,
    mission: 'Answers parents and teachers who write to ZedExams on WhatsApp. Learners are sent to the site.' },

  // ── Growth ───────────────────────────────────────────────────────────
  { id: 'posta', name: 'Posta', title: 'Email Writer', dept: 'growth',
    model: 'Deterministic', runsVia: 'cron', cadence: 'Daily · 08:00', spend: 'none',
    mission: 'Drafts welcome and come-back emails; each waits for admin approval unless Auto is on.' },
]

export const SPEND_LABEL = {
  none: { label: 'No AI cost', tone: 'slate' },
  low: { label: 'Low spend', tone: 'emerald' },
  med: { label: 'Medium spend', tone: 'amber' },
  high: { label: 'High spend', tone: 'rose' },
}

export const RUNS_VIA_LABEL = {
  queue: 'Automatic',
  cron: 'Scheduled',
  sync: 'Instant',
  ci: 'CI',
}

export function agentsByDept(deptId) {
  return AGENTS.filter((a) => a.dept === deptId)
}

export function getAgent(id) {
  return AGENTS.find((a) => a.id === id) || null
}

// ── Preview seed: a believable recent-activity feed ───────────────────────
// Used only when an admin has switched the page to Preview, under a strip that
// says the figures are examples. Never shown in Live. Never persisted.
export function seedAgentActivity(now = new Date()) {
  const mins = (m) => new Date(now.getTime() - m * 60_000)
  return [
    { id: 's2', agentId: 'vex', status: 'done', label: 'Verified quiz · "Grade 7 Science · Energy" → 92/100', at: mins(11) },
    { id: 's3', agentId: 'till', status: 'done', label: 'Reconciled 3 mobile-money payments · K237 captured', at: mins(38) },
    { id: 's4', agentId: 'echo', status: 'done', label: 'Triaged 5 messages · 2 drafted replies awaiting send', at: mins(52) },
    { id: 's6', agentId: 'vigil', status: 'done', label: 'Hourly health sweep · all 4 surfaces green', at: mins(73) },
  ]
}
