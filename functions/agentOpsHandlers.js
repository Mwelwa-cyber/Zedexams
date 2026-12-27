/**
 * Admin-triggered agent operations.
 *
 * Phase 5 batch 2 (docs/phase5-plan.md): the BODIES live here; the builders
 * and their frozen options — region, timeout, memory, secrets, App Check —
 * stay in functions/index.js, where the frozen-surface guard reads them.
 * Moving an option here would move it out of the guard's sight, which is the
 * one thing this phase must not do.
 *
 * Bodies are moved VERBATIM. An extraction PR carries no behaviour change, so
 * that a failure can be attributed to relocation or to behaviour and never
 * both; audit burn-down items are separate PRs even on these same functions.
 *
 * Everything the bodies close over is INJECTED rather than re-required. The
 * secret params (`defineSecret` handles) must be the same instances the
 * builders bind — re-declaring them here would create different objects
 * bound to nothing.
 */
exports.buildAgentOpsHandlers = (deps) => {
  const {
    HttpsError,
    anthropicApiKey,
    assertAdminSecondFactor,
    assertCallableRateLimit,
    assertVerifiedAuth,
    getUserRole,
    isAdminRole,
  } = deps;

  return {
    classifyQuestionGrades: async (request) => {
        const uid = await assertVerifiedAuth(request, "Please sign in.");
        await assertCallableRateLimit(request, {action: "classifyQuestionGrades", userPerMin: 6});
        const role = await getUserRole(uid);
        if (role !== "admin" && role !== "superAdmin") {
          throw new HttpsError("permission-denied", "Admin only.");
        }
        // Bulk question grade-classification is an admin content op — require MFA.
        await assertAdminSecondFactor(request, {actorRole: role});
        const items = Array.isArray(request.data && request.data.questions) ?
          request.data.questions.slice(0, 25) : [];
        const {classifyGrade} = require("./teacherTools/gradeReclassifier");
        const anthropicKey = anthropicApiKey.value() || process.env.ANTHROPIC_API_KEY || "";
        const emptyIndex = new Map(); // force the AI path
        const grades = await Promise.all(items.map(async (q) => {
          try {
            const r = await classifyGrade({
              subject: String(q && q.subject || ""),
              topic: String(q && q.topic || ""),
              text: String(q && q.text || ""),
              options: Array.isArray(q && q.options) ? q.options : [],
              storedGrade: String(q && q.storedGrade || ""),
            }, {index: emptyIndex, anthropicKey});
            return r && r.grade ? String(r.grade) : "";
          } catch {
            return "";
          }
        }));
        return {grades};
      },
  };
};
