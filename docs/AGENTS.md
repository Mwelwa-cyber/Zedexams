# Agents — Operator Runbook

How to run the ZedExams agents day to day. For who they are and why, see
`ORG.md` at the repo root.

## Where agents live

| Layer | Files | Used for |
|---|---|---|
| Scheduled functions | `functions/agents/cron.js` + `functions/agents/runners/` | Vigil, Till, Echo, Marshal |
| Email drafts | `functions/emailAgent/` | Posta (uses `runners/anchor.js` to find quiet learners) |
| Triggers and callables | `functions/agents/questionReview.js`, `runners/vex.js`, the WhatsApp webhook | Qix, Vex, Bonga |
| GitHub Actions | `.github/workflows/agent-release-notes.yml` | Ledger |
| Claude Code subagents | `.claude/agents/*.md` | quiz-verifier (Vex), release-notes (Ledger) |
| Admin pages | `src/features/agentsConsole/` | `/admin/agents`, `/admin/email-drafts` |

## Day to day

- **Read a report.** `/admin/agents` lists the last jobs. A report that found
  something waits there until somebody presses **Mark as read**.
- **Pause an agent.** Open `/admin/agents/{agentId}` and press **Pause** (it
  writes `agentControl/{agentId}.paused = true`). The agent skips its runs until
  you press **Resume**. Ledger and Vex have no Pause button.
- **A failed job** carries `error`. A scheduled agent runs again at its next
  time by itself.
- **Drafts from the removed agents.** A draft that was still waiting in 2026-12
  can be opened and closed, not published.

## Checking Vigil by hand

```
gcloud scheduler jobs run firebase-schedule-hourlyMonitor
```

A `vigil` job appears in `/admin/agents`. A clean run is `done` with no AI
spend. On failure it carries `output.vigil.failures` + `suggestions`, emails
`OPS_ALERT_EMAILS`, and files a GitHub `bug` issue when GitHub access is set up,
once per failure per 24h (`monitorState/vigil`).

## Secrets & keys

| Name | Where | Used by |
|---|---|---|
| `ANTHROPIC_API_KEY` | Firebase secret (`defineSecret`) | Qix, Vex, Echo, Vigil (fix suggestions), Bonga (only with `aiReplies`) |
| `ANTHROPIC_AGENTS_KEY` | GitHub repo secret | Security Review (`security-review` label), opt-in. Falls back to `ANTHROPIC_API_KEY` when unset |
| `EMAIL_SMTP_USER` / `EMAIL_SMTP_PASSWORD` | Firebase secret | AI-cost summary, Vigil alert email |
| `OPS_ALERT_EMAILS` | Functions env var | Recipients for Vigil + cost alerts. NOT `ADMIN_EMAILS` — that is an admin-bootstrap allowlist (#1993) |
| `GITHUB_APP_ID` / `GITHUB_APP_PRIVATE_KEY` / `GITHUB_APP_INSTALLATION_ID` | Firebase secret *(preferred)* | Vigil files `bug` issues via a GitHub App installation token |
| `GITHUB_BOT_TOKEN` | Firebase secret *(PAT fallback)* | Issue filing only if no App is configured. All unset = issue filing is skipped |

Never echo raw Anthropic responses in logs. `aiService.callAnthropic`
already redacts.

## Adding a new agent

1. Add it to `src/config/agents.js` and `src/features/companyHQ/lib/companyOrg.js`
   (a test fails if the two differ).
2. Add its runner under `functions/agents/runners/` and its schedule in
   `functions/agents/cron.js`, checking `pausedByAdmin` first.
3. If it runs on a fixed schedule, add it to `WATCHED` in
   `functions/agents/runners/marshal.js`.
4. Update `ORG.md`.
