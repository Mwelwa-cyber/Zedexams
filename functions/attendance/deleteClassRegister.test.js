/**
 * Node tests for the class-register delete decision.
 * Run: npm run test:delete-class-register  (also via npm run test:all)
 */

const assert = require("node:assert/strict");
const {
  ERROR_CODES,
  isValidClassId,
  decideClassRegisterDelete,
} = require("./deleteClassRegisterCore");

let passed = 0;
function ok(name, fn) {
  fn();
  passed += 1;
  console.log(`  ok  ${name}`);
}

const uid = "teacher-1";
const register = { teacherUid: uid, className: "Grade 4 Blue", status: "active" };

ok("the owner may delete their own class", () => {
  assert.deepEqual(decideClassRegisterDelete({ uid, register, termDocs: [] }), { ok: true });
});

ok("an archived class can be deleted too", () => {
  const v = decideClassRegisterDelete({ uid, register: { ...register, status: "archived" } });
  assert.equal(v.ok, true);
});

ok("a missing class is not found", () => {
  const v = decideClassRegisterDelete({ uid, register: null });
  assert.equal(v.ok, false);
  assert.equal(v.code, ERROR_CODES.CLASS_NOT_FOUND);
});

ok("another teacher cannot delete the class", () => {
  const v = decideClassRegisterDelete({ uid: "teacher-2", register });
  assert.equal(v.ok, false);
  assert.equal(v.code, ERROR_CODES.NOT_CLASS_OWNER);
});

ok("a caller with no uid is never the owner", () => {
  const v = decideClassRegisterDelete({ uid: "", register: { ...register, teacherUid: "" } });
  assert.equal(v.code, ERROR_CODES.NOT_CLASS_OWNER);
});

ok("draft, submitted and reopened attendance terms do not block delete", () => {
  const termDocs = [{ state: "draft" }, { state: "submitted" }, { state: "reopened" }];
  assert.equal(decideClassRegisterDelete({ uid, register, termDocs }).ok, true);
});

ok("a locked attendance term blocks delete and says how many", () => {
  const termDocs = [{ state: "locked" }, { state: "draft" }, { state: "locked" }];
  const v = decideClassRegisterDelete({ uid, register, termDocs });
  assert.equal(v.ok, false);
  assert.equal(v.code, ERROR_CODES.ATTENDANCE_LOCKED);
  assert.deepEqual(v.details, { lockedTerms: 2 });
});

ok("ownership is checked before the lock (no lock info leaks to others)", () => {
  const v = decideClassRegisterDelete({ uid: "teacher-2", register, termDocs: [{ state: "locked" }] });
  assert.equal(v.code, ERROR_CODES.NOT_CLASS_OWNER);
});

ok("class ids must look like Firestore auto-ids", () => {
  assert.equal(isValidClassId("AbC123_-xyz"), true);
  assert.equal(isValidClassId(""), false);
  assert.equal(isValidClassId("a/b"), false);
  assert.equal(isValidClassId("../users/x"), false);
  assert.equal(isValidClassId(42), false);
  assert.equal(isValidClassId("x".repeat(201)), false);
});

console.log(`\n${passed} delete-class-register tests passed`);
