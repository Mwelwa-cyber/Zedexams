// Help & Support — the prototype's view-help: a searchable FAQ, the contact
// rows (shared ContactDialog → contactMessages), the Childline Zambia 116
// safety row, and a rate-us button. Nothing here is a dead end: every row
// navigates, opens the contact form, dials, or links to an existing page.
//
// Two honesty rules shape the content:
// - Every FAQ answer describes what the app ACTUALLY does today — the
//   prototype's answers mention XP and full offline packs this build doesn't
//   have yet, so those claims are absent until they exist.
// - The rate-us button renders on the Android build only, where arriving via
//   the Play Store is what guarantees the listing exists to be rated. On the
//   web there is no store page to send anyone to.

import { useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useAuth } from '../../../contexts/AuthContext'
import { usePlatformSettings } from '../../../contexts/PlatformSettingsContext'
import { isNativePlatform } from '../../../utils/runtime'
import { ContactDialog } from '../../marketing'
import { Panel, Section, Note, LinkRow } from '../components/ui'
import {
  Info, Mail, AlertTriangle, Lightbulb, ShieldCheck, DocumentTextIcon,
  Sparkles, Search, Smartphone, StarIcon,
} from '../../../shared/components/icons'

const PLAY_STORE_URL = 'https://play.google.com/store/apps/details?id=com.zedexams.android'

// Question + answer pairs, searched over both. Answers state only what the
// product does today (streaks and badges are real; grade filtering is real;
// offline is Firestore's cache + queued writes, not downloadable packs).
export const FAQS = [
  {
    q: 'How do points and streaks work?',
    a: 'You earn points for finishing notes, quizzes, the daily quiz, game rounds and Focus room sessions, and the leaderboards show how you rank. Learn something every day to keep your streak. If you miss one day, it is forgiven once a week; miss more and it starts again. Your badges always stay.',
  },
  {
    q: 'How do I unlock Premium?',
    a: 'Tap any locked feature, or open Settings → My plan, and choose a plan. If you are under 18, ask a parent or guardian to help you finish paying.',
  },
  {
    q: 'Is ZedExams safe for children?',
    a: 'Yes. There is no chatting inside ZedExams, not between learners and not with a computer. Our WhatsApp number is outside the app, and a person answers there. It may first send a ready-written message. Leaderboards show only your first name and the first letter of your surname, and Spelling Bee challenges show only a nickname.',
  },
  {
    q: 'Does it work when my connection drops?',
    a: 'Pages and notes you’ve already opened keep working, and anything you finish is saved and syncs when you’re back online. Payments need the internet.',
  },
  {
    q: 'Why do I only see my grade?',
    a: 'ZedExams shows your grade’s lessons, papers, quizzes and games so you practise exactly what your exams cover. If your grade is wrong, change it in Settings → Grade & subjects.',
  },
  {
    q: 'What are the study tools on Home?',
    a: 'Study a topic, Take a quiz, My timetable and the Focus room. My timetable can remind you when a study time starts; on the website it only reminds you while ZedExams is open. Set a goal for a topic from Study a topic, and see it on My progress.',
  },
  {
    q: 'How do Spelling Bee challenges work?',
    a: 'Open Spelling Bee in Games and challenge a friend with their friend code, or let us pick someone in your class level. You both spell the same 10 words in your own time. Nobody is out on a miss, the most right wins, and scores stay hidden until you have both played. A challenge closes after 2 days.',
  },
  {
    q: 'How do I report a mistake in a question?',
    a: 'Tap Report on the question, choose what is wrong, add a note if you like, and send it. You can send up to 20 reports a day.',
  },
  {
    q: 'Can I send my results to my parent?',
    a: 'Yes. Tap “Send to my parent on WhatsApp” on a quiz result or on My progress. WhatsApp opens with a message ready, and you choose who to send it to.',
  },
]

/** The form's title and hint for the row that opened it, by its `source`. */
const FORMS = {
  'child-safety': { title: 'Report a safety worry', messagePlaceholder: 'Tell us what happened. You can write it in your own words.' },
  'settings-contact': { title: 'Ask us something', messagePlaceholder: 'Type your question here.' },
  'settings-report': { title: 'What went wrong?', messagePlaceholder: 'Tell us which page you were on and what happened.' },
  'settings-feature': { title: 'What is your idea?', messagePlaceholder: 'Tell us what you would like ZedExams to do.' },
}

/** Case-insensitive AND-match of whitespace tokens over question + answer. */
export function filterFaqs(query, faqs = FAQS) {
  const tokens = String(query || '').toLowerCase().split(/\s+/).filter(Boolean)
  if (!tokens.length) return faqs
  return faqs.filter((f) => {
    const hay = `${f.q} ${f.a}`.toLowerCase()
    return tokens.every((t) => hay.includes(t))
  })
}

export default function HelpPanel({ section }) {
  const navigate = useNavigate()
  const { settings } = usePlatformSettings()
  const supportEmail = settings?.supportEmail || 'support@zedexams.com'
  const { currentUser, userProfile } = useAuth()
  // `?report=1` is the "Report a problem" row on Settings: the form opens at once.
  const [params, setParams] = useSearchParams()
  const [contact, setContact] = useState(() => (params.get('report') ? 'settings-report' : null)) // a key of FORMS
  const closeContact = () => {
    setContact(null)
    if (!params.has('report')) return
    const next = new URLSearchParams(params)
    next.delete('report')
    setParams(next, { replace: true })
  }
  const [query, setQuery] = useState('')

  const faqs = useMemo(() => filterFaqs(query), [query])

  return (
    <>
    <Panel section={section}>
      <Section title="Get help now" hint="If something is worrying you, you can always talk to someone.">
        <div className="lset-linklist">
          <LinkRow
            icon={Smartphone}
            title="Childline Zambia"
            hint="Call 116 — free and private"
            href="tel:116"
          />
          <LinkRow
            icon={ShieldCheck}
            title="Report a safety worry"
            hint="If you or another child may be in danger, tell us. A person reads it"
            onClick={() => setContact('child-safety')}
          />
        </div>
      </Section>

      <Section title="Ask our team">
        <div className="lset-linklist">
          <LinkRow icon={Mail} title="Message support" hint="We usually reply within a day" onClick={() => setContact('settings-contact')} />
          <LinkRow icon={AlertTriangle} title="Report a problem" hint="Tell us what went wrong" onClick={() => setContact('settings-report')} />
          <LinkRow icon={Lightbulb} title="Suggest a feature" hint="Share an idea" onClick={() => setContact('settings-feature')} />
        </div>
      </Section>

      <Note tone="accent">
        You can also email us at{' '}
        <strong><a className="lset-link" href={`mailto:${supportEmail}`}>{supportEmail}</a></strong>.
      </Note>

      <Section title="Popular questions">
        <div className="lset-search" style={{ marginBottom: 12 }}>
          <span className="lset-search__icon"><Search size={16} aria-hidden="true" /></span>
          <input
            type="search"
            placeholder="Search help…"
            aria-label="Search help"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        {faqs.length === 0 ? (
          <Note>
            No answers match that — try another word, or message support above and
            we'll help directly.
          </Note>
        ) : (
          faqs.map((f) => (
            <details key={f.q} className="lset-faq">
              <summary>{f.q}</summary>
              <p>{f.a}</p>
            </details>
          ))
        )}
      </Section>

      {isNativePlatform() && (
        <Section title="Enjoying ZedExams?">
          <LinkRow
            icon={StarIcon}
            title="Rate us on Google Play"
            hint="It helps other learners find us"
            href={PLAY_STORE_URL}
          />
        </Section>
      )}

      <Section title="About ZedExams">
        <div className="lset-linklist">
          <LinkRow icon={Sparkles} title="About ZedExams" hint="Our mission and team" onClick={() => navigate('/company')} />
          {/* A learner's own plan page, not /pricing, which is written for visitors. */}
          <LinkRow icon={Info} title="My plan" hint="Your plan, and what Premium opens" onClick={() => navigate('/my-subscription')} />
          <LinkRow icon={ShieldCheck} title="Child safety" hint="How we keep learners safe" onClick={() => navigate('/child-safety')} />
          <LinkRow icon={ShieldCheck} title="Privacy Policy" onClick={() => navigate('/privacy')} />
          <LinkRow icon={DocumentTextIcon} title="Terms & Conditions" onClick={() => navigate('/terms')} />
        </div>
      </Section>
    </Panel>
    {/* Outside the panel: its slide-in would carry a form that opens with it. */}
    <ContactDialog
      open={!!contact}
      source={contact || 'settings-help'}
      onClose={closeContact}
      sender={{ name: userProfile?.displayName, email: currentUser?.email, role: 'learner' }}
      {...FORMS[contact]}
    />
    </>
  )
}
