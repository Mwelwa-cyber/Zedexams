#!/usr/bin/env node
/**
 * Capacitor hook (package.json "capacitor:copy:after"): leave the Listen
 * recordings OUT of the Android app.
 *
 * `cap copy` / `cap sync` copy the whole web build (dist/) into the APK, and
 * dist/ includes public/notes/audio/ — 34 MB of note readings that anyone
 * with the APK could unzip, plan or no plan. From 2026-12 the app does not
 * play those copies at all: it downloads a reading from the locked Storage
 * folder note-audio/ with the learner's own sign-in (noteAudioStore.js). So
 * the bundled copies are dead weight and an open door, and this removes them
 * from the Android project after every copy. The website still serves them
 * for now, because Android builds up to 1.5.9 play them from there.
 *
 * Capacitor sets CAPACITOR_PLATFORM_NAME and CAPACITOR_ROOT_DIR for hooks.
 */
import { existsSync, rmSync } from 'node:fs'
import { join, resolve } from 'node:path'

const platform = process.env.CAPACITOR_PLATFORM_NAME || ''
const root = resolve(process.env.CAPACITOR_ROOT_DIR || process.cwd())

if (platform === 'android') {
  const dir = join(root, 'android', 'app', 'src', 'main', 'assets', 'public', 'notes', 'audio')
  if (existsSync(dir)) {
    rmSync(dir, { recursive: true, force: true })
    console.log('Left the Listen recordings out of the Android app (they download from locked Storage).')
  }
}
