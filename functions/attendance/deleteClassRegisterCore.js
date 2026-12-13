/**
 * deleteClassRegisterCore — the pure decision behind the teacher's "Delete
 * class" button (the deleteClassRegister callable is the I/O shim).
 *
 * A class register is owned outright by the teacher who made it, so the owner
 * may delete it. The one exception is an attendance register that has been
 * LOCKED: locking is the hand-over of an official register (only an admin
 * can reopen it), so a locked term must not vanish with a teacher's click.
 * The teacher can still Archive that class.
 *
 * Plain node — no firebase-admin / firebase-functions at load time, so it
 * runs under `npm run test:delete-class-register`.
 */

const ERROR_CODES = Object.freeze({
  INVALID_ARGUMENT: "INVALID_ARGUMENT",
  CLASS_NOT_FOUND: "CLASS_NOT_FOUND",
  NOT_CLASS_OWNER: "NOT_CLASS_OWNER",
  ATTENDANCE_LOCKED: "ATTENDANCE_LOCKED",
});

// Firestore document ids are at most 1500 bytes and may not contain "/";
// a class id is an auto-id, so anything outside this shape is not one.
const CLASS_ID_RE = /^[A-Za-z0-9_-]{1,200}$/;

function isValidClassId(classId) {
  return typeof classId === "string" && CLASS_ID_RE.test(classId);
}

/**
 * @param {object} args
 * @param {string} args.uid           the caller (already auth-verified)
 * @param {object|null} args.register classRegisters/{classId} data, or null
 * @param {Array<{state?: string}>} [args.termDocs] attendanceTerms docs
 * @returns {{ok: true} | {ok: false, code: string, details?: object}}
 */
function decideClassRegisterDelete({ uid, register, termDocs = [] }) {
  if (!register) return { ok: false, code: ERROR_CODES.CLASS_NOT_FOUND };
  if (!uid || register.teacherUid !== uid) {
    return { ok: false, code: ERROR_CODES.NOT_CLASS_OWNER };
  }
  const locked = (termDocs || []).filter((t) => t && t.state === "locked");
  if (locked.length > 0) {
    return {
      ok: false,
      code: ERROR_CODES.ATTENDANCE_LOCKED,
      details: { lockedTerms: locked.length },
    };
  }
  return { ok: true };
}

module.exports = {
  ERROR_CODES,
  isValidClassId,
  decideClassRegisterDelete,
};
