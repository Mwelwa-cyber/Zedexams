/**
 * The backup Claude account: when a failed request is sent to it, when it must
 * not be, and that nothing changes when no backup key is saved. No test here
 * reaches the network, so none spends credit.
 *
 * Run: node functions/anthropicBackup.test.js
 */
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const {anthropicFetch} = require("./anthropicFetch");
const {
  BACKUP_SECRET, backupReason, getBackupKey, recordBackupUse, tryBackup,
} = require("./anthropicBackup");

const URL_ = "https://api.anthropic.com/v1/messages";
const MAIN = "KEY-MAIN";
const BACKUP = "KEY-BACKUP";
const err = (type, message, details) => ({type: "error", error: {type, message, details}});
const reply = (status, body = {}) => new Response(JSON.stringify(body), {status});
const LOW_CREDIT = err("invalid_request_error",
  "Your credit balance is too low to access the Anthropic API. Please go to Plans & Billing.");
const OWN_LIMIT = err("invalid_request_error",
  "You have reached your specified API usage limits. You will regain access on 2027-01-01 at 00:00 UTC.");

let passed = 0;
async function test(name, fn) {
  await fn();
  passed += 1;
  console.log(`  ok  ${name}`);
}

/** Replace fetch; `answers` maps the key used to a Response factory. */
async function withFetch(answers, fn) {
  const real = global.fetch;
  const sent = [];
  global.fetch = async (url, init) => {
    const key = init.headers["x-api-key"];
    sent.push({url, key, init});
    return answers[key]();
  };
  try {
    return await fn(sent);
  } finally {
    global.fetch = real;
  }
}
async function withBackupKey(fn) {
  process.env[BACKUP_SECRET] = BACKUP;
  try {
    return await fn();
  } finally {
    delete process.env[BACKUP_SECRET];
  }
}
const init = () => ({
  method: "POST",
  headers: {"x-api-key": MAIN, "anthropic-version": "2023-06-01"},
  body: JSON.stringify({model: "claude-sonnet-4-6", max_tokens: 5, messages: []}),
});
const call = (opts) => anthropicFetch(URL_, init(), {maxRetries: 0, ...opts});

(async () => {
  await test("tried when the key, the money or the service fails", () => {
    assert.equal(backupReason(401, err("authentication_error", "invalid x-api-key")), "key_rejected");
    assert.equal(backupReason(402, err("billing_error", "x")), "billing");
    assert.equal(backupReason(400, LOW_CREDIT), "billing");
    assert.equal(backupReason(400, OWN_LIMIT), "spend_limit");
    assert.equal(backupReason(400, err("invalid_request_error",
      "You have reached your specified workspace API usage limits.")), "spend_limit");
    assert.equal(backupReason(529, null), "overloaded");
    assert.equal(backupReason(500, null), "server_error");
  });

  await test("not tried for the request's own errors", () => {
    assert.equal(backupReason(400, err("invalid_request_error", "max_tokens: Field required")), null);
    for (const status of [404, 413, 422, 504]) assert.equal(backupReason(status, null), null);
  });

  await test("not tried to get past Anthropic's own limits or a hold", () => {
    assert.equal(backupReason(429, err("rate_limit_error", "slow down")), null);
    assert.equal(backupReason(429, err("rate_limit_error", "You have reached your API usage limits",
      {error_code: "enforced_spend_limit_reached"})), null);
    assert.equal(backupReason(403, err("permission_error", "x")), null);
    assert.equal(backupReason(400, err("invalid_request_error", "x", {error_code: "organization_on_hold"})), null);
    assert.equal(backupReason(401, err("authentication_error", "This organization has been disabled.")), null);
  });

  await test("the same request goes once to the backup, with only the key changed", () =>
    withBackupKey(() => withFetch({
      [MAIN]: () => reply(400, LOW_CREDIT),
      [BACKUP]: () => reply(200, {id: "from-backup"}),
    }, async (sent) => {
      const res = await call();
      assert.equal((await res.json()).id, "from-backup");
      assert.deepEqual(sent.map((s) => s.key), [MAIN, BACKUP]);
      assert.equal(sent[1].init.body, sent[0].init.body);
      assert.equal(sent[1].init.headers["anthropic-version"], "2023-06-01");
      assert.equal(sent[0].init.headers["x-api-key"], MAIN, "the main request is not altered");
    })));

  await test("a bad request is sent once, and the caller can still read its error", () =>
    withBackupKey(() => withFetch({
      [MAIN]: () => reply(400, err("invalid_request_error", "bad tool schema")),
    }, async (sent) => {
      const res = await call();
      assert.equal(res.status, 400);
      assert.equal((await res.json()).error.message, "bad tool schema");
      assert.equal(sent.length, 1);
    })));

  await test("a rate limit keeps today's behaviour", () =>
    withBackupKey(() => withFetch({[MAIN]: () => reply(429)}, async (sent) => {
      assert.equal((await call()).status, 429);
      assert.equal(sent.length, 1);
    })));

  await test("no backup key: the main account's answer, one request, no other call", () =>
    withFetch({[MAIN]: () => reply(401, err("authentication_error", "invalid x-api-key"))}, async (sent) => {
      const res = await call();
      assert.equal(res.status, 401);
      assert.equal((await res.json()).error.message, "invalid x-api-key");
      assert.equal(sent.length, 1);
    }));

  await test("the backup fails too: the main account's error is what the caller sees", () =>
    withBackupKey(() => withFetch({
      [MAIN]: () => reply(402, err("billing_error", "main")),
      [BACKUP]: () => reply(401, err("authentication_error", "backup")),
    }, async (sent) => {
      const res = await call();
      assert.equal(res.status, 402);
      assert.equal((await res.json()).error.message, "main");
      assert.equal(sent.length, 2, "one try each");
    })));

  await test("a health check of the main account never answers from the backup", () =>
    withBackupKey(() => withFetch({[MAIN]: () => reply(401)}, async (sent) => {
      assert.equal((await call({backup: false})).status, 401);
      assert.equal(sent.length, 1);
    })));

  await test("the same key saved twice is not tried twice", () =>
    withFetch({}, async (sent) => {
      const res = await tryBackup({url: URL_, request: init(), res: reply(401), label: "t"},
        {getBackupKey: async () => MAIN});
      assert.equal(res, null);
      assert.equal(sent.length, 0);
    }));

  await test("each use is noted, served or not, and the key is never logged", () =>
    withFetch({[BACKUP]: () => reply(200)}, async () => {
      const notes = [];
      const lines = [];
      const realWarn = console.warn;
      console.warn = (...a) => lines.push(a.join(" "));
      try {
        await tryBackup({url: URL_, request: init(), res: reply(529), label: "t"},
          {getBackupKey: async () => BACKUP, record: async (n) => notes.push(n)});
      } finally {
        console.warn = realWarn;
      }
      assert.deepEqual(notes, [{reason: "overloaded", served: true, label: "t"}]);
      assert.ok(lines.length > 0 && !lines.join("\n").includes("KEY-"));
    }));

  await test("a note that cannot be saved never breaks the answer", async () => {
    const down = {doc: () => ({set: async () => {
      throw new Error("down");
    }})};
    await recordBackupUse({reason: "billing", served: true, label: "t", db: down});
  });

  const DEPLOYED = {K_SERVICE: "fn", GCLOUD_PROJECT: "p"};
  const secret = (value) => async () => ({ok: true, status: 200, json: async () => ({
    payload: {data: Buffer.from(value).toString("base64")},
  })});
  const accessToken = async () => "token";

  await test("outside a deployed function Secret Manager is never asked", async () => {
    const fetchImpl = async () => assert.fail("asked");
    for (const env of [{}, {GCLOUD_PROJECT: "p"}, {...DEPLOYED, FUNCTIONS_EMULATOR: "true"}]) {
      assert.equal(await getBackupKey({env, fetchImpl, accessToken}), null);
    }
  });

  await test("no secret, no access, or Google down all mean: no backup", async () => {
    const opts = {env: DEPLOYED, accessToken, fresh: true};
    for (const status of [403, 404, 500]) {
      assert.equal(await getBackupKey({...opts, fetchImpl: async () => ({ok: false, status})}), null);
    }
    assert.equal(await getBackupKey({...opts, fetchImpl: async () => {
      throw new Error("offline");
    }}), null);
  });

  await test("the saved key is trimmed, kept for a while, then read again", async () => {
    let reads = 0;
    const from = (value) => (...a) => {
      reads += 1;
      return secret(value)(...a);
    };
    const opts = {env: DEPLOYED, accessToken};
    assert.equal(await getBackupKey({...opts, fresh: true, now: 0, fetchImpl: from(" k1\n")}), "k1");
    assert.equal(await getBackupKey({...opts, now: 60_000, fetchImpl: from("k2")}), "k1");
    assert.equal(reads, 1);
    assert.equal(await getBackupKey({...opts, now: 11 * 60_000, fetchImpl: from("k2")}), "k2");
  });

  await test("no function binds the backup key: an unset one would fail every deploy", () => {
    const offenders = [];
    const walk = (dir) => {
      for (const e of fs.readdirSync(dir, {withFileTypes: true})) {
        if (e.name === "node_modules" || e.name.startsWith(".")) continue;
        const full = path.join(dir, e.name);
        if (e.isDirectory()) walk(full);
        else if (e.name.endsWith(".js") && !e.name.endsWith(".test.js") &&
          /defineSecret\(\s*(["'`]ANTHROPIC_BACKUP|BACKUP_SECRET)/.test(fs.readFileSync(full, "utf8"))) offenders.push(full);
      }
    };
    walk(__dirname);
    assert.deepEqual(offenders, []);
  });

  console.log(`\n${passed} passed`);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
