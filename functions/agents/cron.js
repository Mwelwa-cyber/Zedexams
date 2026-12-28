/**
 * Scheduled Cloud Functions for the AI agent stack.
 *
 * Currently:
 *   - hourlyMonitor (Vigil) — every hour. Checks pages, Firebase, images,
 *     quizzes, today's daily-exam picks (re-running the idempotent
 *     autoPickDailyExams picker when the 05:00 cron missed), and the Google
 *     Play purchase-verification wiring (garbage-token probe against the
 *     Play Developer API); on failure asks Haiku for fixes and escalates
 *     (email + GitHub bug issue), de-duplicated to once per failure
 *     per 24h.
 *   - hourlyRevenueReconcile (Till) — every hour. Re-queries Lenco for
 *     stale "pending" payments and finishes what a dropped webhook missed:
 *     activates paid-but-stuck buyers, closes failed ones. All writes go
 *     through the existing idempotent activation path, so it can never
 *     double-grant. Writes an agentJobs rollup the dashboard surfaces.
 *   - supportTriage (Echo) — every 2 hours. Sweeps new feedback AND the
 *     otherwise-invisible public contactMessages, classifies + prioritises
 *     each, and drafts a reply (Haiku when a key is set, a templated
 *     acknowledgement otherwise). Drafts only — never sends. Writes the
 *     triage back onto each doc + an agentJobs rollup.
 *   - hourlyAgentSupervisor (Marshal) — every hour. Confirms the others ran.
 *   - dailyFxRefresh — once a day, the ZMW/USD rate. Not an agent.
 *
 * Pure decision logic (rollup shaping, status/notability decisions,
 * Echo's draft prompt) lives in ./cronCore.js; this file owns the schedules, secrets, and Firestore/model/email I/O.
 */

const {FieldValue, getFirestore} = require("firebase-admin/firestore");
const {onSchedule} = require("firebase-functions/v2/scheduler");
const {defineSecret} = require("firebase-functions/params");

const {runMonitorChecks, suggestFixes, notifyFailures} = require("./runners/monitor");
const {reconcilePendingPayments} = require("./runners/till");
const {runEchoTriage, templateReply} = require("./runners/echo");
const {runMarshal} = require("./runners/marshal");
const {refreshFxRate} = require("../fxRate");
const {writeAgentRollup} = require("./rollups");
const {isAgentPaused} = require("./circuitBreaker");
const {buildPublicStatus} = require("./publicStatusCore");
const {
  truncateErrorMessage,
  buildFailureJob,
  buildVigilRollup,
  buildTillRollup,
  tillMismatchAlert,
  buildEchoRollup,
  buildMarshalRollup,
  ECHO_DRAFT_SYSTEM_PROMPT,
  buildEchoDraftUserContent,
} = require("./cronCore");

// Vigil needs the Anthropic key for fix suggestions, the SMTP secrets for the
// alert email, and GitHub credentials to file bug issues. For GitHub it prefers
// a GitHub App (App id + private key + installation id → a no-expiry-to-babysit
// installation token) and falls back to a PAT. defineSecret is keyed by name,
// so shared secrets are the same ones defined elsewhere; each channel degrades
// gracefully when its secret is unset.
const anthropicApiKey = defineSecret("ANTHROPIC_API_KEY");
const emailSmtpUser = defineSecret("EMAIL_SMTP_USER");
const emailSmtpPassword = defineSecret("EMAIL_SMTP_PASSWORD");
const githubBotToken = defineSecret("GITHUB_BOT_TOKEN");
const githubAppId = defineSecret("GITHUB_APP_ID");
const githubAppPrivateKey = defineSecret("GITHUB_APP_PRIVATE_KEY");
const githubAppInstallationId = defineSecret("GITHUB_APP_INSTALLATION_ID");

// Till needs the Lenco API token to query authoritative payment status, and
// the SMTP secrets so a recovered activation can still send its receipt
// (mirrors the secrets the Lenco webhook/poll already use in index.js).
const lencoApiKey = defineSecret("LENCO_API_KEY");

// Vigil's playBilling probe needs the same Play service-account JSON that
// verifyGooglePlayPurchase uses (defineSecret is keyed by name — this IS that
// secret), so it can prove the purchase-verification wiring hourly instead of
// a paying customer discovering a broken config.
const googlePlaySaJson = defineSecret("GOOGLE_PLAY_SA_JSON");

// Recipients for ops alerts: OPS_ALERT_EMAILS, falling back to ADMIN_EMAILS and
// then to the SMTP sender account itself — the same EMAIL_SMTP_USER account the
// daily cost summary sends through — so an alert lands somewhere instead
// of being silently dropped ("SMTP or ADMIN_EMAILS not configured"). Callers
// pass the resolved sender because only they know which one their transport got.
// The precedence itself lives in functions/opsAlertRecipients.js, which also
// explains why the recipient list is no longer the admin allowlist.
const {resolveOpsAlertRecipients} = require("../opsAlertRecipients");
const {opsAlertSecrets} = require("../opsAlertSecrets");

function getAdminEmails(fallbackSender) {
  return resolveOpsAlertRecipients({fallbackSender}).recipients;
}

// The Pause button on /admin/agents/<id> writes agentControl/<id>.paused. Every
// scheduled agent asks here first and skips the whole run while it is set.
async function pausedByAdmin(db, agentId, opts) {
  if (!await isAgentPaused(db, agentId, opts)) return false;
  console.log(`[cron] ${agentId} is paused, skipping this run`);
  return true;
}

// Vigil — hourly health sweep. Runs the deterministic checks for free; only
// spends Anthropic tokens (Haiku) to suggest fixes when something fails.
const HOURLY_MONITOR_OPTS = {
  maxInstances: 1,
  schedule: "every 1 hours",
  timeZone: "Africa/Lusaka",
  region: "us-central1",
  timeoutSeconds: 300,
  // Builds the day's quiz when the 00:05 job missed it, which reads the grade's
  // whole question pool: the read that killed that job at 256MiB.
  memory: "512MiB",
  secrets: [
    anthropicApiKey, emailSmtpUser, emailSmtpPassword,
    githubBotToken, githubAppId, githubAppPrivateKey, githubAppInstallationId,
    googlePlaySaJson,
  ],
};

const hourlyMonitor = onSchedule(HOURLY_MONITOR_OPTS, async () => {
  const db = getFirestore();
  if (await pausedByAdmin(db, "vigil")) return;
  const start = Date.now();

  let report;
  try {
    report = await runMonitorChecks(db, {
      playSaJson: googlePlaySaJson.value() || process.env.GOOGLE_PLAY_SA_JSON || "",
    });
  } catch (err) {
    console.error("Vigil failed", err);
    await db.collection("agentJobs").add(buildFailureJob({
      agentId: "vigil",
      department: "qaEng",
      runType: "hourly-monitor",
      err,
      createdAt: FieldValue.serverTimestamp(),
      runMs: Date.now() - start,
    }));
    return;
  }

  // Only on failure: ask Haiku for fixes, then escalate (email + bug issue),
  // de-duplicated so an unresolved problem is raised at most once per 24h.
  if (!report.ok) {
    const apiKey = anthropicApiKey.value() || process.env.ANTHROPIC_API_KEY;
    if (apiKey) {
      try {
        report.suggestions = await suggestFixes(apiKey, report);
      } catch (err) {
        report.suggestionsError = truncateErrorMessage(err, 300);
      }
    }
    try {
      const smtpUser = String(emailSmtpUser.value() || "").trim();
      report.notified = await notifyFailures({
        db,
        report,
        smtpUser,
        smtpPass: emailSmtpPassword.value(),
        adminEmails: getAdminEmails(smtpUser),
        github: {
          repo: process.env.GITHUB_REPO || "Mwelwa-cyber/Zedexams",
          appId: String(githubAppId.value() || "").trim(),
          privateKey: githubAppPrivateKey.value() || "",
          installationId: String(githubAppInstallationId.value() || "").trim(),
          pat: String(githubBotToken.value() || "").trim(),
        },
      });
    } catch (err) {
      report.notifyError = truncateErrorMessage(err, 300);
    }
  }

  await writeAgentRollup(db, FieldValue,
      buildVigilRollup({report, runMs: Date.now() - start}));

  // Publish the honest public status doc the /status page renders. Derived from
  // THIS real Vigil report (not shallow client probes), with per-component
  // streaks carried from the previous doc so recovery isn't declared on a
  // single lucky check. Best-effort: a failure here must not fail the monitor.
  try {
    const statusRef = db.collection("publicStatus").doc("current");
    const prevSnap = await statusRef.get();
    const prev = prevSnap.exists ? prevSnap.data() : null;
    const publicStatus = buildPublicStatus(report, prev, {nowMs: Date.now()});
    // Stamp with the server timestamp too so a client can cross-check freshness
    // even if the injected generatedAt is ever wrong.
    publicStatus.updatedAt = FieldValue.serverTimestamp();
    await statusRef.set(publicStatus, {merge: false});
  } catch (err) {
    console.error("[hourlyMonitor] publicStatus write failed", truncateErrorMessage(err, 300));
  }
});

// Till — hourly payment reconciliation. Cheap: most runs find no stale
// pending payments and make zero Lenco calls. Only spends a Lenco lookup
// per genuinely-stuck pending payment, and only writes through the existing
// idempotent activation path (no double-grant possible). Hourly keeps a
// paid-but-stuck buyer waiting at most ~1 hour instead of indefinitely.
const HOURLY_RECONCILE_OPTS = {
  maxInstances: 1,
  schedule: "every 1 hours",
  timeZone: "Africa/Lusaka",
  region: "us-central1",
  timeoutSeconds: 300,
  memory: "256MiB",
  secrets: opsAlertSecrets([lencoApiKey, googlePlaySaJson, emailSmtpUser, emailSmtpPassword]),
};

/** Stop a Play subscription the buyer has replaced on the website. Never throws. */
async function stopReplacedPlayRenewals(db) {
  try {
    const play = require("../googlePlayBilling");
    const {parseSubscriptionV2} = require("../googlePlayBillingCore");
    const saJson = googlePlaySaJson.value() || process.env.GOOGLE_PLAY_SA_JSON || "";
    const {createNotification} = require("../notifications/createNotification");
    const summary = await require("../playRenewalStop").stopLeftoverPlayRenewals({
      db,
      now: Date.now(),
      getSubscription: async (purchaseToken) => parseSubscriptionV2(
          await play.fetchSubscriptionV2({accessToken: await play.getAccessToken(saJson), purchaseToken})),
      markUnpaid: (purchaseToken, sub) =>
        play.markUnpaidPeriod({firestore: db, purchaseToken, expiryTimeMs: sub.expiryTimeMs}),
      cancel: async (purchaseToken) =>
        play.cancelSubscription({accessToken: await play.getAccessToken(saJson), purchaseToken}),
      notify: (uid, paymentId) => createNotification({
        uid,
        category: "payments",
        type: "play_renewal_stopped",
        title: "Your Google Play renewal is stopped",
        body: "You now have a plan paid for on the ZedExams website, so we stopped your Google Play " +
          "subscription. Google Play won't charge you again. If it already charged you after you paid on " +
          "the website, please contact support.",
        priority: "medium",
        icon: "credit-card",
        action: {label: "View account", url: "/my-subscription"},
        dedupeKey: `play-renewal-stopped-${paymentId}`,
        source: "play-renewal-stop",
      }),
      sendAlert: (alert) => require("../opsAlert").sendOpsAlert({
        ...alert,
        smtpUser: String(emailSmtpUser.value() || "").trim(),
        smtpPassword: emailSmtpPassword.value(),
      }),
    });
    if (summary.errors.length) console.error("[playRenewalStop]", JSON.stringify(summary.errors));
  } catch (err) {
    console.error("[playRenewalStop] failed", err);
  }
}

const hourlyRevenueReconcile = onSchedule(HOURLY_RECONCILE_OPTS, async () => {
  const db = getFirestore();
  if (await pausedByAdmin(db, "till")) return;
  const start = Date.now();
  const apiKey = (lencoApiKey.value() || process.env.LENCO_API_KEY || "").trim();

  let summary;
  try {
    const {getCollectionStatus} = require("../lencoService");
    const {activateSubscriptionFromPayment, markPaymentFailed} =
      require("../subscriptionActivation");
    summary = await reconcilePendingPayments({
      db,
      apiKey,
      getCollectionStatus,
      activate: activateSubscriptionFromPayment,
      markFailed: markPaymentFailed,
      emailSecrets: {
        senderEmail: String(emailSmtpUser.value() || "").trim(),
        senderPassword: emailSmtpPassword.value(),
      },
    });
  } catch (err) {
    console.error("Till failed", err);
    await db.collection("agentJobs").add(buildFailureJob({
      agentId: "till",
      department: "revenue",
      runType: "hourly-reconcile",
      err,
      createdAt: FieldValue.serverTimestamp(),
      runMs: Date.now() - start,
    }));
    return;
  }

  // A buyer who paid and was refused access must reach a person now, not
  // when somebody next opens the agents page.
  const alert = tillMismatchAlert(summary);
  if (alert) {
    const {sendOpsAlert} = require("../opsAlert");
    await sendOpsAlert({
      ...alert,
      smtpUser: String(emailSmtpUser.value() || "").trim(),
      smtpPassword: emailSmtpPassword.value(),
    });
  }

  await writeAgentRollup(db, FieldValue,
      buildTillRollup({summary, runMs: Date.now() - start}));
  // After Till, so a payment it has just recovered is covered in the same run.
  await stopReplacedPlayRenewals(db);
});

// Echo — support triage every 2 hours. Sweeps new feedback + the invisible
// public contact form, classifies/prioritises, and drafts a reply (Haiku when
// a key is set, free template otherwise). Drafts only — it never sends. Cheap:
// it only touches items it hasn't processed yet (echoProcessedAt guards it), so
// most runs after the first do little or nothing.
const SUPPORT_TRIAGE_OPTS = {
  maxInstances: 1,
  schedule: "every 2 hours",
  timeZone: "Africa/Lusaka",
  region: "us-central1",
  timeoutSeconds: 300,
  memory: "256MiB",
  secrets: [anthropicApiKey],
};

const supportTriage = onSchedule(SUPPORT_TRIAGE_OPTS, async () => {
  const db = getFirestore();
  if (await pausedByAdmin(db, "echo")) return;
  const start = Date.now();
  const apiKey = anthropicApiKey.value() || process.env.ANTHROPIC_API_KEY || "";

  // Draft a short, on-brand reply with Haiku when a key is present; fall back
  // to a templated acknowledgement otherwise (free, still useful).
  async function draftReply({kind, item}) {
    if (!apiKey) return templateReply({kind, item});
    const {callAnthropic} = require("../aiService");
    try {
      const reply = await callAnthropic(apiKey, {
        systemPrompt: ECHO_DRAFT_SYSTEM_PROMPT,
        messages: [{
          role: "user",
          content: buildEchoDraftUserContent({kind, item}),
        }],
        model: "claude-haiku-4-5-20251001",
        maxTokens: 300,
        temperature: 0.3,
        track: {tool: "supportTriage"},
      });
      return (reply && String(reply).trim()) || templateReply({kind, item});
    } catch (err) {
      // Surface the model error to runEchoTriage, which falls back to the
      // template — a bad LLM call must never drop the support item.
      throw err;
    }
  }

  let summary;
  try {
    summary = await runEchoTriage({db, draftReply});
  } catch (err) {
    console.error("Echo failed", err);
    await db.collection("agentJobs").add(buildFailureJob({
      agentId: "echo",
      department: "support",
      runType: "support-triage",
      err,
      createdAt: FieldValue.serverTimestamp(),
      runMs: Date.now() - start,
    }));
    return;
  }

  await writeAgentRollup(db, FieldValue,
      buildEchoRollup({summary, runMs: Date.now() - start}));
});

// Marshal — operations supervisor (every hour). Confirms each scheduled agent
// actually ran within its window, and surfaces stuck jobs, tripped breakers and
// recent failures, into a single company-health verdict. Deterministic, no LLM,
// no secrets — a handful of indexed reads. Writes an agentJobs rollup
// (awaiting_approval when something is wrong) the /admin/company HQ surfaces.
const SUPERVISOR_OPTS = {
  maxInstances: 1,
  schedule: "every 1 hours",
  timeZone: "Africa/Lusaka",
  region: "us-central1",
  timeoutSeconds: 120,
  memory: "256MiB",
};

const hourlyAgentSupervisor = onSchedule(SUPERVISOR_OPTS, async () => {
  const db = getFirestore();
  if (await pausedByAdmin(db, "marshal")) return;
  const start = Date.now();

  let report;
  try {
    report = await runMarshal({db});
  } catch (err) {
    console.error("Marshal failed", err);
    await db.collection("agentJobs").add(buildFailureJob({
      agentId: "marshal",
      department: "qaEng",
      runType: "hourly-supervisor",
      err,
      createdAt: FieldValue.serverTimestamp(),
      runMs: Date.now() - start,
    }));
    return;
  }

  await writeAgentRollup(db, FieldValue,
      buildMarshalRollup({report, runMs: Date.now() - start}));
});

// Daily FX refresh (treasury). Fetches the ZMW/USD rate once a day and writes
// it to settings/fxRate so the budget governor + /admin/company read a fresh,
// cached rate without ever making a live network call. Range-checked before
// it's written; a bad fetch leaves the last good rate untouched. No agentJobs
// rollup — the settings/fxRate doc (with source + fetchedAt + lastError) is the
// record. Cheap: one HTTP GET + one write per day.
const FX_REFRESH_OPTS = {
  maxInstances: 1,
  schedule: "every day 05:00",
  timeZone: "Africa/Lusaka",
  region: "us-central1",
  timeoutSeconds: 60,
  memory: "256MiB",
};

const dailyFxRefresh = onSchedule(FX_REFRESH_OPTS, async () => {
  const db = getFirestore();
  const result = await refreshFxRate({db});
  if (result.ok) {
    console.log(`[fxRate] updated ZMW/USD = ${result.zmwPerUsd}`);
  } else {
    console.warn(`[fxRate] refresh failed: ${result.error}`);
  }
});

module.exports = {
  hourlyMonitor,
  hourlyRevenueReconcile,
  supportTriage,
  hourlyAgentSupervisor,
  dailyFxRefresh,
};
