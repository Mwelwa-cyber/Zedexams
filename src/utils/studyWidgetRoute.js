/**
 * The one rule for which pages the Android home screen widget may open:
 * plain in-app paths only, no host, query or protocol. The native side
 * applies the same pattern (StudyWidgets.safeRoute).
 */
const ROUTE_RE = /^\/[A-Za-z0-9/_-]{0,120}$/

/** `route` when it is a plain in-app path, else `fallback`. */
export function safeWidgetRoute(route, fallback = '/dashboard') {
  return typeof route === 'string' && ROUTE_RE.test(route) && !route.includes('//') ? route : fallback
}
