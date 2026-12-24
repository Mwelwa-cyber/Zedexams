/**
 * The number on a menu entry: the sum of its tabs' numbers, so a page with
 * something waiting is never hidden behind an entry that shows nothing. A tab,
 * or an entry without tabs, shows its own. A number that is not known counts
 * as nothing. Pure.
 */
const keysOf = (item) => {
  const keys = (item?.tabs || []).map((tab) => tab.badgeKey).filter(Boolean)
  return keys.length ? keys : [item?.badgeKey].filter(Boolean)
}

export function navCount(item, badges = {}) {
  return keysOf(item).reduce((sum, key) => sum + (Number(badges?.[key]) || 0), 0)
}

/** Red: a new child safety report is behind this entry or tab. Pure. */
export function navUrgent(item, badges = {}) {
  return keysOf(item).includes('reports') && Number(badges?.childSafety) > 0
}
