#!/usr/bin/env node
/**
 * How the Android app starts: what MainActivity tells the page (the last page,
 * src/app/LastPage.jsx), what it does when the page's process is gone, and the
 * one-colour icon. Text only: nothing here can compile Java.
 * Run: npm run test:android-launch
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
const JAVA = 'android/app/src/main/java/com/zedexams/android'
const activity = read(`${JAVA}/MainActivity.java`)
const plugin = read(`${JAVA}/AppLaunchPlugin.java`)
const page = read('src/app/LastPage.jsx')

// The names meet: a typo on one side means the last page never opens again.
assert.match(plugin, /@CapacitorPlugin\(name = "ZedAppLaunch"\)[\s\S]*@PluginMethod\s+public void takeLaunch\(/)
assert.match(plugin, /put\("plain"/)
assert.match(page, /nativePlugin\('ZedAppLaunch'\)/)
assert.match(page, /takeLaunch\(\)/)

// Registered, and answered, before Capacitor starts the page.
const start = activity.indexOf('super.onCreate(savedInstanceState)')
for (const step of ['registerPlugin(AppLaunchPlugin.class)', 'AppLaunchPlugin.started(']) {
  const at = activity.indexOf(step)
  assert.ok(at > 0 && at < start, `${step} must come before super.onCreate()`)
}

// Whoever opened the app with a page of their own keeps it.
const started = activity.slice(activity.indexOf('boolean byTap'), start)
for (const extra of ['StudyWidgets.EXTRA_ROUTE', 'StudyReminderScheduler.EXTRA_PATH', 'EXTRA_PUSH']) {
  assert.ok(started.includes(`hasExtra(${extra})`), `a start with ${extra} is not a plain one`)
  assert.ok(activity.includes(`removeExtra(${extra})`), `an old ${extra} must be dropped when Android opens the app again by itself`)
}
// A link to our website is in the intent's data, not in an extra.
assert.ok(started.includes('launch.getData() != null'), 'a start with a link is not a plain one')
assert.match(activity.slice(0, activity.indexOf('boolean byTap')), /launch\.setData\(null\)/, 'an old link must be dropped too')

// The page's process is gone: build the screen again, but not for ever, and
// never straight back to a page that crashed it.
assert.match(activity, /public boolean onRenderProcessGone\(WebView \w+, RenderProcessGoneDetail detail\)/)
assert.match(activity, /RESTART_AGAIN_AFTER_MS[\s\S]*recreate\(\);\s*return true;/)
assert.match(activity, /SDK_INT >= Build\.VERSION_CODES\.O && detail\.didCrash\(\)/, 'didCrash() exists from Android 8 only')
assert.ok(started.includes('started(!pageCrashed && !byTap)'))

// The opening animation to its end, with its sound: once in the life of an
// installed app (owner, 24 Dec 2026), never in front of a page somebody tapped for.
assert.match(started, /boolean fullOpening = isFirstOpening\(\) && savedInstanceState == null && !byTap;\s*AppLaunchPlugin\.opening\(fullOpening\)/)
assert.match(activity, /putBoolean\("opened", true\)[\s\S]*firstInstallTime == app\.lastUpdateTime/, 'an app that was only updated was opened before')
assert.match(plugin, /void load\(\) \{\s*getBridge\(\)\.getWebView\(\)\.addJavascriptInterface\(new Opening\(\), "ZedOpening"\)/)
for (const word of ['takeFull', 'drawn']) {
  assert.match(plugin, new RegExp(`@JavascriptInterface\\s+public \\w+ ${word}\\(\\)`))
  assert.ok(read('public/zx-splash.js').includes(`window.ZedOpening.${word}()`), `the page must ask for ${word}`)
}

for (const icon of ['ic_launcher', 'ic_launcher_round']) {
  assert.match(read(`android/app/src/main/res/mipmap-anydpi-v26/${icon}.xml`), /<monochrome android:drawable="@drawable\/ic_launcher_monochrome"\/>/)
}
assert.match(read('android/app/src/main/res/drawable/ic_launcher_monochrome.xml'), /<vector/)
console.log('android launch: all passed')
