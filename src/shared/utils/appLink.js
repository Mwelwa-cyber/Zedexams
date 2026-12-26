/**
 * Which address a tap from outside the page may open: a push notification, a
 * ringing study reminder, a home screen widget or a link to our website. One
 * rule for all of them.
 *
 * It answers with a path inside ZedExams, or null. Our own site's address
 * (what the server puts on a push) is taken as its path; another site, another
 * protocol or anything odd is refused, so a tap can never leave the app. The
 * Android side checks the same shape first (StudyReminderScheduler.isSafeLink).
 *
 * Pure: `node` tests run it directly.
 */
const OUR_SITE = /^https:\/\/(?:www\.)?zedexams\.com(?=[/?#]|$)/i
const IN_APP = /^\/(?!\/)[A-Za-z0-9/_~.-]{0,200}(?:\?[A-Za-z0-9=&%+._~*!'():,-]{1,300})?(?:#[A-Za-z0-9_-]{1,80})?$/

export function inAppLink(link) {
  if (typeof link !== 'string' || link.length > 700) return null
  const path = link.trim().replace(OUR_SITE, '') || (OUR_SITE.test(link.trim()) ? '/' : '')
  if (!IN_APP.test(path) || path.split(/[?#]/)[0].includes('//') || path.includes('..')) return null
  // A function's address, not a page.
  if (/^\/api(\/|$)/.test(path)) return null
  return path
}

/**
 * A tapped link to our website: the page to open in the app, or null when it is
 * one for the browser (a file such as a PDF, or an address the rule above
 * refuses). A query the rule refuses is dropped and the page still opens.
 */
export function siteLinkPath(url) {
  if (typeof url !== 'string' || !OUR_SITE.test(url.trim())) return null
  const path = inAppLink(url) ?? inAppLink(url.trim().split(/[?#]/)[0])
  return path && !/\.[^/]*$/.test(path.split(/[?#]/)[0]) ? path : null
}

/** One phone, several children: is this tap for the person signed in now? */
export function tapIsFor(owner, uid) {
  return Boolean(uid) && (!owner || owner === uid)
}
