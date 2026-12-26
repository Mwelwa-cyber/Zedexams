// "Your Google Play plan does not stop by itself", for every screen that
// deletes an account. Google takes the money, so deleting an account here does
// not end the plan there. An ordinary link: in the app Android opens it in the
// Play Store, on the website it opens in the browser.

const PLAY_SUBSCRIPTIONS_URL = 'https://play.google.com/store/account/subscriptions'

/** A Google Play plan that may charge again. A cancelled one is already stopped. */
function mayChargeAgain(profile) {
  if (profile?.googlePlayAutoRenewing === false) return false
  return profile?.googlePlayAutoRenewing === true || profile?.subscriptionProvider === 'google_play'
}

/**
 * @param {object} [props.profile] the account being deleted. Draws nothing when
 *   it has no Google Play plan. Leave it out on a page that cannot know.
 */
export default function PlayPlanNotice({ profile, className = '', linkClassName = '' }) {
  if (profile !== undefined && !mayChargeAgain(profile)) return null
  return (
    <div className={className}>
      <p style={{ margin: '0 0 8px' }}>
        {profile === undefined
          ? 'Do you pay through Google Play? Your plan does not stop by itself when the account is deleted. Cancel it in Google Play first.'
          : 'Your Google Play plan does not stop by itself. Cancel it in Google Play first, or Google will charge again.'}
      </p>
      <a href={PLAY_SUBSCRIPTIONS_URL} target="_blank" rel="noopener noreferrer" className={linkClassName}>
        Open Google Play subscriptions
      </a>
    </div>
  )
}
