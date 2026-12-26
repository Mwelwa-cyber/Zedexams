import { SITE_ORIGIN, nativePlugin } from './runtime'

const plugin = () => nativePlugin('ZedAppLaunch')

/** The Android app only: on the website this is false. */
export const canOpenInBrowser = () => typeof plugin()?.openInBrowser === 'function'

/**
 * Open a page of our website in the phone's browser (AppLaunchPlugin.java). An
 * ordinary link would come straight back: the phone gives our addresses to the
 * app. Resolves to false when no browser opened.
 *
 * @param {string} path a path on zedexams.com
 */
export async function openInBrowser(path) {
  try {
    await plugin().openInBrowser({ url: `${SITE_ORIGIN}${path}` })
    return true
  } catch {
    return false
  }
}
