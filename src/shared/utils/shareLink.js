/**
 * Share a link the way this device can: the Android app's own share sheet, the
 * browser's, or else copy it. The app's WebView has no `navigator.share`, so
 * there the button used to only copy.
 *
 * @returns {Promise<'shared'|'closed'|'copied'|'failed'>} 'closed': they shut
 *   the share window, so nothing was sent and nothing is copied.
 */
import { isNativePlatform } from '../../utils/runtime.js'

export async function shareLink({ title, text, url }) {
  try {
    if (isNativePlatform()) {
      const { Share } = await import('@capacitor/share')
      await Share.share({ title, text, url, dialogTitle: title })
      return 'shared'
    }
    if (navigator.share) {
      await navigator.share({ title, text, url })
      return 'shared'
    }
  } catch (err) {
    if (err?.name === 'AbortError' || /cancel/i.test(err?.message || '')) return 'closed'
  }
  try {
    await navigator.clipboard.writeText([text, url].filter(Boolean).join('\n\n'))
    return 'copied'
  } catch {
    return 'failed'
  }
}
