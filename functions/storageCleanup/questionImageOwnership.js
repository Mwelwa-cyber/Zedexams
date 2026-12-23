/**
 * Which pictures a question's cleanup trigger may delete.
 *
 * The triggers run with the admin SDK, so storage.rules does not protect
 * anything from them, and a question's image URL is whatever its author wrote.
 * Deleting every path a removed question named let one teacher's paper delete
 * a Picture Bank file every other paper shows — by simply swapping a picture —
 * or any other file whose URL was pasted in.
 *
 * So a path is deleted only when ALL of these hold:
 *   1. it sits where a paper or quiz stores its own pictures
 *      (`deletablePaths` in questionBankImages/bankImageOwnershipCore.js),
 *   2. in the folder of the account that owns the paper or quiz,
 *   3. no Picture Bank, Diagram Library or My Visuals entry shows it (a picture
 *      generated for one of those is stored under its maker's own
 *      assessment-images/, and a paper then shows the same file).
 * Anything else is left for the orphan audit (scripts/audit-storage.mjs).
 *
 * No Firebase imports: the db and clock values are injected, so this runs
 * under plain node.
 */

const {parseStoragePathFromUrl} = require("./helpers");
const {questionImageUrls} = require("../questionBankImages/bankImageOwnershipCore");

/** Is this object in `uid`'s own folder, i.e. `{prefix}/{uid}/…`? */
function isInOwnersFolder(path, uid) {
  return Boolean(uid) && String(path || "").split("/")[1] === uid;
}

/**
 * Who owned the parent paper/quiz just BEFORE the event.
 *
 * Read in the past, not now, for two reasons. Deleting a paper deletes its
 * questions and then the paper itself, so by the time a question's trigger
 * runs the parent is usually already gone. And an owner changed in the same
 * batch that removes the question must not decide whose files are deleted.
 * Returns null when it cannot be established, and then nothing is deleted.
 */
async function ownerBeforeEvent({db, parentRef, eventTime, timestampFromMillis}) {
  const at = Date.parse(eventTime || "");
  if (!parentRef || !Number.isFinite(at)) return null;
  // The second, earlier read covers an event time stamped after its commit.
  for (const backMs of [1, 10 * 1000]) {
    const snap = await db.runTransaction((tx) => tx.get(parentRef), {
      readOnly: true, readTime: timestampFromMillis(at - backMs),
    });
    if (snap.exists) return (snap.data() || {}).createdBy || null;
  }
  return null;
}

/** Does a picture library still show a picture under any of these URLs/paths? */
async function isShownByLibrary(db, path, urls) {
  const probes = [["pictureBank", "storagePath", path], ["diagramAssets", "art.storagePath", path]];
  for (const url of urls) {
    probes.push(["pictureBank", "url", url], ["diagramAssets", "art.url", url],
      ["visualAssets", "imageUrl", url], ["visualAssets", "sourceImageUrl", url]);
  }
  for (const [collection, field, value] of probes) {
    const snap = await db.collection(collection).where(field, "==", value).limit(1).get();
    if (!snap.empty) return true;
  }
  return false;
}

/**
 * The subset of `paths` this question's trigger may really delete. `paths` has
 * already been through deletablePaths; `question` is the document that showed
 * them. A failed read throws, and the caller then deletes nothing.
 */
async function ownedPathsToDelete({db, bucketName, paths, question, parentRef, eventTime, timestampFromMillis}) {
  if (!paths || paths.length === 0) return [];
  const owner = await ownerBeforeEvent({db, parentRef, eventTime, timestampFromMillis});
  const out = [];
  for (const path of paths) {
    if (!isInOwnersFolder(path, owner)) continue;
    const urls = new Set(questionImageUrls(question)
      .filter((u) => parseStoragePathFromUrl(u, bucketName) === path));
    if (await isShownByLibrary(db, path, urls)) continue;
    out.push(path);
  }
  return out;
}

module.exports = {isInOwnersFolder, ownerBeforeEvent, ownedPathsToDelete};
