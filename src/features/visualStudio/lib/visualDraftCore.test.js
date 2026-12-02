/** Run: node src/features/visualStudio/lib/visualDraftCore.test.js */
import {
  VISUAL_DRAFT_TTL, MAX_DRAFT_CHARS, visualDraftKey, canvasSignature, persistableImageUrl,
  pickVisualFields, buildVisualDraftPayload, parseVisualDraft,
} from './visualDraftCore.js'

let failures = 0
const assert = (c, m) => { if (c) console.log(`  ✓ ${m}`); else { failures += 1; console.error(`  ✗ ${m}`) } }
const NOW = 1_800_000_000_000
const state = { objects: [{ id: 'a', x: 0.1, y: 0.2, text: 'root' }], title: 'Plant cell', version: 'teacher', instruction: 'Name the parts', followUps: [] }
const visual = { title: 'Plant cell', grade: '7', subject: 'science', imageUrl: 'https://x/y.png', style: 'bw', secretField: 'nope' }
const baseline = canvasSignature({ ...state, objects: [] })
const args = { uid: 'u1', visual, imageUrl: visual.imageUrl, state, baselineSignature: baseline, now: NOW }

console.log('key + signature')
assert(visualDraftKey('u1') === 'zedexams-visual-draft:u1', 'per-user key')
assert(visualDraftKey('') === null, 'no user → no key')
assert(canvasSignature(state) === canvasSignature({ ...state }), 'stable')
assert(canvasSignature(state) !== canvasSignature({ ...state, title: 'x' }), 'title changes it')
assert(canvasSignature(state) !== canvasSignature({ ...state, objects: [{ ...state.objects[0], x: 0.5 }] }), 'moving a label changes it')
assert(canvasSignature(state) !== canvasSignature({ ...state, followUps: ['Q'] }), 'follow-ups change it')

console.log('image rules')
assert(persistableImageUrl('https://a/b.png'), 'https is fine')
assert(persistableImageUrl(''), 'empty (blank canvas) is fine')
assert(persistableImageUrl('data:image/png;base64,AAAA'), 'a small inline image is fine')
assert(!persistableImageUrl('blob:http://x/123'), 'a blob: URL dies with the page → refused')
assert(!persistableImageUrl('data:image/png;base64,' + 'A'.repeat(200_000)), 'a large inline image would blow the quota → refused')
assert(!persistableImageUrl('javascript:alert(1)'), 'anything else is refused')

console.log('visual fields')
const picked = pickVisualFields(visual)
assert(picked.grade === '7' && picked.subject === 'science', 'keeps the fields the canvas reads')
assert(!('secretField' in picked), 'drops everything else')

console.log('payload')
const p = buildVisualDraftPayload(args)
assert(p && p.key === 'zedexams-visual-draft:u1', 'a changed canvas is worth saving')
assert(p.draft.visual.imageUrl === 'https://x/y.png' && p.draft.state.title === 'Plant cell', 'carries image + state')
assert(p.draft.baselineSignature === baseline && p.draft.savedAt === NOW, 'carries baseline + time')
assert(buildVisualDraftPayload({ ...args, state: { ...state, objects: [] } }) === null, 'unchanged since open → nothing')
assert(buildVisualDraftPayload({ ...args, uid: null }) === null, 'no user → nothing')
assert(buildVisualDraftPayload({ ...args, imageUrl: 'blob:x' }) === null, 'blob image → nothing (cannot be restored)')
assert(buildVisualDraftPayload({ ...args, state: { ...state, instruction: 'x'.repeat(MAX_DRAFT_CHARS) } }) === null, 'over the size cap → nothing')
assert(buildVisualDraftPayload({ ...args, visual: null }) === null, 'no visual → nothing')

console.log('parse')
const raw = JSON.stringify(p.draft)
assert(parseVisualDraft(raw, NOW + 1000)?.state.title === 'Plant cell', 'round-trips')
assert(parseVisualDraft(raw, NOW + VISUAL_DRAFT_TTL + 1) === null, 'expired')
assert(parseVisualDraft('{bad', NOW) === null, 'corrupt')
assert(parseVisualDraft(JSON.stringify({ ...p.draft, state: null }), NOW) === null, 'no state')
assert(parseVisualDraft(JSON.stringify({ ...p.draft, visual: { imageUrl: 'blob:x' } }), NOW) === null, 'a tampered blob image is refused on read too')
assert(parseVisualDraft(JSON.stringify({ ...p.draft, savedAt: 'x' }), NOW) === null, 'bad savedAt')
assert(parseVisualDraft(null, NOW) === null, 'null')

if (failures) { console.error(`\n${failures} assertion(s) failed.`); process.exit(1) }
console.log('\nAll visualDraftCore tests passed.')
