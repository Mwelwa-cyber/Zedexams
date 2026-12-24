/**
 * Turns off announcements whose last day has passed. The banner itself stops at
 * `showUntil`, but copies of the Android app from before that field existed show
 * whatever is `active`, so the switch has to go off too. Pure apart from the
 * injected `db`; run by archiveOldNotifications, early each morning.
 */

/** `today` is a Zambian day (YYYY-MM-DD); the last day itself still shows. */
function hasEnded(item, today) {
  return Boolean(item && typeof item.showUntil === "string" && item.showUntil && item.showUntil < today);
}

/** Returns how many were turned off. One that cannot be written does not stop the rest. */
async function turnOffEndedAnnouncements({db, now = new Date()}) {
  const today = new Intl.DateTimeFormat("en-CA", {timeZone: "Africa/Lusaka"}).format(now);
  const snap = await db.collection("announcements").where("active", "==", true).get();
  let off = 0;
  for (const d of snap.docs) {
    if (!hasEnded(d.data(), today)) continue;
    try {
      // The precondition keeps one an admin has just shown again on.
      await d.ref.update({active: false}, {lastUpdateTime: d.updateTime});
      off += 1;
    } catch (err) {
      console.error(`[announcements] ${d.id} could not be turned off`, err);
    }
  }
  return off;
}

module.exports = {hasEnded, turnOffEndedAnnouncements};
