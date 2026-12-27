import { useEffect, useMemo, useState } from 'react'
import { collection, limit, onSnapshot, orderBy, query, where } from 'firebase/firestore'
import { db } from '../../../firebase/config'
import ContentLoadError from '../../../shared/components/ContentLoadError'
import ShowMore, { useShowMore } from '../../../shared/components/ShowMore'
import Skeleton from '../../../shared/components/Skeleton'
import SeoHelmet from '../../../shared/components/SeoHelmet'
import { settleBlind } from '../../../shared/utils/liveList'
import { CHAT_FILTERS, CHAT_KEEP_DAYS, chatMillis, groupChats, notDelivered, notUnderstood } from '../lib/whatsappChatsCore'

// What parents and teachers asked the WhatsApp helper and what it answered.
// Read only: nothing here sends a message. A message for a person is in
// Problem reports, and so is anything about a child's safety. Learners' words
// are never saved, so they are not here either.

const PAGE_SIZE = 500
const DAY_MS = 24 * 60 * 60 * 1000

function fmt(at) {
  const ms = chatMillis(at)
  if (!ms) return '—'
  return new Date(ms).toLocaleString('en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })
}

function Exchange({ row }) {
  return (
    <li className="space-y-2">
      <div className="mr-8 rounded-2xl rounded-tl-sm bg-gray-100 px-3 py-2 text-sm text-gray-800">
        <p className="whitespace-pre-wrap break-words">{row.question}</p>
        {row.withFile && <p className="mt-1 text-xs text-gray-600">Sent with a picture or file that cannot be opened here.</p>}
        <p className="mt-1 text-xs text-gray-600">{fmt(row.at)}</p>
      </div>
      {row.answer ? (
        <div className="ml-8 rounded-2xl rounded-tr-sm bg-green-50 px-3 py-2 text-sm text-gray-800">
          <p className="whitespace-pre-wrap break-words">{row.answer}</p>
          {notUnderstood(row) && <p className="mt-1 text-xs font-bold text-orange-700">The helper did not understand this message.</p>}
          {notDelivered(row) && <p className="mt-1 text-xs font-bold text-red-700">This answer did not go out.</p>}
        </div>
      ) : (
        <p className="ml-8 text-xs theme-text-muted">No answer was needed.</p>
      )}
    </li>
  )
}

function ChatCard({ chat }) {
  const [open, setOpen] = useState(false)
  const last = chat.messages[chat.messages.length - 1]
  const count = chat.messages.length
  return (
    <div data-testid="whatsapp-chat" className="space-y-3 rounded-2xl border theme-border bg-white p-4">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="font-bold theme-text text-sm">{chat.name}</span>
        <span className="rounded-full bg-violet-100 px-2 py-0.5 text-xs font-bold capitalize text-violet-700">{chat.role}</span>
        <span className="text-xs theme-text-muted">{chat.contact}</span>
        <span className="text-xs theme-text-muted">{fmt(last.at)}</span>
      </div>
      {open
        ? <ul className="space-y-3">{chat.messages.map((row) => <Exchange key={row.id} row={row} />)}</ul>
        : <p className="truncate text-sm theme-text-muted">{last.question}</p>}
      <button type="button" aria-expanded={open} onClick={() => setOpen((v) => !v)} className="min-h-[44px] text-sm font-bold underline theme-accent-text">
        {open ? 'Close chat' : `Read chat (${count === 1 ? '1 message' : `${count} messages`})`}
      </button>
    </div>
  )
}

export default function WhatsAppChats() {
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [loadFailed, setLoadFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [filter, setFilter] = useState('all')
  const [search, setSearch] = useState('')

  useEffect(() => {
    setLoading(true)
    setLoadFailed(false)
    const q = query(
      collection(db, 'whatsappChats'),
      where('at', '>', new Date(Date.now() - CHAT_KEEP_DAYS * DAY_MS)),
      orderBy('at', 'desc'),
      limit(PAGE_SIZE),
    )
    // Offline, the device's own copy may hold nothing. That is not "no chats".
    const list = settleBlind((snap) => {
      setRows(snap.docs.map((d) => ({ id: d.id, ...d.data() })))
      setLoadFailed(false)
      setLoading(false)
    }, () => { setLoadFailed(true); setLoading(false) })
    const stop = onSnapshot(q, { includeMetadataChanges: true }, list.next, (err) => {
      console.error('WhatsApp chats load failed', err)
      list.stop()
      setLoadFailed(true)
      setLoading(false)
    })
    return () => { list.stop(); stop() }
  }, [attempt])

  const chats = useMemo(() => groupChats(rows, { filter, search }), [rows, filter, search])
  const { shown, more } = useShowMore(chats, 30, `${filter}|${search}`)

  return (
    <div className="space-y-5">
      <SeoHelmet title="WhatsApp chats" noIndex />
      <div>
        <h1 className="text-2xl font-black theme-text">WhatsApp chats</h1>
        <p className="mt-0.5 text-sm theme-text-muted">
          What parents and teachers asked the WhatsApp helper, and what it answered. Chats are deleted after {CHAT_KEEP_DAYS} days.
          Messages for a person are in Problem reports.
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-2 text-sm">
        {CHAT_FILTERS.map(([id, label]) => (
          <button
            key={id}
            type="button"
            aria-pressed={filter === id}
            onClick={() => setFilter(id)}
            className={`min-h-[44px] rounded-full border px-4 font-bold ${
              filter === id ? 'border-emerald-700 bg-emerald-700 text-white' : 'theme-border theme-text'
            }`}
          >
            {label}
          </button>
        ))}
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          aria-label="Search chats"
          placeholder="Search a name, number or word"
          className="theme-input min-h-[44px] w-full rounded-xl border theme-border px-3 text-base sm:w-72"
        />
      </div>

      {loading ? (
        <div className="space-y-3">
          {Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} height={120} className="!rounded-2xl" />)}
        </div>
      ) : loadFailed && rows.length === 0 ? (
        <ContentLoadError title="Could not load the chats" message="Check your connection and try again." onRetry={() => setAttempt((n) => n + 1)} />
      ) : chats.length === 0 ? (
        <div className="theme-card border theme-border rounded-2xl py-16 text-center shadow-elev-sm">
          <p className="font-black theme-text">Nothing here</p>
          <p className="mt-1 text-sm theme-text-muted">
            {rows.length === 0 ? 'No parent or teacher has written to the WhatsApp helper in this time.' : 'No chats match.'}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {shown.map((chat) => <ChatCard key={chat.chat} chat={chat} />)}
          <ShowMore {...more} />
          {rows.length >= PAGE_SIZE && (
            <p className="text-center text-xs theme-text-muted">Showing the newest {PAGE_SIZE} messages.</p>
          )}
        </div>
      )}
    </div>
  )
}
