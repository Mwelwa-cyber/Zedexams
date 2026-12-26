import { isNativePlatform } from '../../utils/runtime.js'

/**
 * Where somebody who chose to sign out lands. In the Android app "/" is the
 * welcome screen, with Sign in and Create account on it; on the website it is
 * the long home page, so there it stays the sign-in page.
 *
 * Every "Sign out" button calls `choseToSignOut()` just before `logout()`. The
 * page's guard often acts first and would send them to the sign-in page, so it
 * asks `signInPage()`; that answers "/" until the welcome screen has been shown.
 * A session that ended by itself still goes to the sign-in page.
 */
let chose = false

export function choseToSignOut() { chose = isNativePlatform() }
export function welcomeShown() { chose = false }
export const signInPage = () => (chose ? '/' : '/login')
