// Temporary: an in-memory Firestore, so the whole learner app can be drawn with no server.
import seed from '/src/features/notes/seed/grade7Seed.json'
export class Timestamp {
  constructor(s, n = 0) { this.seconds = s; this.nanoseconds = n }
  toDate() { return new Date(this.toMillis()) }
  toMillis() { return this.seconds * 1000 + Math.floor(this.nanoseconds / 1e6) }
  static now() { return Timestamp.fromMillis(Date.now()) }
  static fromDate(d) { return Timestamp.fromMillis(d.getTime()) }
  static fromMillis(ms) { return new Timestamp(Math.floor(ms / 1000), (ms % 1000) * 1e6) }
}
const DB = new Map()
const day = 864e5
const at = (ago) => Timestamp.fromMillis(Date.now() - ago * day)
const keyId = (k) => 'quiz_' + k.toLowerCase().replace(/[^a-z0-9]+/g, '_')
const put = (path, data) => DB.set(path, data)
for (const [key, items] of Object.entries(seed.quizzes)) {
  const id = keyId(key)
  const note = seed.notes.find((n) => (n.blocks || []).some((b) => b.quizKey === key))
  put(`quizzes/${id}`, { title: `${key} — Practice Quiz`, subject: note?.subject || 'Integrated Science', grade: '7', term: '', isPublished: true, publicAccess: true, status: 'published', quizType: 'practice', questionCount: items.length, totalMarks: items.length, passages: [], parts: [], createdBy: 'a', createdAt: at(5), updatedAt: at(5) })
  items.forEach((q, i) => put(`quizzes/${id}/questions/q${String(i).padStart(3, '0')}`, { type: 'mcq', text: q.q, options: q.options, correctAnswer: q.answer, explanation: q.explanation || '', topic: key, marks: 1, difficulty: 'medium', order: i, imageUrl: q.image ? `/notes/${q.image}` : '' }))
}
for (const n of seed.notes) {
  const blocks = JSON.parse(JSON.stringify(n.blocks || []))
  const qb = blocks.find((b) => b.type === 'quiz')
  if (qb?.quizKey) { qb.quizId = keyId(qb.quizKey); delete qb.quizKey }
  put(`lessons/${n.seedKey}`, { title: n.title, subject: n.subject, grade: '7', noteFormat: 'study', blocks, seedKey: n.seedKey, isPublished: true, publishedAt: at(9), createdAt: at(9), updatedAt: at(9), createdBy: 'a', ...(n.term ? { term: n.term } : {}) })
}
const PAPERS = [['science', 'Integrated Science', 2023], ['mathematics', 'Mathematics', 2023], ['english', 'English Language', 2022], ['social-studies', 'Social Studies', 2022], ['technology', 'Creative and Technology Studies', 2021], ['science', 'Integrated Science', 2020]]
const papers = PAPERS.map(([subject, name, year], i) => ({ id: `p${i}`, title: `Grade 7 ${name} ${year}`, grade: '7', subject, year, quizId: `pq${i}`, quizStatus: 'attached', specimen: false, examBoard: 'ECZ', source: 'ecz', isOfficial: true, sourceConfidence: 'confirmed', session: null, questionCount: 40, durationMinutes: 75, paperNumber: 1, slug: `grade-7-${subject}-${year}` }))
put('pastPapersIndex/published', { papers, updatedAt: at(0), count: papers.length })
const pool = Object.values(seed.quizzes).flat()
papers.forEach((p, i) => {
  put(`pastPapers/${p.id}`, { ...p, status: 'published', assets: [], createdAt: at(30), updatedAt: at(3) })
  put(`quizzes/${p.quizId}`, { title: p.title, subject: p.subject, grade: '7', isPublished: true, publicAccess: true, status: 'published', questionCount: 40, totalMarks: 40, passages: [], parts: [], createdAt: at(30) })
  pool.slice(i * 40, i * 40 + 40).forEach((q, k) => put(`quizzes/${p.quizId}/questions/q${String(k).padStart(3, '0')}`, { type: 'mcq', text: q.q, options: q.options, correctAnswer: q.answer, explanation: q.explanation || '', topic: 'Body systems', marks: 1, order: k, imageUrl: q.image ? `/notes/${q.image}` : '' }))
})
const U = 'u1'
seed.notes.filter((n) => (n.blocks || []).some((b) => b.type === 'quiz')).slice(0, 9).forEach((n, i) => {
  put(`noteProgress/${U}_${n.seedKey}`, { userId: U, uid: U, noteId: n.seedKey, status: i % 2 ? 'in-progress' : 'completed', percent: i % 2 ? 40 : 100, updatedAt: at(i), completedAt: i % 2 ? null : at(i) })
  const qk = (n.blocks.find((b) => b.type === 'quiz') || {}).quizKey
  if (qk) put(`results/r${i}`, { userId: U, uid: U, learnerId: U, quizId: keyId(qk), quizTitle: qk, title: qk, subject: n.subject, grade: '7', topic: n.title, score: 5 + i, totalMarks: 12, total: 12, percentage: Math.round((5 + i) / 12 * 100), completedAt: at(i), createdAt: at(i), topicScores: { [n.title]: { correct: 5 + i, total: 12 } }, answers: {} })
})
;['Quiz day! Five new questions are ready', 'You finished Diseases. Well done', 'Your weekly report is here'].forEach((t, i) => put(`users/${U}/notifications/n${i}`, { title: t, body: 'Tap to open it and carry on where you stopped yesterday.', createdAt: at(i), read: i > 0, type: 'learning', link: '/daily' }))
put(`users/${U}`, { role: 'learner', displayName: 'Christabel Mwansa', grade: '7' })
window.__db = DB

const norm = (v) => (v instanceof Timestamp ? v.toMillis() : v instanceof Date ? v.getTime() : v)
const get = (o, p) => String(p).split('.').reduce((x, k) => x?.[k], o)
class Ref { constructor(path) { this.path = path; this.id = path.split('/').pop(); this.type = 'document' } get parent() { return new Coll(this.path.split('/').slice(0, -1).join('/')) } }
class Coll { constructor(path, group) { this.path = path; this.id = path.split('/').pop(); this.group = group; this.cs = []; this.type = 'collection' } get parent() { const p = this.path.split('/').slice(0, -1).join('/'); return p ? new Ref(p) : null } }
let auto = 0
const join = (b, s) => [b?.path, ...s].filter(Boolean).join('/')
export const collection = (b, ...s) => new Coll(join(b, s))
export const collectionGroup = (b, id) => new Coll(id, true)
export const doc = (b, ...s) => new Ref(b instanceof Coll && !s.length ? `${b.path}/auto${auto++}` : join(b, s))
export const query = (c, ...cs) => { const q = new Coll(c.path, c.group); q.cs = [...c.cs, ...cs.flat()]; return q }
export const where = (f, op, v) => ({ k: 'w', f, op, v })
export const or = (...ws) => ({ k: 'or', ws })
export const orderBy = (f, d = 'asc') => ({ k: 'o', f, d })
export const limit = (n) => ({ k: 'l', n })
export const startAfter = (c) => ({ k: 'after', id: c?.id ?? c })
export const startAt = () => ({ k: 'x' })
export const documentId = () => '__id'
const ok = (d, w) => {
  if (w.k === 'or') return w.ws.some((x) => ok(d, x))
  const a = norm(w.f === '__id' ? d.id : get(d.v, w.f)); const v = Array.isArray(w.v) ? w.v.map(norm) : norm(w.v)
  switch (w.op) { case '==': return a === v; case '!=': return a !== undefined && a !== v; case 'in': return v.includes(a); case 'not-in': return !v.includes(a); case 'array-contains': return Array.isArray(a) && a.includes(v); case 'array-contains-any': return Array.isArray(a) && a.some((x) => v.includes(x)); case '>': return a > v; case '>=': return a >= v; case '<': return a < v; case '<=': return a <= v; default: return true }
}
const meta = { fromCache: false, hasPendingWrites: false }
const snapOf = (path) => { const v = DB.get(path); return { id: path.split('/').pop(), ref: new Ref(path), exists: () => v !== undefined, data: () => (v === undefined ? undefined : { ...v }), get: (f) => get(v, f), metadata: meta } }
function run(q) {
  const depth = q.path.split('/').length + 1
  let rows = [...DB.entries()].filter(([p]) => (q.group ? p.split('/').slice(-2)[0] === q.path : p.startsWith(q.path + '/') && p.split('/').length === depth)).map(([p, v]) => ({ p, id: p.split('/').pop(), v }))
  for (const c of q.cs) if (c.k === 'w' || c.k === 'or') rows = rows.filter((d) => ok(d, c))
  for (const c of q.cs.filter((x) => x.k === 'o').reverse()) rows = rows.filter((d) => c.f === '__id' || get(d.v, c.f) !== undefined).sort((a, b) => { const x = norm(get(a.v, c.f)); const y = norm(get(b.v, c.f)); return (x > y ? 1 : x < y ? -1 : 0) * (c.d === 'desc' ? -1 : 1) })
  const from = q.cs.find((x) => x.k === 'after'); if (from) rows = rows.slice(rows.findIndex((r) => r.id === from.id) + 1)
  const l = q.cs.find((x) => x.k === 'l'); if (l) rows = rows.slice(0, l.n)
  const docs = rows.map((r) => snapOf(r.p))
  return { docs, empty: !docs.length, size: docs.length, forEach: (f) => docs.forEach(f), metadata: meta, docChanges: () => docs.map((d) => ({ type: 'added', doc: d })) }
}
const read = (r) => (r instanceof Ref ? snapOf(r.path) : run(r))
export const getDoc = async (r) => read(r); export const getDocs = async (q) => read(q)
export const getDocFromServer = getDoc; export const getDocsFromServer = getDocs
export const getDocFromCache = getDoc; export const getDocsFromCache = getDocs
export const onSnapshot = (r, ...rest) => { const fn = rest.find((x) => typeof x === 'function') || rest.find((x) => x?.next)?.next; const t = setTimeout(() => fn?.(read(r)), 5); return () => clearTimeout(t) }
export const getCountFromServer = async (q) => { const n = run(q).size; return { data: () => ({ count: n }) } }
export const getAggregateFromServer = async (q, spec) => ({ data: () => Object.fromEntries(Object.keys(spec).map((k) => [k, 0])) })
export const sum = (f) => ({ f })
const clean = (v) => Object.fromEntries(Object.entries(v || {}).filter(([, x]) => !x?.__op).concat(Object.entries(v || {}).filter(([, x]) => x?.__op === 'now').map(([k]) => [k, Timestamp.now()])))
export const setDoc = async (r, v, o) => { DB.set(r.path, o?.merge ? { ...DB.get(r.path), ...clean(v) } : clean(v)) }
export const updateDoc = async (r, v) => { if (typeof v === 'object') DB.set(r.path, { ...DB.get(r.path), ...clean(v) }) }
export const addDoc = async (c, v) => { const r = doc(c); await setDoc(r, v); return r }
export const deleteDoc = async (r) => { DB.delete(r.path) }
export const serverTimestamp = () => ({ __op: 'now' })
export const increment = () => ({ __op: 'inc' }); export const arrayUnion = () => ({ __op: 'au' }); export const arrayRemove = () => ({ __op: 'ar' }); export const deleteField = () => ({ __op: 'del' })
export const writeBatch = () => { const ops = []; return { set: (...a) => ops.push(() => setDoc(...a)), update: (...a) => ops.push(() => updateDoc(...a)), delete: (...a) => ops.push(() => deleteDoc(...a)), commit: async () => { for (const f of ops) await f() } } }
export const runTransaction = async (_, f) => f({ get: async (r) => read(r), set: (...a) => { setDoc(...a) }, update: (...a) => { updateDoc(...a) }, delete: (...a) => { deleteDoc(...a) } })
export const waitForPendingWrites = async () => {}
export const initializeFirestore = () => ({}); export const persistentLocalCache = () => ({}); export const persistentMultipleTabManager = () => ({}); export const persistentSingleTabManager = () => ({})
export const getFirestore = () => ({})
