/**
 * The network, replaced by data — for the /games layout harness only.
 *
 * Every module stubbed here reaches Firebase, which cannot initialise in
 * the harness and would not be deterministic if it could. Nothing here
 * touches layout: each export returns the fixture the page was given on
 * `window.__gamesHubFixture` and the components lay themselves out.
 *
 * They are ES module bodies as strings because the bundler substitutes
 * them at resolve time (esbuild `onLoad`), which is what lets the REAL
 * `GamesHub.jsx` be bundled with its real import list unedited.
 */

const FIXTURE = "(typeof window !== 'undefined' && window.__gamesHubFixture) || {}"

export const STUBS = {
  // The auth value is built ONCE and returned by identity on every call.
  // A fresh object per render is what the real context never does, and it
  // put the hub in an endless load → setState → reload loop the first time
  // this harness ran (GamesHub's effect keys on \`currentUser\`). A stub
  // that changes the component's behaviour is not a stub.
  'src/contexts/AuthContext': `
    const f = ${FIXTURE}
    const VALUE = Object.freeze({
      currentUser: f.signedIn === false ? null : Object.freeze({ uid: 'harness-learner' }),
      userProfile: Object.freeze(f.profile || { role: 'learner', grade: 7 }),
      isLearner: true,
    })
    export const useAuth = () => VALUE
    export default { useAuth }
  `,
  'src/features/games/services/gamesService': `
    export const SUBJECTS = [
      { slug: 'mathematics', label: 'Mathematics' },
      { slug: 'english', label: 'English' },
      { slug: 'science', label: 'Science' },
      { slug: 'social', label: 'Social Studies' },
    ]
    export const GRADES = [1,2,3,4,5,6,7].map((value) => ({ value, label: 'Grade ' + value }))
    export const gradeByValue = (v) => GRADES.find((g) => g.value === Number(v)) || null
    export const listGames = async () => (${FIXTURE}).games || []
    export const HISTORY_WINDOW = 40
    export const getMyHistory = async () => (${FIXTURE}).history || []
    export const getMyTotalPoints = async () => null
    export const getMyBestForGame = async () => null
  `,
  'src/utils/dailyChallengeService': `
    export const getTodaysChallenge = async ({ grade = null } = {}) => {
      const f = ${FIXTURE}
      if (typeof window !== 'undefined') window.__gamesHubDailyGradeAsked = grade
      return { game: f.challenge || null, source: 'rotation', dateId: '2026-08-19', grade }
    }
    export const getMyStreak = async () => (${FIXTURE}).streak || { streak: 0, signedIn: true }
    export const todaysDateId = () => '2026-08-19'
  `,
  // The permanently-deleted list. Unstubbed, this reaches
  // `src/firebase/config`, which reads `import.meta.env` — a Vite
  // construct esbuild leaves alone, so the bundle threw
  // "Cannot read properties of undefined (reading 'VITE_FIREBASE_API_KEY')"
  // before React committed and the harness timed out waiting for a page
  // that was never going to render. GamesHub grew this import in #2512,
  // months after the harness was written; `smoke:games-hub` is not a CI
  // job, so nothing said so. Empty by default: the fixture's games are the
  // catalogue under test, and a deletion list is a different rule with its
  // own tests (`test:games-seed-fallback`).
  'src/utils/gameTombstones': `
    export const loadDeletedGameIds = async () => new Set((${FIXTURE}).deletedGameIds || [])
    export const resetDeletedGameCache = () => {}
    export const isDeletedGame = (id, ids) => !!(id && ids && ids.has(id))
  `,
  'src/utils/gameBadgesService': `
    export const getMyGameBadges = async () => ({ byId: (${FIXTURE}).badges || {} })
  `,
  // LearnerShell lazy-loads this banner, and it reaches Firebase. Being
  // LAZY is what made it hard to see: the hub rendered correctly, then the
  // chunk resolved a tick later, threw inside a <Suspense> with no error
  // boundary above it, and React unmounted the whole tree — so the harness
  // measured a page that HAD been right, found nothing at all, and blamed
  // every rule at once. Same shape as the gameTombstones gap: an import
  // added long after the harness, in a file the harness does not name.
  'src/features/learnerHome/components/DeletionPendingBanner': `
    export default function DeletionPendingBanner() { return null }
  `,
  // Reads `import.meta.env.VITE_POSTHOG_KEY` at module load, which esbuild
  // leaves undefined — the same gap as gameTombstones above, from an import
  // added after the harness. Analytics has no layout.
  'src/utils/analytics': `
    export const initAnalytics = () => {}
    export const identifyUser = () => {}
    export const resetAnalytics = () => {}
    export const capture = () => {}
  `,
  // The backstop. Every stub above replaces ONE module that reaches
  // Firebase, and each was added after an import nobody told the harness
  // about broke it. This replaces the thing they all reach: `config.js`
  // reads `import.meta.env` at module load, which throws before React
  // commits. With it inert, a new un-stubbed import can at worst fail its
  // own read at run time — it can no longer take the whole page down.
  'src/firebase/config': `
    const app = {}
    export const auth = { currentUser: null }
    export const db = {}
    export const storage = {}
    export const perf = null
    export const googleProvider = {}
    export const applyAuthPersistence = async () => {}
    export const authPersistenceReady = Promise.resolve()
    export const getAppCheckToken = async () => null
    export const ensureStorageWriteAttestation = async () => {}
    export const assertStorageWriteAttested = async () => {}
    export const AUTH_ATTESTATION_BLOCKED_MESSAGE = ''
    export const ensureAuthAttestation = async () => {}
    export const assertAuthAttested = async () => {}
    export const warmAuthAttestation = () => {}
    export const AUTH_ATTESTATION_PATIENCE_MS = 0
    export const getAppCheckClientState = () => ({})
    export const whenAppCheckReady = async () => {}
    export const messaging = Promise.resolve(null)
    export default app
  `,
  // The learner's alerts (the hub asks for a "you were overtaken" one). The
  // real hook throws without its provider. Built once, for the same reason as
  // the auth value above.
  'src/contexts/NotificationContext': `
    const VALUE = Object.freeze({ notifications: [], unreadCount: 0, open: false, setOpen: () => {}, markRead: async () => {} })
    export const useNotifications = () => VALUE
  `,
  // Full access, so no row under test wears a padlock.
  'src/hooks/useSubscription': `
    const VALUE = Object.freeze({ canAccessFullContent: true })
    export const useSubscription = () => VALUE
    export default useSubscription
  `,
  // The live race card's "who is around" counts. The hook reaches
  // `services/duelService`, which calls `getFunctions(app)` as it loads and
  // throws on the inert app above, before React commits. Counts only, no
  // layout of its own: an empty lobby is the card's ordinary quiet state.
  'src/features/games/hooks/useDuelLobby': `
    export const useDuelLobby = () => null
  `,
  'src/shared/components/SeoHelmet': `
    export default function SeoHelmet() { return null }
  `,
  'src/shared/components/learnerTours': `
    export function GamesHubTour() { return null }
  `,
  // The offline indicator listens on window events and renders nothing
  // while online; stubbed so the harness never depends on navigator state.
  'src/hooks/useNetworkStatus': `
    export const useNetworkStatus = () => true
    export default useNetworkStatus
  `,
}
