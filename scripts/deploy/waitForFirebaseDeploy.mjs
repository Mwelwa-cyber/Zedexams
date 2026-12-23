#!/usr/bin/env node
/* global console, process, fetch, AbortSignal, setTimeout */
/**
 * CLI over hostingFirebaseWait.js, for deploy-hosting.yml.
 *
 *   node scripts/deploy/waitForFirebaseDeploy.mjs target <base-sha>
 *     Prints the newest commit since <base-sha> that needs a Firebase deploy,
 *     or an empty line. <base-sha> is the last commit Hosting deployed; when it
 *     is missing or unknown the whole history is searched, which can only make
 *     Hosting wait for a deploy that has already finished.
 *
 *   node scripts/deploy/waitForFirebaseDeploy.mjs wait <commit>
 *     Exits 0 once a Deploy Firebase run containing <commit> has succeeded, 1
 *     when it failed, was dropped, or did not finish in time.
 */
import { execFileSync } from 'node:child_process'
import { FIREBASE_PATHS, judgeRuns } from './hostingFirebaseWait.js'

const git = (args) => execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()
const isSha = (value) => /^[0-9a-f]{40}$/i.test(value || '')

function hasCommit(sha) {
  try {
    git(['cat-file', '-e', `${sha}^{commit}`])
    return true
  } catch {
    return false
  }
}

function findTarget(base) {
  const range = isSha(base) && hasCommit(base) ? `${base}..HEAD` : 'HEAD'
  console.error(range === 'HEAD'
    ? 'Last Hosting deploy unknown; looking through the whole history.'
    : `Looking at everything since the last Hosting deploy (${base}).`)
  return git(['log', '-1', '--first-parent', '-m', '--format=%H', range, '--', ...FIREBASE_PATHS])
}

/** Is `target` part of `sha`? A commit pushed after this checkout is fetched. */
function makeCovers(target) {
  const known = new Map()
  return (sha) => {
    if (!isSha(sha)) return false
    if (known.has(sha)) return known.get(sha)
    if (!hasCommit(sha)) {
      try {
        git(['fetch', '--no-tags', 'origin', 'main'])
      } catch { /* a failed fetch leaves the commit unknown: ask again next poll */ }
      if (!hasCommit(sha)) return false
    }
    let covered = true
    try {
      git(['merge-base', '--is-ancestor', target, sha])
    } catch {
      covered = false
    }
    known.set(sha, covered)
    return covered
  }
}

// An unreadable API is never reported as "no Deploy Firebase run": that would
// let Hosting ship past a functions deploy it never checked. The two kinds are
// told apart because they want opposite handling:
//
//   401/403/404: the token cannot read this repository's runs. That is
//     configuration (a missing `actions: read`, see the job's permissions
//     block) and will still be true in an hour, so fail NOW with the remedy.
//   anything else: a 5xx, a rate limit, a dropped connection. Those pass, so
//     keep polling inside the deadline.
async function fetchRuns(url, token) {
  let response
  try {
    response = await fetch(url, {
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
      },
      signal: AbortSignal.timeout(30_000),
    })
    if (response.ok) return (await response.json()).workflow_runs || []
  } catch (err) {
    console.log(`::warning::Deploy Firebase run lookup failed (${err.message}); trying again.`)
    return null
  }
  if ([401, 403, 404].includes(response.status)) {
    console.log(`::error::GitHub returned ${response.status} for the Deploy Firebase run lookup, so this job `
      + 'cannot tell whether the functions deploy succeeded. The job\'s GITHUB_TOKEN needs `actions: read` in '
      + 'deploy-hosting.yml\'s permissions block.')
    process.exit(1)
  }
  console.log(`::warning::Deploy Firebase run lookup failed with ${response.status}; trying again.`)
  return null
}

async function wait(target) {
  if (!isSha(target)) throw new Error(`not a commit: "${target}"`)
  const url = process.env.FIREBASE_RUNS_URL
  const pollMs = Number(process.env.FIREBASE_DEPLOY_POLL_SECONDS || 20) * 1000
  const deadline = Date.now() + Number(process.env.FIREBASE_DEPLOY_TIMEOUT_SECONDS || 3600) * 1000
  // A queued run is dropped by the push that replaces it, and that push's run
  // can take a moment to show in the list.
  const droppedGraceMs = 120_000
  let droppedSince = null
  const covers = makeCovers(target)
  const recovery = 'Skipping the Hosting deploy. Get Deploy Firebase green (re-run it, or run it by hand with '
    + 'target "all"), then run Deploy Hosting by hand.'

  console.log(`Waiting for a Deploy Firebase run that contains ${target}.`)
  while (Date.now() < deadline) {
    const runs = await fetchRuns(url, process.env.GITHUB_TOKEN)
    if (runs) {
      const { action, run, why } = judgeRuns(runs, covers)
      console.log(`${why}${run ? ` (run ${run.id}, ${run.head_sha.slice(0, 7)})` : ''}.`)
      if (action === 'go') return 0
      if (action === 'fail') {
        console.log(`::error::${why}. ${recovery}`)
        return 1
      }
      if (action === 'dropped') {
        droppedSince ??= Date.now()
        if (Date.now() - droppedSince >= droppedGraceMs) {
          console.log(`::error::${why}. ${recovery}`)
          return 1
        }
      } else {
        droppedSince = null
      }
    }
    await new Promise((resolve) => setTimeout(resolve, pollMs))
  }
  console.log(`::error::Timed out waiting for Deploy Firebase to complete. ${recovery}`)
  return 1
}

const [command, argument] = process.argv.slice(2)
if (command === 'target') console.log(findTarget(argument))
else if (command === 'wait') process.exitCode = await wait(argument)
else throw new Error('usage: waitForFirebaseDeploy.mjs target <base-sha> | wait <commit>')
