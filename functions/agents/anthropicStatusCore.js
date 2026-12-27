// The last answer of the AI test on the AI agents page. No Firebase import, so
// its test runs where the functions packages are not installed (CI).
// The ping is a paid message. Opening the page reads the last answer; it is
// asked again when that is over an hour old, when it was a failure (so a
// recovered service is not shown as down for an hour), or on Refresh.
const PING_KEEP_MS = 60 * 60 * 1000;
const PING_DOC = "opsMonitorState/anthropicPing";

async function anthropicStatus({fresh, ping, db, now = Date.now(), doc = PING_DOC}) {
  const ref = db.doc(doc);
  if (!fresh) {
    const snap = await ref.get().catch(() => null);
    const last = snap && snap.exists ? snap.data() : null;
    if (last && last.ok && now - Number(last.checkedAt || 0) < PING_KEEP_MS) return last;
  }
  const result = {model: null, error: null, ...(await ping()), checkedAt: now};
  await ref.set(result).catch((err) => console.warn("[platformHealth] ping not kept", err && err.message));
  return result;
}

module.exports = {anthropicStatus};
