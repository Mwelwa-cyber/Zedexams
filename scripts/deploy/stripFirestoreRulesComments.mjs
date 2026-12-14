#!/usr/bin/env node
/* global console, process */
/**
 * Deploy step: rewrites firestore.rules IN THE CI CHECKOUT without its
 * full-line comments, so the ruleset fits under Firebase's 262,144-byte limit.
 * Never run this on a working copy you mean to commit. See firestoreRulesSize.js.
 *
 *   node scripts/deploy/stripFirestoreRulesComments.mjs firestore.rules
 */
import {readFileSync, writeFileSync} from 'node:fs'
import {
  RULES_SOURCE_LIMIT_BYTES,
  byteLength,
  stripCommentLines,
} from './firestoreRulesSize.js'

const path = process.argv[2]
if (!path) {
  console.error('Usage: stripFirestoreRulesComments.mjs <rules file>')
  process.exit(2)
}

const before = readFileSync(path, 'utf8')
const after = stripCommentLines(before)
const size = byteLength(after)
console.log(`${path}: ${byteLength(before)} bytes in the repository, ${size} bytes deployed (limit ${RULES_SOURCE_LIMIT_BYTES}).`)
if (size >= RULES_SOURCE_LIMIT_BYTES) {
  console.error(`::error::${path} is ${size} bytes even without comments, over Firebase's ${RULES_SOURCE_LIMIT_BYTES}-byte limit.`)
  process.exit(1)
}
writeFileSync(path, after)
