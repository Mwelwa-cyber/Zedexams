// Gifted papers: the client's half (src/engines/payment-engine/teacherGifts.js)
// against the server's (functions/teacherGifts/giftsCore.js), and what a gift
// opens on the teacher's screens.
//
// Run: node scripts/test-teacher-gifts-mirror.mjs
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import {
  GIFT_DOWNLOAD_DAYS, GIFT_STUDIOS, MAX_PER_GIFT, allGiftsLeft, giftCountText, giftDownloadsOpen, giftListText, giftsLeft, unseenGifts,
} from '../src/engines/payment-engine/teacherGifts.js'
import { opensStudio } from '../src/engines/payment-engine/teacherPlans.js'
import { isToolAvailable } from '../src/config/studioAvailability.js'

const server = createRequire(import.meta.url)('../functions/teacherGifts/giftsCore.js')

// The same studios, numbers and answers on both sides.
assert.deepEqual(GIFT_STUDIOS.map((s) => s.tool), [...server.GIFT_TOOLS])
assert.equal(MAX_PER_GIFT, server.MAX_PER_GIFT)
assert.equal(GIFT_DOWNLOAD_DAYS, server.GIFT_DOWNLOAD_DAYS)
for (const { tool } of GIFT_STUDIOS) assert.ok(isToolAvailable(tool), `${tool} is not offered to teachers any more: take it out of the gifts`)

const now = new Date('2027-01-05T10:00:00Z')
const day = 24 * 60 * 60 * 1000
for (const madeAgo of [0, 1, 6.9, 7, 30]) {
  const gifts = { left: {}, madeAt: { assessment: now.getTime() - madeAgo * day } }
  assert.equal(
    giftDownloadsOpen({ teacherGifts: gifts }, 'assessment', now),
    server.giftDownloadsOpen(server.readGifts(gifts), 'assessment', now.getTime()),
    `${madeAgo} days`,
  )
}

// What a browser is given by the server reads back as it was given.
let gifts = server.addGift(server.readGifts(null), { giftId: 'gift-0001', tool: 'scheme_of_work', count: 3, atMs: 1000, from: 'admin' })
gifts = server.addGift(gifts, { giftId: 'gift-0002', tool: 'lesson_plan', count: 1, atMs: 2000, from: 'admin' })
gifts = server.addGift(gifts, { giftId: 'gift-0003', tool: 'scheme_of_work', count: 2, atMs: 3000, from: 'admin' })
const profile = { role: 'teacher', teacherPlan: 'free', teacherGifts: server.giftsForScreens(gifts) }
assert.equal(giftsLeft(profile, 'scheme_of_work'), 5)
assert.equal(giftListText(allGiftsLeft(profile)), '1 lesson plan and 5 schemes of work')

// The pop-up: everything new in one, and nothing that was seen.
assert.deepEqual(unseenGifts(profile), { rows: [{ tool: 'lesson_plan', count: 1 }, { tool: 'scheme_of_work', count: 5 }], upTo: 3000 })
assert.deepEqual(unseenGifts({ ...profile, teacherGiftsSeenAt: 2000 }).rows, [{ tool: 'scheme_of_work', count: 2 }])
assert.equal(unseenGifts({ ...profile, teacherGiftsSeenAt: 3000 }), null)
assert.equal(unseenGifts(null), null)
assert.equal(unseenGifts({ teacherGifts: { news: [{ tool: 'flashcards', count: 3, atMs: 9 }] } }), null)

// A studio that is a locked sample on Free opens for its gift, and stays open
// while the paper made there can be downloaded.
const free = { role: 'teacher', teacherPlan: 'free' }
assert.equal(opensStudio('sba_task', free), false)
assert.equal(opensStudio('sba_task', { ...free, teacherGifts: { left: { sba_task: 1 } } }), true)
assert.equal(opensStudio('sba-task', { ...free, teacherGifts: { left: { sba_task: 0 }, madeAt: { sba_task: now.getTime() } } }, now), true)
assert.equal(opensStudio('sba_task', { ...free, teacherGifts: { left: { lesson_plan: 4 } } }), false)

assert.equal(giftCountText('assessment', 1), '1 assessment paper')
assert.equal(giftCountText('rubric', 1), '')
console.log('teacher gifts mirror: ok')
