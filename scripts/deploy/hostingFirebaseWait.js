/**
 * Which Deploy Firebase run a Hosting deploy has to wait for, and what that
 * run's state means. Pure; waitForFirebaseDeploy.mjs does the git and network
 * half, for deploy-hosting.yml.
 *
 * The site must not go live ahead of the rules and functions it calls. Two
 * ways it used to:
 *
 *   - A push that changed only the frontend compared itself with the push
 *     before it. When it had just CANCELLED that push's Hosting run (they share
 *     a concurrency group), it shipped that push's frontend too, without
 *     waiting for its functions. So the question is asked about everything
 *     since the last Hosting deploy that SUCCEEDED, not about one push.
 *   - A queued Deploy Firebase run is dropped as `cancelled` when a newer one
 *     queues behind it. The newer run deploys the older commit as well (it
 *     diffs from the last push deploy that succeeded), so its result is the one
 *     that counts. Hosting read `cancelled` as a failure and never shipped.
 */

/**
 * What makes a commit one that Hosting has to wait for. Every entry must also
 * be in deploy-firebase.yml's trigger list, or Hosting would wait for a run
 * that never starts (test:hosting-firebase-wait checks).
 */
export const FIREBASE_PATHS = Object.freeze([
  'firestore.rules',
  'firestore.indexes.json',
  'storage.rules',
  'firebase.json',
  '.firebaserc',
  'functions',
  '.github/workflows/deploy-firebase.yml',
])

/** deploy-firebase.yml's `run-name` for a manual run that deploys everything. */
export const FULL_MANUAL_TITLE = 'Deploy Firebase (manual, target all)'

/** A push run, or a manual run of everything. A run of one part proves little. */
export function deploysEverything(run) {
  if (run?.event === 'push') return true
  return run?.event === 'workflow_dispatch' && run?.display_title === FULL_MANUAL_TITLE
}

/**
 * @param {Array}    runs    workflow runs from the GitHub API, any order
 * @param {Function} covers  (sha) => true when that commit contains the one
 *                           being waited for
 * @returns {{action: 'go'|'wait'|'fail'|'dropped', run: object|null, why: string}}
 *   `dropped`: the newest run was cancelled and nothing has replaced it yet.
 *   The caller gives a replacement a moment to appear, then fails.
 */
export function judgeRuns(runs, covers) {
  const relevant = (runs || [])
    .filter((run) => deploysEverything(run) && covers(run.head_sha))
    .sort((a, b) => Number(b.run_number ?? b.id) - Number(a.run_number ?? a.id))

  const done = relevant.find((run) => run.status === 'completed' && run.conclusion === 'success')
  if (done) return { action: 'go', run: done, why: 'Deploy Firebase completed successfully' }

  const busy = relevant.find((run) => run.status !== 'completed')
  if (busy) return { action: 'wait', run: busy, why: `Deploy Firebase is ${busy.status}` }

  const newest = relevant[0]
  if (!newest) return { action: 'wait', run: null, why: 'no Deploy Firebase run for these changes is visible yet' }
  if (newest.conclusion === 'cancelled') {
    return { action: 'dropped', run: newest, why: 'Deploy Firebase was cancelled and nothing has replaced it' }
  }
  return { action: 'fail', run: newest, why: `Deploy Firebase concluded with '${newest.conclusion}'` }
}
