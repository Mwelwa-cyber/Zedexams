/**
 * deleteClassRegister — permanently deletes one of the caller's own class
 * registers: the class doc and EVERY subcollection under it (roster, marking
 * records, attendance days, attendance terms, attendance audit).
 *
 * Why a callable and not a client deleteDoc: rules deny clients any delete of
 * attendance days and the append-only attendance audit (and attendanceTerms
 * delete is admin-only), and deleting a parent doc from the client never
 * deletes its subcollections. A client-side delete would leave learner
 * attendance stranded under a class nobody can see. recursiveDelete (Admin
 * SDK) removes the whole tree, the same way accountDeletion purges it.
 *
 * Ownership and the locked-register rule live in the pure
 * deleteClassRegisterCore (plain node tested). The onCall builder (region,
 * timeout, instance cap) stays in functions/index.js, where
 * test:functions-manifest can see its options.
 */

const {getFirestore} = require("firebase-admin/firestore");
const { HttpsError } = require("firebase-functions/v2/https");
const { assertVerifiedAuth } = require("../authGuard");
const {
  ERROR_CODES,
  isValidClassId,
  decideClassRegisterDelete,
} = require("./deleteClassRegisterCore");

const HTTPS_CODE_FOR = {
  [ERROR_CODES.INVALID_ARGUMENT]: "invalid-argument",
  [ERROR_CODES.CLASS_NOT_FOUND]: "not-found",
  [ERROR_CODES.NOT_CLASS_OWNER]: "permission-denied",
  [ERROR_CODES.ATTENDANCE_LOCKED]: "failed-precondition",
};

function reject(code, details = {}) {
  return new HttpsError(HTTPS_CODE_FOR[code] || "failed-precondition", code, { code, ...details });
}

async function deleteClassRegisterHandler(request) {
  const uid = await assertVerifiedAuth(request, "Sign in to delete a class.");
  const classId = request.data && request.data.classId;
  if (!isValidClassId(classId)) {
    throw reject(ERROR_CODES.INVALID_ARGUMENT, { field: "classId" });
  }

  const db = getFirestore();
  const classRef = db.collection("classRegisters").doc(classId);
  const [registerSnap, termsSnap] = await Promise.all([
    classRef.get(),
    classRef.collection("attendanceTerms").get(),
  ]);

  const verdict = decideClassRegisterDelete({
    uid,
    register: registerSnap.exists ? registerSnap.data() : null,
    termDocs: termsSnap.docs.map((d) => d.data()),
  });
  if (!verdict.ok) throw reject(verdict.code, verdict.details);

  await db.recursiveDelete(classRef);
  console.log("[deleteClassRegister] deleted", { classId, uid });
  return { ok: true, classId };
}

module.exports = { deleteClassRegisterHandler };
