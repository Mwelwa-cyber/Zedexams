// What the WhatsApp helper told parents and teachers (`whatsappChats`, written
// by functions/agents/whatsappChatLog.js), sorted into one card per number.
//
// Pure and dependency-free so it runs in the plain-node test suite.

/** Rows are deleted after this many days. Mirrors CHAT_KEEP_DAYS on the server. */
export const CHAT_KEEP_DAYS = 30

export const CHAT_FILTERS = Object.freeze([
  ['all', 'All'],
  ['parent', 'Parents'],
  ['teacher', 'Teachers'],
  ['unsure', 'Not understood'],
])

export function chatMillis(at) {
  if (!at) return 0
  if (typeof at.toMillis === 'function') return at.toMillis()
  if (typeof at.seconds === 'number') return at.seconds * 1000
  const n = new Date(at).getTime()
  return Number.isFinite(n) ? n : 0
}

/** Did the helper fail to follow this one, or fail to answer it? */
export const notUnderstood = (row) => row?.kind === 'unsure'
export const notDelivered = (row) => Boolean(row?.answer) && row?.status !== 'sent'

function matches(row, filter) {
  if (filter === 'unsure') return notUnderstood(row)
  return filter === 'all' || row.role === filter
}

/**
 * One entry per number, the newest chat first, its messages in the order they
 * were written. A chat stays whole when a filter or search finds one message
 * in it, so the message is read with what came before it.
 */
export function groupChats(rows, { filter = 'all', search = '' } = {}) {
  const chats = new Map()
  for (const row of rows || []) {
    if (!row?.chat) continue
    if (!chats.has(row.chat)) chats.set(row.chat, [])
    chats.get(row.chat).push(row)
  }
  const words = String(search).toLowerCase().split(/\s+/).filter(Boolean)
  const found = (list) => {
    const text = list.map((r) => `${r.name || ''} ${r.contact || ''} ${r.question || ''} ${r.answer || ''}`).join(' ').toLowerCase()
    return words.every((w) => text.includes(w))
  }
  return [...chats.entries()]
    .filter(([, list]) => list.some((r) => matches(r, filter)) && found(list))
    .map(([chat, list]) => {
      const messages = [...list].sort((a, b) => chatMillis(a.at) - chatMillis(b.at))
      const last = messages[messages.length - 1]
      return { chat, messages, name: last.name || 'WhatsApp user', contact: last.contact || '', role: last.role, latest: chatMillis(last.at) }
    })
    .sort((a, b) => b.latest - a.latest)
}
