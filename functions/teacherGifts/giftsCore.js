"use strict";

/**
 * Gifted papers: extra AI papers for one studio, on top of a teacher's plan.
 * The arithmetic, with no Firebase, so every rule is tested under plain node.
 *
 * A gift is kept in two places:
 *   usageMeters/{uid}.gifts    what the server goes by. No browser can write it.
 *   users/{uid}.teacherGifts   a copy for the teacher's screens, which already
 *                              read that document. Only ever shown, never
 *                              trusted: the meter reads the first one.
 * Both hold {left: {tool: n}, madeAt: {tool: ms}, news: [{id, tool, count,
 * atMs, from}]}; the first also keeps `ids`, the gifts already given.
 *
 * The client's half is src/engines/payment-engine/teacherGifts.js
 * (test:teacher-gifts fails when the two disagree).
 */

// The studios a teacher can still open that make a paper with AI.
const GIFT_TOOLS = Object.freeze(["lesson_plan", "scheme_of_work", "assessment", "sba_task"]);

// One gift at a time. Every paper costs AI money, so a slip of the finger
// cannot give away hundreds.
const MAX_PER_GIFT = 20;

// Word, PDF and print of that kind of paper stay open this many days after a
// gifted one is made, for a teacher whose plan has no downloads. The same
// number as the Free starter's.
const GIFT_DOWNLOAD_DAYS = 7;

const NEWS_KEPT = 10;
const IDS_KEPT = 100;
const DAY_MS = 24 * 60 * 60 * 1000;

const whole = (n) => (Number.isFinite(Number(n)) ? Math.max(0, Math.floor(Number(n))) : 0);

/** A clean gifts record from whatever is stored (or nothing). */
function readGifts(stored) {
  const from = stored && typeof stored === "object" ? stored : {};
  const perTool = (map) => Object.fromEntries(
      GIFT_TOOLS.map((tool) => [tool, whole(map && map[tool])]).filter(([, n]) => n > 0));
  return {
    left: perTool(from.left),
    madeAt: perTool(from.madeAt),
    news: Array.isArray(from.news) ? from.news : [],
    ids: Array.isArray(from.ids) ? from.ids : [],
  };
}

/** What a browser is shown: everything but the ids. */
function giftsForScreens({left, madeAt, news}) {
  return {left, madeAt, news};
}

/** Why a gift cannot be given, or "". */
function giftProblem({tool, count, giftId}) {
  if (!GIFT_TOOLS.includes(tool)) return "Choose a studio that teachers can open.";
  if (!Number.isInteger(count) || count < 1 || count > MAX_PER_GIFT) {
    return `Choose a number from 1 to ${MAX_PER_GIFT}.`;
  }
  if (typeof giftId !== "string" || !/^[\w-]{8,80}$/.test(giftId)) return "Open the gift window again.";
  return "";
}

/** The record after a gift, or null when this very gift was given before. */
function addGift(gifts, {giftId, tool, count, atMs, from}) {
  if (gifts.ids.includes(giftId)) return null;
  return {
    ...gifts,
    left: {...gifts.left, [tool]: whole(gifts.left[tool]) + count},
    news: [...gifts.news, {id: giftId, tool, count, atMs, from}].slice(-NEWS_KEPT),
    ids: [...gifts.ids, giftId].slice(-IDS_KEPT),
  };
}

const giftsLeft = (gifts, tool) => whole(gifts.left[tool]);

/** The record after one gifted paper is made. */
function spendGift(gifts, tool, nowMs) {
  return {
    ...gifts,
    left: {...gifts.left, [tool]: Math.max(0, giftsLeft(gifts, tool) - 1)},
    madeAt: {...gifts.madeAt, [tool]: nowMs},
  };
}

/** The record after a gifted paper failed: it goes back. */
function returnGift(gifts, tool) {
  return {...gifts, left: {...gifts.left, [tool]: giftsLeft(gifts, tool) + 1}};
}

/** May this kind of paper be downloaded because a gifted one was just made? */
function giftDownloadsOpen(gifts, tool, nowMs) {
  const made = whole(gifts.madeAt[tool]);
  return made > 0 && nowMs - made < GIFT_DOWNLOAD_DAYS * DAY_MS;
}

module.exports = {
  GIFT_TOOLS,
  MAX_PER_GIFT,
  GIFT_DOWNLOAD_DAYS,
  readGifts,
  giftsForScreens,
  giftProblem,
  addGift,
  giftsLeft,
  spendGift,
  returnGift,
  giftDownloadsOpen,
};
