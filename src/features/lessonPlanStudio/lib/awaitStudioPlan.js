/**
 * Follow a lesson-plan generation the server is still working on.
 *
 * The studio's generate call can return `{status: 'processing'}` when the
 * server already holds this exact request (same idempotency key) in flight:
 * the teacher pressed Generate again after the first request was dropped.
 * Safari drops a long request when the tab goes to the background or the
 * screen locks, and the plan call takes one to two minutes, so this is the
 * common case there. The studio used to return on 'processing' and leave the
 * canvas on its spinner for good. Asking again with the same key is cheap —
 * the server reserves nothing new and returns the finished plan once it exists.
 *
 * @param {object} args
 * @param {object} args.first          the first callable result ({data})
 * @param {() => Promise<object>} args.ask   re-asks with the same key
 * @param {() => boolean} args.isCancelled   true once the teacher pressed Stop
 * @param {(ms: number) => Promise<void>} [args.sleep]
 * @param {number} [args.intervalMs]
 * @param {number} [args.maxAsks]
 * @returns {Promise<{result: object|null, cancelled: boolean}>}
 *   `result` is the first result that is not 'processing'. Throws when the
 *   server is still working after `maxAsks`.
 */
export async function awaitStudioPlan({
  first,
  ask,
  isCancelled,
  sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  // 10 s keeps a follow inside studioGenerateLessonPlan's 8-per-minute rate
  // limit; 18 asks is three minutes, past the function's own 120 s timeout.
  intervalMs = 10_000,
  maxAsks = 18,
}) {
  let result = first
  let asks = 0
  while (result?.data?.status === 'processing') {
    if (asks >= maxAsks) {
      throw new Error('Your lesson plan is still being written. Please try again in a minute.')
    }
    await sleep(intervalMs)
    if (isCancelled()) return { result: null, cancelled: true }
    asks += 1
    result = await ask()
    if (isCancelled()) return { result: null, cancelled: true }
  }
  return { result, cancelled: false }
}
