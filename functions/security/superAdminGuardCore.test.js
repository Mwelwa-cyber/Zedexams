/**
 * Node test for superAdminGuardCore + its wiring into adminUsers.js.
 * Run: node functions/security/superAdminGuardCore.test.js
 */
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const {refusesSuperAdminChange, superAdminMessage, minorAdminRefusal, isAdminAccount} = require("./superAdminGuardCore");

let passed = 0;
function check(name, fn) {
  fn();
  passed += 1;
  console.log(`  ok  ${name}`);
}

console.log("superAdminGuardCore");

check("a plain admin may not grant superAdmin", () => {
  assert.equal(refusesSuperAdminChange({actorIsSuperAdmin: false, targetRole: "teacher", newRole: "superAdmin"}), true);
});
check("a plain admin may not demote a superAdmin", () => {
  assert.equal(refusesSuperAdminChange({actorIsSuperAdmin: false, targetRole: "superAdmin", newRole: "learner"}), true);
});
check("a plain admin may not change a superAdmin's status", () => {
  assert.equal(refusesSuperAdminChange({actorIsSuperAdmin: false, targetRole: "superAdmin"}), true);
});
check("a plain admin may not give or take away the admin role", () => {
  assert.equal(refusesSuperAdminChange({actorIsSuperAdmin: false, targetRole: "teacher", newRole: "admin"}), true);
  assert.equal(refusesSuperAdminChange({actorIsSuperAdmin: false, targetRole: "admin", newRole: "teacher"}), true);
  // Suspending, deleting or restoring another admin is the same thing.
  assert.equal(refusesSuperAdminChange({actorIsSuperAdmin: false, targetRole: "admin"}), true);
});
check("a plain admin may still manage teachers and learners", () => {
  assert.equal(refusesSuperAdminChange({actorIsSuperAdmin: false, targetRole: "teacher", newRole: "learner"}), false);
  assert.equal(refusesSuperAdminChange({actorIsSuperAdmin: false, targetRole: "learner", newRole: "teacher"}), false);
  assert.equal(refusesSuperAdminChange({actorIsSuperAdmin: false, targetRole: "learner"}), false);
  assert.equal(refusesSuperAdminChange({actorIsSuperAdmin: false}), false);
});
check("the refusal says who can do it", () => {
  assert.match(superAdminMessage("admin"), /Only a super admin can give or take away the admin role/);
  assert.match(superAdminMessage(undefined), /Only a super admin can suspend, delete or restore an admin/);
});
check("a superAdmin may do all of it", () => {
  assert.equal(refusesSuperAdminChange({actorIsSuperAdmin: true, targetRole: "teacher", newRole: "superAdmin"}), false);
  assert.equal(refusesSuperAdminChange({actorIsSuperAdmin: true, targetRole: "superAdmin"}), false);
  assert.equal(refusesSuperAdminChange({actorIsSuperAdmin: true, targetRole: "teacher", newRole: "admin"}), false);
  assert.equal(refusesSuperAdminChange({actorIsSuperAdmin: true, targetRole: "admin"}), false);
});
check("fails closed: an unknown actor tier is treated as a plain admin", () => {
  assert.equal(refusesSuperAdminChange({targetRole: "superAdmin"}), true);
  assert.equal(refusesSuperAdminChange({actorIsSuperAdmin: "true", newRole: "superAdmin"}), true);
});

check("an account marked under 18 may not become an admin, whoever asks", () => {
  for (const role of ["learner", "teacher", undefined]) {
    assert.match(minorAdminRefusal({isMinor: true, role, newRole: "admin"}), /under 18/);
    assert.match(minorAdminRefusal({isMinor: true, role, newRole: "superAdmin"}), /under 18/);
    assert.equal(minorAdminRefusal({isMinor: true, role, newRole: "teacher"}), null);
  }
});
check("a learner whose age was never given is taken for a child; a teacher is not", () => {
  for (const role of ["learner", undefined, null]) {
    assert.match(minorAdminRefusal({role, newRole: "admin"}), /do not know their age/);
    assert.equal(minorAdminRefusal({role, isMinor: false, newRole: "admin"}), null);
    assert.equal(minorAdminRefusal({role, newRole: "teacher"}), null);
  }
  assert.equal(minorAdminRefusal({role: "teacher", newRole: "admin"}), null);
  assert.equal(minorAdminRefusal({role: "superAdmin", newRole: "admin"}), null);
});
check("either the stored role or the token makes it an admin's account", () => {
  assert.equal(isAdminAccount("learner", "admin"), true);
  assert.equal(isAdminAccount("superAdmin", undefined), true);
  assert.equal(isAdminAccount("learner", "teacher"), false);
  assert.equal(isAdminAccount(undefined, undefined), false);
});

const src = fs.readFileSync(path.join(__dirname, "..", "adminUsers.js"), "utf8");
function handlerBody(name) {
  const start = src.indexOf(`exports.${name} = onCall(`);
  assert.ok(start !== -1, `${name} not found`);
  const rest = src.slice(start + 1);
  const next = rest.indexOf("\nexports.");
  return next === -1 ? rest : rest.slice(0, next);
}
for (const [name, write] of [["adminSetUserRole", "userRef.update({role})"], ["adminSetUserStatus", "userRef.update(update)"]]) {
  check(`${name} runs the superAdmin guard before it writes`, () => {
    const body = handlerBody(name);
    const guardAt = body.indexOf("assertMayTouchSuperAdmin(");
    const writeAt = body.indexOf(write);
    assert.ok(guardAt !== -1, "guard missing");
    assert.ok(writeAt !== -1, "write missing");
    assert.ok(guardAt < writeAt, "guard must precede the write");
  });
}

check("adminSetUserRole asks about under 18 before it writes", () => {
  const body = handlerBody("adminSetUserRole");
  const guardAt = body.indexOf("minorAdminRefusal({isMinor: before.isMinor, role: before.role, newRole: role})");
  assert.ok(guardAt !== -1 && guardAt < body.indexOf("userRef.update({role})"));
});

console.log(`\n${passed} checks passed.`);
