import { SITE_ORIGIN, isNativePlatform } from './runtime.js'

/**
 * "Your connection" probe for the public status page.
 *
 * The probe used to fetch the absolute URL https://zedexams.com/zedexams-logo.png
 * in CORS mode from every runtime. That only works when the page itself is
 * served from https://zedexams.com:
 *   - In the Android app the WebView origin is https://localhost, so the
 *     request is cross-origin. Hosting sends no CORS header for the logo, the
 *     browser rejects the response and the page always said "Major outage"
 *     even on a good connection.
 *   - On any other host (www., *.web.app, preview channels) the site's CSP
 *     `connect-src 'self'` blocks the absolute URL for the same result.
 *
 * Now: on the web we probe the page's own origin (the CDN that just served the
 * page), and in the native app we probe the live site in `no-cors` mode, where
 * any response at all (an opaque one included) proves the device reached the
 * CDN. fetch() only rejects on a network failure, which is what "down" means.
 */
export const CONNECTION_PROBE_PATH = '/zedexams-logo.png'

export function connectionProbeRequest({ native = isNativePlatform() } = {}) {
  const bust = `probe=${Date.now()}`
  if (native) {
    return {
      url: `${SITE_ORIGIN}${CONNECTION_PROBE_PATH}?${bust}`,
      init: { method: 'HEAD', mode: 'no-cors', cache: 'no-store' },
    }
  }
  return {
    url: `${CONNECTION_PROBE_PATH}?${bust}`,
    init: { method: 'HEAD', cache: 'no-store' },
  }
}

/** Resolves to 'ok' or 'down'. Never throws. */
export async function probeConnection({ native = isNativePlatform(), fetchImpl = globalThis.fetch } = {}) {
  const { url, init } = connectionProbeRequest({ native })
  try {
    const res = await fetchImpl(url, init)
    if (res && res.type === 'opaque') return 'ok'
    return res && res.ok ? 'ok' : 'down'
  } catch {
    return 'down'
  }
}
