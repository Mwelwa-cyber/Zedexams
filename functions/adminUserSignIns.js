/**
 * adminGetUserSignIns (body) — when each user last signed in, for the admin Users
 * page (/admin/users, /admin/teachers, /admin/admins).
 *
 * A READ of Firebase Auth's own metadata; it writes nothing. The browser
 * cannot read another account's Auth record, which is the only reason this is
 * a callable. Admins only — the same gate as the other admin read callables
 * (getTtsControlRoom): a signed-in, verified, non-suspended account whose
 * Firestore role is admin or superAdmin. Viewing the list needs no MFA today,
 * and this shows less than the list itself already does.
 *
 * Decisions live in adminUserSignInsCore.js (plain-node tested).
 */

"use strict";

const {HttpsError} = require("firebase-functions/v2/https");
const {getAuth} = require("firebase-admin/auth");
const {assertVerifiedAuth} = require("./authGuard");
const {assertCallableRateLimit} = require("./rateLimit");
const {getUserRole, isAdminRole} = require("./aiService");
const {MAX_UIDS, normalizeUids, buildSignInReply} = require("./adminUserSignInsCore");

// The onCall builder (region, instance cap) stays in index.js, where the
// functions manifest guards its options; this is the body only.
exports.adminGetUserSignInsHandler = async (request) => {
  await assertVerifiedAuth(request);
  // The page asks once per 100 loaded users; "Load all" on a few thousand
  // accounts is a few dozen calls, so the default 20/min would trip.
  await assertCallableRateLimit(request, {action: "adminGetUserSignIns", userPerMin: 120});

  const role = await getUserRole(request.auth.uid);
  if (!isAdminRole(role)) {
    throw new HttpsError("permission-denied", "Admins only.");
  }

  const uids = normalizeUids(request.data && request.data.uids);
  if (uids === null) {
    throw new HttpsError("invalid-argument", "uids must be a list.");
  }
  if (uids.length > MAX_UIDS) {
    throw new HttpsError("invalid-argument", `At most ${MAX_UIDS} uids per call.`);
  }
  if (!uids.length) return {signIns: {}, missing: []};

  const result = await getAuth().getUsers(uids.map((uid) => ({uid})));
  return buildSignInReply(result);
};
