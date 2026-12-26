#!/usr/bin/env node
/**
 * Capacitor hook (package.json "capacitor:copy:after"). `cap copy` / `cap sync`
 * put the whole web build into the Android project; this takes out what the app
 * does not use. The list, and why: scripts/lib/leftOutOfApp.mjs.
 *
 * Capacitor sets CAPACITOR_PLATFORM_NAME and CAPACITOR_ROOT_DIR for hooks.
 */
import { existsSync, readdirSync, rmSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { leftOutOfApp } from './lib/leftOutOfApp.mjs'

const platform = process.env.CAPACITOR_PLATFORM_NAME || ''
const root = resolve(process.env.CAPACITOR_ROOT_DIR || process.cwd())
const web = join(root, 'android', 'app', 'src', 'main', 'assets', 'public')

if (platform === 'android' && existsSync(web)) {
  const there = leftOutOfApp(readdirSync(web)).filter((path) => existsSync(join(web, path)))
  for (const path of there) rmSync(join(web, path), { recursive: true, force: true })
  console.log(`Left ${there.length} files and folders out of the Android app (scripts/lib/leftOutOfApp.mjs).`)
}
