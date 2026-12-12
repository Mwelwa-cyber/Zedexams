/**
 * Wait until a live route has filled in — by MEASURING it, not by the clock.
 *
 * Pure of puppeteer on purpose: the caller hands over `measureCount` (how many
 * text pairs the page shows right now), so the decision can be tested without a
 * browser — see `scripts/test-route-settle.mjs`. Used by
 * `scripts/test-route-contrast.mjs`, which runs in the "Build + mobile smoke" CI
 * job.
 *
 * ## The rule, and the flake it replaces
 *
 * Two agreeing reads mean the page has stopped changing, but a page can stop
 * changing because it is not DONE yet. `/` is `<RootRedirect />` and then a
 * lazily imported route: between the shell painting and the chunk arriving the
 * page is perfectly still at 8–10 pairs, against the ~175 a filled-in `/` yields.
 * The earlier rule returned on two agreeing reads WHATEVER the count, so a chunk
 * more than ~450 ms late (three polls of 150 ms) was measured as a half-painted
 * page and reported as "the route did not settle" — on a check that gates every
 * pull request, intermittently, and never on a warm machine. Delaying the lazy
 * chunks by 400 ms reproduces it deterministically (8 pairs); CI showed 8 and 10.
 * CPU contention alone does not: the race is a late chunk, not a slow processor.
 *
 * So agreement only counts once the page is past `minPairs`. Below it the loop
 * keeps polling until the deadline, and a route that truly never fills in still
 * fails: this returns the last count it read and the CALLER checks that against
 * the minimum, so there is one failure message rather than two.
 *
 * Bounded by `deadlineMs`; never throws for a page that did not settle.
 */
export const SETTLE_POLL_MS = 150
export const SETTLE_DEADLINE_MS = 6_000

const defaultSleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

/**
 * @param {object} args
 * @param {() => Promise<number>} args.measureCount  text pairs on the page now; may throw
 * @param {number} args.minPairs                       the floor a filled-in route clears
 * @param {number} [args.pollMs]
 * @param {number} [args.deadlineMs]
 * @param {(ms: number) => Promise<void>} [args.sleep]   injected by tests
 * @param {() => number} [args.now]                       injected by tests
 * @returns {Promise<number|undefined>} the last count read, or undefined if every read failed
 */
export async function settleByMeasurement({
  measureCount,
  minPairs,
  pollMs = SETTLE_POLL_MS,
  deadlineMs = SETTLE_DEADLINE_MS,
  sleep = defaultSleep,
  now = Date.now,
}) {
  const started = now()
  let previous = -1
  let last
  while (now() - started < deadlineMs) {
    await sleep(pollMs)
    let count
    try {
      count = await measureCount()
    } catch {
      // A navigation mid-evaluate (a route that redirects) invalidates the
      // context. Treat it as "not settled yet" and let the next poll read the
      // page we landed on.
      previous = -1
      continue
    }
    last = count
    // Two agreeing reads AND past the bar. Agreement below the bar is a page
    // that is waiting, not a page that is done.
    if (count === previous && count >= minPairs) return count
    previous = count
  }
  return last
}
