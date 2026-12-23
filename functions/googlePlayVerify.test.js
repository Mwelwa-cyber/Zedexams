/**
 * Node test for the effectful Google Play verify flow
 * (functions/googlePlayBilling.js → verifyAndApplyPurchase): payments-doc
 * creation + idempotency keying, the cross-account replay guard, the
 * activate/expire/noop routing against a stubbed Play API, server-side
 * acknowledgement, and the self-healing re-entry property (a stranded
 * pending doc completes on the next verify of the same token+expiry).
 *
 * firebase-admin is stubbed via Module._load (same harness as
 * subscriptionActivation.test.js); the Play API + activation are injected
 * through verifyAndApplyPurchase's deps. google-auth-library is never
 * loaded because an accessToken/fetchSubscription is always injected.
 *
 * Run: node functions/googlePlayVerify.test.js
 */

const assert = require("node:assert");
const Module = require("node:module");

let passed = 0;
function ok(name, cond) {
  assert.ok(cond, name);
  passed += 1;
  console.log(`  ok  ${name}`);
}

// ── In-memory Firestore stub ─────────────────────────────────────────────
const SERVER_TS = Symbol("serverTimestamp");
let store = {};
const k = (col, id) => `${col}/${id}`;
const snapFor = (col, id) => {
  const data = store[k(col, id)];
  return {exists: data !== undefined, id, data: () => data};
};
const makeRef = (col, id) => ({
  __col: col,
  __id: id,
  id,
  get: async () => snapFor(col, id),
  set: async (data) => { store[k(col, id)] = {...data}; },
  update: async (data) => {
    store[k(col, id)] = {...(store[k(col, id)] || {}), ...data};
  },
});
const db = {
  collection: (col) => ({
    doc: (id) => makeRef(col, id),
    where: (field, _op, value) => ({
      limit: () => ({
        get: async () => {
          const docs = Object.keys(store)
              .filter((key) => key.startsWith(`${col}/`) && (store[key] || {})[field] === value)
              .map((key) => snapFor(col, key.slice(col.length + 1)));
          return {empty: !docs.length, docs};
        },
      }),
    }),
  }),
  runTransaction: async (fn) => fn({
    get: async (ref) => snapFor(ref.__col, ref.__id),
    set: (ref, data) => { store[k(ref.__col, ref.__id)] = {...data}; },
    update: (ref, data) => {
      store[k(ref.__col, ref.__id)] = {...(store[k(ref.__col, ref.__id)] || {}), ...data};
    },
  }),
};
const firestoreFn = () => db;
firestoreFn.FieldValue = {serverTimestamp: () => SERVER_TS};
firestoreFn.Timestamp = {
  fromMillis: (ms) => ({toMillis: () => ms, toDate: () => new Date(ms), _ms: ms}),
  fromDate: (d) => ({toMillis: () => d.getTime(), toDate: () => d, _date: d}),
};
const origLoad = Module._load;
Module._load = function (request, ...rest) {
  if (request === "firebase-admin") return {firestore: firestoreFn};
  return origLoad.call(this, request, ...rest);
};

const {verifyAndApplyPurchase, getAccessToken, probePlayConfig, PlayConfigError,
  parseServiceAccountJson, describeSaIdentity, markUnpaidPeriod} = require("./googlePlayBilling");
const {derivePaymentId} = require("./googlePlayBillingCore");

// ── Fixtures + injected deps ─────────────────────────────────────────────
const NOW = Date.parse("2026-07-03T12:00:00Z");
const FUT = NOW + 30 * 24 * 3600 * 1000;
const FUT_RENEWED = FUT + 30 * 24 * 3600 * 1000;
const PAST = NOW - 3 * 24 * 3600 * 1000;
const TOKEN = "play-token-1";

function playBody({productId = "teacher_pro_monthly", state = "SUBSCRIPTION_STATE_ACTIVE",
  expiryMs = FUT, acked = false, orderId = "GPA.1111-2222", obfAccountId} = {}) {
  return {
    subscriptionState: state,
    acknowledgementState: acked ?
      "ACKNOWLEDGEMENT_STATE_ACKNOWLEDGED" : "ACKNOWLEDGEMENT_STATE_PENDING",
    latestOrderId: orderId,
    ...(obfAccountId === undefined ? {} : {
      externalAccountIdentifiers: {obfuscatedExternalAccountId: obfAccountId},
    }),
    lineItems: [{productId, expiryTime: new Date(expiryMs).toISOString(),
      offerDetails: {basePlanId: "monthly"}}],
  };
}

const activateCalls = [];
const ackCalls = [];
async function runVerify({uid = "u1", body, token = TOKEN, activateResult} = {}) {
  return verifyAndApplyPurchase({
    uid,
    purchaseToken: token,
    db,
    nowMs: NOW,
    assertMayPurchase: async () => {},
    activate: async (args) => {
      activateCalls.push(args);
      // Mimic real activation: flip the payment doc successful.
      const key = `payments/${args.paymentId}`;
      if (store[key]) store[key] = {...store[key], status: "successful"};
      return activateResult || {ok: true, activated: true};
    },
    fetchSubscription: async () => body,
    acknowledge: async (args) => { ackCalls.push(args); },
  });
}
function reset() {
  store = {};
  activateCalls.length = 0;
  ackCalls.length = 0;
}

(async () => {
  console.log("googlePlayVerify");

  // ── Happy path: fresh purchase ───────────────────────────────────────
  reset();
  store["users/u1"] = {displayName: "T", email: "t@x.zm", role: "teacher"};
  let r = await runVerify({body: playBody()});
  const payId = derivePaymentId(TOKEN, FUT);
  const pay = store[`payments/${payId}`];
  ok("active sub → status active", r.status === "active");
  ok("result carries planId", r.planId === "pro_monthly");
  ok("result carries productId", r.productId === "teacher_pro_monthly");
  ok("result expiryTime is Google's", Date.parse(r.expiryTime) === FUT);
  ok("payments doc created under the derived gp_ id", !!pay);
  ok("payments doc has provider google_play (Till must skip it)",
      pay.provider === "google_play");
  ok("payments doc pins grantExpiryAt to Google's expiry",
      pay.grantExpiryAt && pay.grantExpiryAt.toMillis() === FUT);
  ok("payments doc records the purchase token",
      pay.googlePlayPurchaseToken === TOKEN);
  ok("payments doc records productId + orderId",
      pay.googlePlayProductId === "teacher_pro_monthly" && pay.googlePlayOrderId === "GPA.1111-2222");
  ok("amountZMW is the plans.js list price (reporting only)", pay.amountZMW === 59);
  ok("activation called once with the derived paymentId",
      activateCalls.length === 1 && activateCalls[0].paymentId === payId);
  ok("unacknowledged purchase → server acknowledge fired",
      ackCalls.length === 1 && ackCalls[0].purchaseToken === TOKEN &&
      ackCalls[0].productId === "teacher_pro_monthly");

  // ── Idempotency: same token + same expiry re-verifies without dupes ──
  const before = ackCalls.length;
  r = await runVerify({body: playBody({acked: true}), activateResult: {ok: true, alreadyActive: true}});
  ok("re-verify same period → alreadyActive, same doc id",
      r.status === "active" && r.alreadyActive === true);
  ok("acknowledged purchase → no second acknowledge", ackCalls.length === before);
  ok("no duplicate payment docs",
      Object.keys(store).filter((key) => key.startsWith("payments/")).length === 1);

  // ── Renewal: same token, later expiry → NEW payments doc ─────────────
  r = await runVerify({body: playBody({expiryMs: FUT_RENEWED, acked: true})});
  const renewId = derivePaymentId(TOKEN, FUT_RENEWED);
  ok("renewal → fresh payments doc keyed on the later expiry",
      !!store[`payments/${renewId}`] && renewId !== payId);
  ok("renewal doc pins the renewed expiry",
      store[`payments/${renewId}`].grantExpiryAt.toMillis() === FUT_RENEWED);

  // ── Self-healing: stranded pending doc completes on re-entry ─────────
  reset();
  store["users/u1"] = {};
  store[`payments/${payId}`] = {userId: "u1", planId: "pro_monthly",
    provider: "google_play", status: "pending"};
  r = await runVerify({body: playBody()});
  ok("stranded pending doc → re-entry still calls activation (self-heal)",
      r.status === "active" && activateCalls.length === 1);

  // ── Cross-account replay guard ────────────────────────────────────────
  reset();
  store["users/u2"] = {};
  store[`payments/${payId}`] = {userId: "u1", provider: "google_play", status: "successful"};
  r = await runVerify({uid: "u2", body: playBody()});
  ok("token already granted to another uid → wrong_user", r.status === "wrong_user");
  ok("wrong_user → zero activations", activateCalls.length === 0);
  ok("wrong_user → original doc untouched", store[`payments/${payId}`].userId === "u1");

  // ── Renewal period nobody has a doc for yet: still the owner's token ─
  reset();
  store["users/u2"] = {};
  store[`payments/${payId}`] = {userId: "u1", provider: "google_play", status: "successful",
    googlePlayPurchaseToken: TOKEN};
  r = await runVerify({uid: "u2", body: playBody({expiryMs: FUT_RENEWED})});
  ok("another account restoring a renewed period of u1's token → wrong_user",
      r.status === "wrong_user");
  ok("renewed period → no payment doc minted for u2, no activation",
      activateCalls.length === 0 &&
      !store[`payments/${derivePaymentId(TOKEN, FUT_RENEWED)}`]);

  // ── Expire path: Play-managed user lapses to Google's past expiry ────
  reset();
  store["users/u1"] = {
    subscriptionProvider: "google_play",
    googlePlayPurchaseToken: TOKEN,
    subscriptionPlan: "pro_monthly",
    subscriptionExpiry: firestoreFn.Timestamp.fromMillis(FUT),
  };
  r = await runVerify({body: playBody({state: "SUBSCRIPTION_STATE_EXPIRED", expiryMs: PAST})});
  ok("expired Play-managed sub → status expired", r.status === "expired");
  ok("subscriptionExpiry written to Google's past expiry",
      store["users/u1"].subscriptionExpiry.toMillis() === PAST);
  ok("teacher plan gate lapses in step (pro_* plan)",
      store["users/u1"].teacherPlanExpiresAt.toMillis() === PAST);
  ok("expire path never calls activation", activateCalls.length === 0);
  ok("premium flags untouched (read-time expiry does the downgrade)",
      !("premium" in store["users/u1"]));

  // ── Insufficient funds: a declined charge must never grant ──────────
  // Play parks a declined renewal in IN_GRACE_PERIOD with a FUTURE
  // expiryTime while it retries. That used to mint a "successful" payment
  // and a full paid period for money Google never collected.
  reset();
  store["users/u1"] = {};
  const weeklyFut = NOW + 7 * 24 * 3600 * 1000;
  r = await runVerify({body: playBody({productId: "learner_premium_weekly",
    state: "SUBSCRIPTION_STATE_IN_GRACE_PERIOD", expiryMs: weeklyFut})});
  ok("grace period (declined charge) → no grant", r.status === "noop");
  ok("grace period → zero activations", activateCalls.length === 0);
  ok("grace period → no payment doc written",
      !Object.keys(store).some((k) => k.startsWith("payments/")));
  ok("grace period → purchase NOT acknowledged", ackCalls.length === 0);

  // We stop it because they paid on the website (playRenewalStop.js): Google
  // then says CANCELED with the same future date. Still nothing collected.
  for (const webPlan of [{}, {subscriptionProvider: "lenco", subscriptionPlan: "monthly",
    subscriptionExpiry: firestoreFn.Timestamp.fromMillis(weeklyFut)}]) {
    reset();
    store["users/u1"] = webPlan;
    await markUnpaidPeriod({firestore: firestoreFn(), purchaseToken: TOKEN, expiryTimeMs: weeklyFut});
    r = await runVerify({body: playBody({productId: "learner_premium_weekly",
      state: "SUBSCRIPTION_STATE_CANCELED", expiryMs: weeklyFut})});
    ok("stopped in grace → no grant, no paid-twice report",
        r.reason === "unpaid-period" && activateCalls.length === 0);
    r = await runVerify({body: playBody({productId: "learner_premium_weekly",
      state: "SUBSCRIPTION_STATE_CANCELED", expiryMs: weeklyFut + 24 * 3600 * 1000})});
    ok("a different, paid period of it is still judged as before", r.reason !== "unpaid-period");
  }

  // Same, for a buyer who already holds a grant from this token (e.g. one
  // minted by the old code): lapse to NOW, never to the future grace end.
  reset();
  store["users/u1"] = {
    subscriptionProvider: "google_play",
    googlePlayPurchaseToken: TOKEN,
    subscriptionPlan: "weekly",
    subscriptionExpiry: firestoreFn.Timestamp.fromMillis(weeklyFut),
  };
  r = await runVerify({body: playBody({productId: "learner_premium_weekly",
    state: "SUBSCRIPTION_STATE_IN_GRACE_PERIOD", expiryMs: weeklyFut})});
  ok("grace period on a held grant → expired", r.status === "expired");
  ok("lapse is written as now, not the future grace end",
      store["users/u1"].subscriptionExpiry.toMillis() === NOW);

  // Free-trial phase: nothing has been charged yet.
  reset();
  store["users/u1"] = {};
  const trialBody = playBody({productId: "learner_premium_weekly", expiryMs: weeklyFut});
  trialBody.lineItems[0].offerPhase = {freeTrial: {}};
  r = await runVerify({body: trialBody});
  ok("free-trial phase → no grant", r.status === "noop" && activateCalls.length === 0);

  // ── Cancellation reaches the user even when the period is unchanged ──
  // A CANCELED re-verify derives the SAME payment id, so activation is a
  // no-op; the auto-renew flag must still be written or the UI keeps
  // saying "Renews on".
  reset();
  store["users/u1"] = {googlePlayAutoRenewing: true};
  const cancelBody = playBody({state: "SUBSCRIPTION_STATE_CANCELED"});
  r = await runVerify({body: cancelBody});
  ok("cancelled but paid-through → still active", r.status === "active");
  ok("cancelled → googlePlayAutoRenewing false on the user",
      store["users/u1"].googlePlayAutoRenewing === false);
  ok("result reports autoRenewing false", r.autoRenewing === false);

  // ── Never-downgrade: Lenco user with an expired Play token ───────────
  reset();
  const lencoUser = {
    subscriptionProvider: "lenco",
    subscriptionPlan: "pro_monthly",
    subscriptionExpiry: firestoreFn.Timestamp.fromMillis(FUT),
  };
  store["users/u1"] = {...lencoUser};
  r = await runVerify({body: playBody({state: "SUBSCRIPTION_STATE_EXPIRED", expiryMs: PAST})});
  ok("expired token vs lenco-managed user → noop",
      r.status === "noop" && r.reason === "not-play-managed");
  ok("lenco user's expiry untouched",
      store["users/u1"].subscriptionExpiry.toMillis() === FUT);

  // ── Unknown / invalid inputs ──────────────────────────────────────────
  reset();
  store["users/u1"] = {};
  r = await runVerify({body: playBody({productId: "not_in_catalog"})});
  ok("unmapped Play product → unknown_product", r.status === "unknown_product");
  ok("unknown product creates nothing",
      Object.keys(store).filter((key) => key.startsWith("payments/")).length === 0);

  r = await runVerify({body: null});
  ok("token Google doesn't know → not_found", r.status === "not_found");

  r = await verifyAndApplyPurchase({uid: "", purchaseToken: TOKEN, db, nowMs: NOW,
    activate: async () => {}, fetchSubscription: async () => playBody(), acknowledge: async () => {}});
  ok("missing uid → not_found guard", r.status === "not_found");

  reset(); // no users/u1 doc
  r = await runVerify({body: playBody()});
  ok("missing user doc → noop no-user", r.status === "noop" && r.reason === "no-user");

  // ── Acknowledge failure is non-fatal ──────────────────────────────────
  reset();
  store["users/u1"] = {};
  r = await verifyAndApplyPurchase({
    uid: "u1", purchaseToken: TOKEN, db, nowMs: NOW,
    assertMayPurchase: async () => {},
    activate: async (args) => {
      const key = `payments/${args.paymentId}`;
      if (store[key]) store[key] = {...store[key], status: "successful"};
      return {ok: true, activated: true};
    },
    fetchSubscription: async () => playBody(),
    acknowledge: async () => { throw new Error("ack 500"); },
  });
  ok("acknowledge throwing does not fail the grant", r.status === "active" && r.activated === true);

  // ── Account binding (issue #1596) ────────────────────────────────────
  // Helper: run with a captured recordBinding + an explicit enforce flag.
  const bindingCalls = [];
  async function runBind({uid = "u1", body, token = TOKEN, enforce = false} = {}) {
    bindingCalls.length = 0;
    return verifyAndApplyPurchase({
      uid, purchaseToken: token, db, nowMs: NOW,
      assertMayPurchase: async () => {},
      enforceAccountBinding: enforce,
      recordBinding: async (args) => { bindingCalls.push(args); },
      activate: async (args) => {
        activateCalls.push(args);
        const key = `payments/${args.paymentId}`;
        if (store[key]) store[key] = {...store[key], status: "successful"};
        return {ok: true, activated: true};
      },
      fetchSubscription: async () => body,
      acknowledge: async () => {},
    });
  }

  // Matching id → activates, telemetry records "match".
  reset();
  store["users/u1"] = {};
  r = await runBind({body: playBody({obfAccountId: "u1"})});
  ok("matching bound id → active", r.status === "active");
  ok("matching id → binding recorded as match", bindingCalls[0]?.kind === "match");

  // Absent id (legacy client) under enforce → still activates.
  reset();
  store["users/u1"] = {};
  r = await runBind({body: playBody({obfAccountId: undefined}), enforce: true});
  ok("absent id under enforce → still active (legacy tokens keep working)",
      r.status === "active");
  ok("absent id → binding recorded as absent", bindingCalls[0]?.kind === "absent");

  // Mismatched id, observe mode → activates but records the mismatch.
  reset();
  store["users/u1"] = {};
  r = await runBind({body: playBody({obfAccountId: "someone-else"}), enforce: false});
  ok("mismatched id in observe mode → still active (no behaviour change)",
      r.status === "active");
  ok("mismatched id (observe) → binding recorded as mismatch",
      bindingCalls[0]?.kind === "mismatch");

  // Mismatched id, enforce mode → rejected before any entitlement work.
  reset();
  store["users/u1"] = {};
  const activationsBefore = activateCalls.length;
  r = await runBind({body: playBody({obfAccountId: "someone-else"}), enforce: true});
  ok("mismatched id under enforce → account_mismatch", r.status === "account_mismatch");
  ok("account_mismatch → carries productId + planId",
      r.productId === "teacher_pro_monthly" && r.planId === "pro_monthly");
  ok("account_mismatch → zero activations", activateCalls.length === activationsBefore);
  ok("account_mismatch → no payment doc created",
      Object.keys(store).filter((key) => key.startsWith("payments/")).length === 0);

  // ── Config diagnosability: PlayConfigError reasons + probePlayConfig ──
  // Every config-failure stage must carry a distinct machine-readable reason,
  // so the callable's failed-precondition (and PostHog's play_verify_failed)
  // says WHICH stage broke instead of one opaque "not configured yet".
  // Both parse failures throw before google-auth-library is ever required.
  let thrown = null;
  await getAccessToken("not-json").catch((err) => { thrown = err; });
  ok("invalid SA JSON → PlayConfigError reason sa-json-invalid",
      thrown instanceof PlayConfigError && thrown.reason === "sa-json-invalid");
  thrown = null;
  await getAccessToken("{}").catch((err) => { thrown = err; });
  ok("SA JSON missing fields → PlayConfigError reason sa-json-incomplete",
      thrown instanceof PlayConfigError && thrown.reason === "sa-json-incomplete");

  // ── parseServiceAccountJson: self-heals the copy-paste mangling that took
  // Play verification down (a mis-set GOOGLE_PLAY_SA_JSON secret). Recoverable
  // shapes parse; a genuinely bad secret still throws sa-json-invalid so it's
  // never silently masked.
  // A placeholder private_key (NOT a real PEM block — the secret-hygiene scan
  // rejects tracked PEM markers); the parse only needs the field to survive.
  const saObj = {client_email: "sa@x.iam.gserviceaccount.com", private_key: "pk-test-placeholder"};
  const clean = JSON.stringify(saObj);
  const parsedClean = parseServiceAccountJson(clean);
  ok("clean SA JSON parses to the object",
      parsedClean.client_email === saObj.client_email && parsedClean.private_key === saObj.private_key);
  ok("surrounding whitespace is tolerated",
      parseServiceAccountJson(`\n  ${clean}\n`).client_email === saObj.client_email);
  ok("single-quote-wrapped JSON self-heals ('{...}')",
      parseServiceAccountJson(`'${clean}'`).client_email === saObj.client_email);
  ok("double-encoded JSON self-heals (\"{\\\"...\\\"}\")",
      parseServiceAccountJson(JSON.stringify(clean)).client_email === saObj.client_email);
  const throws = (input, label) => {
    let e = null;
    try { parseServiceAccountJson(input); } catch (err) { e = err; }
    ok(label, e instanceof PlayConfigError && e.reason === "sa-json-invalid");
  };
  throws("not-json at all", "unparseable garbage → sa-json-invalid");
  throws("\"just a quoted string\"", "a JSON string (not an object) → sa-json-invalid");
  throws("42", "a JSON number (not an object) → sa-json-invalid");
  throws("", "empty secret → sa-json-invalid (probe catches empty as sa-json-missing earlier)");
  // A single-quote-wrapped but field-INCOMPLETE object still reaches the field
  // gate (proves the self-heal parses before the completeness check runs).
  thrown = null;
  await getAccessToken("'{}'").catch((err) => { thrown = err; });
  ok("single-quote-wrapped {} self-heals then fails at the field gate, not parse",
      thrown instanceof PlayConfigError && thrown.reason === "sa-json-incomplete");

  // probePlayConfig — the runbook's garbage-token sanity check as code
  // (Vigil runs it hourly). It must never throw.
  let probe = await probePlayConfig({saJson: "   "});
  ok("probe: empty secret → sa-json-missing",
      probe.ok === false && probe.reason === "sa-json-missing");

  probe = await probePlayConfig({
    saJson: "x",
    getToken: async () => { throw new PlayConfigError("invalid_grant", "token-fetch-failed"); },
  });
  ok("probe: OAuth token failure → token-fetch-failed",
      probe.ok === false && probe.reason === "token-fetch-failed");

  probe = await probePlayConfig({
    saJson: "x",
    getToken: async () => "tok",
    fetchImpl: async () => ({status: 404}),
  });
  ok("probe: Google rejects only the garbage token (404) → wiring OK",
      probe.ok === true);

  probe = await probePlayConfig({
    saJson: "x",
    getToken: async () => "tok",
    fetchImpl: async () => ({status: 403}),
  });
  ok("probe: Play API 403 → play-api-rejected",
      probe.ok === false && probe.reason === "play-api-rejected");

  // A rejected Play call carries a JSON error body naming the exact cause
  // (SERVICE_DISABLED = API off, PERMISSION_DENIED = SA not invited). Surface
  // it so the ops email/PostHog reason is actionable, not a bare "(403)".
  probe = await probePlayConfig({
    saJson: "x",
    getToken: async () => "tok",
    fetchImpl: async () => ({
      status: 403,
      text: async () => JSON.stringify({
        error: {status: "PERMISSION_DENIED",
          message: "The current user has insufficient permissions."},
      }),
    }),
  });
  ok("probe: Play 403 body → play-api-rejected surfaces Google's own reason",
      probe.ok === false && probe.reason === "play-api-rejected" &&
      /insufficient permissions/.test(probe.message) &&
      /PERMISSION_DENIED/.test(probe.message));

  // A 401 whose body isn't JSON still surfaces the raw detail, never throws.
  probe = await probePlayConfig({
    saJson: "x",
    getToken: async () => "tok",
    fetchImpl: async () => ({
      status: 401,
      text: async () => "Request had invalid authentication credentials.",
    }),
  });
  ok("probe: Play 401 non-JSON body → play-api-rejected with raw detail",
      probe.ok === false && probe.reason === "play-api-rejected" &&
      /invalid authentication credentials/.test(probe.message));

  probe = await probePlayConfig({
    saJson: "x",
    getToken: async () => "tok",
    fetchImpl: async () => ({status: 500, ok: false}),
  });
  ok("probe: Play 5xx → transient (not a config verdict)",
      probe.ok === false && probe.reason === "transient");

  probe = await probePlayConfig({
    saJson: "x",
    getToken: async () => "tok",
    fetchImpl: async () => { throw new Error("socket hang up"); },
  });
  ok("probe: network error → transient, never throws",
      probe.ok === false && probe.reason === "transient");

  // ── describeSaIdentity + the probe's identity suffix ──
  // A play-api-rejected failure must NAME the key it used (client_email +
  // key-id prefix) so a wrong-account / rotated-key mismatch is visible in
  // the hourly-monitor rollup itself, instead of needing a Secret Manager
  // dive to learn which identity Google rejected.
  const idSa = JSON.stringify({
    client_email: "probe-sa@examsprepzambia.iam.gserviceaccount.com",
    private_key: "pk-test-placeholder",
    private_key_id: "abcdef0123456789",
  });
  ok("describeSaIdentity → email + 8-char key-id prefix",
      describeSaIdentity(idSa) ===
      "probe-sa@examsprepzambia.iam.gserviceaccount.com, key abcdef01…");
  ok("describeSaIdentity: no private_key_id → email alone",
      describeSaIdentity(JSON.stringify({client_email: "a@b.iam.gserviceaccount.com"})) ===
      "a@b.iam.gserviceaccount.com");
  ok("describeSaIdentity: unparseable JSON → empty string",
      describeSaIdentity("not-json") === "");
  ok("describeSaIdentity: no client_email → empty string",
      describeSaIdentity("{}") === "");

  probe = await probePlayConfig({
    saJson: idSa,
    getToken: async () => "tok",
    fetchImpl: async () => ({status: 401}),
  });
  ok("probe: play-api-rejected names the SA identity it used",
      probe.ok === false && probe.reason === "play-api-rejected" &&
      probe.message.includes(
          "[SA in secret: probe-sa@examsprepzambia.iam.gserviceaccount.com, key abcdef01…]"));

  probe = await probePlayConfig({
    saJson: idSa,
    getToken: async () => "tok",
    fetchImpl: async () => { throw new Error("socket hang up"); },
  });
  ok("probe: transient failure also names the SA identity",
      probe.ok === false && probe.reason === "transient" &&
      /\[SA in secret: probe-sa@/.test(probe.message));

  probe = await probePlayConfig({
    saJson: "x",
    getToken: async () => { throw new PlayConfigError("invalid_grant", "token-fetch-failed"); },
  });
  ok("probe: unparseable secret → failure message carries no identity suffix",
      probe.ok === false && !probe.message.includes("[SA in secret:"));


  // ── Consent gate (a guardian-denied account must not be granted) ─────
  // A stand-in with HttpsError's shape (code + details). The real class lives
  // in functions/node_modules, which the root-install coverage job doesn't
  // have, and the code under test reads only `.code` and `.details.reason`.
  class HttpsError extends Error {
    constructor(code, message, details) {
      super(message);
      this.code = code;
      this.details = details;
    }
  }
  const gated = (assertMayPurchase, extra = {}) => verifyAndApplyPurchase({
    uid: "u1", purchaseToken: TOKEN, db, nowMs: NOW, assertMayPurchase,
    activate: async (args) => {
      activateCalls.push(args);
      return {ok: true, activated: true};
    },
    fetchSubscription: async () => playBody(),
    acknowledge: async (args) => { ackCalls.push(args); },
    ...extra,
  });

  reset();
  store["users/u1"] = {};
  const consentActivationsBefore = activateCalls.length;
  const consentAcksBefore = ackCalls.length;
  r = await gated(async () => {
    throw new HttpsError("permission-denied", "Your account needs a guardian.", {reason: "consent-denied"});
  });
  ok("guardian-denied account → consent_denied", r.status === "consent_denied");
  ok("consent_denied carries the reason", r.reason === "consent-denied");
  ok("consent_denied → zero activations", activateCalls.length === consentActivationsBefore);
  ok("consent_denied → purchase left UNACKNOWLEDGED (Google auto-refunds)", ackCalls.length === consentAcksBefore);
  ok("consent_denied → no payment doc created",
      !Object.keys(store).some((key) => key.startsWith("payments/")));

  reset();
  store["users/u1"] = {};
  let threw = null;
  try {
    await gated(async () => { throw new HttpsError("unavailable", "lookup failed", {reason: "lookup-failed"}); });
  } catch (err) { threw = err; }
  ok("a consent LOOKUP failure is not a refusal — it rethrows so the client retries",
      threw && threw.code === "unavailable");
  ok("lookup failure → nothing granted", !Object.keys(store).some((key) => key.startsWith("payments/")));

  reset();
  store["users/u1"] = {};
  const seen = [];
  r = await gated(async (who) => { seen.push(who); });
  ok("an approved/adult account is granted as before", r.status === "active");
  ok("the PAYER's uid is the one checked", seen.length === 1 && seen[0] === "u1");

  // An expire/noop verification is not a purchase: the gate must not run.
  reset();
  store["users/u1"] = {};
  let gateCalled = false;
  await gated(async () => { gateCalled = true; }, {
    fetchSubscription: async () => playBody({state: "SUBSCRIPTION_STATE_EXPIRED"}),
  });
  ok("a non-grant verification never consults the consent gate", gateCalled === false);

  console.log(`\n${passed} passed`);
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
