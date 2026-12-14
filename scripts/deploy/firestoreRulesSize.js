/**
 * Keeps the deployed firestore.rules under Firebase's size limit.
 *
 * Firebase refuses a ruleset whose source is larger than 262,144 bytes
 * ("Total size of sources must be smaller than 262144"). firestore.rules is
 * mostly explanation: about 155 KB of it is full-line `//` comments. On
 * 2026-12-14 the file reached 264,025 bytes (#3037), every push deploy failed
 * at the rules check, and Hosting, which waits on that deploy, did not ship.
 *
 * So the deploy ships the file WITHOUT its full-line comments, and the
 * repository keeps them. Only lines whose first non-space characters are `//`
 * are dropped. Rules strings never span lines, so such a line is always a
 * comment; an inline comment after code is left alone, because telling it
 * apart from `//` inside a string would need a parser. Every other line is
 * kept, unchanged and in order, so the deployed rules mean exactly what the
 * repository says.
 *
 * Tests: scripts/deploy/firestoreRulesSize.test.js (test:firestore-rules-size).
 */

/** Firebase's limit on a ruleset's source, in bytes. */
export const RULES_SOURCE_LIMIT_BYTES = 262144

/** What a deploy may use before the test starts failing, so a warning comes early. */
export const RULES_SOURCE_BUDGET_BYTES = 230000

const COMMENT_LINE = /^[ \t]*\/\//

export function isCommentLine(line) {
  return COMMENT_LINE.test(line)
}

/** The rules as they are deployed: full-line comments removed. */
export function stripCommentLines(text) {
  return String(text)
    .split('\n')
    .filter((line) => !isCommentLine(line))
    .join('\n')
}

export function byteLength(text) {
  return new TextEncoder().encode(String(text)).length
}
