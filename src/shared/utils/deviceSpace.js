/** The phone has no room left: said in one place, so every Save says the same. */

export const PHONE_FULL = 'Your phone is full. Remove some downloads and try again.'

/** Where the downloads can be removed. */
export const DOWNLOADS_PATH = '/offline'

export function isPhoneFull(err) {
  return err?.name === 'QuotaExceededError' || err?.name === 'NS_ERROR_DOM_QUOTA_REACHED' || err?.code === 22
}
