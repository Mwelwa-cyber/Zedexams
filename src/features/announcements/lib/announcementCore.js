/**
 * The words and rules of an announcement, shared by the banner everybody sees
 * and the admin page that writes it. Pure and tiny: the banner is in the shell
 * every visitor loads.
 */
import { lusakaDayString } from '../../../shared/utils/lusakaWeek.js'

export const TITLE_MAX = 80
export const BODY_MAX = 200

/** The last day it shows is a Zambian day (YYYY-MM-DD), that day included. */
export function hasEnded(item, now = new Date()) {
  return Boolean(item?.showUntil) && lusakaDayString(now) > item.showUntil
}
