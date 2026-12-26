import { App as CapacitorApp } from '@capacitor/app'
import { leaveApp } from './leaveApp'
import { isNativePlatform } from './runtime'
import { takeLeftOutPicturesFromSite } from './sitePicture'
import { initAdaptiveStatusBar } from './statusBarManager'
import { handleBackPress } from '../shared/utils/backHandlerCore'

let initialized = false

/**
 * Initialise the Capacitor wrapper-only behaviours (adaptive system-bar icon
 * colour, hardware back button). True edge-to-edge (WebView drawn under fully
 * transparent bars) is owned natively by MainActivity's androidx EdgeToEdge +
 * the @capacitor-community/safe-area plugin, which passes the real bar insets
 * through to CSS env(safe-area-inset-*) so `.safe-top` / safe-area-bottom
 * chrome stays clear of the icons. No-ops on the web. Safe to call multiple
 * times.
 */
export function initNativeShell() {
  if (initialized) return
  if (!isNativePlatform()) return
  initialized = true

  // Transparent status bar with icons that adapt in real time to the brightness
  // of the content scrolling behind them (see statusBarManager.js). This also
  // subsumes the old theme-only icon flip — a theme switch shows up as a body
  // class mutation, which the manager re-samples.
  initAdaptiveStatusBar()
  takeLeftOutPicturesFromSite()

  // Android hardware back button: rely on Capacitor's own canGoBack
  // signal (it tracks the WebView's history) — window.history.length is
  // unreliable because the SPA's initial entry can read as length 1 even
  // after several pushState calls. Without this, every back press
  // hit the "no history → exit" branch.
  //
  // Before history moves, the press is offered to the back registry: an open
  // sheet or dialog closes, and a quiz in progress asks before it is left
  // (backHandlerCore.js). Only a press nothing took falls through.
  CapacitorApp.addListener('backButton', ({ canGoBack }) => {
    if (handleBackPress()) return
    if (canGoBack) {
      window.history.back()
    } else {
      leaveApp()
    }
  }).catch(() => {})
}
