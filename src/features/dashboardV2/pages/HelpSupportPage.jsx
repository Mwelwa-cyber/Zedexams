import { useState } from 'react'
import { Link } from 'react-router-dom'
import {
  Activity,
  BookOpen,
  Bug,
  ChevronDown,
  ChevronRight,
  CircleHelp,
  Compass,
  FileText,
  Lightbulb,
  Mail,
  MessageCircle,
  MessageSquare,
  ScrollText,
  Send,
  ShieldCheck,
  Sparkles,
} from 'lucide-react'
import { useAuth } from '../../../contexts/AuthContext'
import { usePlatformSettings } from '../../../contexts/PlatformSettingsContext'
import { STARTER_DOWNLOAD_DAYS, STARTER_NAME, starterPapersText } from '../../../engines/payment-engine/teacherPlans'
import { ContactDialog } from '../../marketing'
import { FeedbackDialog } from '../../feedback'
import SeoHelmet from '../../../shared/components/SeoHelmet'
import { isNativePlatform } from '../../../utils/runtime'
import { HELPER_WHATSAPP_NUMBER, SUPPORT_GREETING, whatsAppHelpUrl } from '../../../shared/utils/whatsAppHelpCore.js'
import TopHeader from '../components/TopHeader'
import useIsMobile from '../../../shared/hooks/useIsMobile'
import ensureDashboardFonts from '../lib/dashboardFonts'
import '../../../shared/styles/dashboardV2.css'

ensureDashboardFonts()

// The number Bonga answers, with a greeting already typed. Teachers have no floating
// WhatsApp button (that is for signed-out visitors only), so this card is
// their way in and it comes first.
const WHATSAPP_HREF = whatsAppHelpUrl(SUPPORT_GREETING, HELPER_WHATSAPP_NUMBER)

// What the contact window says for each card that opens it.
const CONTACT_COPY = {
  'teacher-help-contact': {
    title: 'Send us a message',
    placeholder: 'What would you like to ask us?',
  },
  'teacher-help-report': {
    title: 'Report a problem',
    placeholder: 'What were you doing, and what went wrong? Tell us the page or studio too.',
  },
  'child-safety': {
    title: 'Report a safety concern',
    placeholder: 'What happened, and is a child in danger now? If so, call Childline 116 first. It is free.',
  },
}

const FAQS = [
  {
    id: 'create',
    q: 'How do I create a lesson plan, scheme of work or test paper?',
    a: 'Open the studio from the sidebar on a computer, or from All Teacher Tools on Home on a phone. Fill in the grade, subject and topic, and generate. You can edit every section before saving to your library.',
  },
  {
    id: 'export',
    q: 'How do I download my documents as PDF or Word?',
    a: 'Open any saved document from My Library — the export buttons (PDF / Word) are at the top of the document view. Test papers export from the Assessment Paper Studio with the same buttons.',
  },
  {
    id: 'library',
    q: 'Where are my saved documents?',
    a: 'Everything you create is saved to My Library (in the sidebar on a computer, or Library at the bottom on a phone). Use the search box on the dashboard or the library filters to find a document.',
  },
  {
    id: 'free-plan',
    q: 'What can I do on the Free plan?',
    // Built from the plan constants the server mirrors, so the answer cannot
    // drift from what the meter enforces.
    a: `You start with the ${STARTER_NAME}: ${starterPapersText()} made with AI, in total. No days are counted, there is no payment, and it starts only when you tap Start free. You can download those papers until ${STARTER_DOWNLOAD_DAYS} days after the last one. After that, making something new with AI needs Pro or Max. On the Free plan you can always open everything you made, write your own test papers and preview them, and keep your class register. Other studios show read-only samples.`,
  },
  {
    id: 'pay',
    q: 'How do I upgrade or pay?',
    a: 'Go to Subscription: it is in the sidebar on a computer. On a phone, press your profile in the top corner. You pay in Kwacha with MTN, Airtel or Zamtel mobile money. On the Android app you can also subscribe through Google Play.',
    // Google's rule for the app: no other way to pay is named inside it.
    aNative: 'Press your profile in the top corner (on a tablet, look in the sidebar), go to Subscription and choose a plan. You pay through Google Play, and Google Play shows the price before you pay. The plan renews by itself. Cancel any time in Google Play.',
  },
  {
    id: 'teaching-profile',
    q: 'How do I change my grade or subject?',
    a: 'Your Teaching Profile drives what the dashboard and studios pre-fill. Change it under Settings → Teaching profile.',
  },
  {
    id: 'register',
    q: 'How do I mark attendance or manage my class register?',
    a: 'Your learners are in Class List, where you add learners and download the list. Daily attendance, the weekly term grid, the term summary and official A4 register printing are in Class Register. Both are in the sidebar on a computer and on Home on a phone.',
  },
  {
    id: 'first-page',
    q: 'Can I change how the first page of a test paper looks?',
    a: 'Yes. In the Assessment Paper Studio, open the paper details and choose Change first page. You can pick a header design or a cover page, and edit the header. To reuse a paper, open Assessments and choose Make a copy from its menu; the copy keeps its pictures.',
  },
  {
    id: 'notes-guides',
    q: 'What is in Books & Guides?',
    a: 'ZedExams’ own books for your lessons open there as they are ready, to read on your phone or computer. It is in the sidebar on a computer and on Home on a phone. Learners read their notes and take the quizzes in their own accounts.',
  },
]

function FaqItem({ item }) {
  const [open, setOpen] = useState(false)
  return (
    <div className="tdv2-faq">
      <button
        type="button"
        className="tdv2-faq-q"
        aria-expanded={open}
        aria-controls={`tdv2-faq-${item.id}`}
        onClick={() => setOpen((v) => !v)}
      >
        {open ? (
          <ChevronDown size={17} strokeWidth={2} aria-hidden="true" />
        ) : (
          <ChevronRight size={17} strokeWidth={2} aria-hidden="true" />
        )}
        {item.q}
      </button>
      {open ? (
        <p className="tdv2-faq-a" id={`tdv2-faq-${item.id}`}>{(isNativePlatform() && item.aNative) || item.a}</p>
      ) : null}
    </div>
  )
}

/**
 * Teacher Help & Support — /teacher/help. Every action works: the contact /
 * report forms write to contactMessages (triaged by the Echo support agent),
 * suggestions go to the feedback inbox, and WhatsApp/email are the real
 * support channels the marketing site advertises.
 *
 * Page content only — the sidebar, mobile chrome and logout come from
 * TeacherLayout, which this route renders inside.
 */
export default function HelpSupportPage() {
  const { settings } = usePlatformSettings()
  const { currentUser, userProfile } = useAuth()
  // We know who is asking, so the contact window does not ask for it again.
  const sender = {
    name: userProfile?.displayName || currentUser?.displayName || '',
    email: currentUser?.email || userProfile?.email || '',
    role: 'teacher',
  }

  const supportEmail = settings?.supportEmail || 'support@zedexams.com'

  const [contactSource, setContactSource] = useState(null) // null | source string
  const [feedbackOpen, setFeedbackOpen] = useState(false)
  // Only decides which content container to use; the navigation around it is
  // the shell's at every width.
  const isMobile = useIsMobile()

  const channels = [
    {
      id: 'whatsapp',
      icon: MessageCircle,
      title: 'Chat with us on WhatsApp',
      hint: 'Quick answers at any time on 0973\u00a0384\u00a0005. You can ask for a person there too.',
      href: WHATSAPP_HREF,
    },
    {
      id: 'message',
      icon: Send,
      title: 'Send us a message',
      hint: 'Write to the support team from right here.',
      onClick: () => setContactSource('teacher-help-contact'),
    },
    {
      id: 'report',
      icon: Bug,
      title: 'Report a problem',
      hint: 'Something broken or looking wrong? Tell us.',
      onClick: () => setContactSource('teacher-help-report'),
    },
    {
      id: 'safety',
      icon: ShieldCheck,
      title: 'Report a safety concern',
      hint: 'Worried about a child? Tell us. A person reads it.',
      onClick: () => setContactSource('child-safety'),
    },
    {
      id: 'suggest',
      icon: Lightbulb,
      title: 'Suggest a feature',
      hint: 'Ideas land straight in our product inbox.',
      onClick: () => setFeedbackOpen(true),
    },
    {
      id: 'email',
      icon: Mail,
      title: 'Email support',
      hint: supportEmail,
      href: `mailto:${supportEmail}`,
    },
  ]

  return (
    <div className={isMobile ? 'tdv2m' : ''}>
      <SeoHelmet
        title="Help & Support | ZedExams Teachers"
        description="Get help with ZedExams teacher tools — contact support, report a problem, or browse FAQs."
        noIndex
      />

      <div className="tdv2-main">
        {!isMobile && <TopHeader termChip="" />}
        <main className={isMobile ? 'tdv2m-content' : 'tdv2-content'}>
          <section className="tdv2-card" aria-labelledby="tdv2-help-h">
            <h1 className="tdv2-help-title" id="tdv2-help-h">
              <CircleHelp size={26} strokeWidth={1.75} aria-hidden="true" />
              Help &amp; Support
            </h1>
            <p className="tdv2-help-sub">
              We’re here to help. Reach us in-app below, or email{' '}
              <a className="tdv2-help-mail" href={`mailto:${supportEmail}`}>{supportEmail}</a> any time.
            </p>

            <div className="tdv2-help-grid">
              {channels.map(({ id, icon: ChannelIcon, title, hint, onClick, href }) => {
                const inner = (
                  <>
                    <span className="tdv2-help-icon" aria-hidden="true">
                      <ChannelIcon size={20} strokeWidth={1.75} />
                    </span>
                    <span style={{ minWidth: 0 }}>
                      <span className="tdv2-help-item-title">{title}</span>
                      <span className="tdv2-help-item-hint">{hint}</span>
                    </span>
                  </>
                )
                return href ? (
                  <a key={id} className="tdv2-help-item" href={href} target={href.startsWith('http') ? '_blank' : undefined} rel="noreferrer">
                    {inner}
                  </a>
                ) : (
                  <button key={id} type="button" className="tdv2-help-item" onClick={onClick}>
                    {inner}
                  </button>
                )
              })}
            </div>
          </section>

          <div className="tdv2-row-2">
            <section className="tdv2-card" aria-labelledby="tdv2-faq-h">
              <div className="tdv2-card-head">
                <h2 className="tdv2-eyebrow" id="tdv2-faq-h">
                  <BookOpen size={17} strokeWidth={2} aria-hidden="true" />
                  Frequently asked questions
                </h2>
              </div>
              {FAQS.map((item) => <FaqItem key={item.id} item={item} />)}
            </section>

            <section className="tdv2-card" aria-labelledby="tdv2-help-links-h">
              <div className="tdv2-card-head">
                <h2 className="tdv2-eyebrow" id="tdv2-help-links-h">
                  <Sparkles size={17} strokeWidth={2} aria-hidden="true" />
                  More from ZedExams
                </h2>
              </div>
              <div className="tdv2-help-links">
                <Link className="tdv2-help-link" to="/teacher?tour=1">
                  <Compass size={17} strokeWidth={1.75} aria-hidden="true" />
                  Replay the dashboard tour
                </Link>
                <Link className="tdv2-help-link" to="/status">
                  <Activity size={17} strokeWidth={1.75} aria-hidden="true" />
                  System status
                </Link>
                <Link className="tdv2-help-link" to="/teacher/calendar">
                  <FileText size={17} strokeWidth={1.75} aria-hidden="true" />
                  School calendar (MoE terms)
                </Link>
                <Link className="tdv2-help-link" to="/company">
                  <MessageSquare size={17} strokeWidth={1.75} aria-hidden="true" />
                  About ZedExams
                </Link>
                <Link className="tdv2-help-link" to="/privacy">
                  <ShieldCheck size={17} strokeWidth={1.75} aria-hidden="true" />
                  Privacy Policy
                </Link>
                <Link className="tdv2-help-link" to="/terms">
                  <ScrollText size={17} strokeWidth={1.75} aria-hidden="true" />
                  Terms &amp; Conditions
                </Link>
              </div>
            </section>
          </div>
        </main>
      </div>

      <ContactDialog
        open={!!contactSource}
        source={contactSource || 'teacher-help'}
        sender={sender}
        title={CONTACT_COPY[contactSource]?.title}
        messagePlaceholder={CONTACT_COPY[contactSource]?.placeholder}
        onClose={() => setContactSource(null)}
      />
      <FeedbackDialog
        open={feedbackOpen}
        onClose={() => setFeedbackOpen(false)}
        source="teacher-help"
      />
    </div>
  )
}
