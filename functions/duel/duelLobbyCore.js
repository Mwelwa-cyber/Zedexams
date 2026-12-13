/**
 * Pure decision core for the live-challenge LOBBY: "is anyone in my grade
 * around to race?" — counts only, never a roster.
 *
 * The lobby is one server-written document per grade, duelLobby/{grade}:
 *
 *   waitingSince  the queue times (ms) of learners on the "Finding an
 *                 opponent" screen right now, oldest first. Times only —
 *                 no uid, no name — so a reader learns "someone has been
 *                 waiting 20 seconds" and nothing about who.
 *   online        how many learners of that grade have ZedExams open now,
 *                 from the presence/{uid} heartbeat the admin "Online now"
 *                 panel already reads.
 *
 * Why counts and not a list: the duel rules deny every client a list of the
 * queue ("no roster, by rule"). A per-grade number keeps that promise while
 * still telling a learner whether pressing Play is likely to find a match.
 *
 * No Firebase imports — tests under plain `node`.
 */

"use strict";

const {QUEUE_TTL_MS} = require("./duelCore");

/**
 * Mirrors ONLINE_WINDOW_MS in src/shared/utils/presenceCore.js (the admin
 * "Online now" panel): a learner counts as online when their presence stamp
 * is newer than this. The functions package cannot import src/, so the
 * number is repeated here; duelLobbyCore.test.js pins it.
 */
const ONLINE_WINDOW_MS = 5 * 60 * 1000;

/**
 * An unchanged count is still rewritten this often, so a reader can tell
 * "0 online, checked a minute ago" from "the counter stopped running"
 * (clients ignore an `online` older than about twice this).
 */
const ONLINE_REFRESH_MS = 6 * 60 * 1000;

/** Never publish more queue times than this — enough to say "a few". */
const MAX_WAITING_LISTED = 10;

/** The grades a lobby doc may exist for (doc id is the grade). */
function lobbyGradeKey(grade) {
  const n = Number(grade);
  if (!Number.isInteger(n) || n < 1 || n > 12) return null;
  return String(n);
}

/**
 * The queue times to publish for one grade.
 *
 * Drops entries the matcher would never pair (already matched, or older
 * than the queue TTL — their player has probably left) so the lobby never
 * advertises a ghost.
 *
 * @param {Array<{createdAtMs:number, matchId?:string}>} entries same-grade queue docs
 * @param {number} nowMs
 * @return {number[]} queue times, oldest first, at most MAX_WAITING_LISTED
 */
function waitingSinceFrom(entries, nowMs) {
  return (entries || [])
    .filter((e) => e && !e.matchId)
    .map((e) => Number(e.createdAtMs))
    .filter((ms) => Number.isFinite(ms) && ms <= nowMs + 5000 && nowMs - ms <= QUEUE_TTL_MS)
    .sort((a, b) => a - b)
    .slice(0, MAX_WAITING_LISTED);
}

/**
 * Learners online per grade.
 *
 * @param {Array<{uid:string, lastActiveMs:number|null}>} presence
 * @param {Object<string, {role?:string, grade?:any}|null>} profiles uid → users doc
 * @param {number} nowMs
 * @return {Object<string, number>} grade key → count
 */
function countOnlineByGrade(presence, profiles, nowMs) {
  const counts = {};
  for (const p of presence || []) {
    if (!p || !p.uid) continue;
    const ms = Number(p.lastActiveMs);
    if (!Number.isFinite(ms) || nowMs - ms > ONLINE_WINDOW_MS) continue;
    const profile = profiles ? profiles[p.uid] : null;
    if (!profile) continue;
    const role = profile.role;
    if (role !== "learner" && role !== "student") continue;
    const key = lobbyGradeKey(profile.grade);
    if (!key) continue;
    counts[key] = (counts[key] || 0) + 1;
  }
  return counts;
}

/**
 * Which lobby docs need an `online` write: every grade whose count changed
 * (a drop to zero included), plus any whose last write is older than
 * ONLINE_REFRESH_MS. Everything else is skipped so a quiet lobby costs few
 * writes and wakes few listeners.
 *
 * @param {Object<string, {online:number, updatedAtMs:number}>} previous grade key → last published
 * @param {Object<string, number>} next grade key → fresh count
 * @param {number} nowMs
 * @return {Object<string, number>} grade key → count to write
 */
function onlineWrites(previous, next, nowMs) {
  const prev = previous || {};
  const out = {};
  const keys = new Set([...Object.keys(prev), ...Object.keys(next || {})]);
  for (const key of keys) {
    const before = prev[key] || null;
    const after = Number((next || {})[key]) || 0;
    const changed = !before || (Number(before.online) || 0) !== after;
    const stale = before && !(nowMs - (Number(before.updatedAtMs) || 0) < ONLINE_REFRESH_MS);
    if ((changed && (before || after > 0)) || stale) out[key] = after;
  }
  return out;
}

/** True when two waitingSince lists say the same thing. */
function sameWaiting(a, b) {
  const x = Array.isArray(a) ? a : [];
  const y = Array.isArray(b) ? b : [];
  if (x.length !== y.length) return false;
  return x.every((v, i) => Number(v) === Number(y[i]));
}

module.exports = {
  ONLINE_WINDOW_MS,
  ONLINE_REFRESH_MS,
  MAX_WAITING_LISTED,
  lobbyGradeKey,
  waitingSinceFrom,
  countOnlineByGrade,
  onlineWrites,
  sameWaiting,
};
