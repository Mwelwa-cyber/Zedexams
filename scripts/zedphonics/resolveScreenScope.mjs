#!/usr/bin/env node
/* global console, process */
/**
 * CLI over screenScope.js, for ci.yml's "Zedphonics scope" job.
 *
 * Writes `run=true|false`. On a pull request it compares the merge commit with
 * its first parent (main), so the checkout needs fetch-depth 2. A manual run
 * draws the screens unless its `zedphonics` box is unticked.
 *
 * Anything that goes wrong exits non-zero, and "Build + mobile smoke" then
 * fails: a scope that could not be worked out is never read as "nothing to draw".
 */
import { execFileSync } from 'node:child_process'
import { appendFileSync, readFileSync } from 'node:fs'
import { decide, drawnFiles, packageMatters } from './screenScope.js'

const git = (...args) => execFileSync('git', args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })

function resolve() {
  if (process.env.GITHUB_EVENT_NAME !== 'pull_request') {
    const run = process.env.ZEDPHONICS_WANTED !== 'false'
    return { run, why: run ? 'a manual run draws them' : 'switched off for this manual run', matched: [] }
  }
  // Both names of a renamed file, and no quoting of unusual ones.
  const changed = git('diff', '--name-only', '--no-renames', '-z', 'HEAD^1', 'HEAD').split('\0').filter(Boolean)
  return decide(changed, {
    drawn: drawnFiles(process.cwd()),
    packageMatters: changed.includes('package.json') && packageMatters(git('show', 'HEAD^1:package.json'), readFileSync('package.json', 'utf8')),
  })
}

const { run, why, matched } = resolve()
const says = `Zedphonics screens: ${run ? 'drawing them' : 'not needed'}, ${why}.`
console.log([says, ...matched.slice(0, 30).map((f) => `  ${f}`)].join('\n'))
if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `run=${run}\n`)
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${says}\n`)
