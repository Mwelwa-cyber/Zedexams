/**
 * Whether a teacher shares their lesson plans with the Template Bank, and
 * taking their copies out of it when they stop.
 *
 * The choice is `shareLessonPlans` on the teacher's own account document
 * (users/{uid}); nothing recorded means yes. It sits beside the
 * `teacherPreferences` map and not inside it, because a version of the app that
 * does not know the switch writes that map back whole, and would turn sharing
 * on again without anybody asking.
 *
 * Firestore is passed in, so the tests run with a fake. The rules about what a
 * copy may hold are in templatePrivacyCore.js.
 */
const {createHash} = require("node:crypto");
const {
  buildSharedCopy, buildTemplateRecord, meetsQualityFloor,
  scoreTemplateDeterministic, templateLookupKeys,
} = require("./lessonPlanTemplateBank");
const {buildPlanIdentity} = require("./templatePrivacyCore");

const TEMPLATES_COLLECTION = "lessonPlanTemplates";
const SHARE_FIELD = "shareLessonPlans";
// Set once a teacher's copies are out of the bank, so the next save does not
// look for them again.
const CLEARED_FIELD = "lessonPlanSharingClearedAt";

// Firestore takes at most 30 values in one array-contains-any.
const ID_CHUNK = 30;
const REBUILD_CANDIDATES = 12;

/** No account document: nobody to ask, so no. Anything but a plain yes is no. */
function sharingIsOn(profile) {
  if (!profile) return false;
  const v = profile[SHARE_FIELD];
  return v === undefined || v === null || v === true;
}

/** Marks a teacher's part in a template without naming them (it outlives a deleted plan). */
function contributorKey(uid) {
  return createHash("sha256").update(`lesson-plan-template:${uid}`).digest("hex").slice(0, 24);
}

/** Pull the plan body out of a saved generation (studio `data` or pipeline `output`). */
function planFromGeneration(gen) {
  if (!gen || typeof gen !== "object") return null;
  const plan = gen.data && typeof gen.data === "object" ? gen.data :
    (gen.output && typeof gen.output === "object" ? gen.output : null);
  return plan;
}

async function readOwner(db, uid) {
  if (typeof uid !== "string" || !uid) return null;
  const snap = await db.doc(`users/${uid}`).get();
  return snap.exists ? snap.data() : null;
}

/**
 * The names to keep out of this plan's copy. A failed read throws: a plan is
 * not shared when its owner's names are not known.
 */
async function readPlanIdentity(db, uid, profile, gen) {
  const school = await db.doc(`schoolProfiles/${uid}`).get();
  return buildPlanIdentity({
    profile, schoolProfile: school.exists ? school.data() : null,
    plan: planFromGeneration(gen), meta: gen.meta,
  });
}

/** The shared copy of one saved plan, or null when it may not be in the bank. */
async function readSharedCopy(db, gen) {
  const plan = planFromGeneration(gen);
  if (!plan || gen.tool !== "lesson_plan" || (gen.meta && gen.meta.fromTemplateId)) return null;
  if (gen.status && gen.status !== "complete") return null;
  const profile = await readOwner(db, gen.ownerUid);
  if (!sharingIsOn(profile)) return null;
  const identity = await readPlanIdentity(db, gen.ownerUid, profile, gen);
  const parts = {plan, inputs: gen.inputs, meta: gen.meta, library: gen.library, identity};
  const {content, coords} = buildSharedCopy(parts);
  const quality = scoreTemplateDeterministic(content);
  if (!meetsQualityFloor(quality) || !coords.subject || !coords.topic) return null;
  return {parts, coords, score: quality.score};
}

/** The best plan by somebody else for the same lesson, to stand in for this one. */
async function bestOtherPlan(db, template, ids, uid) {
  const snaps = await Promise.all(ids.slice(-REBUILD_CANDIDATES).map((id) => db.doc(`aiGenerations/${id}`).get()));
  let best = null;
  for (const snap of snaps) {
    if (!snap.exists || snap.data().ownerUid === uid) continue;
    const copy = await readSharedCopy(db, snap.data());
    if (!copy || !templateLookupKeys(copy.coords).includes(template.dedupeKey)) continue;
    if (!best || copy.score > best.score) best = {...copy, id: snap.id, ownerUid: snap.data().ownerUid};
  }
  return best;
}

/**
 * Take one teacher's words out of one template.
 *
 * A template can hold the words of several teachers, and which sentence came
 * from whom is not recorded. So when this teacher's plan went into it, the text
 * is written again from another teacher's plan for the same lesson; with nobody
 * else's to use, the template is deleted. A template that only counted their
 * plan keeps its text and forgets the plan.
 */
async function withdrawFromTemplate({db, FieldValue, ref, uid, myIds}) {
  const key = contributorKey(uid);
  const outcome = await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) return "none";
    const t = snap.data();
    const ids = Array.isArray(t.sourceGenerationIds) ? t.sourceGenerationIds : [];
    const history = Array.isArray(t.revisionHistory) ? t.revisionHistory : [];
    const isMine = (e) => e.contributorKey === key || myIds.has(e.sourceGenerationId);
    const mine = new Set([...myIds, ...history.filter(isMine).map((e) => e.sourceGenerationId)]);
    const others = ids.filter((id) => !mine.has(id));
    // Only the newest entries are kept: without the first, assume a part.
    const wholeHistory = history.some((e) => e.version === 1 || e.start === true);
    const forgotten = {
      sourceGenerationIds: others,
      contributorKeys: (Array.isArray(t.contributorKeys) ? t.contributorKeys : []).filter((k) => k !== key),
      contributorCount: others.length,
      updatedAt: FieldValue.serverTimestamp(),
    };
    if (wholeHistory && !history.some(isMine)) {
      tx.update(ref, forgotten);
      return "forgotten";
    }
    const best = await bestOtherPlan(db, t, others, uid);
    if (!best) {
      tx.delete(ref);
      return "deleted";
    }
    const version = (typeof t.version === "number" ? t.version : 1) + 1;
    const record = buildTemplateRecord({...best.parts, curriculumVersion: t.curriculumVersion});
    tx.update(ref, {
      ...record,
      ...forgotten,
      aiRecommendations: [],
      curriculumAligned: true,
      status: "active",
      version,
      revisionHistory: [{
        version,
        start: true,
        reason: "Written again from another teacher's plan",
        qualityScore: record.qualityScore,
        sourceGenerationId: best.id,
        contributorKey: contributorKey(best.ownerUid),
        at: new Date().toISOString(),
      }],
    });
    return "rewritten";
  });
  // The ratings under it are separate documents.
  if (outcome === "deleted") await db.recursiveDelete(ref);
  return outcome;
}

/**
 * Take all of a teacher's copies out of the bank, then note that it is done.
 * Safe to run again. The teacher's own plans are only read.
 */
async function withdrawTeacherCopies({db, FieldValue, uid}) {
  const mine = await db.collection("aiGenerations")
    .where("ownerUid", "==", uid).where("tool", "==", "lesson_plan").select("tool").get();
  const myIds = new Set(mine.docs.map((d) => d.id));
  const templates = db.collection(TEMPLATES_COLLECTION);
  const queries = [templates.where("contributorKeys", "array-contains", contributorKey(uid))];
  const all = [...myIds];
  for (let i = 0; i < all.length; i += ID_CHUNK) {
    queries.push(templates.where("sourceGenerationIds", "array-contains-any", all.slice(i, i + ID_CHUNK)));
  }
  const refs = new Map();
  for (const query of queries) {
    const snap = await query.select("version").get();
    snap.docs.forEach((d) => refs.set(d.id, d.ref));
  }
  const counts = {forgotten: 0, rewritten: 0, deleted: 0, none: 0};
  const list = [...refs.values()];
  for (let i = 0; i < list.length; i += 5) {
    const done = await Promise.all(list.slice(i, i + 5)
      .map((ref) => withdrawFromTemplate({db, FieldValue, ref, uid, myIds})));
    done.forEach((o) => { counts[o] += 1; });
  }
  await db.doc(`users/${uid}`).update({[CLEARED_FIELD]: FieldValue.serverTimestamp()});
  return counts;
}

module.exports = {
  TEMPLATES_COLLECTION,
  SHARE_FIELD,
  CLEARED_FIELD,
  sharingIsOn,
  contributorKey,
  planFromGeneration,
  readOwner,
  readPlanIdentity,
  readSharedCopy,
  withdrawTeacherCopies,
};
