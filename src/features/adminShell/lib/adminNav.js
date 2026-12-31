/**
 * THE admin navigation menu — one registry, every surface.
 *
 * The sidebar, the mobile drawer, the page tab row and the ⌘K command palette
 * all render from this array. It used to live inline in AdminLayout.jsx, which
 * meant two things: nothing could check the destinations still resolve to a
 * declared route, and the palette was handed only the sections the sidebar
 * happened to pass — so ⌘K could reach "AI costs" but not "Sign out" or
 * "Teacher view", which sat in their own hard-coded block below the nav.
 *
 * ## Entries and tabs (2026-12)
 *
 * The sidebar listed 36 pages in seven sections, and most of them were one
 * job split across several rows — "All users", "Teachers" and "Admins" are the
 * same page with a different filter; "AI Company", "AI agents" and "AI
 * generations" read the same pipeline from two different sections. So the
 * sidebar now lists ENTRIES (16), and an entry that groups several pages
 * carries them as `tabs`. AdminLayout shows the current entry's tabs as a row
 * at the top of the page, so a sibling is still one click away.
 *
 * Nothing moved: every page keeps its URL, which is why a tab is a route of
 * its own rather than a query parameter or in-page state. A bookmark, a link
 * in an email and a link inside another admin page all still land where they
 * did. `adminNav.spec.js` fails if a page the old menu listed — or any
 * declared /admin route — stops being reachable from this one.
 *
 * Shell-level actions are entries too, carrying a `command` instead of a
 * `to`, so the palette reaches everything the sidebar does.
 *
 * `scripts/test-admin-links.mjs` (`npm run test:admin-links`) text-parses this
 * file and fails if a `to:` has no matching <Route> in App.jsx — the same
 * guard the teacher nav registry has had since the /teacher/settings 404.
 * Keep the destinations as plain string literals so that parser can see them.
 *
 * Icons live here alongside the labels, exactly as the teacher registry
 * (`src/shared/constants/dashboardV2Config.js`) does. The pure, node-tested
 * halves are the SEARCH (`adminNavSearch.js`) and the "where am I" resolver
 * (`adminNavActive.js`) — both take this registry as data and import nothing.
 */
import {
  LayoutDashboard,
  Presentation,
  BookOpen,
  FolderOpen,
  BellRing,
  CreditCard,
  Home,
  LogOut,
  Users,
  GraduationCap,
  Settings,
  Bot,
  FileText,
  ShieldCheck,
  Bell,
  ChartBarIcon,
  Lightbulb,
  ImageIcon,
  Gamepad2,
} from '../../../shared/components/icons'

/**
 * Grouped navigation.
 *
 * Per entry:
 *   to        route path (plain literal — the link guard parses it). For an
 *             entry with tabs, this is the tab the entry opens on.
 *   end       exact match only, for the index route
 *   badgeKey  key into the pending counts (lib/adminBadges.js). On a grouped
 *             entry it goes on the tabs: the entry shows their sum.
 *   keywords  extra search terms for ⌘K. These are the words an admin
 *             actually types — "billing", "money", "refund" for Payments —
 *             none of which appear in the label, so before this the palette
 *             simply returned nothing for them.
 *   tabs      the pages this entry groups, in the order the tab row shows
 *             them. Each tab is `{ to, label, keywords, badgeKey?, match? }`.
 *             A tab carries its page's own title. A name it had before stays
 *             in the keywords, so ⌘K still finds it.
 *   match     extra routes that count as being on a tab, for pages with no
 *             tab of their own (editing a quiz is "Manage content"). Written
 *             exactly as App.jsx declares them — `:param` matches any one
 *             segment — so `test:route-targets` can check each is a real page.
 */
export const ADMIN_NAV_SECTIONS = [
  {
    label: 'Overview',
    items: [
      { to: '/admin', icon: LayoutDashboard, label: 'Dashboard', end: true, keywords: 'home overview start' },
      {
        to: '/admin/analytics',
        icon: ChartBarIcon,
        label: 'Reports',
        tabs: [
          { to: '/admin/analytics', label: 'Analytics', keywords: 'stats metrics usage charts' },
          { to: '/admin/visitors', label: 'Website visitors', keywords: 'traffic sessions analytics web' },
          { to: '/admin/results', label: 'Results', keywords: 'scores marks attempts grades' },
          { to: '/admin/ai-costs', label: 'AI costs', keywords: 'spend budget limit anthropic openai treasury tokens' },
        ],
      },
      {
        to: '/admin/users',
        icon: Users,
        label: 'Users',
        tabs: [
          { to: '/admin/users', label: 'All users', keywords: 'accounts people directory search sign ups signups registered suspend block ban user delete restore' },
          { to: '/admin/learners', label: 'Learners', keywords: 'students pupils children' },
          { to: '/admin/teachers', label: 'Teachers', keywords: 'staff educators tutors' },
          { to: '/admin/admins', label: 'Admins', keywords: 'administrators superadmin super admin roles mfa two step sign in reset helpers' },
        ],
      },
    ],
  },
  {
    label: 'Content',
    items: [
      {
        to: '/admin/content',
        icon: FolderOpen,
        label: 'Library',
        tabs: [
          { to: '/admin/content', label: 'Manage content', keywords: 'library edit delete publish quizzes', match: ['/admin/quizzes/:quizId/edit'] },
          { to: '/admin/quizzes/new', label: 'Create quiz', keywords: 'new test questions author' },
          { to: '/admin/import/csv', label: 'CSV import', keywords: 'bulk upload spreadsheet' },
          { to: '/admin/topic-tagging', label: 'Topic tagging', keywords: 'topics tag past papers questions notes suggest' },
          { to: '/admin/wiped-data', label: 'Wiped data check', keywords: 'blanked lost missing quizzes classes registers passages restore backup' },
        ],
      },
      {
        to: '/admin/lessons',
        icon: Presentation,
        label: 'Notes Studio',
        tabs: [
          { to: '/admin/lessons', label: 'Notes Studio', keywords: 'notes lessons slides' },
          { to: '/admin/lessons/new', label: 'Create note', keywords: 'new lesson author write' },
          { to: '/admin/lessons/guides', label: "Teacher's Guides", keywords: 'lesson guides notes books periods answers' },
        ],
      },
      { to: '/admin/papers', icon: FileText, label: 'Past papers', keywords: 'exams archive pdf ecz' },
      {
        to: '/admin/visuals',
        icon: ImageIcon,
        label: 'Visuals',
        tabs: [
          { to: '/admin/visuals', label: 'Visual Studio', keywords: 'images diagrams pictures labels draw generate art' },
          { to: '/admin/picture-bank', label: 'Picture bank', keywords: 'images pictures photos diagrams assets library' },
        ],
      },
      {
        to: '/admin/cbc-kb',
        icon: BookOpen,
        label: 'Curriculum',
        tabs: [
          { to: '/admin/cbc-kb', label: 'Syllabus topics', keywords: 'cbc kb knowledge base curriculum topics outcomes' },
          { to: '/admin/curriculum-upload', label: 'Teaching books', keywords: 'curriculum uploads syllabus parse ingest' },
          { to: '/admin/curriculum/replace', label: 'New national syllabus', keywords: 'replace syllabus curriculum version rollback' },
        ],
      },
      {
        to: '/admin/daily-quiz',
        icon: Gamepad2,
        label: 'Learner practice',
        tabs: [
          { to: '/admin/daily-quiz', label: 'Daily quiz', keywords: 'generator cron runway bank health leaderboard five questions' },
          { to: '/admin/games-seed', label: 'Games', keywords: 'games seed data' },
          { to: '/admin/spelling', label: 'Spelling words', keywords: 'spelling content words chunks coach approve bank ladder stages tricky' },
          { to: '/admin/zedphonics', label: 'Zedphonics', keywords: 'phonics letter sounds alphabet reading lessons preview' },
        ],
      },
    ],
  },
  {
    label: 'Approvals',
    items: [
      {
        to: '/admin/approvals',
        icon: BellRing,
        label: 'Review queue',
        tabs: [
          { to: '/admin/approvals', label: 'Content queue', badgeKey: 'content', keywords: 'pending review approve reject' },
          { to: '/admin/question-review', label: 'Question review', badgeKey: 'questions', keywords: 'qix bank moderation pending' },
          { to: '/admin/import-questions', label: 'Import questions', keywords: 'bank bulk upload' },
        ],
      },
      {
        to: '/admin/agents',
        icon: Bot,
        label: 'AI agents',
        tabs: [
          { to: '/admin/agents', label: 'AI agents', keywords: 'vigil till echo marshal qix vex jobs reports' },
          { to: '/admin/company', label: 'AI Company', keywords: 'hq agents health marshal org' },
          { to: '/admin/generations', label: 'AI generations', keywords: 'output drafts ai library' },
          { to: '/admin/email-drafts', label: 'Email drafts', badgeKey: 'emailDrafts', keywords: 'posta email welcome reminder approve unsubscribe auto manual' },
        ],
      },
      {
        to: '/admin/feedback',
        icon: Lightbulb,
        label: 'Inbox',
        tabs: [
          { to: '/admin/feedback', label: 'Suggestions', badgeKey: 'feedback', keywords: 'feedback ideas suggestions echo' },
          { to: '/admin/reports', label: 'Problem reports', badgeKey: 'reports', keywords: 'problem reports contact messages support child safety guardian echo' },
          { to: '/admin/whatsapp-chats', label: 'WhatsApp chats', keywords: 'whatsapp bot bonga helper parents teachers messages answers conversations' },
          { to: '/admin/question-reports', label: 'Question reports', badgeKey: 'questionReports', keywords: 'report a mistake wrong answer typo spelling quiz question error flagged learners' },
          { to: '/admin/surveys', label: 'Surveys', keywords: 'survey questionnaire poll ask learners teachers opinion how are you finding improve answers' },
        ],
      },
    ],
  },
  {
    label: 'Operations',
    items: [
      {
        to: '/admin/payments',
        icon: CreditCard,
        label: 'Payments',
        tabs: [
          { to: '/admin/payments', label: 'Payments', badgeKey: 'payments', keywords: 'billing money lenco refund subscription invoice mtn airtel zamtel give access premium' },
          { to: '/admin/demo-trials', label: 'Demo trials', keywords: 'trial grant free access billing' },
          { to: '/admin/plan-reminders', label: 'Plan reminders', keywords: 'subscription ending expiry expiring renew reminder emails sent failed teachers learners' },
          { to: '/admin/payment-problems', label: 'Payment problems', badgeKey: 'incidents', keywords: 'failed payments outage incident broken lenco error sorry emails fixed alert' },
        ],
      },
      {
        to: '/admin/settings',
        icon: Settings,
        label: 'Settings',
        tabs: [
          { to: '/admin/settings', label: 'Settings', keywords: 'config flags feature toggles maintenance close site switch off' },
          { to: '/admin/account', label: 'My account', keywords: 'my password security two factor two step sign in mfa authenticator notifications appearance theme colour night dark accessibility own profile' },
          { to: '/admin/voice', label: 'Voice & speech', keywords: 'tts text to speech elevenlabs google credits audio read aloud pronunciation cache' },
          { to: '/admin/puff-answers', label: 'Puff’s answers', keywords: 'puff guide questions teachers ask answers saved correct remove limit microphone voice' },
          { to: '/admin/app-check', label: 'App Check', keywords: 'recaptcha play integrity security' },
        ],
      },
      { to: '/admin/announcements', icon: Bell, label: 'Announcements', keywords: 'broadcast notice banner message tell everyone' },
      { to: '/admin/activity', icon: ShieldCheck, label: 'Activity log', keywords: 'audit history events security' },
    ],
  },
]

/**
 * The role-switch links. The sidebar and mobile drawer render these under
 * their "Quick switch" heading, where they were previously written out by
 * hand in both places — so the desktop and mobile lists could drift.
 */
export const ADMIN_SWITCH_ITEMS = [
  { to: '/teacher', icon: GraduationCap, label: 'Teacher view', keywords: 'switch role preview teacher' },
  { to: '/dashboard', icon: Home, label: 'Learner view', keywords: 'switch role preview learner student' },
]

/**
 * Actions with no route. `command` is a string the shell resolves to a
 * handler, so the palette can offer Sign out without knowing how logging out
 * works — and without the registry importing the auth context.
 */
export const ADMIN_ACTION_ITEMS = [
  { command: 'logout', icon: LogOut, label: 'Sign out', keywords: 'logout log out exit leave account', danger: true },
]

/**
 * Pages people ask for by name that are not a tab of their own. ⌘K offers
 * them; the menu does not list them.
 */
export const ADMIN_SHORTCUT_ITEMS = [
  { to: '/admin/lessons/import', icon: Presentation, label: 'Import notes', keywords: 'upload note word pdf document lesson' },
  { to: '/admin/papers/new', icon: FileText, label: 'New past paper', keywords: 'add upload exam pdf ecz create' },
  { to: '/admin/agents/jobs', icon: Bot, label: 'All agent jobs', keywords: 'ai agents runs failed queue history' },
]

/**
 * Everything ⌘K offers. The palette used to be handed ADMIN_NAV_SECTIONS
 * alone, so the destinations below — which are right there in the sidebar —
 * were the one part of the admin the shortcut could not reach.
 */
export const ADMIN_PALETTE_SECTIONS = [
  ...ADMIN_NAV_SECTIONS,
  { label: 'Go to', items: ADMIN_SHORTCUT_ITEMS },
  { label: 'Quick switch', items: ADMIN_SWITCH_ITEMS },
  { label: 'Account', items: ADMIN_ACTION_ITEMS },
]

function commandFor(item, section, overrides = {}) {
  return {
    id: item.to || `cmd:${item.command}`,
    section,
    label: item.label,
    to: item.to,
    command: item.command,
    icon: item.icon,
    badgeKey: item.badgeKey,
    danger: !!item.danger,
    external: !!item.external,
    keywords: item.keywords || '',
    ...overrides,
  }
}

/**
 * Flatten grouped sections into the plain command records `adminNavSearch`
 * ranks. Kept here rather than in the search module so the search module
 * stays free of any knowledge of the nav's shape — it takes data.
 *
 * An entry with tabs contributes ONE COMMAND PER TAB, not one for itself:
 * every page stays findable by its own name, and the entry's own route is
 * always one of its tabs, so listing the entry as well would offer the same
 * destination twice. A tab's palette section is its ENTRY ("Reports ›
 * Website visitors"), which is where the sidebar now keeps it; the entry's
 * name and its sidebar section are added to the tab's search words, so typing
 * "reports" lists the Reports pages and "content" still finds everything that
 * lived under Content.
 *
 * `id` is the stable React key and the palette's aria-activedescendant
 * target; an action has no `to`, so keying on `to` alone dropped Sign out.
 */
export function flattenAdminCommands(sections) {
  const list = []
  for (const section of sections || []) {
    for (const item of section.items || []) {
      if (!Array.isArray(item.tabs) || item.tabs.length === 0) {
        list.push(commandFor(item, section.label))
        continue
      }
      for (const tab of item.tabs) {
        list.push(commandFor({ ...tab, icon: item.icon }, item.label, {
          keywords: [tab.keywords, item.label, section.label].filter(Boolean).join(' '),
        }))
      }
    }
  }
  return list
}
