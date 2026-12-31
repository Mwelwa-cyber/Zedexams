/**
 * settingsRegistry — the single source of truth for the Platform Control
 * Center (/admin/settings).
 *
 * Pure data, no JSX/Firebase imports, so the plain-node test
 * (scripts/test-settings-registry.mjs) can validate it and settingsCore.js
 * can derive defaults / search indexes from it.
 *
 * Shape:
 *   SETTINGS_GROUPS      — sidebar group headers, in display order.
 *   SETTINGS_CATEGORIES  — one entry per sidebar item. A category renders
 *     its `sections` (persisted fields in settings/global) followed by its
 *     `links` (deep links into the dedicated admin surface that actually
 *     manages that area — payments, agents, curriculum uploads, …). The
 *     control center deliberately does NOT clone those surfaces; it is the
 *     hub that configures the platform and routes to them.
 *
 * Field shape:
 *   key      — path in the settings/global doc ('supportEmail' or dotted
 *              'featureFlags.universalDrafts')
 *   type     — text | email | url | number | textarea | toggle | select | segmented
 *   default  — value used when the doc has no entry (also Reset target)
 *   help     — one-line explanation shown under the control
 *   keywords — extra search terms beyond the label
 *   danger   — renders with warning styling (platform-wide blast radius)
 */

// Every field here must be READ by something, and test:settings-registry names
// the reader of each. A switch that changes nothing misleads an admin: "Closed"
// registration once sat here while anyone could still sign up. Eighteen such
// fields were removed on 2026-12-23 (owner's decision). Values already saved for
// them stay in settings/global and are never read.

export const SETTINGS_GROUPS = [
  { id: 'platform', label: 'Platform' },
  { id: 'ai', label: 'AI & Intelligence' },
  { id: 'learning', label: 'Learning' },
  { id: 'revenue', label: 'Revenue & Comms' },
  { id: 'mobile', label: 'Mobile & Security' },
  { id: 'developer', label: 'Developer' },
]

export const SETTINGS_CATEGORIES = [
  {
    id: 'overview',
    group: 'platform',
    label: 'Dashboard',
    icon: 'dashboard',
    blurb: 'Live platform vitals, AI insights and the latest admin activity.',
    keywords: ['overview', 'stats', 'health', 'monitoring', 'insights', 'activity'],
    special: 'overview',
    sections: [],
    links: [],
  },
  {
    id: 'general',
    group: 'platform',
    label: 'General',
    icon: 'settings',
    blurb: 'Where users are pointed for help.',
    keywords: ['contact', 'support', 'help'],
    sections: [
      {
        id: 'support',
        title: 'Support contact',
        description: 'Where users are pointed when something goes wrong.',
        fields: [
          { key: 'supportEmail', label: 'Support email', type: 'email', default: 'support@zedexams.com', help: 'Shown on the teacher Help page and in learner Settings › Help.', keywords: ['contact', 'help'] },
        ],
      },
    ],
    links: [],
  },
  {
    id: 'users',
    group: 'platform',
    label: 'User management',
    icon: 'users',
    blurb: 'Where accounts are managed.',
    keywords: ['learners', 'teachers', 'admins', 'accounts', 'roles', 'ban', 'suspend'],
    sections: [],
    links: [
      { label: 'All users', to: '/admin/users', description: 'Search, suspend, delete and change roles.' },
      { label: 'Learners', to: '/admin/learners', description: 'Learner profiles, results and subscriptions.' },
      { label: 'Teachers', to: '/admin/teachers', description: 'Teacher accounts and plan status.' },
      { label: 'Admins', to: '/admin/admins', description: 'Administrator accounts.' },
    ],
  },
  {
    id: 'ai',
    group: 'ai',
    label: 'AI & budgets',
    icon: 'bot',
    blurb: 'Spend guardrails for the AI fleet, plus every AI operations surface.',
    keywords: ['anthropic', 'claude', 'openai', 'gemini', 'models', 'budget', 'cost', 'spend', 'tokens'],
    sections: [
      {
        id: 'budgets',
        title: 'AI spend warnings',
        description: 'These numbers only warn you on this dashboard. They never stop the AI. The monthly limit that stops the AI is on the AI costs page.',
        fields: [
          { key: 'aiDailyBudgetUsd', label: 'Warn me at this much a day (USD)', type: 'number', default: 0, min: 0, help: 'A warning shows here from 80% of this. It does not stop the AI. 0 turns the warning off.', keywords: ['budget', 'daily', 'limit', 'cost'] },
          { key: 'aiMonthlyBudgetUsd', label: 'Warn me at this much in 30 days (USD)', type: 'number', default: 0, min: 0, help: 'A warning shows here from 80% of this. It does not stop the AI. 0 turns the warning off.', keywords: ['budget', 'monthly', 'limit', 'cost'] },
          { key: 'aiCostAlertsEnabled', label: 'AI cost alerts', type: 'toggle', default: true, help: 'Show budget and anomaly warnings on this dashboard.', keywords: ['alerts', 'anomaly', 'warning'] },
        ],
      },
    ],
    links: [
      { label: 'AI costs', to: '/admin/ai-costs', description: 'Change the monthly limit that stops the AI, and see what each tool costs.' },
      { label: 'AI agents', to: '/admin/agents', description: 'Every agent, its reports and its pause switch.' },
      { label: 'AI company HQ', to: '/admin/company', description: 'Marshal’s hourly fleet-health verdict.' },
      { label: 'AI generations', to: '/admin/generations', description: 'Everything the generators have produced.' },
    ],
  },
  {
    id: 'curriculum',
    group: 'learning',
    label: 'Curriculum',
    icon: 'book',
    blurb: 'The CBC knowledge base, syllabus versions and the question bank.',
    keywords: ['cbc', 'syllabus', 'knowledge base', 'topics', 'question bank', 'qix', 'modules'],
    sections: [],
    links: [
      { label: 'Syllabus topics', to: '/admin/cbc-kb', description: 'Read and correct the syllabus, topic by topic.' },
      { label: 'New national syllabus', to: '/admin/curriculum/replace', description: 'Send a whole new syllabus, start using it, or go back to the old one.' },
      { label: 'Teaching books', to: '/admin/curriculum-upload', description: 'Books and guides the AI tools read.' },
      { label: 'Question review (Qix)', to: '/admin/question-review', description: 'Central Question Bank review queue.' },
      { label: 'Import questions', to: '/admin/import-questions', description: 'Bulk-import past-paper questions.' },
    ],
  },
  {
    id: 'content',
    group: 'learning',
    label: 'Content',
    icon: 'folder',
    blurb: 'Quizzes, notes, past papers and the approval pipeline.',
    keywords: ['quizzes', 'notes', 'lessons', 'papers', 'approvals', 'publish', 'ocr', 'import'],
    sections: [],
    links: [
      { label: 'Manage content', to: '/admin/content', description: 'Every quiz, note and lesson in one table.' },
      { label: 'Approval queue', to: '/admin/approvals', description: 'Pending quizzes and lessons awaiting review.' },
      { label: 'Notes Studio', to: '/admin/lessons', description: 'Author and edit learner notes.' },
      { label: 'Past papers', to: '/admin/papers', description: 'Past-paper library and studio.' },
      { label: 'CSV import', to: '/admin/import/csv', description: 'Bulk quiz import from spreadsheets.' },
      { label: 'Games', to: '/admin/games-seed', description: 'Add, switch off or remove learner games.' },
    ],
  },
  {
    id: 'billing',
    group: 'revenue',
    label: 'Billing',
    icon: 'card',
    blurb: 'Payments come in by mobile money on the website and through Google Play in the app.',
    keywords: ['payments', 'subscriptions', 'lenco', 'mtn', 'airtel', 'zamtel', 'google play', 'pricing', 'invoices', 'refunds', 'trials'],
    sections: [],
    links: [
      { label: 'Payments', to: '/admin/payments', description: 'Confirm, reject and recover payments; revenue trend.' },
      { label: 'Demo trials', to: '/admin/demo-trials', description: 'Grant and manage trial access.' },
    ],
  },
  {
    id: 'communication',
    group: 'revenue',
    label: 'Communication',
    icon: 'bell',
    blurb: 'Announcements, feedback triage and outbound messaging.',
    keywords: ['announcements', 'email', 'whatsapp', 'push', 'notifications', 'feedback', 'newsletter', 'sms'],
    sections: [],
    links: [
      { label: 'Announcements', to: '/admin/announcements', description: 'Publish banners and in-app announcements.' },
      { label: 'Feedback inbox', to: '/admin/feedback', description: 'Suggestions from learners and teachers (Echo pre-triages).' },
      { label: 'WhatsApp chats', to: '/admin/whatsapp-chats', description: 'What parents and teachers asked the WhatsApp helper, and its answers.' },
      { label: 'Problem reports', to: '/admin/reports', description: 'Problem reports, support messages and child safety reports.' },
    ],
  },
  {
    id: 'website',
    group: 'platform',
    label: 'Website',
    icon: 'globe',
    blurb: 'Public-site availability and visitor analytics.',
    keywords: ['maintenance', 'downtime', 'homepage', 'seo', 'visitors', 'analytics', 'banner'],
    sections: [
      {
        id: 'availability',
        title: 'Availability',
        fields: [
          { key: 'maintenanceMode', label: 'Maintenance mode', type: 'toggle', default: false, danger: true, help: 'Shows a banner across the whole platform. It does not stop anyone from signing in or using the app.', keywords: ['downtime', 'offline', 'maintenance'] },
          { key: 'maintenanceMessage', label: 'Maintenance message', type: 'textarea', default: '', help: 'Shown in the maintenance banner while maintenance mode is on.', keywords: ['downtime', 'banner', 'message'] },
        ],
      },
    ],
    links: [
      { label: 'Website visitors', to: '/admin/visitors', description: 'Traffic on the public site.' },
      { label: 'Analytics', to: '/admin/analytics', description: 'Usage analytics across the platform.' },
    ],
  },
  {
    id: 'android',
    group: 'mobile',
    label: 'Android app',
    icon: 'device',
    blurb: 'Tell people when a newer app is on Google Play.',
    keywords: ['apk', 'play store', 'capacitor', 'mobile', 'version', 'update', 'build'],
    sections: [
      {
        id: 'update',
        title: 'App updates',
        description: 'After a release is out on Google Play, enter its version code. Older apps then show a yellow strip that asks for the update.',
        fields: [
          { key: 'androidLatestBuild', label: 'Latest build (versionCode)', type: 'number', default: 0, min: 0, help: 'The version code of the newest app on Google Play.', keywords: ['versioncode', 'build number'] },
          { key: 'androidMinBuild', label: 'Oldest version still allowed (versionCode)', type: 'number', default: 0, min: 0, danger: true, help: 'Careful: an app older than this shows only a page that asks for the update. 0 stops nobody. A number above the latest build is ignored, and admins are never stopped.', keywords: ['minimum', 'force', 'must update', 'block'] },
          { key: 'androidApkUrl', label: 'Google Play link', type: 'url', default: '', help: 'Where the update button goes. Leave empty for our own Google Play page. Any address that is not play.google.com is ignored.', keywords: ['download', 'play store'] },
          { key: 'androidUpdateMessage', label: 'Update message', type: 'text', default: '', help: 'Your own words in the yellow strip. May be empty.', keywords: ['banner', 'message'] },
        ],
      },
    ],
    links: [
      { label: 'App Check', to: '/admin/app-check', description: 'reCAPTCHA Enterprise + Play Integrity status.' },
    ],
  },
  {
    id: 'security',
    group: 'mobile',
    label: 'Security',
    icon: 'shield',
    blurb: 'Audit trail, attestation and administrator accounts.',
    keywords: ['audit', 'logs', 'app check', 'rules', 'permissions', 'authentication', 'admins'],
    sections: [],
    links: [
      { label: 'Activity log', to: '/admin/activity', description: 'Who changed what, and when.' },
      { label: 'App Check', to: '/admin/app-check', description: 'Client attestation configuration.' },
      { label: 'Admins', to: '/admin/admins', description: 'Who holds administrator access.' },
    ],
  },
  {
    id: 'developer',
    group: 'developer',
    label: 'Developer',
    icon: 'beaker',
    blurb: 'Switches your developer uses. They change ZedExams for everybody.',
    // firestore.rules refuses an ordinary admin's write to featureFlags; the
    // page shows this section to them without letting them change it.
    superAdminOnly: true,
    keywords: ['feature flags', 'flags', 'experiments', 'export', 'import', 'config', 'json'],
    sections: [
      {
        id: 'flags',
        title: 'Feature flags',
        description: 'A change here reaches everyone as soon as it is saved.',
        fields: [
          { key: 'featureFlags.universalDrafts', label: 'Universal studio drafts', type: 'toggle', default: true, help: 'Auto-saves teacher studio inputs as drafts. Turning this off disables draft restore everywhere.', keywords: ['drafts', 'autosave', 'studios'] },
          { key: 'featureFlags.booksForTeachers', label: 'Books open to teachers', type: 'toggle', default: false, help: 'On: teachers read the ZedExams books in Books & Guides. Off: only admins see them, and teachers read that books are coming soon. A change can take a minute.', keywords: ['books', 'guides', 'grade 3', 'reader'] },
          { key: 'featureFlags.puffForTeachers', label: 'Puff guides teachers', type: 'toggle', default: false, help: 'On: Puff welcomes new teachers aloud and helps every teacher with each page. Off: only admins see Puff, in Teacher view.', keywords: ['puff', 'guide', 'welcome', 'tour', 'voice'] },
          { key: 'featureFlags.puffAnswersForTeachers', label: 'Puff answers teachers’ questions', type: 'toggle', default: false, help: 'On: teachers who have Puff can type or say a question about ZedExams, a few new ones each day. Off: only admins can ask, to try it. It needs “Puff guides teachers” too. The saved answers are on the tab Puff’s answers.', keywords: ['puff', 'ask', 'questions', 'answers', 'microphone', 'voice'] },
        ],
      },
      {
        // The Assessment Engine cutover switches (docs/phase3-plan.md §4.2).
        // These are the ROLLBACK: flipping one off returns every visitor on
        // that route to the old runner within a snapshot, with no deploy.
        // One switch per runner, because a cutover that cannot be reverted on
        // its own is not three cutovers.
        id: 'assessment-engine',
        title: 'Assessment Engine rollout',
        description: 'Which learner runners are served by the shared engine. Off is the known-good path — flip one back off to revert that route instantly.',
        fields: [
          { key: 'featureFlags.assessmentEngine.quiz', label: 'Learner quizzes', type: 'toggle', default: false, help: 'The quiz learners take. Leave this off unless your developer asks for it.', keywords: ['assessment engine', 'quiz', 'rollout', 'cutover'] },
          { key: 'featureFlags.assessmentEngine.game', label: 'Timed quiz game', type: 'toggle', default: false, help: 'The timed quiz game. Leave this off unless your developer asks for it.', keywords: ['assessment engine', 'game', 'timed quiz', 'rollout', 'cutover'] },
          { key: 'featureFlags.assessmentEngine.rolloutPercent', label: 'Rollout (%)', type: 'number', default: 0, min: 0, max: 100, help: 'Narrows both switches to a share of visitors, bucketed on a stable per-visitor id. 0 = nobody (so a switch on its own changes nothing), 100 = everyone. Raising it only ADDS visitors — nobody already on the engine is moved off by a ramp-up. Below 1% rounds to nobody.', keywords: ['assessment engine', 'rollout', 'percent', 'canary', 'gradual'] },
          // A real control rather than "edit the config JSON". The registry is
          // the ONLY thing normalizeSettings, exportConfig and validateImport
          // traverse, so an unregistered key is silently dropped on import and
          // absent from every export — which made the documented staff-pilot
          // path impossible to perform. Text, not an array, because that is
          // what a textarea stores; the resolver accepts both shapes so a value
          // written through the Firebase console still works.
          { key: 'featureFlags.assessmentEngine.rolloutUids', label: 'Always on for these accounts', type: 'textarea', default: '', help: 'Account UIDs, one per line (or comma-separated), that get the engine regardless of the rollout percentage — how you try a runner on your own account before any learner sees it. It does NOT survive the switch above: turning a runner off reverts these accounts too, so a rollback is total.', keywords: ['assessment engine', 'rollout', 'allow list', 'pilot', 'staff', 'uid'] },
        ],
      },
    ],
    links: [],
  },
]
