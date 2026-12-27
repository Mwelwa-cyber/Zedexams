/**
 * Pure, dependency-free core for the Meta WhatsApp inbound webhook.
 *
 * Split out from metaWhatsApp.js (which pulls firebase-functions/params for the
 * secrets) so this logic unit-tests under plain `node` with NO Firebase deps —
 * the same pattern as visualSafetyCore.js. Only Node built-ins (crypto) here.
 *
 * metaWhatsApp.js re-exports these and adds the secret-reading wrappers.
 */

const crypto = require("crypto");

/**
 * GET webhook verification handshake (pure). Meta calls the webhook with
 * `?hub.mode=subscribe&hub.verify_token=<token>&hub.challenge=<nonce>` when you
 * subscribe; echo `hub.challenge` ONLY when mode is `subscribe` and the token
 * matches the expected verify token.
 *
 * @param {Object} args
 * @param {Object} args.query          The request query map.
 * @param {string} args.expectedToken  META_WHATSAPP_VERIFY_TOKEN value.
 * @returns {{ok: boolean, challenge?: string, reason?: string}}
 */
function verifyWebhookSubscriptionMatch({query, expectedToken}) {
  if (!expectedToken) return {ok: false, reason: "verify-token-not-configured"};
  const mode = query?.["hub.mode"];
  const token = query?.["hub.verify_token"];
  const challenge = query?.["hub.challenge"];
  if (mode !== "subscribe") return {ok: false, reason: "bad-mode"};
  if (String(token == null ? "" : token) !== String(expectedToken)) {
    return {ok: false, reason: "bad-verify-token"};
  }
  return {ok: true, challenge: String(challenge == null ? "" : challenge)};
}

/**
 * Validate Meta's `X-Hub-Signature-256` header against the raw request body
 * using HMAC-SHA256 keyed with the app secret. Constant-time compare; returns
 * false (fail-closed) on any malformed input.
 *
 * @param {Object} args
 * @param {Buffer|string} args.rawBody
 * @param {string} args.signature   The `sha256=...` header value.
 * @param {string} args.appSecret   META_WHATSAPP_APP_SECRET.
 * @returns {boolean}
 */
function verifyWebhookSignature({rawBody, signature, appSecret}) {
  if (!appSecret || !signature || rawBody == null) return false;
  const sig = String(signature).trim();
  const prefix = "sha256=";
  if (!sig.startsWith(prefix)) return false;
  const provided = sig.slice(prefix.length);
  if (!/^[0-9a-fA-F]{64}$/.test(provided)) return false;

  const body = Buffer.isBuffer(rawBody) ? rawBody : Buffer.from(String(rawBody), "utf8");
  const expected = crypto.createHmac("sha256", appSecret).update(body).digest("hex");

  const a = Buffer.from(provided.toLowerCase(), "hex");
  const b = Buffer.from(expected, "hex");
  if (a.length !== b.length) return false;
  try {
    return crypto.timingSafeEqual(a, b);
  } catch (_e) {
    return false;
  }
}

/**
 * A WhatsApp user id ("ZM.13491208655302741918"). Meta sends it with every
 * message, and since usernames came to WhatsApp it can be the ONLY address a
 * message carries: the phone number is left out for a person who uses a
 * username and has not been in touch lately. It must be used whole.
 */
const WHATSAPP_USER_ID = /^[A-Z]{2}\.(?:ENT\.)?[A-Za-z0-9]{1,128}$/;
const isWhatsAppUserId = (id) => WHATSAPP_USER_ID.test(String(id || ""));

/** Who a message is from: the phone number (digits), else the user id, else "". */
function senderOf(msg) {
  const phone = String(msg?.from || "").replace(/[^\d]/g, "");
  if (phone) return phone;
  return isWhatsAppUserId(msg?.from_user_id) ? msg.from_user_id : "";
}

/** The free-form text message Meta is asked to send, to a number or a user id. */
function buildTextPayload({to, body}) {
  return {
    messaging_product: "whatsapp",
    recipient_type: "individual",
    ...(isWhatsAppUserId(to) ? {recipient: to} : {to}),
    type: "text",
    text: {body: String(body).slice(0, 1600), preview_url: false},
  };
}

/** Every `value` in a webhook body whose change is for `field` (messages: no field needed). */
function changeValues(body, field) {
  const entries = Array.isArray(body?.entry) ? body.entry : [];
  return entries.flatMap((entry) => (Array.isArray(entry?.changes) ? entry.changes : []))
      .filter((change) => !field || change?.field === field)
      .map((change) => change?.value || {});
}

const WORDLESS_TYPES = new Set(["audio", "image", "video", "document"]);

/**
 * Voice messages, photos and files that came with no words. Nobody can read or
 * check them here, so the sender is told to type instead.
 *
 * @param {Object} body  Parsed JSON webhook body.
 * @returns {Array<{from: string, messageId: string, type: string}>}
 */
function parseWordlessMessages(body) {
  return changeValues(body)
      .flatMap((value) => (Array.isArray(value.messages) ? value.messages : []))
      .filter((msg) => WORDLESS_TYPES.has(msg?.type) && !String(msg[msg.type]?.caption || "").trim())
      .map((msg) => ({from: senderOf(msg), messageId: String(msg.id || ""), type: msg.type}))
      .filter((msg) => msg.from);
}

/**
 * Who a person at ZedExams has just written to from the WhatsApp Business app
 * on the phone, when the number is used by the app and by this webhook at the
 * same time. The helper leaves those chats alone for a while.
 *
 * @param {Object} body  Parsed JSON webhook body.
 * @returns {string[]}
 */
function parseStaffReplies(body) {
  const to = changeValues(body, "smb_message_echoes")
      .flatMap((value) => (Array.isArray(value.message_echoes) ? value.message_echoes : []))
      .map((echo) => senderOf({from: echo?.to, from_user_id: echo?.to_user_id}))
      .filter(Boolean);
  return [...new Set(to)];
}

/**
 * Flatten a Meta webhook POST body into the inbound text messages we act on.
 * Meta nests events as entry[].changes[].value.messages[]; the sender's display
 * name lives in the sibling `contacts[]` array. Keeps `text` messages, and the
 * words written under a photo, video or file (`type` says which, so the child
 * safety check sees them and the AI helper, which cannot see the photo, does
 * not). Ignores status callbacks (delivered/read) and media with no words.
 *
 * @param {Object} body  Parsed JSON webhook body.
 * `from` is the phone number, or the WhatsApp user id when Meta gives no number.
 * @returns {Array<{from: string, messageId: string, text: string,
 *                  timestamp: number|null, name: string|null,
 *                  username: string|null, type: string}>}
 */
function parseInboundMessages(body) {
  const out = [];
  const entries = Array.isArray(body?.entry) ? body.entry : [];
  for (const entry of entries) {
    const changes = Array.isArray(entry?.changes) ? entry.changes : [];
    for (const change of changes) {
      const value = change?.value || {};
      const messages = Array.isArray(value.messages) ? value.messages : [];
      if (!messages.length) continue;
      const people = {};
      const contacts = Array.isArray(value.contacts) ? value.contacts : [];
      for (const c of contacts) {
        for (const id of [c?.wa_id, c?.user_id]) if (id) people[id] = c?.profile || {};
      }
      for (const msg of messages) {
        if (!msg) continue;
        const text = String((msg.type === "text" ? msg.text?.body : msg[msg.type]?.caption) || "").trim();
        if (!text) continue;
        const from = senderOf(msg);
        if (!from) continue;
        const who = people[from] || people[msg.from_user_id] || {};
        const tsSec = Number(msg.timestamp);
        out.push({
          from,
          messageId: String(msg.id || ""),
          text,
          timestamp: Number.isFinite(tsSec) ? tsSec * 1000 : null,
          name: who.name || null,
          username: who.username || null,
          type: msg.type,
        });
      }
    }
  }
  return out;
}

module.exports = {
  verifyWebhookSubscriptionMatch,
  verifyWebhookSignature,
  isWhatsAppUserId,
  buildTextPayload,
  parseInboundMessages,
  parseWordlessMessages,
  parseStaffReplies,
};
