#!/usr/bin/env node
/* global console, process */
/**
 * CLI over affectedFunctions.js, for `deploy-firebase.yml`.
 *
 *   node scripts/deploy/resolveAffectedFunctions.mjs <base-sha>
 *
 * Compares the checked-out tree with `<base-sha>` (the last commit a push
 * deploy succeeded on) and prints ONE line on stdout — the functions part of
 * `firebase deploy --only`:
 *
 *   functions                      full deploy
 *   functions:a,functions:b        only these
 *   (empty line)                   no function changed
 *
 * The explanation goes to stderr so the workflow log shows why. Any failure —
 * an unfetchable base, a git error, an unparseable file — prints `functions`:
 * this script can only ever narrow a deploy when it has proved it may.
 */
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { onlyFragment, resolveFunctionsTarget } from './affectedFunctions.js'

const git = (args, options = {}) =>
  execFileSync('git', args, { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, ...options })

function decide(baseSha) {
  if (!/^[0-9a-f]{7,40}$/i.test(baseSha || '')) {
    return { mode: 'full', functions: [], reason: 'no usable base commit was given' }
  }
  const scratch = mkdtempSync(path.join(os.tmpdir(), 'functions-base-'))
  try {
    // The checkout is shallow; make sure the base commit's tree is present.
    try {
      git(['cat-file', '-e', `${baseSha}^{commit}`], { stdio: 'ignore' })
    } catch {
      git(['fetch', '--no-tags', '--depth=1', 'origin', baseSha], { stdio: 'ignore' })
    }
    const changedFiles = git(['diff', '--name-only', baseSha, 'HEAD']).split('\n').filter(Boolean)

    const archive = execFileSync('git', ['archive', '--format=tar', baseSha, 'functions'], {
      maxBuffer: 1024 * 1024 * 1024,
    })
    // cwd, not `-C <path>`: GNU tar reads a Windows `C:\\…` path as a remote host.
    execFileSync('tar', ['-x'], { input: archive, cwd: scratch })

    return resolveFunctionsTarget({
      baseFunctionsDir: path.join(scratch, 'functions'),
      headFunctionsDir: path.resolve('functions'),
      changedFiles,
    })
  } catch (err) {
    return { mode: 'full', functions: [], reason: `could not compare against ${baseSha} (${err.message.split('\n')[0]})` }
  } finally {
    rmSync(scratch, { recursive: true, force: true })
  }
}

const decision = decide(process.argv[2])
const label = { full: 'FULL functions deploy', named: 'Named functions deploy', none: 'No functions to deploy' }[decision.mode]
console.error(`${label}: ${decision.reason}`)
if (decision.mode === 'named') console.error(decision.functions.join('\n'))
console.log(onlyFragment(decision))
