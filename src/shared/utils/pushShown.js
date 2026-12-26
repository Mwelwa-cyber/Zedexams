/**
 * Is the push notifications switch on? Only when the person wants them AND this
 * device has said yes. A new account wants them by default, and a switch that
 * read "on" before the phone was ever asked could only be turned off.
 * `permission` null is a device that has not answered yet: show what is saved.
 */
export function pushShownOn(wanted, permission) {
  return Boolean(wanted) && (permission === null || permission === undefined || permission === 'granted')
}
