import { App as CapacitorApp } from '@capacitor/app'

/**
 * Leave the Android app with the phone's Back button: put it in the background,
 * as other apps do, so it opens again where it was. Closing it instead (exitApp)
 * made every return a cold start.
 */
export function leaveApp() {
  Promise.resolve()
    .then(() => CapacitorApp.minimizeApp())
    .catch(() => CapacitorApp.exitApp())
    .catch(() => {})
}
