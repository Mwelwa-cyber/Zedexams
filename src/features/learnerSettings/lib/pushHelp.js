/**
 * Is the phone alerts switch on? Only when the learner wants them AND this
 * device has said yes. A new account wants them by default, and a switch that
 * read "on" before the phone was ever asked could only be turned off.
 * `permission` null is a device that has not answered yet: show what is saved.
 */
export function pushShownOn(wanted, permission) {
  return Boolean(wanted) && (permission === null || permission === undefined || permission === 'granted')
}

/**
 * What to save after asking and not getting a yes. A "no" on this device leaves
 * the choice as it was, so it cannot stop the alerts on the learner's phone.
 * Any other failure is saved as off.
 */
export function pushAfterRefusal(result, before) {
  return result === 'denied' || result === 'default' ? Boolean(before) : false
}

/**
 * What to tell a learner when alerts did not turn on. `result` is what
 * `requestPushPermission` returned, or null when it threw. In the app the
 * phone's own settings hold the answer; on the website the browser's do.
 */
export function pushProblem(result, { native = false } = {}) {
  if (result === 'granted') return ''
  if (result === 'denied') {
    return native
      ? 'Your phone is blocking alerts. Open your phone’s settings, find ZedExams and allow notifications. Then try again.'
      : 'Your browser is blocking alerts. Open its settings for this site and allow notifications. Then try again.'
  }
  if (result === 'default') return 'Alerts are still off. Turn this on again and choose Allow.'
  if (result === 'unsupported') return 'This device cannot show alerts. They still wait for you on the Alerts page.'
  return 'We could not turn alerts on. Check your internet and try again.'
}
