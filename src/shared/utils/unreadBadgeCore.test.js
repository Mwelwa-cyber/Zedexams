/**
 * Plain-node tests for the bell's unread-badge text.
 * Run: npm run test:unread-badge
 */
import assert from 'node:assert/strict'
import { formatUnreadBadge, UNREAD_BADGE_CAP } from './unreadBadgeCore.js'

// Nothing unread → no badge at all.
assert.equal(formatUnreadBadge(0), null)
assert.equal(formatUnreadBadge(-2), null)
assert.equal(formatUnreadBadge(undefined), null)
assert.equal(formatUnreadBadge(null), null)
assert.equal(formatUnreadBadge(NaN), null)
assert.equal(formatUnreadBadge('abc'), null)

// Up to the cap the exact number shows.
assert.equal(formatUnreadBadge(1), '1')
assert.equal(formatUnreadBadge(5), '5')
assert.equal(formatUnreadBadge(UNREAD_BADGE_CAP), '9')
assert.equal(formatUnreadBadge('3'), '3')
assert.equal(formatUnreadBadge(2.7), '2')

// Past the cap it stays two characters wide.
assert.equal(UNREAD_BADGE_CAP, 9)
assert.equal(formatUnreadBadge(10), '9+')
assert.equal(formatUnreadBadge(250), '9+')

// A caller may pass its own cap.
assert.equal(formatUnreadBadge(120, 99), '99+')
assert.equal(formatUnreadBadge(42, 99), '42')

console.log('unreadBadgeCore: all tests passed')
