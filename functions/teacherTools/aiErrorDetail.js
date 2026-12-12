/**
 * describeAiError — the text stored in `aiGenerations.errorMessage`.
 *
 * Teachers see a friendly HttpsError message ("AI is temporarily unavailable"),
 * which is the SAME string for a retired model (404), a bad key (401), a bad
 * request (400), an overload (529) and a dropped connection. Stored alone it
 * made a failed row undiagnosable. The anthropicClient attaches the real
 * `{status, type, reason}` as `err.details`; this appends it for ops.
 *
 * Admin-only text: never return the result of this to the client.
 */
function describeAiError(err, max = 500) {
  const base = String((err && err.message) || err || "Unknown error");
  const d = err && err.details;
  const parts = [];
  if (d && typeof d === "object") {
    if (d.status != null) parts.push(`status ${d.status}`);
    if (d.type) parts.push(String(d.type));
    if (d.reason) parts.push(String(d.reason));
    if (d.apiMessage) parts.push(String(d.apiMessage).slice(0, 200));
  }
  const text = parts.length ? `${base} [${parts.join(" · ")}]` : base;
  return text.slice(0, max);
}

module.exports = {describeAiError};
