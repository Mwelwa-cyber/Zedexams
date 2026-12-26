export { pushShownOn } from '../../../shared/utils/pushShown'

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
