/**
 * The password-reset email says when the reset was asked for, on what kind of
 * device, and whether whoever asked was signed in to the account
 * (functions/passwordResetEmailCore.js); the callable passes in the request's
 * own headers and verified sign-in.
 *
 * The property worth pinning hardest: nothing a caller typed into a header is
 * ever printed. The endpoint is public and the email goes to someone else.
 */
const assert = require("node:assert/strict");
const {
  buildPasswordResetEmailHtml,
  buildPasswordResetEmailText,
  describePasswordResetRequest,
} = require("./passwordResetEmailCore");
const {buildMessagingHandlers} = require("./messagingHandlers");

let passed = 0;
function ok(name, value) {
  assert.ok(value, name);
  passed += 1;
}

const UA = {
  androidPhone: "Mozilla/5.0 (Linux; Android 14; SM-A146P) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36",
  androidApp: "Mozilla/5.0 (Linux; Android 14; SM-A146P; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/140.0.0.0 Mobile Safari/537.36",
  androidTablet: "Mozilla/5.0 (Linux; Android 13; SM-X200) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36",
  windows: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36",
  edge: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36 Edg/140.0.0.0",
  iphone: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1",
  ipad: "Mozilla/5.0 (iPad; CPU OS 12_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/12.1 Mobile/15E148 Safari/604.1",
  mac: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15",
};
const device = (ua, origin = "https://zedexams.com") =>
  describePasswordResetRequest({headers: {"user-agent": ua, origin}}).device;

assert.equal(device(UA.androidPhone), "Chrome on an Android phone");
assert.equal(device(UA.androidApp, "https://localhost"), "ZedExams app on an Android phone");
assert.equal(device(UA.androidTablet), "Chrome on an Android tablet");
assert.equal(device(UA.windows), "Chrome on a Windows computer");
assert.equal(device(UA.edge), "Edge on a Windows computer");
assert.equal(device(UA.iphone), "Safari on an iPhone");
assert.equal(device(UA.ipad), "Safari on an iPad");
assert.equal(device(UA.mac), "Safari on a Mac");
assert.equal(device("curl/8.5.0"), "An automated tool");
passed += 9;

// Another app's built-in browser is a WebView too; only our origin is the app.
assert.equal(device(UA.androidApp), "Chrome on an Android phone");
// A computer running the site locally is not the app.
assert.equal(device(UA.windows, "https://localhost"), "Chrome on a Windows computer");
passed += 2;

for (const bad of [undefined, "", "x", ["a"], 7]) {
  assert.equal(device(bad), "Unknown device");
  passed += 1;
}
assert.equal(describePasswordResetRequest().device, "Unknown device");
passed += 1;

// 24-hour clock, Zambian time (UTC+2), including the hour after midnight.
const timeAt = (iso) => describePasswordResetRequest({at: new Date(iso)}).time;
assert.equal(timeAt("2026-12-21T20:45:00Z"), "21 December 2026, 22:45 (Zambian time)");
assert.equal(timeAt("2026-12-21T22:05:00Z"), "22 December 2026, 00:05 (Zambian time)");
passed += 2;

// Anything but a definite yes reads as "No": never claim a sign-in unproved.
const signedInLine = (signedIn) => describePasswordResetRequest({signedIn}).signedIn;
const NOT_SIGNED_IN = "No, only your email address was entered";
assert.equal(signedInLine(true), "Yes");
for (const other of [false, undefined, null, "true", 1]) {
  assert.equal(signedInLine(other), NOT_SIGNED_IN);
  passed += 1;
}
passed += 1;

// Not a real address: the builders print whatever link they are given.
const link = "RESET-LINK-FOR-TEST";
const info = describePasswordResetRequest({
  headers: {"user-agent": UA.androidApp, "origin": "https://localhost"},
  at: new Date("2026-12-21T20:45:00Z"),
});
const html = buildPasswordResetEmailHtml({resetLink: link, recipientEmail: "a@example.com", requestInfo: info});
const text = buildPasswordResetEmailText({resetLink: link, requestInfo: info});
for (const [name, body] of [["html", html], ["text", text]]) {
  ok(`${name}: time`, body.includes("21 December 2026, 22:45 (Zambian time)"));
  ok(`${name}: device`, body.includes("ZedExams app on an Android phone"));
  ok(`${name}: link`, body.includes(link));
}
ok("no info → no empty lines about it", !/Asked for|Device|Signed in|undefined/.test(
    buildPasswordResetEmailHtml({resetLink: link, recipientEmail: "a@example.com"}) +
    buildPasswordResetEmailText({resetLink: link})));

// ── the callable passes its own request's headers, and nothing raw escapes ──
const nodemailerPath = (() => {
  try {
    return require.resolve("nodemailer");
  } catch {
    return null;
  }
})();

async function sendWith(headers, extra = {}) {
  const sent = [];
  // `test:all` runs without functions/node_modules, so nodemailer is stubbed
  // by name rather than loaded.
  const Module = require("node:module");
  const realLoad = Module._load;
  Module._load = function(id, ...rest) {
    if (id === "nodemailer" || (nodemailerPath && id === nodemailerPath)) {
      return {createTransport: () => ({sendMail: async (m) => sent.push(m)})};
    }
    return realLoad.call(this, id, ...rest);
  };
  try {
    const handlers = buildMessagingHandlers({
      HttpsError: Error,
      getAuth: () => ({
        getUserByEmail: async () => ({uid: "u1"}),
        generatePasswordResetLink: async () => link,
      }),
      getFirestore: () => ({}),
      buildPasswordResetEmailHtml,
      buildPasswordResetEmailText,
      cleanString: (v, max) => String(v ?? "").trim().slice(0, max),
      crypto: require("node:crypto"),
      describePasswordResetRequest,
      emailSmtpPassword: {value: () => "x"},
      emailSmtpUser: {value: () => "login@example.com"},
      passwordResetDayKey: () => "2026-12-21",
      passwordResetRateLimitKeys: () => [],
      passwordResetRateLimited: async () => false,
      refundPasswordResetAttempt: async () => {},
      resolvePasswordResetContinueUrl: () => "https://zedexams.com/login",
      supportMailHeaders: () => ({}),
    });
    await handlers.sendPasswordResetEmail({
      data: {email: "a@example.com", ...extra.data},
      rawRequest: {ip: "192.0.2.1", headers},
      auth: extra.auth,
    });
  } finally {
    Module._load = realLoad;
  }
  assert.equal(sent.length, 1);
  return sent[0];
}

(async () => {
  const mail = await sendWith({"user-agent": UA.windows, "origin": "https://zedexams.com"});
  ok("handler: device reaches the text", mail.text.includes("Device: Chrome on a Windows computer"));
  ok("handler: device reaches the html", mail.html.includes("Chrome on a Windows computer"));

  const hostile = "<a href='https://evil.test'>Your account is locked</a> Chrome/1 Windows NT";
  const attacked = await sendWith({"user-agent": hostile, "origin": "https://evil.test"});
  ok("handler: caller's words never reach the email",
      !/evil\.test|account is locked/.test(attacked.text + attacked.html));
  ok("handler: no internet address in the email", !(attacked.text + attacked.html).includes("192.0.2.1"));

  const bare = await sendWith(undefined);
  ok("handler: missing headers still send", bare.text.includes("Device: Unknown device"));

  // ── signed in to this account, or not ──
  const bodies = (m) => [m.text, m.html.replace(/<\/?strong>/g, "")];
  const says = (m, line) => bodies(m).every((b) => b.includes(`Signed in to your account: ${line}`));
  ok("handler: signed in to this account", says(await sendWith({}, {auth: {uid: "u1"}}), "Yes"));
  ok("handler: signed out", says(await sendWith({}), NOT_SIGNED_IN));
  ok("handler: signed in to a different account is a no",
      says(await sendWith({}, {auth: {uid: "someone-else"}}), NOT_SIGNED_IN));
  ok("handler: a caller cannot claim it in the request's data",
      says(await sendWith({}, {data: {signedIn: true, uid: "u1", auth: {uid: "u1"}}}), NOT_SIGNED_IN));

  console.log(`passwordResetEmail: ${passed} checks passed`);
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
