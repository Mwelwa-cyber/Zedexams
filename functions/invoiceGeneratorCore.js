/**
 * functions/invoiceGeneratorCore.js
 *
 * Pure decision/formatting logic behind the MoMo invoice generator — no
 * firebase-admin, pdfkit or nodemailer imports, so it runs under plain
 * `node functions/invoiceGeneratorCore.test.js` (same *Core.js split as
 * aiOperationsCore.js / googlePlayBillingCore.js). The effectful half
 * (PDF rendering, Storage upload, Firestore writes, SMTP send) stays in
 * invoiceGenerator.js, which delegates here.
 *
 * MONEY-ADJACENT: these functions decide the amounts and invoice numbers
 * a paying user reads on their receipt. Do not "improve" formatting here
 * without an owner decision.
 */

const {lusakaDayString} = require("./lusakaTime");

const COMPANY_NAME = "ZedExams";
const COMPANY_TAGLINE = "Zambian CBC exam prep";
const COMPANY_EMAIL = "support@zedexams.com";
const COMPANY_WEBSITE = "https://zedexams.com";
const COMPANY_COUNTRY = "Zambia";

function fmtMoney(amount, currency) {
  return `${currency} ${(Number(amount) || 0).toFixed(2)}`;
}

const PLAY_AMOUNT_TEXT = "Paid through Google Play. See your Google Play receipt.";

/** Google sets and takes the price of a Play payment; we only hold our list price. */
function paidThroughPlay(payment) {
  return payment?.provider === "google_play";
}

/** What was paid, as the buyer may be told it. */
function amountText(payment) {
  return paidThroughPlay(payment) ? PLAY_AMOUNT_TEXT : fmtMoney(payment.amount, payment.currency);
}

/** The "Payment method" line of the receipt. */
function paymentMethodText(payment) {
  return paidThroughPlay(payment) ? "Google Play" : payment.provider || "MTN MoMo";
}

function fmtDate(d) {
  if (!d) return "";
  return new Date(d).toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "long",
    year: "numeric",
    // Cloud Functions run in UTC, where it is still yesterday until 02:00.
    timeZone: "Africa/Lusaka",
  });
}

function shortInvoiceNumber(paymentId) {
  // Friendly invoice number: ZE-YYYYMMDD-{first 6 of payment id}.
  // The payment id alone is 36 chars (uuid) which looks ugly on a
  // PDF; this preserves a one-to-one mapping while reading better
  // for humans.
  const day = lusakaDayString().replace(/-/g, "");
  const tail = String(paymentId || "").replace(/-/g, "").slice(0, 6).toUpperCase();
  return `ZE-${day}-${tail}`;
}

/** Storage location of the generated receipt PDF. */
function invoiceStoragePath(userId, paymentId) {
  return `invoices/${userId}/${paymentId}.pdf`;
}

/**
 * What a top-up bought: "1 extra AI generation". Null for a subscription. A
 * top-up is a one-off credit, so its receipt names no plan and no days.
 */
function topUpLabel(plan) {
  if (plan.kind !== "topup") return null;
  const credits = Math.max(1, Number(plan.credits) || 1);
  return `${credits} extra AI generation${credits === 1 ? "" : "s"}`;
}

/** "Your Premium subscription is active for 30 days.", as text or HTML. */
function purchaseSentence(plan, strong = (s) => s) {
  const topUp = topUpLabel(plan);
  if (topUp) {
    const verb = topUp.endsWith("s") ? "have" : "has";
    return `${strong(topUp)} ${verb} been added to your account.`;
  }
  return `Your ${strong(plan.name)} subscription is active for ${strong(`${plan.durationDays} days`)}.`;
}

/** The two description lines printed in the PDF's line-items table. */
function invoiceDescriptionLines({plan, invoice}) {
  const topUp = topUpLabel(plan);
  if (topUp) return [topUp, `added to your account ${fmtDate(invoice.issuedAtMs)}`];
  return [
    `${plan.name} subscription`,
    `${plan.durationDays} days · activated ${fmtDate(invoice.issuedAtMs)}`,
  ];
}

/**
 * HTML-escape text a user typed (their display name) before it goes into a
 * receipt email's HTML body. Without this, a name like `<a href=...>` became
 * a live link in the email. The plain-text body keeps the name as typed.
 */
function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** "Hi Mahenga," greeting for the HTML body, with the name escaped. */
function htmlGreeting(user) {
  return `Hi${user.displayName ? ` ${escapeHtml(user.displayName)}` : ""},`;
}

/** Domain used in the RFC 5322 Message-ID; falls back to the company domain. */
function senderDomainOf(senderEmail) {
  return senderEmail.split("@")[1] || "zedexams.com";
}

/**
 * Subject + text + html bodies for the first-send receipt email.
 * The PDF attachment / SMTP envelope stay with the caller.
 */
function buildReceiptEmailContent({user, plan, payment, number}) {
  return {
    subject: `Your ${COMPANY_NAME} receipt — ${number}`,
    text: [
      `Hi${user.displayName ? ` ${user.displayName}` : ""},`,
      "",
      `Thanks for your payment. ${purchaseSentence(plan)}`,
      "",
      `Invoice: ${number}`,
      `Amount:  ${amountText(payment)}`,
      "",
      "Your receipt is attached as a PDF.",
      "",
      "— ZedExams",
    ].join("\n"),
    html: `<p>${htmlGreeting(user)}</p>
<p>Thanks for your payment. ${purchaseSentence(plan, (s) => `<strong>${s}</strong>`)}</p>
<p><strong>Invoice:</strong> ${number}<br />
<strong>Amount:</strong> ${amountText(payment)}</p>
<p>Your receipt is attached as a PDF.</p>
<p>— ZedExams</p>`,
  };
}

/**
 * Subject + text + html bodies for the admin "Resend invoice" email.
 * Amounts come from the stored invoice doc, never recomputed.
 */
function buildResendReceiptEmailContent({user, invoice}) {
  return {
    subject: `Your ${COMPANY_NAME} receipt — ${invoice.number} (resent)`,
    text: [
      `Hi${user.displayName ? ` ${user.displayName}` : ""},`,
      "",
      `As requested, here's a fresh copy of your receipt.`,
      "",
      `Invoice: ${invoice.number}`,
      `Amount:  ${amountText(invoice)}`,
      "",
      "Your receipt is attached as a PDF.",
      "",
      "— ZedExams",
    ].join("\n"),
    html: `<p>${htmlGreeting(user)}</p>
<p>As requested, here&rsquo;s a fresh copy of your receipt.</p>
<p><strong>Invoice:</strong> ${invoice.number}<br />
<strong>Amount:</strong> ${amountText(invoice)}</p>
<p>Your receipt is attached as a PDF.</p>
<p>— ZedExams</p>`,
  };
}

module.exports = {
  COMPANY_NAME,
  escapeHtml,
  COMPANY_TAGLINE,
  COMPANY_EMAIL,
  COMPANY_WEBSITE,
  COMPANY_COUNTRY,
  PLAY_AMOUNT_TEXT,
  amountText,
  paidThroughPlay,
  paymentMethodText,
  fmtMoney,
  fmtDate,
  shortInvoiceNumber,
  invoiceStoragePath,
  invoiceDescriptionLines,
  senderDomainOf,
  buildReceiptEmailContent,
  buildResendReceiptEmailContent,
};
