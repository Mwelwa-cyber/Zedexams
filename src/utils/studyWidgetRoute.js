/**
 * Which pages the Android home screen widget may open: pages of the app, never
 * a host or a protocol. The native side checks again (StudyWidgets.safeRoute).
 */
const ROUTE_RE = /^\/[A-Za-z0-9/_-]{0,120}$/
const LINK_RE = /^\/[A-Za-z0-9/_-]{0,120}\?[A-Za-z0-9=&%+._~*-]{1,240}$/

/** `route` when it is a plain in-app path, else `fallback`. */
export function safeWidgetRoute(route, fallback = '/dashboard') {
  return typeof route === 'string' && ROUTE_RE.test(route) && !route.includes('//') ? route : fallback
}

/** `{ link }` when `to` names more than a plain path (its topic), else `{}`. */
export function safeWidgetLink(to) {
  return typeof to === 'string' && LINK_RE.test(to) && !to.includes('//') ? { link: to } : {}
}
