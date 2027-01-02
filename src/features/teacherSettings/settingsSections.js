// Teacher Settings — information architecture (pure config).
//
// Five calm sections ("Me / My School / My Teaching / My AI / My Account"),
// each rendered as one rounded white card of rows. A row is a Link to its
// detail panel route under /settings/<path>. Icons come from the shared
// heroicons wrapper; `tone` picks one of the dashboard's five badge tone
// pairs (see .tset-row__badge--* in teacherSettings.css, mirroring
// .teacher-activity-card__badge--*).

import {
  User,
  ShieldCheck,
  Home,
  ImageIcon,
  Layers,
  GraduationCap,
  Clock,
  Bot,
  BookMarked,
  SlidersHorizontal,
  Bell,
  Palette,
  CreditCard,
  Settings,
  Lightbulb,
} from '../../shared/components/icons'

export const SETTINGS_SECTIONS = [
  {
    id: 'me',
    label: 'Me',
    rows: [
      {
        id: 'profile',
        path: 'profile',
        title: 'Profile',
        desc: 'Your name and photo',
        icon: User,
        tone: 'green',
      },
      {
        id: 'security',
        path: 'security',
        title: 'Security',
        desc: 'Password, sign-in activity and account safety',
        icon: ShieldCheck,
        tone: 'blue',
      },
    ],
  },
  {
    id: 'school',
    label: 'My School',
    rows: [
      {
        id: 'school',
        path: 'school',
        title: 'School',
        desc: 'Your school’s name and details for your documents',
        icon: Home,
        tone: 'blue',
      },
      {
        id: 'branding',
        path: 'branding',
        title: 'Branding',
        desc: 'School logo and the line at the bottom of papers',
        icon: ImageIcon,
        tone: 'orange',
      },
      {
        id: 'resources',
        path: 'resources',
        title: 'Resources',
        desc: 'What your school has, for lesson plans and schemes',
        icon: Layers,
        tone: 'green',
      },
    ],
  },
  {
    id: 'teaching',
    label: 'My Teaching',
    rows: [
      {
        id: 'teachingProfile',
        path: 'teaching-profile',
        title: 'Teaching Profile',
        desc: 'The classes and subjects you teach, your default class and the school year',
        icon: GraduationCap,
        tone: 'orange',
      },
      {
        id: 'timetable',
        path: 'timetable',
        title: 'My Teaching Timetable',
        desc: 'Your lessons for the week',
        icon: Clock,
        tone: 'orange',
      },
    ],
  },
  {
    id: 'ai',
    label: 'My AI',
    rows: [
      {
        id: 'ai',
        path: 'ai',
        title: 'AI Preferences',
        desc: 'Tune how your lesson plans and materials are written',
        icon: Bot,
        tone: 'green',
      },
      {
        id: 'memory',
        path: 'memory',
        title: 'AI Memory',
        desc: 'What your assistant remembers, and your usage',
        icon: BookMarked,
        tone: 'purple',
      },
      {
        id: 'defaults',
        path: 'defaults',
        title: 'Smart Defaults',
        desc: 'The usual difficulty and length of your test papers',
        icon: SlidersHorizontal,
        tone: 'blue',
      },
    ],
  },
  {
    id: 'account',
    label: 'My Account',
    rows: [
      {
        id: 'notifications',
        path: 'notifications',
        title: 'Notifications',
        desc: 'Choose what you want to be notified about',
        icon: Bell,
        tone: 'orange',
      },
      {
        id: 'appearance',
        path: 'appearance',
        title: 'Appearance',
        desc: 'Theme, motion and display preferences',
        icon: Palette,
        tone: 'purple',
      },
      {
        id: 'puff',
        path: 'puff',
        title: 'Puff, your guide',
        desc: 'Turn Puff on or off, and choose whether it speaks aloud',
        icon: Lightbulb,
        tone: 'purple',
      },
      {
        id: 'subscription',
        path: 'subscription',
        title: 'Subscription',
        desc: 'Your plan, billing and upgrade options',
        icon: CreditCard,
        tone: 'blue',
      },
      {
        id: 'advanced',
        path: 'advanced',
        title: 'Advanced',
        desc: 'Drafts, and sharing your lesson plans',
        icon: Settings,
        tone: 'slate',
      },
    ],
  },
]

// Legacy deep links (`/settings?tab=<id>` — e.g. AssessmentBlocks links to
// ?tab=school) → new nested paths. Unknown tabs land on the hub. The old
// "account" tab's only content was the delete-account flow, which now lives
// on the Security panel.
export const LEGACY_TAB_TO_PATH = {
  school: 'school',
  notifications: 'notifications',
  appearance: 'appearance',
  accessibility: 'appearance',
  account: 'security',
  // The standalone "Teaching" panel was folded into the Teaching Profile
  // (its grades/subjects/classes are the same data); old links redirect there.
  teaching: 'teaching-profile',
  curriculum: 'teaching-profile',
  calendar: 'teaching-profile',
}

// Flat row lookup used by the router + specs.
export const ALL_SETTINGS_ROWS = SETTINGS_SECTIONS.flatMap((s) => s.rows)
