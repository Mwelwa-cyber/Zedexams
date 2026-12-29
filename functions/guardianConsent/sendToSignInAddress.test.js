"use strict";

/**
 * sendGuardianConsent when the learner signed up with a grown-up's address.
 *
 * What must hold: the message only ever goes to the address on the learner's
 * own Auth account, a claim cannot be used to get round the "this is your own
 * contact" refusal, and only a yes given from that inbox confirms the address.
 *
 * Plain `node` script. Run: node functions/guardianConsent/sendToSignInAddress.test.js
 */

const assert = require("node:assert");

try {
  require.resolve("firebase-functions/v2/https");
} catch (_e) {
  console.log("sendToSignInAddress: skipped — firebase-functions not installed (root-deps run).");
  process.exit(0);
}

process.env.EMAIL_SMTP_USER = "mail@zedexams.test";
process.env.EMAIL_SMTP_PASSWORD = "not-a-real-one";

// Everything outside the handler, replaced before it is loaded.
let world;
const firestore = require("firebase-admin/firestore");
const authModule = require("firebase-admin/auth");
const stub = (mod, name, value) => Object.defineProperty(mod, name, {value, configurable: true});
stub(firestore, "getFirestore", () => world.db);
stub(authModule, "getAuth", () => world.auth);
require("nodemailer").createTransport = () => ({
  sendMail: async (mail) => {
    if (world.smtpDown) throw new Error("smtp down");
    world.sent.push(mail);
  },
});
const {sendGuardianConsent} = require("./index");

function merge(into, patch) {
  const out = {...into};
  for (const [k, v] of Object.entries(patch)) {
    const plain = v && typeof v === "object" && Object.getPrototypeOf(v) === Object.prototype;
    out[k] = plain ? merge(out[k] || {}, v) : v;
  }
  return out;
}

function setUp({email = "Mum@Family.zm", emailVerified = false, guardian = {consentStatus: "pending", contact: ""}, others = []} = {}) {
  const user = {role: "learner", displayName: "Chanda Banda", email: email.toLowerCase(), guardian};
  world = {user, requests: [], sent: [], confirmed: 0, smtpDown: false};
  const userRef = {
    kind: "user",
    get: async () => ({exists: true, data: () => world.user}),
    set: async (data) => { world.user = merge(world.user, data); },
    update: async (data) => { world.user = merge(world.user, data); },
  };
  world.db = {
    doc: () => userRef,
    collection: (name) => ({
      doc: () => ({kind: name}),
      where: () => ({limit: () => ({get: async () => ({
        docs: others.map((data, i) => ({id: `other${i}`, data: () => data})),
      })})}),
    }),
    // The rate limiter's transactions reject here; the handler lets them pass.
    runTransaction: async (fn) => fn({
      get: async (ref) => {
        if (ref.kind !== "user") throw new Error("not modelled");
        return {exists: true, data: () => world.user};
      },
      set: (ref, data) => {
        if (ref.kind === "user") world.user = merge(world.user, data);
        else world.requests.push(data);
      },
    }),
  };
  const account = {email, emailVerified};
  world.auth = {
    getUser: async () => account,
    updateUser: async (_uid, patch) => { world.confirmed += 1; Object.assign(account, patch); },
  };
}

const call = (data) => sendGuardianConsent.run({auth: {uid: "u1"}, data, rawRequest: {headers: {}}});

let passed = 0;
async function test(name, fn) {
  await fn();
  passed += 1;
  console.log(`  ✓ ${name}`);
}

(async () => {
  await test("one message goes to the address on the account, whatever the request says", async () => {
    setUp();
    const r = await call({signInAddress: true, contact: "stranger@else.zm", channel: "email"});
    assert.strictEqual(r.sent, "email");
    assert.strictEqual(world.sent.length, 1);
    assert.strictEqual(world.sent[0].to, "mum@family.zm");
    assert.match(world.sent[0].text, /told us it is yours/);
    assert.match(world.sent[0].text, /stays closed until you approve it/);
    assert.strictEqual(world.requests[0].sharedAddress, true);
    assert.strictEqual(world.requests[0].closed, true);
    assert.strictEqual(world.user.guardian.sharedAddress, true);
    assert.strictEqual(world.user.guardian.consentStatus, "pending");
    assert.strictEqual(world.confirmed, 0, "asking confirms nothing");
  });

  await test("a Google account is asked the same way, but it is not closed", async () => {
    setUp({emailVerified: true});
    await call({signInAddress: true});
    assert.strictEqual(world.requests[0].closed, false);
    assert.ok(!/stays closed/.test(world.sent[0].text));
  });

  await test("a learner from before parents were asked can say so too, and hears the same words", async () => {
    setUp({emailVerified: true, guardian: undefined});
    delete world.user.guardian;
    await call({signInAddress: true});
    assert.strictEqual(world.sent[0].to, "mum@family.zm");
    assert.match(world.sent[0].text, /told us it is yours/);
    assert.match(world.sent[0].text, /TO APPROVE/);
  });

  await test("typing your own address as a grown-up's is still refused", async () => {
    setUp();
    await assert.rejects(call({contact: "mum@family.zm", channel: "email"}), /your own contact/);
    assert.strictEqual(world.sent.length, 0);
  });

  await test("the first answer stands: no switching after naming somebody else", async () => {
    setUp({guardian: {consentStatus: "pending", contact: "dad@family.zm", contactKey: "dad@family.zm", channel: "email"}});
    await assert.rejects(call({signInAddress: true}), /already gave us/);
    assert.strictEqual(world.sent.length, 0);
  });

  const waited = {consentStatus: "pending", contact: "mum@family.zm", contactKey: "mum@family.zm", channel: "email",
    sharedAddress: true, sendCount: 1, sendTotal: 1, lastSentAt: {toDate: () => new Date(Date.now() - 60 * 60 * 1000)}};

  await test("sending again keeps to the same address and the same words", async () => {
    for (const data of [{}, {signInAddress: true}, {contact: "mum@family.zm", channel: "email"}]) {
      setUp({guardian: {...waited}});
      await call(data);
      assert.strictEqual(world.sent[0].to, "mum@family.zm");
      assert.strictEqual(world.requests[0].sharedAddress, true);
    }
  });

  await test("naming a different grown-up later is an ordinary request again", async () => {
    setUp({guardian: {...waited}});
    await call({contact: "aunt@family.zm", channel: "email"});
    assert.strictEqual(world.sent[0].to, "aunt@family.zm");
    assert.ok(!("sharedAddress" in world.requests[0]));
    assert.strictEqual(world.user.guardian.sharedAddress, false);
  });

  await test("a message that never left does not make the next try wait", async () => {
    setUp();
    world.smtpDown = true;
    await assert.rejects(call({signInAddress: true}), /could not send/);
    world.smtpDown = false;
    await call({signInAddress: true});
    assert.strictEqual(world.sent.length, 1);
  });

  const yes = (evidence) => ({consentStatus: "granted", contact: "mum@family.zm", channel: "email", sharedAddress: true, evidence});

  await test("asking again after a yes from that inbox finishes confirming it", async () => {
    setUp({guardian: yes({via: "link", sharedAddress: true})});
    assert.strictEqual((await call({signInAddress: true})).alreadyGranted, true);
    assert.strictEqual(world.confirmed, 1);
    assert.strictEqual(world.sent.length, 0);
  });

  await test("a yes from this phone, or from a payment, confirms no address", async () => {
    for (const evidence of [{via: "same_device"}, {via: "payment"}, {via: "link"}]) {
      setUp({guardian: yes(evidence)});
      await call({signInAddress: true});
      assert.strictEqual(world.confirmed, 0, JSON.stringify(evidence));
    }
  });

  await test("a brother or sister may name the parent's address once it is approved", async () => {
    const sibling = (guardian) => ({role: "learner", email: "mum@family.zm", guardian});
    const ask = () => call({contact: "mum@family.zm", channel: "email"});
    setUp({email: "own@child.zm", others: [sibling(yes({via: "link", sharedAddress: true}))]});
    await ask();
    assert.strictEqual(world.sent[0].to, "mum@family.zm");
    for (const guardian of [undefined, {...waited}, yes({via: "link"})]) {
      setUp({email: "own@child.zm", others: [sibling(guardian)]});
      await assert.rejects(ask(), /already learns on ZedExams/);
    }
  });

  console.log(`\nsendToSignInAddress: ${passed} passed`);
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
