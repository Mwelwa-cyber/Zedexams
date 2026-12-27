/**
 * The Pause button on /admin/agents/<id>, read by the server agents.
 */

/**
 * Has an admin paused this agent? The scheduled agents ask at
 * the start of every run.
 *
 * An unreadable control doc answers `onError`: false for the agents that only
 * read and report (a Firestore hiccup must not skip a payment sweep), true for
 * one that publishes, where running against a pause is the worse mistake.
 *
 * @param {Object} db
 * @param {string} agentId
 * @param {{onError?: boolean}} [opts]
 * @returns {Promise<boolean>}
 */
async function isAgentPaused(db, agentId, {onError = false} = {}) {
  try {
    const snap = await db.collection("agentControl").doc(agentId).get();
    return snap.exists === true && (snap.data() || {}).paused === true;
  } catch (err) {
    console.warn(`[agentControl] could not read ${agentId}`, err && err.message);
    return onError;
  }
}

module.exports = {isAgentPaused};
