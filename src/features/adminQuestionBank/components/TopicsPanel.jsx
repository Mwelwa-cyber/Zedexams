import { useEffect, useMemo, useRef, useState } from 'react'
import Button from '../../../shared/components/Button'
import ConfirmDialog from '../../../shared/components/ConfirmDialog'
import ShowMore, { useShowMore } from '../../../shared/components/ShowMore'
import { useToast } from '../../../shared/components/Toast'
import { gradeName } from '../../../utils/topicGrade'
import { askClaudeForTopics, askGroups, fileTopics, suggestTopics, undoTopics } from '../lib/bankTopicsService'
import { gradeLabel, readableLabel } from '../lib/reviewQueueCore'
import BankQuestion from './BankQuestion'
import TopicBox from './TopicBox'
import useBankQuestion from './useBankQuestion'

const n = v => (Number(v) || 0).toLocaleString()
const questionsOf = v => `${n(v)} question${v === 1 ? '' : 's'}`
const rowsIn = items => items.reduce((sum, q) => sum + q.ids.length, 0)
const where = q => [readableLabel(q.subject), gradeLabel(q.grade)].filter(Boolean).join(', ')
const NOT_SAVED = 'That did not work. Check your connection and try again.'

/** Questions with the same suggested topic, together. Biggest first. */
function byTopic(questions) {
  const groups = new Map()
  for (const q of questions) {
    const key = `${q.list}|${q.topic}`
    if (!groups.has(key)) groups.set(key, { key, topic: q.topic, where: where(q), questions: [] })
    groups.get(key).questions.push(q)
  }
  return [...groups.values()].sort((a, b) => b.questions.length - a.questions.length)
}

const hasGrade = q => Boolean(q.topicGrade?.old || q.topicGrade?.new)

/** 'Grade 5: 6, Grade 4: 3, not clear: 2'. The old syllabus's grade, or the new one's where only that is known. */
function gradesIn(items) {
  const counts = new Map()
  for (const q of items) {
    const name = gradeName(q.topicGrade?.old || q.topicGrade?.new) || 'not clear'
    counts.set(name, (counts.get(name) || 0) + q.ids.length)
  }
  const order = name => (name === 'not clear' ? -1 : Number(name.split(' ')[1]))
  return [...counts].sort((a, b) => order(b[0]) - order(a[0])).map(([name, count]) => `${name}: ${n(count)}`).join(', ')
}

/** The question with its pictures and choices, read only when it is opened. */
function WholeQuestion({ id, busy, onAnswer }) {
  const { row, status } = useBankQuestion(id)
  if (status === 'loading') return <p className="text-sm text-gray-500">Loading the question…</p>
  if (status !== 'ready') return <p className="text-sm text-red-700">This question could not be loaded.</p>
  return <BankQuestion row={row} busy={busy} onAnswer={onAnswer} />
}

function OneQuestion({ q, lists, busy, onChange, onFile, onAnswer }) {
  const [whole, setWhole] = useState(false)
  return (
    <div className="space-y-2 rounded-xl border border-gray-200 bg-white p-3">
      {whole ? <WholeQuestion id={q.ids[0]} busy={busy} onAnswer={onAnswer} /> : <p className="text-sm font-bold text-gray-800">{q.text}</p>}
      <p className="text-xs text-gray-500">
        {q.answer && <>Answer: {q.answer}. </>}{where(q)}{q.ids.length > 1 ? `. ${n(q.ids.length)} copies of it` : ''}
      </p>
      {q.byClaude && <p className="text-xs font-bold text-purple-700">Claude suggests this topic</p>}
      <TopicBox
        id={q.ids[0]} topic={q.topic} subtopic={q.subtopic} topicGrade={q.topicGrade} topics={lists[q.list]}
        onChange={next => onChange(q, next)}
      />
      <div className="flex flex-wrap gap-2">
        {onFile && <Button variant="primary" size="sm" disabled={busy || !q.topic.trim()} onClick={() => onFile([q])}>Save this topic</Button>}
        <Button variant="secondary" size="sm" aria-expanded={whole} onClick={() => setWhole(w => !w)}>
          {whole ? 'Show less' : 'See the whole question'}
        </Button>
      </div>
    </div>
  )
}

function TopicGroup({ group, lists, busy, onChange, onFile, onAnswer }) {
  const [open, setOpen] = useState(false)
  const { shown, more } = useShowMore(open ? group.questions : [], 20, group.key)
  return (
    <div className="space-y-3 rounded-2xl border border-gray-200 bg-gray-50 p-3">
      <div className="flex flex-wrap items-center gap-2">
        <p className="min-w-0 flex-1 basis-48 text-sm text-gray-700">
          <span className="font-black text-gray-800">{group.topic}</span> · {group.where} · {questionsOf(rowsIn(group.questions))}
          {' '}<span className="block text-xs text-gray-600">Topic taught in {gradesIn(group.questions)}</span>
        </p>
        <Button variant="secondary" size="sm" aria-expanded={open} onClick={() => setOpen(o => !o)}>{open ? 'Hide' : 'See them'}</Button>
        <Button variant="primary" size="sm" disabled={busy} onClick={() => onFile(group.questions)}>Save {n(rowsIn(group.questions))}</Button>
      </div>
      {shown.map(q => <OneQuestion key={q.ids[0]} q={q} lists={lists} busy={busy} onChange={onChange} onAnswer={onAnswer} />)}
      <ShowMore {...more} />
    </div>
  )
}

/**
 * Topics for the questions that have none. The suggestions come from the old and
 * the new syllabus and change nothing; a topic is saved only when a person
 * presses Save. Claude is asked only about what is left, and only when told to.
 *
 * @param {{last?: object, disabled: boolean, onBusy: (busy: boolean) => void, onPlan: (plan: object) => void, onFiled: (topics: Map<string, object> | null) => void, onAnswer: (rows: object[]) => void}} props
 *   `last` is agentControl/qix.topics: the last filing, while it can be undone.
 *   `onPlan` gets the suggestions, so the cards below can show them too.
 *   `onFiled` gets { topic, subtopic, topicGrade } by question id, or null to read again.
 *   `onAnswer` gets the rows whose answer was changed here.
 */
export default function TopicsPanel({ last, disabled, onBusy, onPlan, onFiled, onAnswer }) {
  const toast = useToast()
  const [plan, setPlan] = useState(null) // what the server answered, less what was saved
  const [open, setOpen] = useState(null) // 'sure' | 'unsure' | null
  const [asking, setAsking] = useState(null) // 'all' | 'claude' | 'undo' | null
  const [doing, setDoing] = useState('')
  const stop = useRef(false)
  useEffect(() => { stop.current = false; return () => { stop.current = true } }, [])

  const questions = useMemo(() => plan?.questions || [], [plan])
  const sure = useMemo(() => questions.filter(q => q.sure), [questions])
  const unsure = useMemo(() => questions.filter(q => !q.sure), [questions])
  // A question moved to another topic by hand stays in its group until it is saved.
  const groups = useMemo(() => byTopic(sure.map(q => ({ ...q, topic: q.was ?? q.topic, now: q }))), [sure])
  const groupPage = useShowMore(groups, 15, open)
  const unsurePage = useShowMore(unsure, 10, open)
  const calls = plan ? askGroups(unsure.filter(q => !q.byClaude), plan.askAtOnce) : []
  const toAsk = calls.reduce((sum, c) => sum + c.length, 0)
  const most = (Math.max(0.05, calls.length * (plan?.mostPerCallUsd || 0))).toFixed(2)
  const busy = disabled || Boolean(doing)

  async function work(words, fn) {
    setAsking(null)
    setDoing(words)
    onBusy(true)
    let ok = false
    try {
      await fn()
      ok = true
    } catch (e) {
      console.warn('question bank topics failed', e)
      toast.error(NOT_SAVED)
    }
    setDoing('')
    onBusy(false)
    return ok
  }

  const change = (q, next) => setPlan(p => ({
    ...p,
    questions: p.questions.map(x => (x.ids[0] === q.ids[0] ? { ...x, was: x.was ?? x.topic, ...next } : x)),
  }))

  const look = () => work('Reading the old and the new syllabus…', async () => {
    const next = await suggestTopics()
    setPlan(next)
    onPlan(next)
  })

  async function save(items) {
    const ready = items.map(q => questions.find(x => x.ids[0] === q.ids[0])).filter(q => q?.topic.trim())
    const all = rowsIn(ready)
    let result = null
    const ok = await work(`Saving ${questionsOf(all)}. Keep this page open.`, async () => {
      result = await fileTopics(ready, {
        onProgress: done => setDoing(`${n(done)} of ${n(all)} saved. Keep this page open.`),
        shouldStop: () => stop.current,
      })
    })
    if (!ok || result.failed) {
      if (ok) toast.error(`${questionsOf(result.filed)} saved. Some were busy and are still here.`)
      // Some may be saved: ask again what has no topic instead of guessing.
      onFiled(null)
      await look()
      return
    }
    toast.success(`${questionsOf(result.filed)} now ${result.filed === 1 ? 'has' : 'have'} a topic.`)
    const saved = new Set(ready.map(q => q.ids[0]))
    setPlan(p => ({ ...p, rows: p.rows - all, questions: p.questions.filter(q => !saved.has(q.ids[0])) }))
    onFiled(new Map(ready.flatMap(q => q.ids.map(id => [id, { topic: q.topic, subtopic: q.subtopic, topicGrade: q.topicGrade }]))))
  }

  async function askClaude() {
    await work(`Asking Claude about ${questionsOf(toAsk)}. Keep this page open.`, async () => {
      const { topics, grades = {}, failed } = await askClaudeForTopics(calls, {
        onProgress: done => setDoing(`Claude has read ${n(done)} of ${n(calls.length)} parts. Keep this page open.`),
        shouldStop: () => stop.current,
      })
      setPlan(p => ({
        ...p,
        questions: p.questions.map(q => (topics[q.ids[0]] && !q.sure
          ? { ...q, topicGrade: grades[q.ids[0]], topic: topics[q.ids[0]], subtopic: q.topic === topics[q.ids[0]] ? q.subtopic : '', byClaude: true }
          : q)),
      }))
      const found = Object.keys(topics).length
      if (failed) toast.error(`Claude stopped answering after ${questionsOf(found)}. Try the rest later.`)
      else toast.success(`Claude suggested a topic for ${questionsOf(found)}. Check them and save.`)
      setOpen('unsure')
    })
  }

  async function undo() {
    if (await work('Taking the topics off again…', async () => {
      toast.success(`The topic was taken off ${questionsOf(await undoTopics(last.run))}.`)
    })) {
      setPlan(null)
      onFiled(null)
    }
  }

  const claude = unsure.filter(q => q.byClaude && q.topic.trim())
  return (
    <section aria-label="Topics" className="space-y-3 rounded-2xl border theme-border bg-white p-4">
      <ConfirmDialog
        open={asking === 'all'} variant="primary"
        title={`Save topics on ${questionsOf(rowsIn(sure))}?`}
        message={`Each question gets the topic shown on it, and the topic’s grade on ${n(rowsIn(sure.filter(hasGrade)))} where it is clear. The question’s own grade stays, and no quiz or paper changes. You can undo this.`}
        confirmLabel={`Save ${n(rowsIn(sure))}`} onConfirm={() => save(sure)} onCancel={() => setAsking(null)}
      />
      <ConfirmDialog
        open={asking === 'claude'} variant="primary"
        title={`Ask Claude about ${questionsOf(toAsk)}?`}
        message={`It costs at most $${most} from the AI budget. Claude only suggests topics from the syllabus. Nothing is saved until you check them.`}
        confirmLabel="Ask Claude" onConfirm={askClaude} onCancel={() => setAsking(null)}
      />
      <ConfirmDialog
        open={asking === 'undo'} variant="primary"
        title="Undo the last topics?"
        message={`The topic is taken off the ${questionsOf(last?.count || 0)} it was saved on.`}
        confirmLabel="Undo it" onConfirm={undo} onCancel={() => setAsking(null)}
      />

      <div className="flex flex-wrap items-center gap-3">
        <div className="min-w-0 flex-1 basis-72 space-y-1 text-sm text-gray-600" role="status">
          <p className="font-black text-gray-800">Topics</p>
          {doing ? <p>{doing}</p> : !plan ? (
            <p>Suggest a topic for every question that has none, from the old and the new syllabus, with the grade it is taught in. This uses no AI and changes nothing.</p>
          ) : plan.rows ? (
            <p>{questionsOf(plan.rows)} without a topic. {n(rowsIn(sure))} clearly fit one, and {n(rowsIn(unsure))} need a look. The topic’s grade is clear for {n(rowsIn(questions.filter(hasGrade)))}.</p>
          ) : <p>Every question here has a topic.</p>}
        </div>
        {!plan && <Button variant="primary" size="md" disabled={busy} onClick={look}>Suggest topics</Button>}
        {sure.length > 0 && <Button variant="primary" size="md" disabled={busy} onClick={() => setAsking('all')}>Save all {n(rowsIn(sure))}</Button>}
      </div>

      {questions.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {sure.length > 0 && (
            <Button variant="secondary" size="sm" aria-expanded={open === 'sure'} onClick={() => setOpen(o => (o === 'sure' ? null : 'sure'))}>
              Clear ones, by topic ({n(rowsIn(sure))})
            </Button>
          )}
          {unsure.length > 0 && (
            <Button variant="secondary" size="sm" aria-expanded={open === 'unsure'} onClick={() => setOpen(o => (o === 'unsure' ? null : 'unsure'))}>
              Need a look ({n(rowsIn(unsure))})
            </Button>
          )}
          {toAsk > 0 && (
            <Button variant="secondary" size="sm" disabled={busy} onClick={() => setAsking('claude')}>Ask Claude about these {n(toAsk)}</Button>
          )}
        </div>
      )}

      {open === 'sure' && sure.length > 0 && (
        <div className="space-y-3">
          {groupPage.shown.map(g => (
            <TopicGroup
              key={g.key} group={{ ...g, questions: g.questions.map(q => q.now) }} lists={plan.lists} busy={busy}
              onChange={change} onFile={save} onAnswer={onAnswer}
            />
          ))}
          <ShowMore {...groupPage.more} />
        </div>
      )}
      {open === 'unsure' && unsure.length > 0 && (
        <div className="space-y-3">
          {claude.length > 1 && (
            <Button variant="primary" size="sm" disabled={busy} onClick={() => save(claude)}>Save all {n(rowsIn(claude))} that Claude suggested</Button>
          )}
          {unsurePage.shown.map(q => <OneQuestion key={q.ids[0]} q={q} lists={plan.lists} busy={busy} onChange={change} onFile={save} onAnswer={onAnswer} />)}
          <ShowMore {...unsurePage.more} />
        </div>
      )}

      {last?.count > 0 && !doing && (
        <div className="flex flex-wrap items-center gap-3 text-sm text-gray-600">
          <span>Last time: {questionsOf(last.count)} got a topic.</span>
          <Button variant="secondary" size="sm" disabled={busy} onClick={() => setAsking('undo')}>Undo</Button>
        </div>
      )}
    </section>
  )
}
