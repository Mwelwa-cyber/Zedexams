#!/usr/bin/env node
/**
 * The festive launcher icons: the dates in FestiveSeasons.java, the
 * activity-aliases in AndroidManifest.xml and the pictures have to agree. A
 * mistake here leaves a phone with no ZedExams icon, or with two. Text only:
 * nothing here can compile Java.
 * Run: npm run test:android-festive-icons
 */
import assert from 'node:assert/strict'
import { existsSync, readFileSync, readdirSync } from 'node:fs'

const url = (path) => new URL(`../${path}`, import.meta.url)
const read = (path) => readFileSync(url(path), 'utf8')
const JAVA = 'android/app/src/main/java/com/zedexams/android'
const RES = 'android/app/src/main/res'
const seasons = read(`${JAVA}/FestiveSeasons.java`)
const switcher = read(`${JAVA}/FestiveIcon.java`)
// Without its comments, which name aliases of their own.
const manifest = read('android/app/src/main/AndroidManifest.xml').split('<!--')
  .map((part, i) => (i ? part.slice(part.indexOf('-->') + 3) : part)).join('')

// ── The icons in the manifest ────────────────────────────────────────────────
const attr = (tag, name) => tag.match(new RegExp(`android:${name}="([^"]*)"`))?.[1]
const aliases = [...manifest.matchAll(/<activity-alias\b[\s\S]*?<\/activity-alias>/g)].map(([tag]) => ({
  tag, name: attr(tag, 'name').slice(1), on: attr(tag, 'enabled'),
}))
const normal = seasons.match(/String NORMAL = "(\w+)"/)[1]
assert.equal(normal, 'MainActivity', 'icons on home screens point to .MainActivity (the screen itself up to 1.6.0)')
assert.deepEqual(aliases.filter((a) => a.on === 'true').map((a) => a.name), [normal], 'a new install shows the everyday icon, and only that')
for (const { tag, name, on } of aliases) {
  assert.ok(on === 'true' || on === 'false', `${name} says whether it is on`)
  assert.equal(attr(tag, 'targetActivity'), '.AppActivity', name)
  assert.equal(attr(tag, 'exported'), 'true', name)
  for (const part of ['action.MAIN', 'category.LAUNCHER']) assert.ok(tag.includes(`android.intent.${part}"`), `${name}: ${part}`)
}
// The screen itself is always on, so it must not be an icon of its own.
const activities = [...manifest.matchAll(/<activity\s[\s\S]*?<\/activity>/g)].map(([tag]) => tag)
assert.deepEqual(activities.map((tag) => attr(tag, 'name')), ['.AppActivity'])
assert.ok(!activities[0].includes('category.LAUNCHER'), 'a second icon beside the festive one')

// Icons a published version has had. One missing from the manifest is a phone
// that updates while showing it and is left with none: add here, never remove.
for (const name of ['MainActivity', 'IconIndependence', 'IconChristmas', 'IconNewYear']) {
  assert.ok(aliases.some((a) => a.name === name), `${name} must stay in the manifest`)
}
const festive = switcher.match(/String\[\] FESTIVE = \{([^}]*)\}/)[1].match(/\w+/g)
assert.deepEqual([...festive].sort(), aliases.map((a) => a.name).filter((n) => n !== normal).sort(), 'FestiveIcon.FESTIVE is every festive alias')

// ── The dates ────────────────────────────────────────────────────────────────
const table = [...seasons.matchAll(/new Season\("(\w+)", (\d+), (\d+), (\d+), (\d+)\)/g)]
  .map(([, icon, ...d]) => ({ icon, d: d.map(Number) }))
assert.equal(table.length, (seasons.match(/new Season\(/g) || []).length, 'every season is read')
const DAYS = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]
const year = DAYS.flatMap((n, m) => Array.from({ length: n }, (_, i) => (m + 1) * 100 + i + 1))
const taken = new Map()
for (const { icon, d: [fm, fd, tm, td] } of table) {
  assert.ok(festive.includes(icon), `${icon} has no icon in the manifest`)
  const from = fm * 100 + fd
  const to = tm * 100 + td
  assert.ok(year.includes(from) && year.includes(to), `${icon}: no such day`)
  for (const day of year.filter((x) => (from <= to ? x >= from && x <= to : x >= from || x <= to))) {
    assert.ok(!taken.has(day), `${day} belongs to both ${taken.get(day)} and ${icon}`)
    taken.set(day, icon)
  }
}
assert.ok(taken.size < 120, 'the everyday icon is the one people know: festive ones are for a few weeks')

// ── The pictures ─────────────────────────────────────────────────────────────
const colours = read(`${RES}/values/ic_launcher_festive_backgrounds.xml`)
const densities = readdirSync(url(RES)).filter((d) => /^mipmap-\w*dpi$/.test(d))
assert.equal(densities.length, 5)
for (const { tag, name } of aliases) {
  const icon = attr(tag, 'icon').replace('@mipmap/', '')
  assert.equal(attr(tag, 'roundIcon'), `@mipmap/${icon}_round`, name)
  for (const file of [icon, `${icon}_round`]) {
    const xml = read(`${RES}/mipmap-anydpi-v26/${file}.xml`)
    // Themed icons (Android 13+) go on showing the one-colour drawing.
    assert.match(xml, /<monochrome android:drawable="@drawable\/ic_launcher_monochrome"\/>/, file)
    if (name !== normal) {
      assert.ok(xml.includes(`@mipmap/${icon}_foreground"`) && xml.includes(`@color/${icon}_background"`), file)
      assert.ok(colours.includes(`name="${icon}_background"`), `${icon}: no background colour`)
    }
  }
  if (name === normal) continue
  for (const d of densities) {
    for (const file of [icon, `${icon}_round`, `${icon}_foreground`]) assert.ok(existsSync(url(`${RES}/${d}/${file}.webp`)), `${d}/${file}`)
  }
}

// ── The switching ────────────────────────────────────────────────────────────
// Opening the app by the alias's name would fail while a festive icon shows.
for (const file of readdirSync(url(JAVA))) {
  assert.ok(!/new Intent\([^)]*MainActivity\.class/.test(read(`${JAVA}/${file}`)), `${file} must open AppActivity.class`)
}
const show = switcher.slice(switcher.indexOf('void show('), switcher.indexOf('// In the manifest'))
assert.ok(show.indexOf('set(app, icon, true)') > 0 && show.indexOf('set(app, icon, true)') < show.indexOf('false'), 'the new icon goes on before the old one goes off')
assert.match(switcher, /setComponentEnabledSetting\([^;]*DONT_KILL_APP\)/)
assert.match(switcher, /if \(wait > 0\) \{[^}]*lookAgain\(app, now \+ wait\);\s*return;/, 'not at once when it would close the app')
assert.match(switcher, /if \(onScreen\) return IDLE_MS;/, 'never while the app is on screen')
// Some phones drop the alarm when the app is swiped away: the next time counts.
assert.match(switcher, /putLong\(KEY_WAITING, now\)/)
assert.match(switcher, /leftAt = closed \|\| waitedBefore\(context\) \? 0 :/)
assert.match(read(`${JAVA}/StudyReminderRestoreReceiver.java`), /FestiveIcon\.check\(context\)/, 'a restart drops the alarm')
const screen = read(`${JAVA}/AppActivity.java`)
assert.match(screen, /class AppActivity extends MainActivity/)
for (const call of ['FestiveIcon.entered()', 'FestiveIcon.left(this, false)', 'FestiveIcon.left(this, true)']) assert.ok(screen.includes(call), call)
const receiver = manifest.match(/<receiver\s+android:name="\.FestiveIcon"[\s\S]*?\/>/)
assert.ok(receiver && receiver[0].includes('android:exported="false"'))

console.log(`android festive icons: ${table.length} seasons, ${taken.size} days a year — all passed`)
