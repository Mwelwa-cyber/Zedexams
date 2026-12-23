// Sign-up-in-flight state for AuthContext.
//
// The profile listener treats a missing `users/{uid}` as damage and repairs it
// by calling `bootstrapUserProfile`. During a sign-up the document is missing
// because the sign-up has not written it YET: Firebase announces the new
// account before the app has saved the role, grade, subjects and age the person
// chose. Repairing at that moment races the sign-up's own write, and when the
// repair wins, the account is left as a bare default learner and the real write
// is refused.
//
// So the repair waits until the sign-up has finished, one way or the other.
//
// A counter, not a boolean: two overlapping sign-ups (a double tap) must not
// let the first to finish release the second.

let running = 0

export function beginSignUp() {
  running += 1
}

/** Always call from a `finally` — a stuck count disables genuine profile repair. */
export function endSignUp() {
  running = Math.max(0, running - 1)
}

/** @returns {boolean} */
export function isSignUpInFlight() {
  return running > 0
}
