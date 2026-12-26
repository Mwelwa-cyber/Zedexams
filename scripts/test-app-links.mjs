#!/usr/bin/env node
/**
 * Links to zedexams.com that open in the Android app: the list in
 * AndroidManifest.xml against the real pages, both ways round.
 *
 * Every opening path is a page of the app. Nothing that must stay in the browser
 * matches: signing in, email links, guardian pages, a page that sells or pays.
 * And nothing of ours answers /.well-known/assetlinks.json, the file Firebase
 * Hosting makes and the phone checks. Text only: nothing here can compile Java.
 * Run: npm run test:app-links
 */
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { declaredRoutePaths, makeRouteMatcher } from './lib/declaredRoutes.mjs'
import { isNavigateFallbackDenied } from './lib/swNavigateFallback.mjs'
import { siteLinkPath } from '../src/shared/utils/appLink.js'

const url = (path) => new URL(`../${path}`, import.meta.url)
const read = (path) => readFileSync(url(path), 'utf8')
// Without its comments, which name paths and hosts of their own.
const manifest = read('android/app/src/main/AndroidManifest.xml').split('<!--')
  .map((part, i) => (i ? part.slice(part.indexOf('-->') + 3) : part)).join('')

// ── The filter ───────────────────────────────────────────────────────────────
const main = manifest.match(/<activity[^>]*android:name="\.MainActivity"[\s\S]*?<\/activity>/)[0]
const filters = [...manifest.matchAll(/<intent-filter[^>]*autoVerify="true"[\s\S]*?<\/intent-filter>/g)].map((m) => m[0])
assert.equal(filters.length, 1, 'one autoVerify filter')
const [filter] = filters
assert.ok(main.includes(filter), 'links open MainActivity')
assert.match(main, /android:launchMode="singleTask"/, 'a link comes to the app that is open, not to a second one')
for (const part of ['action.VIEW', 'category.DEFAULT', 'category.BROWSABLE']) assert.ok(filter.includes(`android.intent.${part}"`), part)
const data = [...filter.matchAll(/<data\s+android:(\w+)="([^"]*)"\s*\/>/g)].map(([, key, value]) => ({ key, value }))
assert.equal(data.length, (filter.match(/<data\b/g) || []).length, 'one attribute to a <data> line')
const of = (key) => data.filter((d) => d.key === key).map((d) => d.value)
// One host that fails the check stops every link on Android 11 and older.
assert.deepEqual([of('scheme'), of('host')], [['https'], ['zedexams.com']])
// Anything else (pathPattern, pathAdvancedPattern…) is read differently, or not at all, by an old Android.
assert.deepEqual([...new Set(data.map((d) => d.key))].sort(), ['host', 'path', 'pathPrefix', 'scheme'])
const exact = of('path')
const prefixes = of('pathPrefix')
assert.equal(new Set([...exact, ...prefixes]).size, exact.length + prefixes.length, 'nothing twice')
const opens = (path) => exact.includes(path) || prefixes.some((p) => path.startsWith(p))

// ── Every opening path is a real page ────────────────────────────────────────
const routes = [...new Set(declaredRoutePaths())].filter((r) => !r.includes('*'))
const isPage = makeRouteMatcher()
for (const path of exact) assert.ok(path === '' || isPage(path), `${path} is not a page of the app`)
const example = (route) => route.replace(/:\w+\??/g, 'x1')
for (const prefix of prefixes) {
  assert.ok(routes.some((r) => example(r).startsWith(prefix)), `no page starts with ${prefix}`)
}

// ── What stays in the browser ────────────────────────────────────────────────
const BROWSER = [
  '/auth/action', '/__/auth/action', '/__/auth/handler', '/login', '/register', '/verify-email', '/setup',
  '/api/email/unsubscribe', '/api/whatsapp/webhook', '/downloads/x1', '/consent',
  '/guardian-unlock', '/guardian', '/for-guardians', '/for-guardians/request/x1', '/parent/x1', '/family', '/family/plan',
  '/pricing', '/plans', '/grade-7', '/grade-12', '/my-subscription', '/subscription', '/teacher/subscription', '/teacher/welcome-to-pro',
  '/settings', '/settings/guardian', '/teacher/settings', '/delete-account', '/ask-a-grown-up',
  '/admin', '/admin/payments', '/teachers', '/timetables/x.pdf', '/privacy', '/terms', '/child-safety', '/status',
  '/.well-known/assetlinks.json', '/app.html', '/sitemap.xml',
]
for (const path of BROWSER) assert.ok(!opens(path), `${path} must stay in the browser`)

// The same, asked of the real pages: a new one that sells, signs in or belongs
// to a guardian must not slip under an opening path.
const STAYS = /^\/(login|register|verify-email|setup|auth|pricing|plans|grade-7|grade-12|my-subscription|subscription|guardian|for-guardians|family|parent|settings|admin|delete-account|ask-a-grown-up|privacy|terms|child-safety|status|teachers|blog|preferences|company|about|contact|help|profile|account|teacher\/(subscription|welcome-to-pro|settings|classic|dashboard-preview|profile))\b/
assert.deepEqual(routes.filter((r) => opens(example(r)) && STAYS.test(r)), [])

// ── The links the server and the share buttons send ──────────────────────────
for (const path of [
  '/', '/dashboard', '/daily', '/quizzes', '/topics', '/notes/x1', '/papers/x1', '/share/x1', '/games/play/x1', '/games/bee', '/games/bee/x1',
  '/teacher', '/teacher/library', '/teacher/register', '/teacher/assessment-papers/new', '/teacher/lesson-plans/new',
]) {
  assert.ok(opens(path), `${path} is sent to people and should open in the app`)
  assert.equal(siteLinkPath(`https://zedexams.com${path}`), path, path)
}

// ── Nothing of ours answers the file the phone checks ────────────────────────
const FILE = '/.well-known/assetlinks.json'
const { hosting } = JSON.parse(read('firebase.json'))
assert.notEqual(hosting.appAssociation, 'NONE', 'Firebase Hosting makes the file')
assert.ok(!existsSync(url(`public${FILE}`)), 'a file of ours would replace the one Firebase makes')
const hits = (glob) => new RegExp(`^${glob.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*\*/g, '\0').replace(/\*/g, '[^/]*').replace(/\0/g, '.*')}$`).test(FILE)
for (const { source, destination } of hosting.redirects || []) assert.ok(!hits(source || ''), `the redirect ${source} → ${destination} catches it`)
for (const { source, function: fn } of hosting.rewrites || []) assert.ok(!hits(source || '') || (source === '**' && !fn), `the rewrite ${source} catches it`)
assert.ok(isNavigateFallbackDenied(FILE), 'the service worker must not answer it')

// ── The app's side ───────────────────────────────────────────────────────────
const listener = read('src/app/SiteLinkListener.jsx')
assert.match(listener, /nativePlugin\('App'\)\?\.addListener\('appUrlOpen'/)
assert.doesNotMatch(listener, /\.getLaunchUrl/, 'it answers with the first link again after the page is loaded again')
const plugin = read('android/app/src/main/java/com/zedexams/android/AppLaunchPlugin.java')
const opener = plugin.slice(plugin.indexOf('public void openInBrowser('))
assert.match(opener, /startsWith\(SITE\)[\s\S]*setSelector\([\s\S]*startActivity\(/, 'without the selector the link comes straight back to the app')
assert.match(plugin, /SITE = "https:\/\/zedexams\.com\/"/)
assert.match(read('src/utils/openInBrowser.js'), /nativePlugin\('ZedAppLaunch'\)[\s\S]*openInBrowser\(\{ url:/)
console.log(`app links: ${exact.length + prefixes.length} paths open in the app, all passed`)
