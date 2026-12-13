"use strict";

/**
 * The page behind the "Stop these emails" link in Posta's emails.
 *
 * Server-rendered and script-free, like the guardian consent pages: it has to
 * open on a cheap phone from a mail app. Opening the link changes nothing —
 * mail scanners follow links on their own — so the page shows one button that
 * POSTs back. Pure string building, no I/O.
 */

const {escapeHtml: esc, UNSUBSCRIBE_PATH} = require("./emailAgentCore");

const STYLE = `
  body{margin:0;background:#f6f7f9;font-family:Arial,Helvetica,sans-serif;color:#1f2937}
  .wrap{max-width:520px;margin:0 auto;padding:32px 16px}
  .brand{font-weight:800;font-size:1.25rem;color:#0f766e;margin-bottom:16px}
  .card{background:#fff;border:1px solid #e5e7eb;border-radius:14px;padding:22px}
  h1{font-size:1.25rem;margin:0 0 10px}
  p{line-height:1.5}
  button{background:#0f766e;color:#fff;border:0;border-radius:10px;padding:12px 18px;font-size:1rem;font-weight:700;cursor:pointer}
  .muted{color:#6b7280;font-size:.9rem}
  a{color:#0f766e;font-weight:600}
`;

function page(title, body) {
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow">
<title>${esc(title)} — ZedExams</title>
<style>${STYLE}</style></head><body><div class="wrap">
<div class="brand">ZedExams</div>
<div class="card">${body}</div>
</div></body></html>`;
}

/**
 * @param {'confirm'|'done'|'invalid'|'tooMany'|'error'} state
 * @param {{token?: string}} [opts]
 */
function unsubscribePage(state, {token} = {}) {
  if (state === "confirm") {
    return page("Stop emails", `
<h1>Stop emails from ZedExams?</h1>
<p>We will stop sending you welcome, reminder and news emails. You will still get
   emails you ask for, like password resets and payment receipts.</p>
<form method="POST" action="${UNSUBSCRIBE_PATH}">
  <input type="hidden" name="t" value="${esc(token || "")}">
  <button type="submit">Stop these emails</button>
</form>
<p class="muted">Changed your mind later? Learners can turn email back on in Settings, under Notifications. Anyone can also reply to one of our emails and ask us to.</p>`);
  }
  if (state === "done") {
    return page("Emails stopped", `
<h1>Done. We will not send these emails any more.</h1>
<p class="muted">Changed your mind? Learners can turn email back on in Settings, under Notifications. Anyone can also reply to one of our emails and ask us to.</p>
<p><a href="https://zedexams.com/">Go to ZedExams</a></p>`);
  }
  if (state === "tooMany") {
    return page("Please wait", "<h1>Please try again in a minute.</h1>");
  }
  if (state === "error") {
    return page("Something went wrong", "<h1>Something went wrong.</h1><p>Please try the link again in a few minutes.</p>");
  }
  return page("Link not valid", `
<h1>This link is not valid.</h1>
<p>It may have been copied wrongly. Learners can turn emails off in Settings, under Notifications, and anyone can reply to one of our emails to ask us to stop.</p>`);
}

module.exports = {unsubscribePage};
