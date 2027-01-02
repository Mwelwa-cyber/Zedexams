# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

> **Binding standards:** every AI session must follow [`AI_DEVELOPMENT_GUIDE.md`](./AI_DEVELOPMENT_GUIDE.md) — Definition of Ready, Definition of Done, coding standards, schema rules, and test rules. Read it before making changes; it is enforced in CI by `npm run test:ai-dev-guide`.

## Check before you build

**Read the source of truth for every fact a change depends on, before writing the line that depends on it.** Not recalled from earlier in the session, not inferred from a filename, not taken from this file — CLAUDE.md is a long snapshot and the repo moves under it. When the doc and the code disagree the code is right, and the doc is a bug to fix in the same PR.

**The failure this prevents** is the expensive one: code written against a remembered signature, a guessed import path or a field name that sounded right, which fails at lint/build/test time and gets corrected in front of the operator. *"Actually I was wrong — that takes an object, not two arguments"* is never a discovery, it is a lookup that was skipped. The same wrong assumption costs seconds when `grep` catches it, a deploy slot when CI catches it, and the operator's trust when they catch it. Building first and correcting afterwards is not faster; it moves the cost onto the person who has to read the correction.

### Five checks, before the first edit

1. **Read what you are calling.** The signature, the return shape, and one existing call site — `grep -rn "export .*<name>" src/ functions/`. Import paths are the most common miss, because directories here have MOVED, repeatedly and recently: `src/schemas/` → `src/shared/schemas/`, `src/components/admin/` → `features/admin*`, `src/components/quiz/` → three separate destinations, `src/components/teacher/` → three more. An import that resolves from memory fails at build.
2. **Search for it before you write it.** `src/utils/` alone holds hundreds of modules, beside `shared/`, `engines/` and `curriculum/`. A second copy of something that already exists is worse than nothing built: it passes its own tests, drifts from the original, and the fork surfaces later as a bug. Check too whether the file you are about to edit is one of the re-export SHIMS onto `functions/shared/assessment` — adding a rule to one forks the export gate, and `test:shim-guard` fails the build for it.
3. **Read the guards that already pin the area.** `grep -rl "<module>" scripts/ src/ functions/ --include="*test*" --include="*spec*"`. There are hundreds of `test:*` scripts and many are text-level guards asserting a *shape* rather than a behaviour. A guard that already asserts what you are about to change is a decision someone recorded; find out what it was before touching either side. Meeting it as a red CI run means reconstructing that reasoning under time pressure.
4. **Reproduce before you fix.** A failure you have not seen is a failure you are guessing at, and a guess repairs the symptom. Get the error, the stack and the `file:line`, then fix the cause. If it cannot be reproduced locally, say so explicitly and name what the fix rests on instead.
5. **Check the mirror and the layer.** Some constants only move in pairs — `src/config/curriculum.js` ↔ `functions/teacherTools/cbcKnowledge.js`, `playBillingCatalog.js` ↔ `PLAY_PRODUCT_TO_PLAN`, `LEARNER_GRADES` ↔ `DAILY_QUIZ_GRADES`, `src/config/agents.js` ↔ `ORG.md` — and editing one half is a bug that ships green. Layering is one-way (`app → features → engines/curriculum → shared/services/config`); an import crossing it upward fails `test:import-boundaries`, which resolves every path including the dynamic `import()` calls ESLint cannot see.

### Scope the checking to the change

This is not a licence to spend twenty tool calls on a typo. The checks cover what the change TOUCHES, not the repo. A copy edit needs the file read. A new Firestore field needs the rules, the readers, the writers and the index. A change to an export rule needs `functions/shared/assessment` read properly, because the browser and the server both import it and a rule added on one side is a fork by definition.

The cheap habit that prevents most of this: **read the whole file you are editing**, not the twenty lines around the edit.

### Say what you assumed, and stop at the second correction

- **Anything you could not verify is an assumption, and it gets stated out loud** — in the plan, the PR description, or the reply. *"I assumed `attemptCount` is nullable because three of five call sites default it"* is useful to the reader. Silence reads as verification, which is exactly what makes the later correction land as a reversal.
- **Two corrections on the same change means the model is wrong, not the line.** Stop editing and re-read the actual source — the file, the schema, the rules, the test — before the next attempt. A third patch layered on a guess is how a one-line fix becomes a PR that has to be unpicked.
- **Never report a step as run that was not run.** "Should work", "this fixes it" and "verified" are three different claims — use the one that is true. §1 of the guide governs the *after*; this section governs the *before*.

## Binding architecture

[`docs/architecture.md`](./docs/architecture.md) is the binding target architecture and migration contract (verified at commit `79ff3d2`). Read it before any restructuring or migration work. Migration PRs implement it; they do not reinterpret it. On frozen surfaces (collections, function exports, rewrite paths, regions), stop and report conflicts instead of choosing an interpretation.

## Repo at a glance

ZedExams is a CBC-aligned learning platform for Zambian learners, teachers, and admins, live at zedexams.com. It is a Vite/React 19 SPA backed by Firebase (Auth, Firestore, Storage, Cloud Functions v2 on Node 22). AI runs server-side via Anthropic Claude (Sonnet 4.6 default — `claude-sonnet-4-6`, overridable per-runtime with `ANTHROPIC_MODEL` — for generators; Haiku 4.5 `claude-haiku-4-5-20251001` for quiz verification), OpenAI for short-answer marking, and Firebase AI Logic / Gemini for client-side helpers. **Image generation** (question/passage diagrams, note pictures, visual notes) runs on OpenAI's GPT Image models (`gpt-image-2.5-flare` by default — see the model-ladder note under "Three AI surfaces") — see `generateDiagram` / `generateNotePictures` / `generateVisualNotes`. The Recraft and Kie providers were decommissioned (2026-06 / 2026-07); their style selectors (`recraft` line-art, `kie` colour illustration) now render through the same OpenAI client. Payments run through Lenco (MTN, Airtel and Zamtel mobile money, in ZMW; the checkout offers no card) on the web, and through **Google Play Billing** (in-app subscriptions) on the Android build — see `functions/googlePlayBilling.js` + `verifyGooglePlayPurchase`. A Capacitor wrapper produces Android builds.

The Firebase project id is `examsprepzambia` (see `.firebaserc`).

> **Firestore region:** the `(default)` Firestore database lives in **`africa-south1`** (moved from `us-central1` for Zambian latency). Firestore-triggered Cloud Functions (`onDocument*`, agent dispatcher, storage-cleanup triggers) must be pinned to `africa-south1` too so Eventarc doesn't make a cross-region hop on every event. HTTP/callable functions have no regional trigger and stay in **`us-central1`** (this is what `firebase.json` rewrites point at). When you add a new Firestore trigger, set `region: "africa-south1"`.

## Common commands

```bash
# Frontend dev
npm install                       # repo root deps
cd functions && npm install && cd ..   # Cloud Functions deps (separate package.json)
npm run dev                       # Vite at http://localhost:5173
npm run build                     # production build into dist/
npm run preview                   # serve built dist/ locally

# Lint
npm run lint                      # flat-config ESLint over src/ + functions/
npm run lint:fix

# Tests — two suites, kept separate by filename:
#   • `*.test.js` / `test-*.mjs`  → plain `node` assertion scripts (the bulk of the suite)
#   • `*.spec.{js,jsx}`           → Vitest (jsdom) component/hook/behaviour tests
# There are ~500 `test:*` scripts. The sample below is the load-bearing ones —
# `node -e "console.log(Object.keys(require('./package.json').scripts))"` for all.
npm run test:all                  # what CI's "Tests" job runs (importer + sanitize + schema + …) — the node scripts
npm run test:unit                 # Vitest run over src/**/*.spec.{js,jsx} (jsdom)
npm run test:unit:watch           # Vitest watch mode
npm run test:coverage             # Vitest + v8 coverage of src/ → ./coverage (frontend gap is measured here)
npm run src:coverage              # c8 coverage of src/ from the plain-node suite → ./coverage-src (.c8rc.src.json ratchet)
npm run functions:coverage        # c8 coverage of functions/ from the backend node suite → ./coverage-functions (.c8rc.json ratchet)
npm run test:importer             # quiz-document parser unit tests
npm run test:sanitize             # rich-text sanitiser
npm run test:schema               # question schema
npm run test:schemas-domain       # quiz/attempt domain schemas
npm run test:csv-import           # CSV quiz import
npm run test:client-errors        # client error reporting helper
npm run test:rules-text           # Firestore rules text checks
npm run test:storage-rules-text   # Storage rules text checks
npm run test:exam-grading         # functions/grading/dailyExamGrading.test.js
npm run test:ai-prompt-policy     # functions/aiPromptPolicy.test.js
npm run test:cors                 # functions/cors.test.js
npm run test:storage-cleanup      # functions/storageCleanup helpers
npm run test:secret-hygiene       # release-safety: .gitignore policy + no committed credential/artifact + dotenv CONTENT scan
npm run test:shim-guard           # fails if a src/utils shim grows a rule the server won't enforce
npm run test:shared-assessment-neutral  # fails if functions/shared/ imports React/DOM/Firebase/docx
npm run test:paper-pagination     # measured Print/PDF page flow (pure core)
npm run test:paper-health         # the one Save/Export verdict
npm run test:paper-golden         # renders reference papers to a real .docx and asserts on document.xml
npm run test:visual-verdict       # the required visual-regression gate's pass/fail logic

# Mobile smoke (release-safety) — NOT in test:all (needs a build + a real
# Chromium). Builds with the fake public Firebase config in .env.smoke, then
# boots /, /login, /register, /papers, /pricing in a phone-sized headless
# browser and asserts each renders (no crash card / white screen / overflow).
# Runs as the "Build + mobile smoke" CI job; locally:
npm run smoke                     # = smoke:build (vite build --mode smoke) + smoke:mobile

# Run a single test directly — bypass npm if iterating:
node scripts/test-question-schema.mjs
node functions/grading/dailyExamGrading.test.js

# Integrity (also runs on every commit via husky)
npm run check:integrity           # whole tree; blocks trailing-NUL / truncated-JSX / bad-JSON files

# Android (Capacitor)
npm run android:apk:debug         # vite build + cap sync + gradle assembleDebug
npm run android:run               # launch on a connected device

# Allowed direct deploys
npx firebase deploy --only firestore:indexes   # indexes are the one CLI deploy that's OK from a workstation
```

`.env` (frontend) must be present for `npm run dev`. All vars start with `VITE_FIREBASE_*` — see `.env.example`. Backend secrets (`ANTHROPIC_API_KEY`, `OPENAI_API_KEY`, `LENCO_API_KEY`) live as Firebase Functions secrets, not in `.env`.

## Deploy flow — read this before shipping

ZedExams ships via GitHub Actions. As of 2026-05-14 the project owner delegated the merge step to Claude — **there is no human-merge gate**, but `main` is branch-protected. After a code change:

1. Verify locally — `npm run lint && npm run build` at minimum, plus the relevant feature tests. The deploy workflow re-runs these; failing on CI wastes a deploy slot.
2. Commit + push the branch (`git push -u origin <branch>`).
3. Open a PR with `gh pr create -R Mwelwa-cyber/Zedexams ...` (the repo has two identical remotes, so `-R` is required for `gh pr ...`; `gh api` uses the URL path directly).
4. Self-merge with `gh pr merge <num> --auto --squash --delete-branch -R Mwelwa-cyber/Zedexams`. The `--auto` flag queues the merge to fire the moment the required `Lint` + `Tests (importer + sanitize + schema)` status checks from [`ci.yml`](.github/workflows/ci.yml) turn green. GitHub will refuse the merge until they pass; `enforce_admins` is on so nothing bypasses this. **Do not wait for a human to merge.**
5. The push to `main` triggers [`deploy-hosting.yml`](.github/workflows/deploy-hosting.yml) (re-runs lint + `test:all` before the Firebase Hosting deploy) and, if relevant paths changed, [`deploy-firebase.yml`](.github/workflows/deploy-firebase.yml) (Firestore rules + indexes, Storage rules, Cloud Functions).

### A `cancelled` deploy run is a TIMEOUT, and production is silently stale

GitHub reports a job killed by `timeout-minutes` as **`cancelled`**, not
`failure` — so a deploy that ran out of clock looks like one somebody stopped on
purpose. `deploy-hosting.yml` then correctly refuses to ship a frontend over
Cloud Functions that may not have landed, and **main stays undeployed with
nothing in the UI saying so**. Check the job's start and end times against its
cap before reading `cancelled` as "someone cancelled it".

The budgets are DERIVED and machine-checked — `scripts/test-deploy-timeouts.mjs`
(`test:deploy-timeouts`) holds three inequalities: each deploy attempt fits
inside `deploy-firebase.yml`'s job cap along with the ~5min of lint/test/install
around it; `deploy-hosting.yml`'s `FIREBASE_DEPLOY_TIMEOUT_SECONDS` outlasts that
cap plus queueing; and hosting's own job cap outlasts its wait. **Raising one
means raising all three**, which is exactly what the test is there to force.

The two failures behind it: on 2026-07-27 hosting was cancelled mid-wait and
shipped an API newer than its client, and on 2026-08-20 the functions cap
(20min) was smaller than the functions deploy (15m29s + ~4min of pre-work) — run
#783 passed with 23 seconds to spare and run #784 was killed. The deploy log is
now STREAMED through `tee` rather than captured in `out=$(...)`, because a
buffered log dies with the process and #784's 16 minutes of output were lost at
exactly the moment they were needed.

**Hosting waits for everything it is about to ship, not for one push
(2026-12-23).** `deploy-hosting.yml` looks at every commit since the last
Hosting deploy that SUCCEEDED, finds the newest one that needs a Firebase deploy
and waits for a Deploy Firebase run on `main` that CONTAINS it
(`scripts/deploy/hostingFirebaseWait.js`, `test:hosting-firebase-wait`). So a
quick second push cannot ship the first push's frontend ahead of its functions,
and a queued Firebase run dropped for a newer one is no longer read as a
failure. The consequence: while a Firebase deploy stays failed, later
frontend-only pushes wait behind it too. Get Deploy Firebase green (re-run it,
or run it by hand with target `all`), or run Deploy Hosting by hand with
`skip_firebase_wait`. A push that changes only `functions/shared/**` deploys
Hosting as well, because the browser imports it.

**Not every red deploy is ours.** Run #785 failed on `Quota exceeded for total
allowable CPU per project per region` — the project's **Cloud Run CPU quota in
us-central1**, which no repository change fixes; it needs a quota increase or
freed capacity, then a `workflow_dispatch` re-run. firebase-tools reports that
in a shape the per-function classifier does not match, so the verdict read "no
function left unresolved" and the step blamed `firestore.rules`; the step now
recognises it and says so. The same run also shows why the full-target retry
stays: its first attempt hit a transient `HTTP Error: 503` uploading rules and
the retry released them cleanly — a non-function failure is not automatically a
deterministic one.

**A function Cloud Run refused stays stale through a re-run.** firebase-tools
records the new source hash even when the revision is refused, so a plain
re-run reports `Skipped (No changes detected)` for it. To refresh one, run
Deploy Firebase by hand with the `functions` input set to its name(s)
(comma-separated): `--only functions:<name>` deploys a named function
regardless of the hash.

### Off-limits

- `firebase deploy --only hosting` (any flavor) — production hosting goes through CI only. Also enforced via `permissions.deny` in [`.claude/settings.json`](.claude/settings.json).
- `firebase deploy --only functions` — same reason; CI ships Cloud Functions via `deploy-firebase.yml`.
- Direct pushes to `main` — open a PR even for one-line changes so there's an audit trail.

### Allowed direct CLI

- `firebase deploy --only firestore:indexes` — index changes don't affect the hosted bundle and need to land before code that queries against them.
- `npm run storage:cors` — one-time (re-run if origins change) push of [`cors.json`](cors.json) to the Storage bucket so cross-origin **reads** of generated/uploaded images work. Without it, an `<img>` still *displays* (no CORS needed) but exporters that need the *bytes/pixels* fail silently: the PDF (`htmlToPdf.js` → `html2canvas({useCORS:true})`) and Word (`assessmentToDocx.js` → `fetch(url,{mode:'cors'})`) drop every question/passage diagram — the classic "diagrams show in the studio preview but vanish from the downloads" bug. The script targets `gs://examsprepzambia.firebasestorage.app`; if `VITE_FIREBASE_STORAGE_BUCKET` is the older `examsprepzambia.appspot.com`, edit the bucket in the `storage:cors` script first. Exporters now also render a dashed-red "Figure could not be loaded" placeholder when a read fails, so a missing diagram is visible rather than a silent gap.

## Repo layout that matters

```
src/
  features/flashcards/ — the REFERENCE MIGRATION (architecture.md Phase 2, steps written up in `docs/MIGRATION_TEMPLATE.md` — read it before migrating another feature). Page, components, hook, `services/` (the only Firebase access), `lib/*Core.js` (pure, node-tested) and `export/` behind one public `index.js`. The page is deliberately NOT exported: route tables mount it with `lazy(() => import('…/pages/FlashcardGenerator'))`, because a page in a front door lands in the chunk of every consumer — one of which is the public marketing page
  app/ engines/ shared/ curriculum/ — the Phase 1 MIGRATION SCAFFOLD, now substantially occupied (this line described it as empty until 2026-08-16, long after it was). Live today: `app/` holds App.jsx + guards + teacherRoutes; `engines/` holds the export engine, assessment engine, paper-render, payment-engine and notification-engine; `shared/` holds components, hooks, utils, schemas, constants, icons and styles; `curriculum/` holds catalog, diagrams and resolvers. **Four areas are still empty and only one of them is merely pending** — `app/providers/`, `curriculum/{adapters,validators}` and `shared/validation/` are BLOCKED by the layering itself, and `app/layouts/` + `curriculum/aliases/` are empty because their contents went elsewhere or never existed. Each area's `index.js` records which case it is and why; read that before assuming a directory is waiting for you. The recurring blocker: a module cannot move UP into `curriculum/` or `engines/` while something in `shared/` or `config/` still imports it, and `src/contexts/` cannot move into `app/providers/` while 294 files under `features/` import it. What IS live is the layering — `app → features → engines/curriculum → shared/services/config`, one-way, enforced by the `no-restricted-imports` blocks in `eslint.config.js` plus `test:import-boundaries` (which resolves every import in `src/` to a real path — covering the sibling-feature case ESLint's string matching cannot see, **dynamic `import()` which it does not inspect at all**, and the shrink-only debt lists a warning could never fail a build over — and asserts the lint rules still fire). Each directory index is a namespace marker, NOT a barrel — import the area (`src/shared/utils`), never the root
  app/App.jsx                       — router; nearly every route is React.lazy(); ThemeApplicator pins public routes to brand default
  main.jsx                      — entry; wraps <App /> in ErrorBoundary + AuthProvider + ThemeProvider + DataSaverProvider + PlatformSettingsProvider
  firebase/config.js            — Firebase init; sets auth persistence, App Check (reCAPTCHA Enterprise on web, Play Integrity on Android via Capacitor plugin), multi-tab IndexedDB persistence, FCM (web-push only)
  firebase/ai.js                — Firebase AI Logic (Gemini) client; src/utils/aiLogic.js wraps generateText/streamText/generateJSON
  contexts/                     — AuthContext, ThemeContext, DataSaverContext, PlatformSettingsContext
  components/
    (admin/ MIGRATED — the directory is gone as of 2026-08-14. Its 26 files became the `features/admin*` features one slice at a time from 2026-08-12; the last three — AdminPastPapers, PastPaperStudio, pastPaperReport — were held back only by the freeze and became `src/features/adminPastPapers/` when the sixth ruling closed it. **PastPaperStudio's Quiz step is still optional** — a paper can publish with `quizStatus: 'pending'`; every read of that state goes through `src/utils/pastPaperQuizStatus.js`, the status is DERIVED (`quizStatus ?? (quizId ? 'attached' : 'pending')`) so papers predating the field still resolve, and it fail-closes: `'attached'` with no `quizId` reads as pending rather than rendering a Start Quiz button that leads nowhere. `functions/pastPapersIndexHelpers.js` carries a CommonJS mirror, kept honest by `test:past-papers-index`)
  features/adminShell — `AdminLayout` is the ONE shell for every `/admin/*` route: sidebar (desktop), drawer (mobile), the ⌘K command palette, the pending-count badges. **It wears the teacher's chrome and the teacher's four themes (2026-12).** The sidebar, collapsed rail, account menu and mobile header/drawer are the `tdv2-*` classes from `src/shared/styles/dashboardV2.css` (CSS reuse only — `features/teacherShell` exports just `TeacherLayout`, so no teacher component or hook is imported), and the theme is the WORKSPACE theme (`teacherThemeStore`; picker = `components/AdminThemePicker.jsx` in the top bar, the account menu and the drawer). The root is `studio-theme admin-game-theme`: `.admin-game-theme` used to PIN every `--zt-*` and reading token to a fixed cream skin, which is why admin had no themes; it now declares only its own `--adm-*` tokens (glass surfaces, sticker tones) and `test:admin-surface-tokens` fails if a pin comes back. Only the chrome sits inside `.tdv2` — page content must not, because `.tdv2 button` / `.tdv2 a` are resets. Admin pages written in fixed Tailwind greys (`bg-white`, `text-gray-*`, `border-gray-*`) are repainted under Night by the bridge at the bottom of `adminShell.css`; a new page should use the `admin-game-*` classes or `--zt-*` tokens instead of adding to that list. The bridge also covers the forms the app-wide pastel remap skips — opacity variants (`bg-amber-50/40`), the 200 step, hover fills, `border-{hue}-100` and the hex literals in Manage content and Payments — and `test:admin-night-coverage` fails when an admin page uses one of those forms with no Night rule. The reading-theme `ThemeSelector` is no longer mounted in admin. The collapsed-rail choice is stored under `zedexams:admin-sidebar-collapsed`. **One nav registry**: `lib/adminNav.js` holds `ADMIN_NAV_SECTIONS` (four sections, 16 entries), `ADMIN_SWITCH_ITEMS` (Teacher/Learner view) and `ADMIN_ACTION_ITEMS` (Sign out, which carries a `command` string the shell resolves rather than a route, so the registry never imports the auth context). It lived inline in `AdminLayout.jsx` until 2026-08-16, which cost two things: the desktop and mobile "Quick switch" links were written out twice and free to drift, and the palette was handed the nav sections ALONE — so ⌘K could reach "AI costs" but not "Sign out" or either view switch, which sat in their own hard-coded block. `ADMIN_PALETTE_SECTIONS` is what the palette gets. **Entries and tabs (2026-12-02):** the sidebar was cut from 36 rows to 16 entries. An entry that groups several pages carries them as `tabs`, which the shell renders as a row at the top of each of those pages (`components/AdminSectionTabs.jsx`), so "All users / Learners / Teachers / Admins" are one sidebar row and one click apart. **Every page kept its URL** — a tab is a route, never a query parameter or in-page state. Which entry and tab a path belongs to is decided ONCE, by `lib/adminNavActive.js`'s `resolveAdminNav` (pure, `test:admin-nav-active`): longest match wins, `end` is exact, `match: [...]` lends a tab extra routes, written exactly as App.jsx declares them so `test:route-targets` checks each is a real page (`/admin/quizzes/:quizId/edit` makes editing a quiz Library › Manage content; `:param` matches any one segment), and look-alike siblings like `/admin/curriculum/replace` vs `/admin/curriculum-upload` never cross. It exists because a NavLink only knows its own `to`: on /admin/teachers the "Users" entry would read inactive. `lib/adminNav.spec.js` runs the SHIPPED registry and fails if any of the 36 pages the old menu listed is no longer reachable under its old label, if typing that label into ⌘K no longer puts the page first, if any `/admin` route App.jsx declares resolves to no entry, or if the sidebar grows past 16 entries — a deliberate ceiling: a new page becomes a tab of the entry it belongs to, or the number is raised on purpose. ⌘K lists every TAB rather than the entry, shows the entry as the tab's section, and adds the entry's name to its search words, so "reports" lists the Reports pages. The row is a FIXED height (`SECTION_TABS_SPACE` in `AdminSectionTabs.jsx`), published to the page as `--admin-section-tabs-space` (unset where there is no row) — a page that sizes itself to the window subtracts it, as the Syllabus topics page's (`/admin/cbc-kb`) `calc(100vh - 160px - var(--admin-section-tabs-space, 0px))` panes do; without it their bottom 76px fell below the fold. **`scripts/test-admin-links.mjs` (`test:admin-links`) is the admin twin of `test:dashboard-v2-links`** — it text-parses seventeen `features/admin*` directories and fails CI if any hard-coded target has no matching `<Route>` (40 targets at introduction, 54 on 2026-12-24, 0 broken). It reads two shapes, because anchoring to a quote is not enough: literal attributes/properties (`to:`, `to=`, `href=`, `route:`) AND expression forms (`navigate(...)`, `to={...}`), where every route-like literal inside the argument text is pulled out — `navigate(id ? `/admin/agents/jobs/${id}` : '/admin/agents/jobs')` matched NEITHER branch under the literal-only pattern, so retargeting a real admin flow at a dead route left the guard green. Dynamic targets (`/admin/users/${uid}`) are unresolvable from source, so they are excluded AND PRINTED: a guard that skips work silently reads exactly like one that found nothing wrong. Keep destinations as plain string literals so the parser can see them. **Palette ranking is pure and node-tested** — `lib/adminNavSearch.js` (`test:admin-nav-search`) matches AND across whitespace tokens over label + section + `keywords` + path, so "costs ai" and "ai costs" are equivalent and an admin can type what a page is FOR ("billing", "refund", "audit") rather than its label; results rank exact-label ▸ label-prefix ▸ label-word ▸ label-substring ▸ keyword-only, ties keeping registry order so the list only ever narrows as you type. Behaviour that needs a DOM (action dispatch, badge pills, focus restore on close, `aria-activedescendant`) is in `CommandPalette.spec.jsx`. Badge counts are ten kinds of waiting work read with Firestore aggregate counts (`lib/adminBadges.js`) on a 60s timer that **only runs while the document is visible** and refreshes on becoming visible — before that a backgrounded `/admin` tab billed ~14,400 count queries over a weekend nobody looked at.
    auth/                       — Login, Register, AuthAction (password reset)
    dashboard/                  — StudentDashboard, GradeHub, MyResults, Badges, Profile
    (exams/ MIGRATED 2026-08-14 → src/features/dailyExams/ — the directory is gone. DailyExamRunner was the last named entry on the §14 freeze list; the sixth owner ruling closed that list. The move retired the six re-export shims the quiz migration had left for it, on the condition those shims wrote for themselves)
    (games/ MIGRATED 2026-08-14 → src/features/games/ — the directory is gone; its one re-export shim retired the same day when QuizList migrated)
    lessons/                    — Lesson library + slide player + editor; src/features/notes/ holds Notes Studio (admin authoring + learner reader gated by LearnerGate)
    (quiz/ MIGRATED — the directory is gone as of 2026-08-14. RUNTIME → src/features/quiz/, EDITOR → src/features/quizEditor/, and the document-IMPORT body → **src/services/quizImport/** once AdminPastPapers was released. The body went DOWN to the services layer rather than into a feature because FOUR features import it (quizEditor, assessmentStudio, notes, adminPastPapers) and its closure reaches Firebase via utils/aiAssistant — so shared/ was refused it and any one feature would have been the wrong owner. Costs zero debt: feature → services is the allowed direction, so `utils/paperToQuizConverter.js` keeps reading it from the legacy tree. Question types include MCQ, short-answer, and Fill-in-the-Blanks)
    (teacher/ MIGRATED 2026-08-15 — the last large legacy directory, moved on the owner ruling that closed the remaining migrations. Three destinations, per the §13 inventory: the shared studio layer — curriculum selector, studio hooks, `paperTaxonomy`, `renderPlanHtml`, `syllabusTopicOptions`, generator chrome, `lessonStudio.css` — went to `src/shared/{components,hooks,utils,styles}/`; the classic home surface — TeacherDashboard (/teacher/classic), TeacherWorkspace, QuickCreate, PrepareThisWeek, RecentDocuments, SchoolCalendar, SyllabiLibrary — became `src/features/teacherHome/`; and `teacherRoutes.jsx` + `StudioGate`/`LockedStudio` went to `src/app/{routes,guards}/`. Four files remained until Phase 6 (2026-08-15) emptied the directory: the two dead §R1 headers were deleted, `teacherNav.js` travelled to `src/features/teacherShell/lib/` (trimmed to the live `QUICK_CREATE` export), and the dark-surface guard became `scripts/test-teacher-dark-surface.mjs` — `src/components/teacher/` no longer exists. Everything below still applies — the pieces just live in the features named)
    teacher/ (historical)       — TeacherDashboard + studios (lesson plan / worksheet / flashcards / scheme of work / rubric / notes / homework / assessment / SBA task). **`TeacherLayout` is the ONE shell for the whole teacher area** (2026-07-30) — sidebar, mobile chrome, account menu, logout — and EVERY `/teacher/*` route renders inside it, the dashboard included. Routes are declared as data in `teacher/teacherRoutes.jsx` (App.jsx just maps them) so `teacherRoutes.spec.jsx` can render every one and fail if the shell is missing; a route that deliberately opts out sets `shell: false` and must give a `shellExemptReason`. Add a teacher page THERE, not in App.jsx. `variant` picks only the CONTENT container (`'studio'` = the `.studio-shell` well + TeacherTopBar; `'dashboard'` = the page brings its own `.tdv2-main`/`.tdv2-content` grid and header) — never the navigation. **One nav config**: `TEACHER_NAV_GROUPS` in `dashboardV2Config.js`, rendered by `Sidebar` (computer and tablet). A phone has no side menu (owner, 2026-12-28): `teacherPhoneTools.js` puts every page there that no studio card opens either in the phone Home's All Teacher Tools (My Library, Zedphonics) or, for the Settings group, on `/teacher/account`, which the picture in the phone header's corner opens, with Log out and the dark/light switch; the old NAV_GROUPS/STUDIO_NAV_GROUPS fork is gone, and `dashboardV2Config.spec.js` pins the menu contents exactly. Active state is route-derived, longest-match-wins, in `dashboardV2/teacherNavActive.js` (`test:teacher-nav-active`). **One breakpoint**: exactly one navigation system is MOUNTED at a time (`useIsMobile`, 768px) — sidebar ≥768, header+dock <768; the CSS media queries are a backstop, not the mechanism. Before this, the shell cut over at 1024 and the dashboard at 768, so a tablet showed the dashboard an icon rail and every studio page a bottom dock. **The sidebar collapses to a 76px icon rail from its own toggle** at every width it renders at (`useSidebarCollapsed` + `sidebarCollapseCore.js`, persisted in `localStorage` under `zedexams:teacher-sidebar-collapsed`; `test:sidebar-collapse` + `sidebarCollapse.spec.jsx`). The rail is driven by `is-collapsed` on `.tdv2-sidebar` / `.tdv2-shell`, NOT by a media query — 1024px only picks the DEFAULT (rail on a tablet, full panel on a desktop) and a stored choice outranks it, so a width can no longer answer which state the sidebar is in. Collapsed, group headings become divider rules and the item labels are VISUALLY hidden rather than `display:none`, because an icon-only link still needs its accessible name; the hover/focus tooltip that replaces them is `position:fixed` (`.tdv2-nav` scrolls, so anything parented to the item would be clipped). Below 768px none of this applies — the sidebar isn't mounted. `TeacherLayout` also owns a Suspense boundary INSIDE the shell so a page chunk loading doesn't blank the sidebar. Tool names are canonical per ROUTE via `CANONICAL_TOOL_LABELS`/`canonicalToolLabel` — the sidebar's label wins on every navigation surface (Quick Create, workspace tiles, all-tools grid, the mobile sheet); "Studio" survives only in page headers. `teacher/dashboardV2/` holds the dashboard PAGE CONTENT: `TeacherDashboardLive` (real data via `useTeacherDashboardData` — one generations fetch + one assessments fetch + Teaching Profile + MoE calendar, derived through the pure `dashboardV2Data.js` helpers) renders `DashboardView` in the scoped `tdv2-` design system (lucide-react + recharts). The same view serves `/teacher/dashboard-preview` (`TeacherDashboardV2`, intentionally unguarded, mockData.js only, PreviewChrome banner + non-production control panel), and the pre-V2 dashboard remains at `/teacher/classic` as a transition fallback. Below 768px the dashboard swaps to a dedicated MOBILE information architecture (`MobileDashboardView`'s default export — since 2026-12 a one-line greeting + plan pill, a folded "This week" bar holding the term, checklist and AI suggestion, then every permitted studio in the same grouped glass panels as All Teacher Tools via `StudioGroupPanels`; the dock is five full-width items with School Calendar fifth and no Quick Create button; a CONTENT decision only, since the chrome around it — including the header and dock hiding on scroll-down and showing on scroll-up via `useHideOnScroll` — is the shell's at every width). **Which studios a teacher may open is `src/config/studioAvailability.js` alone**: Rubric is retired; Worksheets, Notes Studio, Homework Studio and Flashcards were REMOVED from the teacher tools in 2026-12 (hidden on every surface, routes redirect to `/teacher?unavailable=<tool>` with a notice, code and saved documents kept; the old `worksheetStudioEnabled` switch no longer restores Worksheets); Visual Studio is ADMIN ONLY (`useStudioAvailability({ isAdmin })`; admins reach the canvas from Draw a picture on /admin/visuals). `scripts/test-studio-availability.mjs` pins every status. A spotlight onboarding tour of up to five steps (a step whose target is not on the page is skipped) (`OnboardingTour.jsx`, pure logic in `onboardingTourCore.js`) runs once per device on the dashboard; replay via `/teacher?tour=1` (Help & Support link) or the preview control panel. `/teacher/help` (dashboardV2/HelpSupportPage) is the teacher Help & Support surface: contact/report forms via the shared marketing ContactDialog (→ `contactMessages`, triaged by Echo), suggestions via FeedbackDialog (→ `feedback`), WhatsApp + support-email channels, teacher FAQs. `scripts/test-dashboard-v2-links.mjs` (`test:dashboard-v2-links`) fails CI if any hard-coded dashboardV2 navigation target doesn't resolve to a declared route. Route-parsing guards read BOTH declaration sites through `scripts/lib/declaredRoutes.mjs` — App.jsx alone is no longer the route table. AssessmentStudio is the largest — it's the **Assessment Paper Studio**, the single merged studio for every assessment type (2026-07 merge of the former "Test Paper Studio" and "Exam Studio"): topic/weekly/mid-term/end-of-term tests AND mock/examination/final examinations are all authored, saved, listed and exported through it. Canonical routes are `/teacher/assessment-papers`, `/teacher/assessment-papers/new`, `/teacher/assessment-papers/:id/edit`; the legacy `/teacher/test-papers`, `/teacher/exam-papers` and `/teacher/assessments` paths (and `AssessmentStudio`/`AssessmentList`'s old `variant` prop) are kept ONLY as redirects in `App.jsx` for old bookmarks/links — the studio itself no longer branches on a route-level variant. Which type a saved paper is comes entirely from its own `assessmentType`, drawn from the canonical registry in `paperTaxonomy.js` (`ASSESSMENT_TYPES`: `topic_test`/`weekly_test`/`mid_term`/`end_of_term`/`mock_exam`/`examination`/`final_exam`) and normalized on read via `normalizeAssessmentType()` for legacy/pre-merge values (`topic`, `mock`, `exam`, …) — the same registry drives the grouped Tests/Examinations picker, `generateAssessment`'s payload, the saved document, and title/export formatting (`buildTitleFromForm` / `assessmentPaperLayout.js`'s `buildPaperTitle`). Free-plan teachers see locked studios (LockedStudio + StudioGate) with samples + paywall. NOTE: the teacher-facing agent-submission surface (AgentBriefForm + AgentJobsList at /teacher/agents) was removed in 2026-06 — it duplicated the direct studios behind a human-approval gate nobody staffed. The server-side agentJobs pipeline + the /admin/agents approval UI remain. The Full Lesson studio was retired in 2026-07 (generation surface + `generateFullLesson` function removed); the library still renders/exports lessons saved before removal via `views/FullLessonView` + `fullLessonToDocx`/`fullLessonToPdf`. The Class Register lives in teacher/register/ (classRegisters collection: roster, marks, reports) and includes the **Class Register Studio** (teacher/register/attendance/, routed at /teacher/attendance + the register's Attendance tab): daily attendance marking, a week-by-week term grid, summaries, and official A4 register printing/exports (up to 50 learners a sheet). Attendance data sits in classRegisters/{classId}/attendance/{YYYY-MM-DD} (one doc per class per date), attendanceTerms/{termId} (policy, day overrides, custom term dates, mid-term-break config, draft→submitted→locked→reopened lifecycle; locked is teacher-read-only, admin-reopen-with-reason), and attendanceAudit (append-only). **Attendance day writes are server-only**: rules deny client writes and every mutation (single mark, mark-all, grid edits, corrections, offline replays) goes through the `saveClassAttendance` callable (functions/attendance/ — term resolved from the date, lock/eligibility/status validation, server-recomputed counts, strict STALE_VERSION versioning; MoE term windows mirrored in functions/attendance/moeTermData.js, guarded by test:attendance-term-mirror). The client keeps a localStorage outbox (useClassRegister) with queued/syncing/conflict/rejected states. **Deleting a class is server-only too**: the class page and the Class List's "Archived classes" section call the `deleteClassRegister` callable (functions/attendance/deleteClassRegister.js + pure `deleteClassRegisterCore.js`, `test:delete-class-register`), which checks ownership, refuses while any attendance term is `locked`, and `recursiveDelete`s the class with roster, records and all attendance subcollections — a client `deleteDoc` would strand them (rules deny the attendance deletes). Archive stays the soft option and is reversible from that section. Pure logic in src/utils/attendance*.js (constants/calculator/calendar-resolver/day-core/export) — teaching days resolve from the MoE calendar via attendanceCalendarResolver; late counts as present in the percentage but is totalled separately.
    diagrams/                   — diagram rendering + the leader-line label layer for question/passage figures
    (papers/ MIGRATED 2026-08-13 → src/features/papers/ — see below)
    parent/                     — Parent portal pages
  features/games — the games surface (`/games`): hub, subject selector, game list, play surface, the weekly leaderboard (`/games/leaderboard` — see below; it replaced a "global leaderboard" that ranked raw `scores` ROWS), and the eight game engines. Migrated out of `src/components/games/` on 2026-08-14 by an explicit **owner ruling releasing it from the Assessment Engine freeze** — the third such ruling. (It released ONE surface; the freeze itself was closed by the sixth ruling on 2026-08-14, which released everything still on the list. The rollout flags are STILL at 0 — that ruling replaced the condition rather than meeting it.) `TimedQuizGame` is the engine's LAST cutover; its `useAssessmentEngineFlag('game')` wiring and both its specs (`.engine.spec` / `.legacy.spec`) moved unchanged and are load-bearing. The front door exports two names only — `GameBadgeCard` and `getSubjectMascot`. **`GameStickerStyles` and `Confetti` are NOT in the feature**: they went to `src/shared/components/`, because exporting them from the front door cost +75 kB of static edges each on GradeHub, SubjectDrillDown and ExamResultsPage (the door also exports `GameBadgeCard`, which reaches `utils/gamesService` → Firebase). `gameBadgesService.js`, `gameProgress.js`, `gameScorePayload.js` and `gamesIntelligence.js` stay in `src/utils/` — each has a consumer outside the feature. **`gamesService.js` no longer does**: it moved to `features/games/services/` on 2026-08-14 with `GamesSeedAdmin` (→ `pages/`), which was the one thing pinning it, so §14.2 is now SATISFIED and the feature has a `services/` directory. Its one remaining outside consumer, `hooks/useLearnerSearch`, reads `listGames` through the front door — measured at +28 bytes on that chunk with no new edge, since it already reached `gamesService` directly. Only `gameSounds.js` travelled, into `lib/`. `QuizList` reached the sticker stylesheet through a one-line re-export shim at the old path while `components/quiz/` was still frozen; the quiz migration hours later moved QuizList, so the shim retired and `src/components/games/` is gone
  features/quiz — the learner-facing quiz RUNTIME (`/quizzes`, `/quiz/:quizId`, `/results/:resultId`): QuizList, QuizRunnerV2, QuizResultsV2, QuizTip. Migrated out of `src/components/quiz/` on 2026-08-14 by an explicit **owner ruling releasing that directory from the Assessment Engine freeze** — the fourth such ruling. **It released the directory, not everything the directory serves:** `admin/CreateQuizV2` was its own freeze entry and pinned 38 modules of quiz AUTHORING; the fifth ruling released it hours later and they became `features/quizEditor`. The split was measured first — the runner's closure is 12 modules, the editor's 29, and they share exactly two (`ExtraQuestionImages`, `ZoomableImage`), both of which went to `src/shared/components/` on consumer count. **Empty front door** — all three screens are route-mounted lazily and nothing else imports them. `QuizRunnerV2` carries the Phase 3 `useAssessmentEngineFlag('quiz')` branch and ALL THREE specs travelled with it, including `.characterisation.spec.jsx`, the recorded byte-compatibility baseline. The reading-assist cluster (PassageViewer, ReadingSettings*, TextToSpeechButton, ThemePreview) + QuizReviewScreen also went to `src/shared/components/` — three areas draw each of them; `DailyExamRunner` reached six through one-line shims at the old paths while it was frozen; those shims were deleted on 2026-08-14 when it migrated to `features/dailyExams/` and now imports `shared/components/` directly
  features/quizEditor — the quiz AUTHORING surface: EditQuizV2 (`/quiz/:quizId/edit`) and **CreateQuizV2** (`/admin/quizzes/new`), 20 editor components, and the pure answer-key/bulk-ops/crop/review modules. Migrated 2026-08-14 on the **fifth owner ruling**, which released `admin/CreateQuizV2` — the reason being that it is a PAGE of this feature (create-a-quiz beside edit-a-quiz, rendering the same QuizSectionsEditor / QuizEditorPreviewPanel / QuizValidationChecklist), not a consumer of it. Front door exports two names, `ImageCropModal` + `QuizVerifyModal`, both for `features/assessmentStudio`. `ImportReviewBadge` went to `features/adminContent` instead — its only consumer is ManageContent. **`importRichText` + `importFormatTokens` went to `src/shared/utils/`**, forced: `src/engines/export-engine/` reaches importRichText through `utils/toolNotationRender`, and an engine may not import a feature. `utils/paperPageProvider.js` and `utils/quizReimportDiff.js` came IN (EditQuizV2 was their only consumer); `paperFigureAttach.js` stayed, pinned by the frozen PastPaperStudio
  features/papers — the past-paper archive (`/papers`): hub, reader, timed practice, the public paper-quiz runner, learner history. Migrated out of `src/components/papers/` on 2026-08-13 by an explicit **owner ruling releasing it from the Assessment Engine freeze** — at the time, the rollout flags were still at 0 and the rest of that freeze still stood. (It has since been closed outright by the sixth ruling of 2026-08-14. The flags are STILL at 0 — that ruling replaced the condition rather than meeting it, so nothing here should be read as the Phase 3 ramp having happened.) **The past-paper engine switch was removed on 2026-12-24**: `/papers/:paperId/quiz` has its own runner and reads no flag, and `ENGINE_RUNNERS` is `['quiz', 'game']`. The route's zero-write property (`test:paper-quiz-zero-write`) is still load-bearing. The front door exports only `PaperTitle`/`PaperSourceBadge`; the PDF viewers (`PdfJsViewer`, `PdfScrollViewer`, + their chrome) are NOT papers' — they went to `src/shared/components/`, because `PdfScrollViewer`'s only consumer is the exam-timetable page. `src/utils/pastPapers.js` and `pastPaperQuizStatus.js` deliberately stayed behind: at the time their other consumers were frozen. They STILL do not travel now that the freeze is closed, and the reason is now a measurement rather than a deferral — `features/papers` and `features/adminPastPapers` are two features, and a module both read belongs below both
  features/lessons, features/notes, features/visualStudio — feature-folder pattern (pages/, components/, services/, lib/) for newer surfaces; visualStudio drives admin image authoring AND the teacher Picture & Diagram Studio at /teacher/visual-studio. **Visual Studio v2 foundation (2026-08)**: the `diagramAssets` collection is the curriculum Diagram Library — ONE asset stores source art + labels `{ word, anchor, box }` (normalized 0–1) and the four printable versions (teacher words / learner P,Q,R / answer key / picture only) are RENDER-TIME projections (`lib/diagramProjections.js`; letters are NEVER stored — derived from reading order, sort anchor.y then anchor.x, so add/delete can't skip a letter; the learner word bank is lowercase-alphabetical because anchor order leaks answers). `lib/labelBoxLayout.js` owns auto box placement (nearer margin, greedy push-down) + the 2F "Perfect layout" + leader-crossing detection; `schemas/diagramAsset.js` is the Zod pair; `services/diagramAssetService.js` bumps `version` on every label edit (consumers reference assetId + version). AI auto-label: the `autoLabelDiagram` callable (`functions/teacherTools/autoLabelDiagram.js`, pure decisions in `autoLabelCore.js`) runs Claude vision + `resolveCbcContext` grounding and returns proposals the editor treats as pre-filled manual labels — confidence < 0.7 flags amber, an ungrounded run says so, two malformed replies fall back to manual mode, and NOTHING is written server-side. Legacy pictureBank/visualAssets docs migrate via `npm run migrate:diagram-assets:dry` (idempotent, deterministic `mig-*` doc ids)
  editor/                       — TipTap-based rich-content editor shared between quiz/notes/lessons
  hooks/                        — useFirestore, useSubscription, useTeacherUsage, useQuizPersistence, …
  utils/                        — Firestore services + AI clients + DOCX/PDF exporters + Lenco payments + permissions + analytics (~263 non-test modules; the catch-all bucket). Several files here are now RE-EXPORT SHIMS onto functions/shared/assessment — see "One copy of the export rules" below before adding logic to one. **The paywall/entitlement group left on 2026-08-16** → `src/engines/payment-engine/` (`paywall`, `subscriptionConfig`, `subscriptionStatus`, `subscriptionUpgrade`, `teacherPlans`); `permissions.js` stayed, because `isSuperAdmin` is a role predicate the whole app reads, not a payment concept
  (schemas/ MIGRATED 2026-08-16 → src/shared/schemas/ — the root directory is gone. All eight Zod files moved at once rather than one at a time, because each already had consumers in two or more of features/, hooks/ and utils/, so there was no ownership question to settle per file. The precondition was measured, not assumed: `src/shared/**` may not import the Firebase SDK, and all eight are plain-object coercers/validators with no Firebase import — which is why they were eligible where `syllabusKbService.js` and the FCM modules are not. Nine `scripts/` suites import these paths directly under plain node, one of them from inside the rules-emulator job)
  config/curriculum.js          — SUBJECTS / GRADES; single source of truth for CBC dropdowns

functions/                      — Cloud Functions v2, Node 22, codebase=default. Separate package.json.
  index.js                      — every function export lives here (~189 exports): generateQuiz, verifyQuiz, checkShortAnswer, apiGenerateLessonPlan / Worksheet SSE, the generate* teacher tools (Assessment/SbaTask/Homework/Notes/Flashcards/SchemeOfWork/Rubric/Diagram/NotePictures/VisualNotes/SlideNotes; the generateExamPaper callable was retired 2026-07 — every assessment type, test AND examination, now generates through the one generateAssessment (the merged Assessment Paper Studio; `assessmentType` is one of the 7 canonical values in `functions/teacherTools/assessmentFormats.js`'s `ASSESSMENT_TYPES`, reaching the backend exactly as the teacher picked it — `examination`/`final_exam` are real recognised types, never collapsed to `mock_exam`), and the library still renders legacy `tool:'exam_paper'` docs via `src/utils/aiPaperToSections.js`; `planAssessment` derives the same paper plan with NO model call so the teacher confirms it before generating, and `regenerateAssessmentQuestion` rewrites ONE question against its plan slot), scanned-quiz + note OCR (structureScannedQuiz, ocrNotePages), parent portal, newsletter (subscribeToNewsletter), invoices, referrals, syllabus versioning (parseSyllabusUpload, activateSyllabusVersion, rollbackSyllabusVersion), Lenco (lencoWebhook + payment recovery) + Google Play Billing (verifyGooglePlayPurchase), Central Question Bank (questionReviewOnWrite=Qix, importPastPaperQuestions, classifyQuestionGrades, reviseQuestion), storageCleanup triggers, and the scheduled crons (hourlyMonitor, hourlyAgentSupervisor=Marshal, hourlyRevenueReconcile, supportTriage, buildDailyQuizzes, daily/weekly learner reminders, dailyFxRefresh, aiCostDailySummary, reclaimAiBudgetReservations, rebuildPastPapersIndexCron)
  aiService.js                  — Anthropic client (streaming + non-streaming + prompt-caching), assertDailyLimit, role helpers, parsers
  anthropicFetch.js             — low-level fetch around Anthropic API
  (geminiClient.js + geminiImageClient.js REMOVED 2026-12 with the GEMINI_API_KEY secret — the key had been rejected since 2026-12-03 and every caller already ran on its Claude/OpenAI fallback. No server code calls Gemini; the browser's Firebase AI Logic is separate and untouched)
  visualSafety.js / visualSafetyCore.js — safety gate for generated images; pictureNaming.js auto-names picture-bank assets
  openaiClient.js               — OpenAI client (short-answer marking)
  teacherTools/                 — one folder per generator (prompt + schema + generate*/run* runner) + cbcKnowledge.js + cbcTopics.js (KB resolver), usageMeter.js (per-user + per-agent daily caps), privateCurriculum.js, assessment/exam-paper/SBA schemas + format seeds
  agents/                       — The scheduled agents. cron.js runs Vigil (runners/monitor.js), Till, Echo and Marshal; questionReview.js is Qix; runners/vex.js and bonga*.js are called by their own callable / webhook; runners/anchor.js is only the quiet-learner search Posta uses. agentControl/{agentId}.paused is the Pause button (circuitBreaker.js). learnerAi/ holds the curriculum-ingester runner.
  dailyQuiz/                    — the Daily Quiz: pure selection rules (dailyQuizCore), the Firestore layer (dailyQuizService) and the handlers (dailyQuizFns). See "The daily quiz is five questions" below
  topicQuiz/                    — topic quizzes: the pure index builder (topicQuizIndexCore) and its nightly/admin rebuild (topicQuizIndex). See "Topic quizzes are ten past-paper questions" below
  grading/                      — daily-exam grading (HISTORY ONLY — the daily-exam rotation was retired 2026-08; the grader stays so past attempts remain readable)
  parentPortal.js — parent portal data (retired; `weeklyParentDigest` removed 2026-10)
  invoiceGenerator.js / lencoService.js / subscriptionActivation.js / subscriptionLifecycle.js / subscriptionUpgrade.js — Lenco payments (MTN/Airtel/Zamtel mobile money + cards, ZMW), idempotent activation, invoices, expiry/cancellation lifecycle, upgrades
  googlePlayBilling.js (+ googlePlayBillingCore.js) — Android in-app subscriptions via Google Play Billing; `verifyGooglePlayPurchase` validates a purchase token against the Play Developer API then activates through the shared idempotent path. `PLAY_PRODUCT_TO_PLAN` must stay the inverse of `src/utils/playBillingCatalog.js` (guarded by `test:play-catalog-mirror`)
  treasury.js                   — the "AI Company Treasury": a revenue-linked AI budget that caps monthly Anthropic/OpenAI/Gemini spend at a fixed reinvestment fraction of actually-earned ZMW subscription revenue (enforced by the budget gate in `aiCostTracking.js`)
  metaWhatsApp.js (+ metaWhatsAppCore.js, pure helpers) / newsletter.js / referralRedemption.js — WhatsApp (Meta) channel (outbound digests/reminders + the inbound Bonga reply webhook), newsletter signup, referral codes
  storageCleanup/               — Firestore triggers that cascade-delete Storage blobs when lessons/quiz/assessment questions change
  shared/assessment/            — ⚠️ SHARED WITH THE FRONTEND. The rules deciding whether a paper may be exported, imported unchanged by BOTH src/ and the Cloud Functions export callable. Plain ESM (own package.json, "type":"module"), no React/DOM/Firebase/docx imports. See "One copy of the export rules" below — new readiness rules go HERE, never in src/utils/
  assessmentExports/            — the server-side export callable (requestAssessmentExport) + exportReadiness.js, the server gate that runs the shared rules
  opsAlert.js / opsAlertSecrets.js — ops alerting: email always, plus an OPT-IN Slack/Discord webhook channel (see "Ops alerts" below)
  scripts/                      — CBC ingestion utilities (cbc:verify, cbc:ingest, cbc:check)

scripts/                        — top-level data-migration + integrity + test scripts (all plain `node`); also scripts/agents/ for agent-runner harnesses; scripts/visual/ drives the visual-regression gate
docs/                           — the long-form reference set, far more detailed than this file. docs/architecture/ (26 numbered docs: system overview, repository map, route register, Firestore data model, Cloud Functions register, security review, duplication/dead-code/risk registers, target architecture + remediation plan) and docs/production-readiness/ (18 numbered audits + runbooks/ for deploy-rollback, firestore-restore, secrets-recovery, ci-supply-chain, launch-operator-guide). Also GOOGLE-PLAY-BILLING.md, ANDROID-RELEASE.md, visual-regression-gate.md, CHANGELOG.md, security/. Read the relevant numbered doc before a deep change — but treat every one as a snapshot, not as current truth
firestore.rules                 — large, hand-written; the test:rules-text script is a text-level sanity check, not a behavioural test
firestore.indexes.json          — composite indexes (leaderboard, results, attempts). Deploy these BEFORE shipping queries that need them.
storage.rules                   — Storage security rules
firebase.json                   — hosting rewrites map /api/ai/chat, /api/teacher/lesson-plan/stream, /api/teacher/worksheet/stream, /api/tts, /api/payments/lenco/webhook to the matching onRequest Cloud Functions in us-central1; SPA fallback at the bottom
capacitor.config.json           — appId com.zedexams.android; android/ holds the generated native project
.claude/settings.json           — repo-level permission allow/deny list (denies `firebase deploy --only hosting|functions`)
.claude/agents/                 — subagent definitions (quiz-verifier, release-notes); see ORG.md for the agent org chart
```

## Architecture notes that span multiple files

### The guardian↔learner link — one record, two doors

A guardian account and a learner account are never merged. They are joined by
`parentLinks/{parentUid}_{learnerUid}`, and that document is the relationship:
it carries the consent, the permissions, the role and the audit reference.
(The collection kept its pre-existing name — it IS the "link record"; renaming
a live collection with a live parent portal reading it buys nothing.)

**Consent lives on the LINK, not on the learner.** `users/{uid}.guardian.
consentStatus` was one guardian's decision, which cannot represent two: a
withdrawal by one adult would clear the field the other's approval was stored
in. So each link carries its own `consent {state, method, grantedAt,
withdrawnAt}` and the learner's state is DERIVED — approved if **at least one**
link is approved (`guardianLinkCore.resolveLinkConsent`). That one choice is
what makes multi-guardian, withdrawal and "which adult approved what" fall out
instead of each needing a special case. The account-level field is still
honoured (`source: 'account'`), because every learner approved before this
existed has consent recorded only there.

- **Approval is a disjunction, restriction is a conjunction.** One adult saying
  yes approves the child; one adult saying no restricts them
  (`resolveLinkPermissions`, most-restrictive-wins; smallest `dailyMinutes`
  wins; `false` beats `true` beats `null`). The asymmetry is deliberate — were
  approval a conjunction, anyone who typed a family code would hold a veto over
  a child's account. **Only APPROVED links contribute permissions**: a pending
  guardian has not said they are this child's parent, a withdrawn one no longer
  is, and neither sets the rules.
- **Two doors, one guardian account, joined on the verified email.**
  `guardianLink/convergence.js` owns it. Door A (child names a guardian's email
  → they approve by link) creates the link APPROVED — the child nominated the
  address and the adult proved they read that inbox, so both halves are already
  present. If no account holds that address yet, a **claim** is left in
  `guardianLinkClaims` and swept up by `listGuardianChildren` on the parent's
  first visit (**retired 2026-10: no claim is written any more, since nothing can
  redeem one**) — not at signup, because parents verify their address afterwards
  and a claim is only redeemable once verified (`admin.auth()`, never the
  profile's `email` field, which the account itself can write).
- **Door B (family code) is CLOSED (2026-10).** It used to create a PENDING link
  and ask the child; the callable that redeemed a code (`redeemFamilyInviteCode`)
  is gone and `createFamilyInviteCode` now refuses, so no new pending link can
  appear. What stays is the part that protects the child: a link or code made
  before the retirement can still be turned off (`revokeFamilyInviteCode`) and a
  pending link can still be answered by the child (`respondToFamilyLink`, in
  `FamilyCodePanel`), and `parentApp`'s `authorise` rule that an unconfirmed
  link authorises nothing is unchanged. Door A and the pay link are the only
  doors that create or use a link now.
- **Legacy links are grandfathered, explicitly and temporarily.** A link with
  no `consent` object at all reads as approved while `enforceMigration` is
  false (`linkIsApproved`), for the same reason `guardianConsentCore` grants the
  migration grace: the strict reading would lock every existing parent out of
  their own dashboard on one deploy. `npm run backfill:link-consent:live`
  stamps them `grandfathered: true` — approved-by-inference, distinguishable
  from a child having tapped yes — after which the flag can be flipped. A link
  that STATES `pending` is never covered: the grace is for silence, not for a
  recorded answer.

**Server-side enforcement, per capability.** `consentGuard` reads the live
links on every gated call and folds two independent stores: `users.
guardianControls` (set inside the child's session behind a friction gate) and
`parentLinks.permissions` (set by a verified guardian from their own account).
A restriction from either refuses. `purchase` is gated
in Cloud Functions; **`leaderboard` is the exception and needed a mirror** —
scores are written straight from the client with no function in the path, and a
Firestore rule can `get()` one document but cannot run a query, so "does this
learner have an approved link" is unaskable in `firestore.rules`. The
`onParentLinkWritten` trigger (africa-south1, like every Firestore trigger)
mirrors the fold onto `users/{uid}.guardian.effective`, which
`mayAppearOnLeaderboard()` reads by path. **It is a cache**: nothing that can
read the live links reads it instead, so a stale mirror costs at most a
leaderboard row.

That statement is about the `scores` WRITE, and still is: a finished game
round is a client `addDoc` and the rule is the only thing in its path. The
games weekly BOARD derived from those rows is a different matter — it is
written by `gameScoreOnCreate`, which re-asks `consentGuard` server-side and
fails closed. So an unapproved learner's round is refused twice, in two
places, for two different reasons; neither is redundant, because the mirror
cannot run a query and the trigger cannot stop a row being written.

**The child is told, and the child can act.** Settings › Guardian
(`GuardianLinkPanel`) names every linked adult, states what they can and cannot
see (`GUARDIAN_VISIBILITY` — one declaration shared with `/child-safety` and
the guardian's confirmation email), shows the permissions each has set, and
carries Childline Zambia 116 as a real `tel:` link. **Settled decision: a
guardian sees TOPICS, never a child's own words** — recorded for the Ask Zed
assistant (removed 2026-08-20) and kept because it governs any future surface
a child types into: forwarding a flagged message would send a child's
disclosure to the adult who may be its subject. A safety flag routes to
Childline and human review, never automatically to a guardian.

**Removal is asymmetric, and that is the point.**

| Who | Action | Effect |
|---|---|---|
| Child, before confirming | reject / report | link **deleted** — refusing a stranger is not ending supervision |
| Child, after confirming | `requestGuardianUnlink` | a **request**; guardian and support told; nobody removed |
| Guardian | `withdrawGuardianConsent` | link marked `withdrawn`, record kept; child limited **only** if no other approval stands |

A child who can quietly drop supervision is a child who can be talked into
dropping it, by the person the supervision exists to notice. What pays for that
is Childline 116, which needs no guardian's knowledge and is returned in every
one of these callables' payloads so a screen cannot forget to show it.
**`firestore.rules` denies every client write to `parentLinks`, delete
included** — both routes are callables that append to `guardianLinkAudit`
(server-only in both directions, as are `guardianLinkClaims` and
`guardianUnlinkRequests`; a readable claims collection would be a directory of
minors indexed by their parents' email addresses).

**A declined account is deleted after 30 days (2026-12).** The daily
`deletionExecutionSweep` also runs `deletionFlow/guardianDeclineCore.js`
(`test:guardian-decline-deletion`): it warns the team five days before
`users.scheduledDeletionAt`, and deletes only when that warning was delivered
at least four days earlier and the decline still stands on a fresh read. An
account an admin suspended or soft-deleted after the decline is only asked about. An
admin keeps the account with Restore account on `/admin/users/:id`.

**Entitlement cascades; unlinking does not revoke.** A confirmed payment on a
guardian unlocks every approved-linked learner to the same expiry
(`guardianEntitlement.js`, called post-commit from `subscriptionActivation` —
so only from the Lenco webhook and Play verification, never from an intent). It
never shortens a plan a child already holds, never grants `teacherPlan`, and
skips suspended or guardian-denied accounts. The grant is a plain expiry on the
child's own document, so a guardian who later unlinks leaves the child's plan
running to the end of the period paid for — intended, and pinned by a test.

Tests: `test:guardian-link`, `test:guardian-link-lifecycle`,
`test:guardian-entitlement`, `test:consent-guard`, `test:family-portal`,
`test:shared-guardian-neutral`, `test:rules-text`, plus
`GuardianLinkPanel.spec.jsx` and the deny-both-directions arms in
`test-firestore-rules-emulator.mjs`.

### The age screen is three numeric boxes and an echo (2026-08-19)

`/register?step=age` (`features/auth/components/AgeGateStep.jsx`) is the neutral
age screen Play's Families policy requires, and it is the ONLY thing the
guardian-consent gate reads from — `users.dob`, no parallel flag. Four things
about it are decisions, not styling:

- **The date is typed, not picked.** Three `inputMode="numeric"` fields that
  auto-advance (and backspace back), replacing three `<select>`s that were
  three modal pickers on Android and a year list a child born in 2014 had to
  scroll a long way down.
- **The age is echoed back and Continue stays disabled until it is.** "That
  makes you 12 years old — 14 March 2014, is that right?" A child who types
  2004 for 2014 fixes it themselves; that single typo is exactly how a
  twelve-year-old lands in an adult account with no guardian.
- **Implausible is a TYPO, refused identically at both ends.** Under 4 and over
  100 both read "that would make you N years old — check the year". The
  symmetry is the neutrality claim: a gentler refusal at one end is a hint
  about which end is welcome. Within the window every real date proceeds —
  there is still no minimum age. Bounds live in `src/utils/ageAnswerCore.js`
  (pure, `test:age-answer`), which `signupFlowCore.checkAgeAnswer` reads.
- **"I'm not sure of my birthday" is never a dead end.** Year-only,
  derive-from-grade, or hand the device to a grown-up. Every ESTIMATE is
  clamped below `GUARDIAN_CONSENT_AGE` when it lands within a year of it
  (`clampEstimateBelowConsentAge`) — a grade tells you an age to ±2 years, so
  an estimate of 18 read as an adult is a coin toss with a child's account on
  it. The clamp moves the DATE, never a flag beside it, so the server's
  re-derivation sees the same thing the client did. A TYPED date is never
  clamped: the learner confirmed an echoed age, and recording a different one
  would make that confirmation a lie.

**The first answer is the answer, and there is only one of it.** `dob`,
`isMinor`, the new `dobSource` (`typed`/`year_only`/`grade`, pinned to that
vocabulary in the rules) and the server-stamped `dobRecordedAt` are all on the
`users` self-update blocklist — a learner cannot edit their date of birth,
relabel a grade-derived one as typed, or move when it was recorded. So is
`dateOfBirth`: learner settings used to carry an editable "Date of birth
(optional)" field writing a SECOND birthday onto the same document that the age
gate never read, so a child who corrected it changed nothing and believed
otherwise. That control is now a read-only display of `dob`.

Mockup + the three places it is deliberately not what shipped:
[`docs/learner/README.md`](docs/learner/README.md). Tests: `test:age-answer`,
`test:signup-flow`, `test:rules-text`, `test:rules-emulator`, plus
`AgeGateStep.spec.jsx` and `Register.spec.jsx`.

### The learner app rolls out one grade at a time (2026-08-18)

The learner side is open to **Grade 7 only**. Grades 4–6 exist everywhere else
in the product and are being authored; they are not offered to learners until
they have content, because a grade opened empty is worse than a grade not yet
open.

**Two lists, not one, and the distinction is the whole design:**

- **`GRADES` (`src/config/curriculum.js`) stays `[4, 5, 6, 7]`** — the CBC
  upper-primary CATALOGUE. It is what the product AUTHORS for: the Assessment
  Studio, the syllabi, the Question Bank, Notes Studio, class registers and
  `functions/teacherTools/cbcKnowledge.js`. Narrowing it would take the
  authoring surfaces down with the learner ones and make it impossible to
  prepare the next grade — which is the one thing the rollout is waiting on.
- **`LEARNER_GRADES` is the rollout list**, currently `[7]`. Every learner-side
  grade picker reads it: the setup wizard, both settings pages, and the gate.

It is deliberately NOT the `active` flag on `ALL_GRADES` further down that
file. That flag answers "which BAND has notes subjects wired up" and its
consumers (`NoteMetaPanel`, `NoteFilters`) are admin AUTHORING screens —
reusing it would stop an admin writing the Grade 5 notes the Grade 5 rollout
is waiting on. Two questions, two lists.

**An existing learner in a paused grade is never relabelled.** This is the
failure the change was built around rather than a nicety: `needsSetup` keys on
the grade, so narrowing the wizard's list ALONE bounces every Grade 4–6 learner
back into onboarding where the only button on offer writes Grade 7 to their
profile — a silent data change to a child's account, made by a rollout decision
they never saw. So `resolveLearnerGradeAccess`
(`features/learnerOnboarding/lib/setupWizardCore.js`) is three-way, not two:

- `OK` — grade is open.
- `WAITLIST` — a real catalogue grade that has not opened. `LearnerGradeGate`
  renders `GradeWaitlistScreen`, the stored grade is kept, and nothing is
  written. The ways out (change grade → the wizard, Zedphonics, the Grade 7 past
  papers, sign out) are there because a screen
  a child cannot leave is the dead end `LearnerOnlyRoute` was careful about for
  teachers. The copy promises no email, because nothing sends one.
- `UNKNOWN` — no grade, or nothing the catalogue knows. Passes through to
  `LearnerSetupGate`, which redirects to the wizard. Returning `WAITLIST` here
  would be both false and inescapable, and would catch every admin and parent —
  they legitimately have no grade of their own.

**The wizard asks two things, the grade and the subjects, and then opens Home
(2026-12-24, owner).** The Meet Zed and reminder screens were taken out, and an
old `?step=` link to either opens the first question. Reminders are in Settings;
the wizard writes nothing about them, and the alerts switch reads "on" only when
this device has said yes (`pushShownOn`). Finishing steps back over the set-up
screens, so Back from Home never reopens them. A learner may be saved in any
`LEARNER_ACCOUNT_GRADES` grade, which adds Grade 12 to the catalogue: they meet
the waitlist screen.

**`LearnerGradeGate` is composed inside `LearnerOnlyRoute`, not mounted per
route.** `LearnerSetupGate` wraps `/dashboard` alone, which suffices for a
redirect to a wizard. This gate cannot borrow that placement: "only Grade 7 may
use the learner app" has to hold for a deep link into `/quizzes`, a bookmarked
`/notes` and a notification into `/exams` too. `LearnerOnlyRoute` already runs
on every learner route, so composing there covers the surface without editing
thirty route lines — which the route-parsing guards read one line at a time.

**An admin previews the learner side by picking a grade (2026-12).** Learner pages load by grade and an admin account has none, so "Learner view" used to open an empty Home. `LearnerGradeGate` now shows an admin `AdminGradePicker` (`src/app/guards/AdminGradePreview.jsx`): any CATALOGUE grade, open or not, saved as `grade` on the admin's own profile because that is where every learner surface and `getTodaysQuiz` read it. A strip above the page names the grade and links back to admin. A staff account never ranks: `gamesLeaderboardCore.resolveBoardEligibility` (`SKIP.STAFF`) and the daily quiz's `mayRank` both refuse `admin` / `superAdmin`.

**The server twin is `DAILY_EXAM_GRADES` (`functions/dailyExamPickerCore.js`)
and `test:learner-grades` fails if the two disagree.** Both directions are bad
and neither raises an error anywhere: a grade there and not in `LEARNER_GRADES`
has no learners who can reach it, and Vigil (`hourlyMonitor`) re-runs the
picker and reports the gap **every hour, forever** — which is exactly what was
happening for grades 4, 5 and 6 before this landed. A grade in `LEARNER_GRADES`
and not there opens to learners with no daily exam. `dailyExamPicker.test.js`
deliberately checks the list's SHAPE rather than re-pinning its membership;
membership belongs in the one test that compares it against something.

**Opening a grade** is: add it to `LEARNER_GRADES`, add it to
`DAILY_EXAM_GRADES`, and move the marketing copy (`Marketing.jsx`,
`AiTeam.jsx`, `Register.jsx`, `PrivacyPolicy.jsx`) with it. The tests are driven
off the config, so none of them need editing.

### Spelling is one connected system, not three games (2026-08-20)

**Spelling Ride was removed (2026-12-16).** It was a second spelling mechanic
(`spelling_ride`, a three-lane road) and did not play correctly, so its game,
admin page (`/admin/spelling-ride`), Word Choice sentence bank and tests were
deleted. `spelling_ride` is now in `RETIRED_GAME_TYPES`, so a live Firestore
doc of that type is hidden from every list and an old link shows the retired
card. Its Firestore rules (`spellingSentences`, the ride high-score keys in
`spellingProgress`) were left in place because learner data still sits there.

The `word_builder` game is **Spelling**, and tapping its card opens a LADDER
rather than a round:

```
map → stage intro → round → (miss → Break It Up coach) → results → next stage
```

One learner record carries all of it — `spellingProgress/{uid}` — so the map's
stars, the words a stage is composed from, the tricky list, the coach's "this
comes back later" promise and the mastery a results screen reports are all
reads of the same document. That is what stops the three screens being three
games sharing a colour scheme.

**The `type` stays `word_builder`.** The registry, the seed importer, the
tombstones, the daily challenge and the duel question pool all key off it, and
renaming it would fork the catalogue. Only the NAME a child reads changed
(`CATALOGUE_MECHANICS`).

- **Progress is the SERVER's; the device is a mirror.** It was `localStorage`
  alone (`zedexams:spelling:*`), which does not survive a new browser and does
  not follow a child to the family tablet. `loadSpellingProgress` reads the
  device copy first (so the map paints instantly) and then MERGES the server's
  — `mergeProgress` takes the **better** of the two per stage and per word,
  never the newer. Last-write-wins would throw away the phone the work was
  actually done on. Writes are coalesced: every answer to the device, the
  server on stage settle and on leaving mid-stage.
- **A stage pays out once per run.** `applyStageResult` is keyed by a `runId`
  and returns the record BY IDENTITY for an id it has already settled, so a
  double tap, a resumed stage finishing twice or a retried write cannot award
  the same stage twice. Stars are a max (`recordStageStars`), so a worse replay
  is a no-op — "nothing is lost by replaying" has to be true or a child learns
  not to practise.
- **A chapter is a difficulty band, never a topic.** The nine bands in
  `src/data/spellingBank.js` group 879 Grade 7 words by WHAT MAKES THEM HARD —
  silent letters, double letters, -ie/-ei, suffix rules — and their declared
  order IS the ladder. `wordsForStage` filters the draw to the stage's own
  band, or the chapter heading is describing a stage it did not compose.
  `chapterTableFor` is the fallback for a game document carrying its own words
  with an unknown band or none: an empty map has no way in.
- **The tricky node is personal and positional.** It appears at 10+ unmastered
  missed words, sits immediately before the stage the learner is on, and earns
  **no stars and no stage advance** — it is practice, not progress, so clearing
  it must not skip a rung.
- **The coach is three phases and the middle one teaches.** Show the cut (trap
  marked, why people miss it, a hook only when the content authored one AND its
  note) → **rebuild the word from SHUFFLED chunks** (`rebuildOptions`; in order
  it would be a left-to-right tap, not a reconstruction) → transfer words the
  same cut solves. A wrong tap is REFUSED, never punished: nothing is removed
  and the option stays on screen. It is OFFERED after a miss, never forced, and
  the word returns later with none of it whichever door the learner took.
  **A word with no authored cut gets no coach** — never a guessed syllable break.
- **Mastery is three rights in three separate SESSIONS**, first-try only. Five
  rights in one sitting is short-term memory, and `recordCorrect` refuses a
  second count from the same session id.
- **Stars are accuracy, never speed.** There is no countdown, no lives, no
  game-over and no energy meter, and there must not be: a clock punishes
  exactly the slower speller the game exists for. **Nothing is judged until
  Check** — the old engine auto-checked on the last letter, so a learner who
  spotted their own mistake had already been marked wrong. Undo, Clear and
  re-hearing the word are not answers.
- **Decoys never duplicate a letter the word needs** (`decoysFor`), or the word
  becomes unspellable. A pleasant side effect: `SEPERATE` is literally
  untappable under `SEPARATE`'s tiles.

**Content is reviewed, not generated into place.** `spellingWords/{id}` holds
the model (`word`, `grade`, `band`, `contextSentence`, `chunks`, `trap`,
`strategy`, `hook`, `hookNote`, `why`, `relatedWords`, `audio`, `status`,
`approved`, `active`), managed at **`/admin/spelling`**. Every rule lives once
in `spellingContentCore.js` — the admin form, `test:spelling-bank` and the pack
loader all run it, because a form with its own copy is the copy nobody runs in
CI. `chunks.join('') === word`, one `___` gap, a sentence that never prints its
own answer, British forms only. **Approval is a human act**: generated content
lands `pending`, editing an approved word sends it back, and
`servableToLearner` fails closed — an `approved: true` record that fails a
machine check is still refused. The rule enforces the same thing (`allow get`
AND `allow list` both require `status == 'approved' && active == true`), so a
query that drops either condition is refused rather than quietly returning
drafts. The bundled 879-word bank stays the **approved baseline** and the
offline fallback; `mergeIntoPack` folds Firestore words over it rather than
replacing it.

**Grades.** `packForGrade(n)` → `grade{n}-spelling`; opening a grade is a bank
file plus a `WORD_PACKS` entry, not an engine change. A document's own
`wordPack` wins; a document with its own questions keeps them (deriving the
pack from the grade unconditionally silently ignored authored words).

**Audio is PRE-GENERATED, and the arithmetic is why.** `/api/tts` allows 10
requests a minute and `assertDailyLimit` gives a learner **60 AI calls a day
across every surface**; one stage of eight words costs fifteen to twenty. Sent
live, spelling would eat a learner's whole daily allowance in three stages and
then degrade — silently — to the browser voice it was meant to replace. So
`generateSpellingAudio` (admin-only) voices a word ONCE through the same
`ttsVoiceConfig` → `ttsSynthesis` path `/api/tts` uses, stores it at
`spelling-audio/g{grade}/{word}.mp3`, and stamps the URL onto
`spellingWords.audio`. `speakWord` is then a three-tier ladder — stored file →
live `/api/tts` → browser voice — and the first tier costs no quota, no rate
limit and no session, so it plays for a signed-out learner too. The whole
Grade 7 bank is ~7,000 characters to voice once. The bucket path is
**public-read, server-only write**: the words already ship in every client
bundle (`spellingBank.js`), so the audio leaks nothing new, and the admin SDK
bypasses rules so there is no client write to allow. Only the WORD is voiced —
not the context sentence (its gap has no sensible spoken form) and not the
coach's chunks (nonsense fragments, after a miss, on 79 words). The in-session
cache in `spellingSpeech.js` is a QUOTA control, not a cost one: the server
already caches synthesis, but a cache hit still spends one of the learner's 60,
so a replay must not re-request. `speechAvailable()` tests `window.Audio`, NOT
`speechSynthesis` — gating on the latter hid the Hear it button on devices
where the cloud voice would have worked perfectly. Run it from
**`/admin/spelling` → "Make the sound for N words"**; `test:spelling-audio` covers the
path, batching and URL rules.

**The ladder is climbed BEFORE the word is asked for**, and that is a separate
decision from which tier answers. Every tier used to begin its work at the
instant the word was due: tier 1 handed a remote URL to a fresh `Audio`
element, so the first play of each word was a cold Storage round trip, and
tier 2 minted an ID token, minted an App Check token, crossed to us-central1
and waited on synthesis. On a Zambian phone that is seconds — and Spelling
Ride made it indefensible, because a word is announced as its first letter-row
spawns and that row reaches the rider about a second later: a two-second fetch
meant the learner answered the first letter of a word they had not yet heard.
`warmWord` / `warmWords` resolve the same ladder into a buffered `<audio>`
element ahead of time and `speakWord` finds it waiting. **Which tier answers
did not change; only when the waiting happens.** Two rules keep it honest, and
they are why it does not simply warm everything: a **pre-generated file is free
to warm** (no quota, no rate limit, no cost) so a caller may pull a whole
town's on spec — `cloud: false`, the default — while a **cloud word is warmed
only when it is certain to be spoken**, because it costs one of the learner's
sixty. That certainty is the whole permission slip, and it holds in four
places: the stage's first word during the intro sheet, the next word in the
queue while the current one is being solved (every word in a stage is spoken on
arrival), the ride's `spawning` challenge (already chosen, not yet presented),
and the coach's chunks on open (the rebuild is not finished until every one has
been tapped and every tap speaks it). A warm that fails is never an error — the
word climbs the ladder at play time exactly as it used to. Two smaller fixes
ride along: a pre-generated clip is keyed by its URL and **not by rate**, since
a static object plays at the speed it was voiced at, so presenting a word at
0.85 and correcting it at 0.75 no longer downloads the same file twice; and
`speakWord` carries a play token, so a call still partway down the ladder when
the learner leaves cannot resume and speak over the next screen.

Tests: `test:spelling-system` (188 checks — ladder, coach, content rules,
record), `test:spelling-audio`,
`test:spelling-stages`, `test:spelling-bank`, `test:spelling-pack`,
`test:word-builder`, `test:rules-text`, `test:storage-rules-text`,
`test:rules-emulator`, plus `WordBuilderGame.spec.jsx`,
`SpellingAdmin.spec.jsx` and
`spellingSpeech.spec.js` (the ladder and the warming rules — it is the only
thing that EXECUTES `spellingSpeech.js`, since the node guards cannot load a
module that reaches Firebase and every component spec mocks it wholesale). **`npm run
smoke:spelling`** measures the six screens at seven widths (320→1280) in real
Chromium — overflow, clipping, hidden tiles and 44px touch targets, none of
which jsdom can see. It is NOT a `test:*` script (it needs a browser) and it
caught a 40px back button on its first run.

### Spelling Bee challenge (2026-12-19)

Turn based learner-vs-learner spelling, built from the games mockup's 16
"Spelling Bee" boards on the owner's word ("You can build it the way it is").
A learner challenges a friend (the 5-character code on the friend's
`/games/bee` page) or any learner of their grade the server picks; both
spell the SAME 10 words in their own time; nobody goes out on a miss, the
most right wins, a draw is possible; scores stay hidden until both have
played; a challenge closes 2 days after it is sent.

- **Server-only, all of it.** `functions/spellingBee/` is ONE callable,
  `spellingBee`, with an `action` (home, findFriend, send, get, submit,
  decline). `beePlayers/{uid}`, `beeCodes/{code}` and `beeChallenges/{id}`
  deny every client read and write — a rule cannot hide one field, and the
  hidden score is the promise. A client only ever gets
  `spellingBeeCore.buildView`: race nicknames (`duel/duelCore.raceNickname`),
  never a uid or a real name, no message field anywhere.
- **The server marks the round** against `functions/spellingBee/beeWords.js`,
  a GENERATED copy of `src/data/spellingBank.js` (the functions package
  cannot import `src/`). Change the bank, then run
  `node scripts/sync-spelling-bee-words.mjs`; `test:spelling-bee-words`
  fails until you do. The client's `normaliseAnswer` must match the
  server's (`test:spelling-bee` pins it), or the play screen says "right"
  to a word the server marks wrong.
- **Points: 10 for sending a round, +20 to the winner (30), +10 each on a
  draw (20)**, paid through `gamesLeaderboard/rollup.handleScoreCreated`
  directly — no `scores` row is written, so nothing reaches My Progress, and
  the board's consent, staff, privacy and daily-cap rules apply unchanged.
- **Guardian control**: the same `guardianControls.challenges` switch as
  live races, checked on the server for BOTH learners. No live-race
  agreement screen (the mockup has none). Same grade only; the bank is
  Grade 7, so other grades are told it is Grade 7 for now.
- **No cron.** An open challenge past `expiresAtMs` is closed lazily on the
  next read by either player.

Tests: `test:spelling-bee-core`, `test:spelling-bee-words`,
`test:spelling-bee`, `SpellingBee.spec.jsx`, and the Spelling Bee arm of
`test-firestore-rules-emulator.mjs`.

**Spelling Bee renders inside the learner shell, so it draws no `.lhx` of its
own (2026-12-20).** `LearnerLayout` already supplies the `.lhx` root and the
`.lhx-page` column; a second `.lhx` added the sidebar's width as padding again
and pushed the page right on a computer. The bare round (`SpellingBeePlay`)
uses `lhx lhx-bare`. From 1000px the column is 780px and the type is larger.

**The notes/practice quiz uses the game quizzes' look (2026-12-20).**
`QuizRunnerV2` draws an orange Q badge beside a large question, with A to D
stacked underneath on a computer as on a phone (the side-by-side computer
grid is gone). The soft answer edge applies in every quiz reading theme; High
contrast keeps a thin black edge. `test:quiz-game-look` holds both, as text.

### Zedphonics: the alphabet is free, the rest is for people who pay (2026-12)

Reading lessons for young children (`src/features/zedphonics/`). So far: the
front page, the alphabet, a lesson for each of the 26 letters in four groups
(s a t p i n c m, o d g k e r, h b u f l j, v w x y z q), stage 2: twenty short
lessons of three-sound words with one ending (`WORD_LESSONS`), stage 3: two
letters with one sound, sh to zz, and twin letters, rabbit (`TEAM_LESSONS`), stage 4: blends, each one
part of its word with one line under it, so splash is spl, a, sh
(`BLEND_LESSONS`), stage 5: magic e, where cake is c, a, ke with a quiet e
(`MAGIC_LESSONS`), stage 6: vowel teams, where a lesson is one sound with
every spelling of it, so ee has tree, sea and chief, after a vowel by itself, he
and go (`VOWEL_LESSONS`),
stage 7: a vowel with r, taught the same way (`R_LESSONS`), stage 8: three
letters with one sound, igh and dge (`TRIGRAPH_LESSONS`), stage 9: other
spellings, where each word brings its own parts, kn-o-t (`OTHER_LESSONS`), and
stage 10: word parts, a word the child knows and a beginning or ending put on it,
jump-ing (`PART_LESSONS`). From
stage 2 on a lesson ends with one or two short sentences (`lib/sentences.js`),
read by sliding a finger under each word on one line that moves along. The
birds game (`BirdsGame.jsx`) has a group for each stage: birds carry letters
across the sky and the child taps the ones asked for. The quick check
(`CheckRun.jsx`) is a few questions that open the next stage. The everyday
words (`EverydayPages.jsx`, `EverydayTap.jsx`) are five to practise each day.
The short stories (`StoryRun.jsx`, `lib/stories.js`) follow letter groups 1
and 2: read each sentence, and only then see its picture, then read the whole
story, then find each missing last word.

- **One address, `/zedphonics`**, for learners of any grade, teachers and admins.
  Old `/admin/zedphonics` links go there. Each screen fills the window, so there is
  no shell; `lib/paths.js` holds the paths and the ways out (`exitsFor`: words on the
  front page, never an arrow alone), and `swPrecacheIgnores.mjs` keeps its chunk and
  font out of every visitor's first download.
- **Who may open what is `lib/access.js`**, nowhere else (the owner, 2026-12-27). Free
  with an account: the alphabet, and for a teacher (`/zedphonics/teacher`, from the side
  menu or its card under Teaching Materials) the guide, the sound cards, the phonics notes and a look at the worksheets.
  `mayOpenAll` opens the rest by the site's own plans: `hasPremiumAccess` for a learner
  (their free trial counts), `canDownloadTeacherFiles` for a teacher (Pro, Max; not the
  Free starter). There is no Zedphonics price. The paid routes sit inside
  `ZedphonicsPaidOnly` in `App.jsx` (`test:zedphonics-screens` holds the list), and what is
  locked is shown with a lock whose tap is the way to pay: the unlock sheet's
  `ZEDPHONICS` gate, or the teachers' upgrade pop-up. The lessons are files in the
  build, so this is a lock on the screen, not a secret.
- **The front page is five doors** (the owner's ask: a front page with everything
  on it was too much for a child): Learn my sounds, Everyday words, Games (only
  the games), Write it and Stories (`components/doors/`, sizes in
  `lib/doors.js`). `?door=` opens the page behind one, except Everyday words,
  which opens its own page; `?door=kinds` lists the ten stages, and every lesson, game and
  story goes back to its own door. A new thing for a child goes behind a door,
  never beside them. One door moves at a time, and a touch is answered at once
  (`Touch.jsx`); with motion turned off on the device nothing moves. The animals
  and friends are the owner's pictures cut into parts that swing at their joints
  (`Puppet.jsx`, `*-parts.webp`).
- **The content is data**, in `lib/zedphonicsContent.js`. A new sound is a new
  entry there plus a tracing shape in `traceLetters.js`. The rules in
  `zedphonicsContent.test.js` are the owner's: only sounds already taught, one
  word at a time, easiest first, and no picture of a word before the child has
  read it. The owner's two exceptions: the alphabet, and a story's cover. In a
  story each sentence shows its picture (`StoryPicture.jsx`) once it is read.
- **The look.** `look="sky"` or `"peach"` on `Stage` puts slow scenery behind a
  screen (`components/look/`) and gives its buttons a thick edge. Letters stay on
  plain white, only transform and opacity move, and nothing moves with reduced
  motion on. The art is the owner's; words are always written in code.
  The stories, the lessons, the quick check and the everyday words wear it; layout and letter sizes stay as they were.
- **Tracing stays on the letter.** The child drags a mark along the letter's own
  strokes, in the order of their numbers (`lib/traceCore.js`): no free drawing,
  nothing moves by itself, and a finger put down anywhere else is shown where to
  start. Stroke order lives in `traceLetters.js`; d goes around, up and down.
- **Sounds, never letter names.** `lib/recordings.js` maps a sound's slot to its
  file in `public/sounds/zedphonics/`. The alphabet's sounds are in (2026-12, the
  owner's pick clip by clip from two made voices; `hooray.mp3` is there for the
  games, not played yet); r is the owner's own recording. The digraphs, vowel
  teams, r sounds and a few other spellings are in too (2026-12-27), and so are the
  42 blends (the eight with r are the owner's own recording). Whole words have
  recordings too: all 874 of the alphabet, the ten stages, the stories and the
  everyday words (the `SPOKEN` list, files in `public/sounds/zedphonics/words/`); a
  new word is read by the device voice until it is added there. So are the rule card words and the words longer words are built on (`SPOKEN_TOO`), and ten word parts (`public/sounds/zedphonics/parts/`); ed, est and un are still to do. A letter with no recording is silent and the screen says so;
  it must not fall back to the device voice, which reads "t" as "tee". The
  device voice reads whole words and instructions only. The instructions,
  questions, cheers, reading sentences and story lines are recorded too
  (2026-12-27): `lib/lines.js` finds a line's recording by its exact words
  (`public/sounds/zedphonics/lines/`), and `useVoice().words()` plays it, or the
  recordings it is made of one after another ("What is the first sound in", then
  the word). A line that is reworded, or new, is read by the device voice until
  its recording is added.
- **The birds are small, many, and fly like birds** (the owner's ask).
  `FlyingBird.jsx` is our own drawing; `flightOf` in `lib/birdsCore.js` gives each bird its own timing, and
  the climb with beating wings, the glide, the loop after a right tap and the
  start after a wrong one are CSS transforms in `zedphonics.css`, so a phone
  only moves layers. The tap area is larger than the bird. With motion turned
  off on the device the birds hold still. In the game the buttons, what to tap
  and the points share one thin strip along the top, so the sky takes the whole
  width (`lib/stripFit.js`; the other screens keep their buttons at the sides). A low sky
  has two rows of six birds, a taller one three rows of four (`flockFit`).
- **A tapped bird sings** (the owner's ask): `lib/birdSong.js` makes a happy chirp
  for a right bird and a soft low coo for another, never a buzzer, with no sound
  file. Songs are over in `SONG` ms and the letter's sound or the word comes
  after, so nothing covers it. They follow the site's own mute switch
  (`soundEffects.js`), and the game never waits for them.
- **A miss in the birds game costs one of seven bars, never a point** (the owner's
  ask). Three right taps in a row win a bar back; with none left the part starts
  again with all seven and the points stay. `lib/birdsCore.js`: three right
  birds a turn out of twelve, a point for each; after two misses the birds slow down, the
  right ones glow, and the sound comes back next turn with fewer birds. What
  they carry is `lib/birds.js`: only the group's own sounds, and never a bird
  that could also be right by ear (`CLOSE`). The children who play cannot
  read yet, so nothing on the screen has to be read: a voice says "Tap on" and
  what to find, again every few seconds until it is found. The letters stand
  beside the button only where nothing can say them: a sound with no recording
  yet (never the device voice), or a word on a phone with no voice. A group opens with its stage.
- **Two word games, played in short rounds** (`RoundPage.jsx`, `lib/roundCore.js`).
  The picture game (`PictureGame.jsx`, `lib/pictureGame.js`): a word and three of
  the owner's pictures, where only one can fit. The word stands on its sounds
  (`WordMap.jsx`), and a touch lights one sound and plays its recording; the word
  is said only once the picture is found, or after two misses. Build the word (`WordGame.jsx`,
  `lib/wordGame.js`): a word is said, and its first, next and last sounds go into
  boxes; then each tile lights up in turn, the word is said, then a cheer. Both
  ask only words from lessons the child has done, nothing on them has to be read
  to play, and a single sound is only ever a recording. Their buttons share one
  thin strip along the top (`GameFrame.jsx`, `lib/stripFit.js`).
- **A stage opens when the check of the one before it is passed**, and only then
  (`readAccess` in `progressStore.js`). A child may take a check at any time, and
  a harder one passes every stage before it. Each question is in
  `lib/quickCheck.js`; a sound is asked for through a picture, because it has no
  recording, and no answer is ever called wrong. "Open every stage" on
  the front page is a switch for looking around, and only a teacher or an admin has it.
- **Everyday words come back until they are known.** `lib/everydayCore.js`: five a
  day, last time's misses first; right first time earns a star, one a day, and
  three stars is known. The hundred words are in `lib/everydayWords.js`; group 1
  (is they and she on) is the owner's. Only a word that can be sounded out has a
  mark under each sound; one learnt by sight (they, said) has none.
- **The alphabet gives the child a turn.** The sound plays, a mouth
  moves for three seconds, then the sound plays again (`AlphabetRun.jsx`). There is
  no line to slide and no voice says "Your turn!" (the owner took both out;
  `your-turn.mp3` is kept, not played). "Quiet" is the same letters with no sound until the child
  taps. Nothing listens to the child and nothing waits for them.
- **Sideways.** `stageFitCore.js` turns the layout a quarter on an upright
  phone and scales it to the room left by the browser's bars. Read a finger
  through `spotIn`/`moveIn`, never from `clientX` alone.
- **Only My class is stored on the server.** Finished sounds, games and days sit
  in localStorage per account (`progressStore.js`).

- **My class saves two things for each child: the sound and the level.**
  `lib/class/`: names come live from the teacher's Class List (`listRoster`) and
  are never copied; the two values sit in `classRegisters/{id}/records/zedphonics`,
  keyed by roster id, under the rules that were already there (that class's
  teacher and admins read it, only the teacher writes it). It has no `createdAt`
  on purpose, so the register's `listRecords` never lists it. A child has no
  account, so the teacher opens the lesson or the quick check from the child's
  line (`?for=child&class=…&child=…`): finishing the lesson the child is on moves
  the sound on, passing the check moves the level up, and nothing is kept for the
  account it is done on. The teacher can also set both by hand. `classStore.js`
  is the only file of Zedphonics that talks to the database.

- **Worksheets are drawn, not stored.** `lib/worksheets/`: a sheet is a line of
  data in `sheets.js`, one layout per kind in `sheetDraw.js`, and the preview,
  PDF and print are the same SVG, made on the device, so no finished file sits
  at a public address. Saving and printing go through `requireTeacherDownload`
  (Pro, Max); looking is free, and the browser's own Print leaves the
  sheets blank. Pictures are our own black outlines (`pictures.js`); the words
  from the owner's Book 2 are for the sheets only, never the lessons.

- **For teachers.** `/teacher` leads to the guide (nine short parts,
  `lib/teacher/guideParts.js`), a card on how to teach each sound
  (`soundCards.js`, 187 of them) and the worksheets, and all but the worksheet
  downloads are free. The guide also holds 38 phonics notes for a teacher who has
  never studied phonics (`phonicsNotes.js`, `PhonicsNotes.jsx`, at `?note=`).
  No stage is locked for a teacher whose plan opens the lessons. `?for=class` on a
  lesson, the alphabet or the stories shows it to a class: nothing is saved,
  and leaving goes back to the teacher. A long vowel is "its long sound", never
  "its name".

Tests: `test:zedphonics-content`, `test:zedphonics-screens`, `test:zedphonics-worksheets`, `test:zedphonics-guide`,
`Zedphonics.spec.jsx`, `ZedphonicsClass.spec.jsx`, and `smoke:zedphonics`, which drags through every step
of every lesson at seven sizes in a real Chromium (three CI machines side by side, `ZEDPHONICS_SHARD=1/3`; "Build + mobile smoke" fails unless all pass).
CI draws them only when a change can reach a Zedphonics screen, worked out from what the pages import (`scripts/zedphonics/screenScope.js`, `test:zedphonics-scope`).

### Deleting a game is a Firestore act, not a catalogue edit (2026-08-19)

`/admin/games-seed` compares the curated SEED (`src/data/gamesSeed.js`, a
bundled array of 47 games) against the live `games` collection, and it now
does more than import: an admin can **deactivate** ("Turn off" on the screen:
record stays, learners stop seeing it) and **delete permanently** (record gone). Those are two
actions and they stay two. So are **Clear selection** — which unchecks boxes
and reaches no Firestore call at all — and **Delete selected**; the old
button was labelled just "Clear", which reads as "clear the games" on a
screen that can now delete.

**Deactivating writes a `gameTombstones` doc too, `kind: 'hidden'` (2026-12)**, because
the bundled seed otherwise replaces a game learners can no longer read; activating
removes it, and the importer does not list it as deleted.

- **A deleted game LEAVES the list.** It moves to the `Deleted` tab, where
  it can be restored. The first version left it in place reading "Not
  imported" — true of the seed entry, and a straight contradiction of what
  the admin had just done: they deleted a game and the screen went on
  listing it. `filterRows` hides `STATUS.DELETED` from every view except
  its own tab; `buildRows` still returns it, because dropping it from the
  data would make restoring impossible.
- **The seed is never touched.** It is a file in the bundle, so a deleted
  game can always be imported again — from the Deleted tab, under the name
  `Bring back` rather than `Add`, because undoing a deletion is not the
  same act as adding something new. That reversibility is a property of
  where the two catalogues live, not a promise the code makes.
- **Statuses are Live / Inactive / Not imported / Deleted / Unknown** in the
  code, shown as On / Off / Not added / Deleted / Not known, and
  two of them are load-bearing. A FAILED collection read must not render 47
  games as "Not imported", which would put an import over 47 live ones one
  click away — hence `Unknown`, under which the screen offers no action at
  all. And `Deleted` exists because "an admin removed this" and "nobody has
  imported it yet" are different facts that the screen has to treat
  differently; the status is resolved from `gameTombstones`, with a live
  document always outranking a stale tombstone.
- **`gameTombstones/{gameId}` is why deletion is visible to learners.**
  Four learner surfaces fall back to the bundled seed — the hub's catalogue
  rows (`buildCatalogue`), `PlayGame` (by id, which is what made a deleted
  game still launchable through an old direct link), the daily-challenge
  rotation and the duel's question bank (`DuelRace`) — so deleting
  `games/{id}` alone removes the game from the LIVE list and from nothing
  else. Every one of them passes `exclude`; a new seed-fallback caller must
  too. The tombstone is written in the same
  transaction as the delete, read once per page load
  (`src/utils/gameTombstones.js`), and **fails OPEN**: an unreadable list
  leaves the fallback unfiltered, because the fallback exists for exactly
  the outage that would make that read fail, and the Firestore document is
  genuinely deleted either way. Re-importing deletes the tombstone.
- **Learner history is never cascaded into.** Deletion removes
  `games/{id}` and `leaderboards/{id}` (a derived rollup of `scores`,
  rebuildable). `scores`, `badges`, `learner_profiles.recentGames`,
  `dailyStreaks` and duel `matches` are kept: a score row is a learner's own
  result and a public leaderboard row, and deleting a game is an editorial
  decision about the catalogue, not a statement that a child did not play.
  The tombstone carries `gameTitle`/`gameType`/`grade`/`subject` so a
  historical row stays readable — `scores` itself carries only
  gameId/grade/subject and that field set is pinned by `gameScorePayload.js`
  and validated in the rules, so it is not a place to add a title.
- **Authorization is the rules.** `games` create/update/delete and
  `gameTombstones` writes are `isAdmin()`; `<AdminRoute>` and the service
  functions are the client asking nicely. Both are now behaviourally pinned
  in `test-firestore-rules-emulator.mjs` (this is what moved `games` off the
  acknowledged-uncovered list).
- **Import is idempotent by construction** — the doc id is the seed id and
  the existence check is inside the transaction, so a double-click, a stale
  tab or two admins at once converge on one document. An existing game is
  SKIPPED rather than merged over, because writing over an inactive one
  would silently re-activate it.

Decisions live in `features/games/lib/gamesSeedAdminCore.js` (statuses,
filters, the mixed-selection partition, confirmation copy, result counts,
and `DELETION_PLAN` — the reviewable list of what deletion touches). Tests:
`test:games-seed-admin`, `test:games-seed-fallback`, `test:rules-text`,
`test:rules-emulator`, plus `GamesSeedAdmin.spec.jsx`.

### The daily quiz is five questions, and there is one way to read it (2026-08-19)

The Daily Quiz replaced the **Daily Exam rotation**. The old mechanism pinned
one whole published exam paper (`questionCount >= 50`) per grade per day by
flipping fields on a `quizzes` doc, and when `autoPickDailyExams` found nothing
eligible for a grade, Home said **"No quiz today"** with nothing behind it. A
rotation over whole papers has no smaller unit to fall back to.

**One document per grade per day, and everyone in the grade gets the same
five.** `dailyQuizzes/{grade}_{YYYY-MM-DD}` holds five question IDs drawn from
the approved question bank (`masterEligible == true`). That sameness is the
design, not a limitation: a personalised daily quiz cannot be ranked — you
would be comparing a child who drew easy questions with one who drew hard ones.
Personalisation belongs in Quizzes and Practice, which are already adaptive.

**The pick is SEEDED, so races and self-heals cannot disagree.** Every random
choice comes from a PRNG seeded with `hash(grade|date)`
(`functions/dailyQuiz/dailyQuizCore.js`). The nightly cron, the lazy self-heal
and two simultaneous self-heals all produce the identical five, so generation
is idempotent by construction — there is no "two learners triggered it and got
different quizzes" bug to have. `seededShuffle` sorts by id BEFORE shuffling,
because a stable seed over Firestore's unstable result order is still unstable.

**Selection rules, and the ladder when they cannot all hold:** approved only →
not served in this grade's last 30 days → subject spread (Maths and English
every day, the other three slots rotating by weekday through whatever subjects
the grade's pool actually has) → difficulty 2 easy · 2 medium · 1 hard → seeded
pick. When the pool cannot satisfy everything, rules relax in REVERSE order —
difficulty, then subject, then freshness LAST (a repeat is the most visible
failure) — and `rulesRelaxed` records which bent. Only a pool that cannot yield
five at all is `status: 'thin'`.

**`getTodaysQuiz` is the ONE read path, and `firestore.rules` is what makes
that structural.** Every client read of `dailyQuizzes` is denied — admins
included — so the callable is the only way in. That closure matters twice: the
console previews FUTURE dates, so a readable collection would hand a learner
tomorrow's quiz tonight, and the question IDs point into `questionBank`, which
any verified teacher may read for Master-Bank rows. The learner's GRADE comes
from their profile server-side and is never a parameter.

**The cron is an optimisation, not a dependency.** `buildDailyQuizzes` runs at
00:05 Africa/Lusaka; if it misses, the first learner to open the app builds the
document inside a transaction and everyone else gets the same one. A dead cron
must never surface to a learner as "no quiz today". Vigil still checks
hourly — not to rescue learners, but to build a missing day before one pays
the latency, and to escalate a THIN bank, which is the one thing a self-healing
system would otherwise hide completely.

**Feedback is immediate and it is the SERVER's.**
`answerDailyQuizQuestion` marks ONE question and returns the verdict plus a
line of why. The key for a question comes back only once the learner has
committed to an answer for it, which leaks nothing; answers are final, so a
repeat call returns the recorded verdict rather than re-marking. The attempt
FINALISES on the last answer — score, bonus and the leaderboard write happen in
that call, so there is no separate submit to lose. The client sends the chosen
option and nothing else; `test:daily-quiz-scoring` pins that as a list of
fields the handler must never grow, because "we ignore it" is a claim about
absence.

**`dailyAttempts/{uid}_{date}` is the attempt AND the once-a-day lock** — being
keyed uid+date is what makes it the lock, and the transactional create is what
enforces it. **No countdown is ever shown**: elapsed time is recorded only as
the leaderboard tie-break. The week shows **days played out of seven**, never a
streak that resets to zero and tells a child they ruined something.

**A part-way attempt is resumed, not shown as finished (2026-12).** The
attempt is filed on the FIRST answer, so `alreadyPlayed` is true for a learner
who answered two questions and left. `resumePoint(payload)`
(`src/features/dailyQuiz/lib/dailyQuizCore.js`) tells that apart from a
finished attempt by the absence of `submittedAt`, which the server writes only
when it finalises: Home's card then reads "2 of 5 answered · Continue" and the
page opens at the first unanswered question with the earlier verdicts shown.
Before this the card said "Review" and the day's quiz could not be finished.
The tie-break time restarts on resume, so it under-counts for a resumed attempt.

**The only honest empty state.** A `thin` bank returns a labelled PRACTICE set
(`ranked: false`) drawn from the same pool with every rule but the grade
dropped, preferring the learner's two weakest subjects. It is refused by the
scorer, so `ranked: false` is true rather than decorative. "No quiz today" with
nothing to tap is unreachable — `test:daily-quiz-view` asserts that no input
produces it.

**Unapproved learners play but do not rank.** `mayRank` resolves the guardian
consent gate to a boolean rather than throwing: a refusal costs the child their
rank, never their quiz, per `/child-safety`. It fails CLOSED.

**Post-lock errors are VOIDED, never edited.** Once one child has answered,
changing a question would rank learners against different quizzes. Voiding
credits every player its ten points, re-credits the attempts already filed, and
tells the learner the question was removed. `canEditQuiz` enforces both locks —
the 23:00 clock and, outranking it, "has anyone played", which is read live
rather than from a flag.

**The console is `/admin/daily-quiz`** (staff only, `Disallow`d in robots.txt):
Today, Tomorrow and Questions left (`?tab=`): each day's five with the right answer
marked, how many have played, making a missing day, removing (voiding) a question,
and bank health. The funnel and the event log are folded under Details. **Runway** (eligible ÷ 5 = days left) is what
actually prevents an empty card — the self-heal covers a dead cron, but nothing
covers a starved bank except noticing weeks early, so below 30 days the content
team is emailed once per grade per month. A failed count reports `unknown`,
never zero.

**`DAILY_QUIZ_GRADES` (`dailyQuizCore.js`) is the server twin of
`LEARNER_GRADES`**, guarded by `test:learner-grades`. It replaced
`DAILY_EXAM_GRADES`.

**What survived the retirement, and why exactly that much.** `ExamResultsPage`
(`/exam-results/:attemptId`), `exam_attempts` and its grader stay: a learner's
past attempts are their record and the attempt link is the only way back to
one. `/exams` and `/exam/:examId` are redirects into `/daily`; that page is
deliberately not one. **`npm run retire:daily-exams:dry` must be run once** —
the retired cron's demote half went with it, so whatever was pinned on its last
morning is pinned forever, and a `daily_exam` quiz's questions are unreadable
by clients.

**Past papers are a second source (2026-12-11).** The pool is the approved
bank PLUS past-paper questions (`functions/dailyQuiz/pastPaperPoolCore.js`).
A past-paper question's id is `pp~{quizId}~{questionId}`, so voiding,
freshness and attempt rows treat it like any other id. Only self-contained
MCQs qualify (no passage, picture, table, tick page or shared instruction,
because the daily runner draws none of them), and only from inside each
paper's free set, so a free learner is never handed a premium question. The
question goes out as stored, never reworded; the learner sees "From the 2019
past paper" under the subject. The past-paper half is best effort: if it
fails, the day is built from the bank alone and `pastPaperError` is logged.
Both halves are read a batch at a time (`functions/dailyQuiz/boundedReadCore.js`):
read whole, the job needed as much memory as the library is big, and was killed
at 268 of 256 MiB on 2026-12-29.
`buildPracticeSet` and the runway alert still count the bank only.

**Bank rows pass the same drawing rules (2026-12-16).** The runner draws a
stem and options and nothing else, but only past-paper questions were
checked for that: an approved bank row captured from a quiz whose figure sat
on a shared section (the bank keeps no passage) reached a learner as
"Identify the stitch shown in Figure 5" with no picture. `fetchBankPool` now
parses each row and drops it through `bankRowEligibility`
(`pastPaperPoolCore.js`): `hasDiagram`, a picture, picture options, a table,
a passage or stimulus, a table typed inside the stem (`hasInlineTable`), or a stem whose words point at a figure, diagram, map
or graph (`refersToFigure`, deliberately broad — a false match only keeps one
question off the daily quiz). The practice set uses the same filtered pool.
The skips are counted by reason as `bankSkipped` on the build event and the
console funnel. The runway count (`bankHealth`) is a cheap `count()` and does
NOT apply the filter, so it over-states the runway by the skipped rows. A
bank row also sends no `source`: its stored `source` is where it was captured
(`quiz_studio`), which the card used to print as "From the quiz_studio".
Both changes are server-side, so the installed Android app needs no update.

**Zing speaks on Home's card (2026-12).** `buildDailyCard` returns `friend`
(Zing's move: `hello` waves a learner in, `right` cheers half marks or more, and
a lower score gets the wave) and `say` (its speech bubble). A state with no
`say` shows `sub` as a plain line and Zing stands still.

**Home's card has a bounded wait.** `getTodaysQuiz` is called with a
20-second timeout (the SDK default is 70), the card says "Still loading" after
six seconds and retries once on its own before showing the failure state. A
cold start in us-central1 is the usual cause of a slow first load.

Tests: `test:daily-quiz-core`, `test:daily-quiz-view`, `test:daily-quiz-week`,
`test:daily-quiz-scoring`, `test:daily-quiz-past-papers`, `test:admin-daily-quiz`,
`test:learner-grades`, `test:rules-text`, `test:rules-emulator`, plus
`DailyQuizPage.spec.jsx` and `TodaysQuizCard.spec.jsx`.

### Guided lessons: Blop, Puff and Zing teach a topic step by step (2026-12-30)

`src/features/guidedLessons`. A **Lessons tab beside Notes** (`/notes?tab=lessons`) in the
grades that have lessons (`lib/catalogue.js`; Grade 7 Verbs and The Digestive System today).
Notes stays what opens. A lesson is `/notes/lessons/:id`, full screen: Blop opens it, Puff
teaches, Zing asks.

- **Hands off** (owner): it goes on by itself about a second after the friend has finished
  speaking, and a child taps only to answer. It never goes on while something is still to be
  pressed. Two tries, then the answer and why; what was missed comes back at the end as another question.
- **Who may open one:** `canAccessFullContent`, as for a full note and Listen. Without it the
  cards show a padlock and a tap opens the `GUIDED_LESSONS` sheet.
- **The recordings are never in this repository**, which is public. They are the `lesson-*.mp3`
  packs in the locked Storage folder `note-audio/`, put there by hand; nothing plays from
  ElevenLabs live. `lib/voices/*.js` says which bytes of which pack are a line, with its mouth
  shapes. A pack that is missing or cannot be fetched is read by the device's own voice. Packs come
  only when a lesson opens and are kept in the `zx-lesson-voices-v1` cache until the plan ends.
- **To add a lesson:** the steps in `lib/content/<id>.js` (kinds: `player/steps.js`), a row in
  the catalogue, its lines recorded and joined with `scripts/guidedLessons/packVoices.mjs`, the
  packs uploaded. `test:guided-lessons` fails while a line has no recording.
- **Everything on one screen** (owner, 2026-12: answers were "hiding underneath until you scroll
  down", on a laptop and a phone). `player/onScreen.js` makes the lesson as tall as the window has left
  under whatever stands above it, gives a picture the height that is left over, and makes the rest a
  size smaller (`data-fit`) only where that is too little; on a computer a picture stands beside its
  answers (`is-wide`). On a tablet or a big window everything is bigger and fills the height
  (`data-grow`, `--g`): the owner does not want a half-empty screen. A new kind of step with a picture hands it over with `on.picture`; never give a
  picture a height of its own. `smoke:guided-lessons` measures every step at every size in CI.
- `player/` draws straight into the page, not with React: the mouths change many times a second. The
  friends are the shared ones (`shared/characters`); their `voice` option moves the lips.
- What is done, the place in a lesson and the one-day reminder (`studyTimetable/lib/onceReminder.js`)
  are kept **on the device**. The reminder shows only while ZedExams is open.

### Puff guides teachers (2026-12-30)

`src/features/puffGuide`. Puff welcomes a new teacher aloud, takes them through the Teaching
Profile and Home, then stands in the corner of every teacher page and explains any part of the
teacher side: what it is for, step by step on the real page, one box or button, or a question.
It takes the place of the silent welcome card and the five-step tour, for those who have it.

- **Off for teachers** until Admin › Settings › Developer › "Puff guides teachers"
  (`featureFlags.puffForTeachers`). Admins always have it in Teacher view.
- **Every teacher page is in `lib/parts.js`**, with Puff's words and the words of the boxes and
  buttons it points at. `test:puff-guide` fails when a page loses one of those words, when a new
  teacher route belongs to no part, and when a line has no recording. Change the words there too.
- It waits: a step goes on once the teacher has chosen, typed or pressed, never before.
- **One light, on what Puff is naming** (`lib/lamp.js`): out while the page moves, on once the thing
  stands still in sight, and it follows it. A line that names two things has `looks` in `parts.js`, so
  the light changes as the voice gets there. `lib/findPlace.js` finds a thing by its words; where a page
  has no words of its own for it, give it a `data-puff-place`.
- **The recordings are never in this repository**: `puff-*.mp3` packs in the locked Storage folder
  `note-audio/`, put there by hand, and fetched only for the part that is asked about.
  `lib/voices/*.js` says which bytes are a line. Without a pack the device's own voice reads it.
- The voice and lips are shared with the lessons: `shared/characters/voice`, `services/friendVoices.js`.
- A page can help Puff: `data-puff-sample` (a tool that is only a sample on this plan),
  `data-puff-step` (which step of the setup is open).

### Puff answers teachers' questions (2026-12-31)

`functions/puffAsk`, `src/features/puffGuide`, `src/features/puffAnswers`. The whole of it, with the
costs and the lines that wait for a recording: `docs/puff-answers.md`.

- **Off for teachers** until Admin › Settings › Developer › "Puff answers teachers' questions"
  (`featureFlags.puffAnswersForTeachers`); "Puff guides teachers" has to be on too. Admins can always ask.
- **Opening a page never uses AI** (the owner's rule), nor the server, nor a question: the browser
  matches the page's name in `lib/pageNames.js`. A new part needs its names there.
- New answers a day: Free 5, trial 20, Pro 20, Max 50, from midnight in Zambia, counted in a transaction
  before the AI is asked. A saved answer never counts and goes on at the limit. All of it is at the top of
  `functions/puffAsk/askCore.js`, each number once.
- **The same question gets the saved answer.** `meaningCore.js` decides by the words; the AI may only add
  to that, and `canBeSame` checks it. Keep it strict: a wrong answer is worse than one more new one.
- Puff answers only from `puffFacts.json`: after a change in `parts.js`, run `npm run puff:facts`.
- Never save who asked, a question that names somebody, or any sound of a teacher.
- Its own lines round a question (`lib/askLines.js`) are written only, until they are recorded in Puff's
  voice. No other voice may read them or an answer (`recorded` in `voice/talk.js`).

### Blop welcomes a new learner aloud (2026-12-30)

`src/features/blopWelcome`. Blop walks in beside the grade question (`/setup`), asks once on Home
"Shall I show you around?", puts a light on four places and then stands in the corner of the five
tabs (`inCorner`), never where a child reads or answers. Skip, Escape or a tap outside ends it; it is
switched off from the corner or in Settings. All of that is kept **on the device**.

- **The page never waits for Blop**, and no line does either: a recording that is missing is read by
  the device's own voice, and a device without one (the Android app) shows the words.
- The lines are in `lib/welcomeCore.js`; `test:blop-welcome` fails while one has no recording. As with
  the guided lessons, the `welcome-*.mp3` packs are **not in this repository**: they go by hand into
  the locked Storage folder `welcome-audio/` (any signed-in learner may read it, no plan needed).
- **The learner's first name is OFF until an admin switches it on** (`/admin/voice`,
  `settings/blopName`; a missing doc is off). It sends a child's first name to ElevenLabs, so the
  privacy page and the Google Play data form have to say so first.
- `getBlopHello` (`functions/blopName`) is the only thing that sends a name. It reads it from the
  caller's own account, sends "Hello, Grace!" and nothing else, and only once the grown-up has approved
  the account (`mayRecordName`; the migration grace does not count). One recording per different name,
  kept in `blop-names/`, which no browser may read. The limits are `LIMITS` in `blopNameCore.js`.
- Nothing waits for the name: until it has come, Blop says the plain hello.

### Topic quizzes are ten past-paper questions on one topic (2026-12-11)

`/topics` lists, per grade and subject, every topic with at least five usable
tagged questions; `/topics/:grade/:subject/:topic` runs ten of them through
the paper quiz's own `QuizRunner` in practice mode, marked in the browser by
`markPaper`, writing nothing.

**A question's topic is its `topic` field**, set by an admin in the Quiz
Editor (per question, or with the bulk Topic tool). The importer leaves it
blank, so an untagged paper adds nothing. Names are grouped case- and
space-insensitively.

**AI suggests topics, staff decide.** In the Quiz Editor, select questions and
press "✨ Suggest topics". `suggestQuestionTopics` (body in
`quizAiHandlers.js`, pure prompt and parse in
`functions/topicQuiz/topicSuggestCore.js`) suggests one topic per question,
preferring a topic already in `topicQuizIndex/{grade}_{subject}` or in the
quiz, copied letter for letter, so suggestions join existing topic quizzes.
It writes nothing. `AiTopicSuggestModal` shows every suggestion UNTICKED and
editable; only ticked rows go through `onStandaloneChange(idx, 'topic', …)`,
and the quiz saves as usual. Never pre-tick a suggestion or write a topic
from the callable: an AI topic counts only once a person has confirmed it.

**A whole subject is tagged at once on `/admin/topic-tagging` (2026-12)**
(Library › Topic tagging, `features/adminContent/pages/TopicTaggingPage.jsx`,
rules in `lib/topicTaggingCore.js`). Pick a grade and subject; the page lists
that subject's papers from `pastPapersIndex/published` with how many questions
already have a topic, sends the untagged ones (or all, with "Replace existing
topics") to `suggestQuestionTopics` in batches of 30, at most one call every
10.5 seconds (the callable allows six a minute; staff get 150 AI calls a day),
and groups the answers by topic. **Here the topic list is the NOTES**: with
`notesOnly: true` the callable reads the published `lessons` of that subject
for the paper's grade AND every lower primary grade down to 4 (a Grade 7 paper
tests Grade 4 to 6 work), takes each title without its section number and
without study-skills notes (`topicsFromNotes` in `topicSuggestCore.js`), and
`parseSuggestions(…, {onlyKnown: true})` drops any answer that is not one of
those labels, so the model can only pick a note topic or none. A subject with
no published notes is refused before the daily limit is touched. A question
no note fits is listed under "No matching note yet" with no tick and stays
untagged. Every suggestion starts unticked; Save writes `topic` (the note's
label, nothing else) on the ticked questions only, and "Rebuild topic quizzes"
appears after a save and calls `adminRebuildTopicQuizIndex` only when pressed.
Suggestions and ticks are kept on the device per grade and subject
(`zedexams:topic-tagging:{grade}:{subject}`) until saved or thrown away, and a
stopped run carries on. The Quiz Editor's Suggest topics never sends `notesOnly`.

**The index holds references, never questions.** `topicQuizIndex/catalog`
and `topicQuizIndex/{grade}_{subject}` are rebuilt nightly at 01:15 Lusaka by
`rebuildTopicQuizIndexCron` and on demand by `adminRebuildTopicQuizIndex`
("Update the topic quizzes now" under Details on `/admin/daily-quiz`). Each ref is
`{quizId, id, n, free, year, source}`; the browser then reads the question
itself from `quizzes/{quizId}/questions/{id}`, exactly as printed. Only
published `publicAccess` quizzes are indexed, so every ref is readable by any
visitor. Public-read, no client writes, no user data.

**The pick** (`src/features/papers/topics/topicQuizCore.js`) takes one question
per paper in turn so a quiz mixes years, and a learner without premium draws
only on each paper's free run. Questions leaning on a passage, shared
instruction, tick page or sub-parts are left out; pictures and tables stay,
because `QuizRunner` draws them.

**Every signed-in "Practise" opens Take a quiz on the topic (2026-12-24).** The
Study Plan, Topics to work on, Today's plan, Holiday revision, a quiz result's
"Up next" and a paper's weak topics all link `/take-quiz?subject=…&topic=…`
through `practiceQuizPath` in `src/shared/utils/topicQuizLinks.js`, because a run
there is saved as the topic's score and a `/topics` run is not. `/topics` stays
for visitors. A label with and without its section number is one topic
(`bareTopic`, `sameTopic`); otherwise the match is exact on the key, never a near
match. `topicKey` / `subjectSlug` / `gradeKey` mirror the server's, held by
`test:topic-quiz-links`. Weak and strong scores use only the newest results, about
20 questions a topic (`RECENT_TOPIC_QUESTIONS` in `learnerHomeCore.js`).

**A quiz result names what to do next (2026-12).** When a final result has a
topic under 70% with at least two questions (`General`, the untagged bucket,
never counts), the main button on the finish card is "Read the note" when a
published note for that grade and subject has that topic as its title (or its
`topic` field), and "Practise <topic>" when the catalog has the
topic's quiz. Rule: `src/features/quiz/lib/upNextCore.js` (`test:quiz-up-next`).
Exact key match only; no match leaves the general buttons.
It costs two reads, made only for a weak, non-provisional result: the catalog
and `fetchLearnerNotesForSubject` (one subject's notes, through the notes
front door).

**A finished note names the next one (2026-12).** The card that ends a note
(`features/notes/reader/NoteEnd.jsx`) has a button to the next one (`hooks/useNextNote.js`),
skipping notes the learner has finished and never wrapping back. The rule is
`nextSubjectNote` in `features/learnerHome/lib/subjectProgressCore.js`
(`test:next-note`, run against the shipped Grade 7 seed): a note filed under a
section number ("4.2 …") is followed by the next number up; a note with no
number follows the term plan, resolved row by row with the subject screen's own
`findNoteForRow`. Numbers come first because a subject with no authored plan
resolves only some of its notes, so plan order would skip some
(`SUBTOPIC_PARTS` in `src/config/gradeTermPlan.js` now gives every shipped Grade 7
Social Studies note its own row). A note in neither order gets no card. The card
REPLACES the finished note in history, the reader is keyed on the note id so
the next note opens as a fresh Learn pass, and a locked preview shows the lock
and no card. It costs two reads, made only when the end is reached.

Tests: `test:topic-quiz-index`, `test:topic-quiz-pick`, `test:topic-suggest`,
`test:topic-suggest-review`, `test:topic-suggest-notes`, `test:topic-tagging`, `test:rules-emulator`,
`test:rules-collection-coverage`, `test:account-deletion-drift`, plus
`TopicQuizPage.spec.jsx`, `TopicTaggingPage.spec.jsx`, `AiTopicSuggestModal.spec.jsx` and the topic test in
`QuizSectionsEditor.spec.jsx`.

### The games leaderboard is weekly, per grade, and server-written (2026-08-20)

`/games/leaderboard` used to be `GlobalLeaderboard`: an `onSnapshot` over the
WHOLE `scores` collection ordered by score, top 25, rendered one row per
result. Four things followed from that, and all four were visible on the live
board:

- **It ranked ROUNDS, not learners.** `scores` is append-only, one document
  per completed game, so a learner who played four rounds occupied four
  places. The screenshot that prompted this redesign had one name in
  positions 2, 4, 6 and 10.
- **No grade scope.** A Grade 7 learner was ranked against every learner on
  ZedExams — while the Daily Challenge beside it said "everyone gets the same
  challenge today", which is a per-grade fact.
- **No week.** The default tab was all-time and the "This Week" tab was
  `Date.now() - 7 days` — a rolling window, not a week, so it could not say
  when it resets and nothing ever did.
- **It printed `scores.displayName` verbatim**, which is whatever the client
  sent. The live board carried a row reading "Elisha C at zedexams.com".

**The replacement is a server-maintained rollup**:
`gamesLeaderboards/{grade}/weeks/{weekId}/entries/{uid}`, one entry per
learner per grade per ISO week, incremented by `gameScoreOnCreate`
(`functions/gamesLeaderboard/`, a trigger on `scores/{scoreId}`, pinned to
africa-south1 like every Firestore trigger). Six decisions worth knowing:

- **A trigger, not a callable.** `saveScore` is a client `addDoc` and every
  one of the eight engines funnels its finished round through it. Putting a
  callable in that path would mean touching all eight and would insert a cold
  start between finishing a round and saving it at all. The cost is that the
  board is EVENTUALLY consistent with `scores`, which the page is built for:
  it subscribes to its own entry document, so a learner who beats the trigger
  to the page watches the number correct itself rather than needing a refresh.
- **The grade is the LEARNER's, read from `users/{uid}`.** NOT `scores.grade`,
  which is the grade of the GAME (`buildGameScorePayload` writes
  `Number(game.grade)`) and is client-written with only `is number` to stop
  it. Filing by it would put a Grade 7 learner revising with a Grade 5 game on
  the Grade 5 board, and would make choosing a game a way of choosing a board.
- **Points are bounded twice, at the same number.** `firestore.rules` now
  refuses a `scores.score` outside `0…1000` and `MAX_ROUND_POINTS` clamps to
  the same 1000 on the way in. `score is number` alone accepted `score: 50000`
  — which, on a board that ranked raw score rows, bought first place outright.
  `test:games-leaderboard-mirror` fails if the two numbers drift apart.
- **The name is re-derived server-side, from the profile, every round.**
  `publicLearnerName` gives "Chanda Mwale" → "Chanda M." and strips email
  addresses in all three shapes they arrive in (`x@y.tld`, the spelled-out
  `x at y.tld`, a bare `y.tld`) plus uid-shaped runs. The client's
  `stripUnsafeName` only ever REJECTS — never formats — so it cannot become a
  second implementation of the policy and drift from it.
- **`learnerSettings.privacy.profileVisibility === 'private'` is finally
  honoured.** Settings › Privacy has always labelled it "Hidden from
  leaderboards" and, until this rollup, NOTHING in the repo read it. A learner
  who chose it now gets no board entry. Their score, history, badges and level
  are untouched — as with a guardian refusal, what is lost is a public row.
- **Ranking is COMPETITION ranking on points (1, 2, 2, 4)**, with order inside
  a tie fixed by `points desc → plays asc → lastPlayedAt asc → uid asc`. The
  rank number and the order are deliberately different things: a learner below
  the fetched page has their rank resolved by a `getCountFromServer` of
  entries with strictly more points, and `1 + count(points > mine)` IS
  competition ranking, so the pinned card and the list agree by construction.
  An ordinal position would have disagreed with it the moment two learners
  tied, and only then.

**Reset and history need no cron.** A new week is a new document path, so
Monday's board starts empty without anything being cleared, and
"👑 Last week: …" is a read of last week's path rather than an archive that
could fail to be written. `daysUntilWeekReset` and `weekIdFor`
(`src/shared/utils/lusakaWeek.js`, shared with `features/dailyQuiz`) are both
on the **Africa/Lusaka** clock, so the countdown a learner reads and the
boundary the server files points against are the same boundary — pinned day
by day across six years by `test:games-leaderboard-mirror`.

**Deletion is covered by the `entries` name.** `accountDeletion.js` purges by
COLLECTION GROUP `entries` on field `uid`, which already reached the Daily
Quiz's board; naming this subcollection `entries` rather than `rows` is what
lets one list cover both. Renaming either half leaves a child's name on a
public board after their account is destroyed.

**The page moved shells.** It renders inside `LearnerLayout` with `/games` and
`/games/daily` now, in the `.lhx` design system; it used to mount the legacy
`GamesShell` chrome, which is why it looked like a different application from
the Daily Challenge screen that links to it. No page mounts `GamesShell` any more.

Tests: `test:games-leaderboard` (view logic), `test:games-leaderboard-core`
(rollup decisions), `test:games-leaderboard-mirror` (week + name + bound
parity), `test:games-leaderboard-flow` (a real round's payload → the trigger →
the ranked board, against a fake Firestore), plus `GamesLeaderboard.spec.jsx`
and the `gamesLeaderboards` arms in `test-firestore-rules-emulator.mjs`.

### The Ask Zed chat assistant was removed (2026-08-20)

The learner-facing AI study chat is gone in full: `/ask-zed`, the floating
"Ask Zed" pill that mounted on every signed-in screen, the inline "Stuck? Ask
Zed about this" pill in the note reader, the AI Learning Assistant settings
section (`AiPanel` + `ZedAiPanel` + `AiFab`) and its `learnerSettings.zedAi` /
`learnerSettings.aiAssistant` prefs, the `aiChat` callable, the `apiAiChat` SSE
endpoint and its `/api/ai/chat` hosting rewrite, `functions/chatHandlers.js`,
and `sendAIChat` / `sendAIChatStream` in `src/utils/aiAssistant.js`.

**What deliberately stayed, and why each:**

- **`src/utils/aiAssistant.js` itself.** Fifteen modules import it — quiz
  import, note import, the quiz editor, the Assessment Studio, answer
  explanations. Only the two chat exports were Zed's.
- **The Zed MASCOT.** The character carries Race Zed, the games hub, GradeHub
  art, the notes reader tip boxes, notifications and the
  marketing hero. It is not the chatbot and was explicitly kept.
- **`CAPABILITY.AI_CHAT` in the consent taxonomy.** It now gates NOTHING —
  same treatment `SOCIAL` got when learner classes went — so consent records
  already stored against it keep their meaning, and a future conversational
  surface has to claim an existing capability rather than invent a sixth.
- **`learnerSafety/` and `contentModeration.js`.** Both are in use:
  `contentModeration.js` screens a learner's short answer, and `learnerSafety/`
  screens every WhatsApp message and spots child-safety reports (see Bonga).

**What went with it and is worth knowing.** The guardian `askZed` CONTROL and
the `askZed` LINK PERMISSION were removed — a switch that governs nothing must
not be drawn — which leaves **no control claiming `enforcement: 'server'`**;
the test that keeps that claim honest is now vacuous by design rather than
deleted. The one in-app child-safety reporting path was the Report control on
each AI response. Its replacement is on `/child-safety` itself: "Report a safety
concern" (`ContactDialog`, `source: 'child-safety'` → `contactMessages`), which
needs no account. Learner and teacher Help have the same report.
`softVerifyAppCheckHttp` is still called by `/api/tts`.

**Stored data was not migrated.** `learnerSettings.zedAi`,
`learnerSettings.aiAssistant`, `guardianControls.askZed` and
`parentLinks.permissions.askZed` remain on existing documents and are simply
never read. Chat transcripts never existed server-side — the chat kept history
in `sessionStorage` for the tab.

Re-adding a chat assistant is a new design decision, not a revert.

### There is no learner↔teacher link (removed 2026-08)

Learners and teachers have **no connecting surface**. A teacher cannot reach a
learner's account and a learner cannot attach themselves to a teacher. The
invite-code class feature that did this — `classes` / `classInvites` /
`assignments`, `/classes/*` + `/teacher/classes/*`, the eleven callables in
`classManagement.js` + `classAnalytics.js`, the quiz Assign step and its
wizard, and the "From your teacher" learner card — was deleted in full, and its
production data with it (`npm run cleanup:classes:dry`, then `:live`).

Three things keep it closed, and each fails loudly rather than quietly:

- **The three collections have NO match block in `firestore.rules`.** That is
  the closure, not an oversight: Firestore denies every client read and write
  to a path no rule matches. Deny-by-absence cannot be weakened one `allow` at
  a time the way a deny-block can, and `test:rules-text` fails if a block for
  any of the three reappears.
- **Quiz status has no `'active'`.** `deriveQuizStatus` (now
  `src/utils/quizStatus.js`, moved out of the deleted `quizAssignments.js`)
  took an `activeAssignments` count and returned `'active'` for a published
  quiz that was assigned to a class. Nothing can assign, so the status is
  unreachable and `QuizStatusBadge` no longer renders it. The editor is a
  three-step wizard: create → preview → publish.
- **A Class Register roster holds names, not accounts.** `classRegisters` is a
  *different*, teacher-only collection and survives untouched — but its
  "import from existing learner accounts" tab is gone, because it sourced its
  list from the invite-code classes. Roster entries are typed, pasted or
  uploaded. The `linkedUid` field remains on the schema for rosters that
  already carry one (SBA cross-year matching reads it); nothing writes a
  non-null value any more, and `cleanup-classes.mjs --clear-linked-uids`
  clears the residue.

Consequence worth knowing: the `social` guardian-consent capability now gates
nothing, since learner class-join was its only consumer. It stays in the
consent taxonomy (`functions/shared/consent/guardianConsentCore.js`) so stored
consent records keep their meaning.

If a future feature needs teachers and learners connected, it is a new design
decision — do not restore this one.

### The school calendar is shared DATA, not a shared surface (2026-08-20)

Learners and teachers both read the national MoE calendar, and that is not a
crack in the separation above. The calendar is a published Ministry fact, not
teacher data: `src/utils/moeCalendar.js` sits one layer BELOW both features,
and two features reading one module beneath them is the allowed direction of
the layering (`app → features → engines/curriculum → shared/services/config`).
`test:import-boundaries` is what makes that checkable rather than asserted —
it records every cross-feature import in `src/`, and this work added none.

**Two resolvers over one calendar, because the two sides ask different
questions.** `calendarResolver.js` is the teacher seam and answers *is school
in session, and what should I plan for* — between terms it points at the term
about to OPEN. `learnerCalendar.js` is the learner seam and answers *what have
I been taught* — between terms it names the term that just CLOSED, because the
holiday is when a learner most wants last term's topics. Neither is a fork of
the other; they read the same `moeCalendar.js` and disagree on purpose.

**And within the learner seam, one reading feeds two answers.** The failure
this was written for is the two drifting apart: a learner opening the app on
20 August 2026 — three weeks into a month-long holiday — was told "Grade 7 ·
Term 1", which is not true on any day after 10 April. #2520 fixed the CONTENT
half (`getMostRecentTerm` → the `holidayTerm` rung in `resolveActiveTerm`, so
subjects scope to Term 2's work). What stayed wrong was the DISPLAY half: a
bare "Term 2" printed through a holiday is still only half the fact. So
`resolveLearnerCalendar()` returns both — `recent`, which the term chain
consumes, and `chipLabel` / `shortLabel` / `statusLine`, which the screens
print — from ONE read. Deriving them separately is how a header ends up
claiming a term the calendar disagrees with.

- **`chipLabel` is the full form** — "Term 2 · Week 5", "Holiday · Term 3 in 18
  days" — for the places where the term IS the message: Home's Grade · Term
  chip and the calendar screen. **`shortLabel` is the compact twin** — "Term
  2", "Term 2 · holiday" — for lines already carrying a grade and a school
  name (profile, My Progress, Study Plan, the guardian chip). Same two facts,
  less room; the week goes, "the school is shut" never does.
- **The chip is a BUTTON and opens `/school-calendar`.** A term printed with
  nowhere to check it is exactly how the wrong one sat on Home unnoticed.
  `LearnerSchoolCalendarPage` is the learner's OWN screen in the `.lhx` system:
  term dates, which term is running, the holidays between them, when school
  opens again — and one line saying why subjects still show last term's work.
  It deliberately does NOT carry working days, resident days or the ECE
  mid-term window; those are administrative facts that belong to the teacher's
  `/teacher/calendar`, which is a different page and stays where it is.
- **NOT at `/calendar`** — that path is a redirect to the exam timetable and
  old bookmarks still mean the exams by it. A learner-only route also needs its
  first segment in `LEARNER_ONLY_SEGMENTS` (`src/utils/navigation.js`), or
  `test:learner-only-routes` fails: a teacher redirected onto it would meet
  "Teacher accounts stay in the teacher portal".
- **Content-scope labels stay bare, and that is not an oversight.** "My
  subjects · Term 2" states the term the percentages are MEASURED over, and the
  subject page's back-line names the tab you are on. Prefixing either with
  "Holiday" would label the wrong thing.
- **Where the calendar cannot answer, nothing is invented.** Past 2030 the
  status is `out_of_range` and the labels fall back to the term the app is
  actually scoped to. `whenPhrase` never renders a negative countdown.

**Between terms, Home carries a Holiday revision list (2026-12).**
`buildHolidayRevision` (`features/learnerHome/lib/learnerHomeCore.js`,
`test:learner-home`) returns a plan only while the calendar's `phase` is
`holiday`: up to three things from the term that just closed — a quiz topic
under 60% (opens Take a quiz on it), a note started and not finished, a note never
opened — one per subject first, with the days until the next term opens and
"N of M Term X topics done". Each row carries its own term, null when unknown. With every topic done it offers past papers; with
nothing recorded it returns null and no card is drawn. It is built in
`useLearnerDashboard` from what Home already loads (no extra reads) and drawn
by `sections/HolidayRevisionCard.jsx` above My subjects, each row with its
subject's picture and a weak topic's score as a bar with kind, true words
(`quizScoreSaid`: "Get your first marks", "42%, nearly halfway"). The card keeps
its one line at the top and stays as short as a plain list (owner's wish). Weak topics come from all
of the learner's quiz results, not only the closed term's.

**Home and Past papers open from the saved copy (2026-12-23).** Home passes
`savedFirst` to `useLearnerDashboard`: it draws from Firestore's on-device cache
while the live reads are out, then replaces it. A cached query returns whatever
happens to be on the phone (one opened note is not the grade's notes), so the
cache is trusted only against the marker the last full load left, per account
and grade (`lib/savedHomeCore.js`, `test:saved-home`). `/papers` keeps the lightweight index list in localStorage
(`utils/pastPapers.js`). `SavedCopyNote` says when a page is the saved copy.

**Home reads the list of notes, not the notes (2026-12-23).** `notesIndex/{grade}`
holds the title, subject, topic, term and format of each published note, plus
`hasContent` and `slideCount`; `functions/notesIndex.js` rebuilds it on a note's
write and hourly. The read is `src/utils/notesList.js` (Home, the subject page, the
Notes hub, Take a quiz, Study a topic and learner search; `lib/gradeMaterials.js`
re-exports it). For the hub each entry also carries `reader`, minutes, quiz ids,
picture count, seed key and `words` (separate search words, never sentences); a
list without `reader` makes the hub read the full notes. It
reads that one document and falls back to every note in full when it is missing,
refused or two days old. A page that needs another field of a note adds it to
`lightNote` in `functions/notesIndexHelpers.js`; `test:notes-index` holds both
pages to the same answers from the list as from the real Grade 7 notes.

**Home is the Z-Study Home (2026-12), built from the owner's Z-Study mockup.**
`LearnerHomePage` renders, in order: the greeting card inside the banner
(`sections/ZStudyGreeting.jsx` — "Good evening, {name}" on the Lusaka clock,
the Grade · Term chip, the exam countdown, now a chip from
`ExamCountdownCard.jsx`, which after the exams and before the next timetable
shows next year's date as an estimate, "Grade 7 exams in about 313 days ·
estimate, 26 Oct 2027" (`estimateNextExam`: the same day next year), and three numbers: Today's plan done, the streak, days
studied this Monday-to-Sunday week), the orange Continue card (the whole card is one tap), the trial offer, Today's plan
beside the Study tools (`sections/ZStudySections.jsx`), Today's Quiz, Holiday
revision (between terms) and My subjects as tiles (a swipe row on a phone, with
"Term N, X% done" and a See my progress link). Explore left Home: Papers, Notes
and Games are the navigation tabs. Today's plan has three rows (read, practise,
one past-paper section), each with a SUGGESTED length (20, 20 and 25 minutes,
`PLAN_MINUTES`; the card says what is left, "45 min left"; nothing measures study time), that tick ONLY from study recorded today — never by
hand — through `lib/zStudyHomeCore.js` (`test:zstudy-home`), fed by
`studyToday`, `studyDaysThisWeek`, `planWeakTopic` and `planStrongTopic`, which
`useLearnerDashboard` derives from the results and noteProgress it already
loads (plus the learner's marked paper exams; a result with `quizType: 'past_paper'` counts as a
paper). **The plan is picked for each learner (2026-12):** each row carries a
`why` line written only from what the learner did ("You’re 57% through it,
last opened yesterday", "48% in your quizzes so far. Let’s bring it up!",
"No marks yet. Let’s get your first!", "You’re strong in Tenses (84%)…"; null when nothing is known), and
`planNote` adds a line under the heading. A timetable slot on now or next
(from `useTimetableToday`, matched by subject id) moves its subject's row to
the top and says when; from 19:00 Lusaka (`EVENING_FROM_HOUR`) the rows are
shorter (`EVENING_PLAN_MINUTES`, 15/10/10 = 35 min). Rows keep their keys
(`note`, `quiz`, `paper`) whatever the order, because ticking, analytics and
the Android widget go by key. `buildTodayPlan` without `now` keeps the fixed
order and daytime lengths. Styles live in `features/learnerHome/zStudyHome.css`, scoped under
`.lhx .zs-home`; the layout is guarded in CI by `smoke:zstudy-home`
(`scripts/test-zstudy-home-layout.mjs`). The Study tools open Study a topic
(`/study-topic`), Take a quiz (`/take-quiz`), the learner's own timetable (`/study-timetable`) and the Focus room
(`/focus`). The exam timetable left the tools for the Focus room, as in the mockup; it stays
on Home's exam chip and the Papers hub.

**The Z-Study menus (2026-12).** The learner navigation has five tabs:
Home · Papers · Notes · Games · Progress (`shared/constants/learnerTabs.js`;
Progress is learner-only, `test:learner-tabs`). On phones `LearnerBottomNav`
is a floating rounded bar whose active tab is an orange pill with its label,
drawn with the inline icons in `LearnerNavIcon.jsx` (a soft fill per tab
colour). On a computer the sidebar adds, under the tabs, the learner's grade
and a Terms list (`LearnerSidebarTerms.jsx`): Term 1–3, closed until tapped,
"Now" on the term school is in, each opening to the grade's subjects with
their pictures (`lib/subjectPictures.js`, shared with Home), linking
`/subjects/:id?term=N`. Profile and Settings sit at the foot of that sidebar
(`LearnerSidebarAccount.jsx`), computer only, and stay there when an open term
makes it scroll; they are not tabs, and only a learner or an admin in Learner
view gets them (`hasLearnerAccountPages` in `utils/navigation.js`). The top bar's Night toggle, Alerts and avatar sit in
one rounded group. Styles: `shared/styles/zStudyChrome.css`, loaded by
`LearnerShell` after `learnerTheme.css` and scoped one class deeper.

**The streak counts learning days and forgives one missed day a week (2026-12).**
`learnerStats.currentStreak` was written only by the retired Daily Exam results
page, so it had been frozen since 2026-08 and never started for a new learner.
`recordLearning` (`src/utils/learningDay.js`, fire-and-forget, never throws,
one transaction per finished activity) now counts a day when a learner finishes a quiz
(`saveResult`), a note (`recordNoteCompleted`), a game round (`saveScore`),
the Daily Quiz or a Focus room study session (kind `focus`). The rule is `computeLearningDay` in `src/utils/gamificationCore.js`
(`test:gamification-core`): the next day adds one; exactly one missed day is
forgiven if none was forgiven in the last seven days (`streakForgivenOn` holds
the forgiven day, validated in `firestore.rules`); anything longer restarts at
1 and `longestStreak` is kept. Screens show `displayStreak(stats, today)`, never
the stored number, so a lapsed streak reads 0. Days are Lusaka days.

**The same write awards XP, and the learner is told what happened (2026-12).**
`computeLearning` (same file and test) pays a note 20, a quiz 15, the Daily
Quiz 25, a game round 8 and a finished Focus room study session 15 (key
`focus:{sessionId}:{day}`, no score bonus), plus a score bonus at 60/75/90% and 10 for the
first thing of a day (15 from a 7-day streak). It never pays for rank or
speed. Because the client writes `learnerStats`, two limits apply: one award
per key (`learningKey`: a quiz or game once a day, a note once, the Daily Quiz
once per date; newest 60 kept in `processedAttempts`) and `XP_DAILY_CAP` (150)
a day, tallied in `xpDay` / `xpToday` (bounded in `firestore.rules`). A capped
or repeated activity still counts for the streak. XP earned from the old Daily
Exams is kept and added to. `learningMoment(envelope)` picks the ONE line to
say — a forgiven day, a new level, a streak milestone, the first thing of the
day, else the XP (a plain game round says nothing) — and it reaches the screen
through `shared/utils/learningMoments.js` → `LearningMomentToasts` (mounted
once in App.jsx). On the one day a missed day can still be forgiven, Home shows
`StreakSaveNote` ("You missed yesterday. Finish one thing today…"). A
provisional quiz result earns the base XP only.

**A finished past-paper exam counts (2026-12-24).** The paper route still writes
nothing to Firestore, so `PaperQuizPage` publishes
`shared/utils/paperExamMarked.js` once an exam is marked and
`LearningMomentToasts` records it (kind `paper`, 25 XP plus the bonus, key
`paper:{attemptId}`, once). Practice, a blank hand-in and a reopened result
publish nothing. `useLearnerDashboard` reads the learner's marked
`paperQuizAttempts` (up to 50; `learnerHome/lib/paperResultsCore.js`): they count
in the scores chart, days studied, the paper tick, Finished this week and, from
the `topicScores` the server stores on the attempt, topics. They never count in a
subject's percentage. "Days studied" and "Finished this week" also count the
Daily Quiz, game rounds and Focus room sessions, from
`learnerStats.processedAttempts`, so they cannot disagree with the streak. A free
learner who has read a locked note's free part is not offered that note again.

**Learner pages, small rules (2026-12-24).**
- A subject page with no `?term=` opens on a term that has a note
  (`bestOpenTerm`) and says so; `?term=` is always obeyed. Topics with nothing to
  open are folded under "Coming soon (N)". **The percentage counts only topics that
  are ready** (owner, 2026-12-24): the rows above that fold, so a learner who has
  read everything reads 100%, and the figure can drop when new notes come out. In
  a term with no notes, topics with a quiz or a mark count. One rule,
  `countedTopics` in `learnerHomeCore.js`, for the subject page, Home, My progress,
  the Guardian Zone and Holiday revision (`test:subject-progress`).
- The learner's paid plan is called **Premium**, the teacher's **Pro**. What
  Premium opens is ONE list, `src/engines/payment-engine/learnerBenefits.js`
  (`test:plan-claims`, which also reads `/grade-7` and `/pricing`). The Grade 7
  pack (K75/K200) is off sale (owner, 2026-12-24): `/grade-7` sells Monthly at
  K50, and `retired: true` in `functions/plans.js` makes the server refuse a new
  purchase. The two plan ids stay so running packs and old invoices still resolve.
- The free-trial CARD offers the trial on Home only; the unlock sheet
  (`AdultUnlockSheet`) also offers it when a lock is tapped. Guardian approval has
  one owner, `GuardianConsentBanner`, on `/settings/guardian` and `/guardian`;
  `GuardianPendingLine` on Home only links there. What a child can do before
  approval is written once, `BEFORE_APPROVAL` in
  `functions/guardianConsent/consentMessages.js`; change it with `consentGuard`.
- A learner whose grade is not open is not sold a plan on `/my-subscription` or
  `/pricing`; both point at the past papers. The server still allows the purchase.
- The website checkout takes mobile money only, not cards. `test:plan-claims`
  checks the public pages, the WhatsApp agent, `llms.txt`, teacher help and the
  legal pages for untrue claims.
- Starting practice on a paper ends an exam still running on it, with no score;
  the cover asks first (`EndExamSheet`). An exam the clock ended is dated by the
  end of its own clock, and one left blank is not marked or counted.
- Learner reads with no order (`noteProgress`, `paperQuizAttempts`) use
  `LEARNER_RECORDS_LIMIT` (300): Firestore returns them by document id, so a small
  limit drops the newest too.
- A free learner's paper run is `practiceLength` long
  (`features/papers/lib/carryOnCore.js`): it never offers to carry on at a locked
  question. `pastPapersIndex` also carries the open quiz's `questionCount`.
- Chinyanja is hidden from every language picker until its words exist
  (`ready: false` in `src/i18n/index.js`).
- Today's game challenge is free for everyone. Games say "Games level" and
  "Challenge days", never "Level" or "streak", which are Home's counts. All
  leaderboard wording comes from `games/lib/boardStanding.js`. `scores.displayName`
  is the short public name, and the per-game top-10 board is gone.
  `gameScoreOnCreate` rewrites a row an older app saved with a full name
  ("Learner" when hidden or unapproved); rows from before are cleaned by
  `npm run cleanup:score-names:dry`, then `:live` (typed `NAMES`).
- The server refuses the learner trial for a grade that is not open
  (`grade-not-open`, from `DAILY_QUIZ_GRADES`). `tierLabel` reads "Premium" for a
  learner; `planTier` still returns `max`.
- An empty list of results may be a failed read: `data.progress.scoresFailed`.
- **Learner buttons and Back.** One button family in `learnerTheme.css`:
  `lhx-btn` with `-primary` (one per screen, the next step), `-second`, `-quiet`
  or `-danger`; `-sm` is 44px. Colours are tokens on `:root` (`--lhx-action`).
  White words never sit on a bright, light fill; the counts in `test:learner-contrast`
  only go down. A learner page's back button is `useBackTo(fallback)`: its words
  and its action come together. It returns to the page behind when that page is
  in `BACK_PAGES` (`navHistoryCore.js`), else to the fallback, so a new page a
  child can come back to needs a row there. The app's own step back is
  `stepBack(navigate)`, never a bare `navigate(-1)`. On the website a page asks
  before Back with `useBackHandler(active, fn, { web: true })`, and a pop-up
  closes with `useBackClosesPopup(open)`, also on the first page of a visit
  (`holdPopupEntry`); keep the guard on while its question is open. `installPopGuard()` is called once, in `App.jsx`. A new page inside the
  learner shell belongs to a tab: add it to `OWNED_PATHS` in `learnerTabs.js`.
- **Shared learner parts** (`src/shared/components`): `LearnerPageTop`,
  `HomeButton` (`to="/"` on a page open to visitors), `LearnerLoading`,
  `QuizTopBar`, `FinishCard` (the end of a quiz, paper, note or game: one main
  button, one other, the rest behind "More" through `more` / `tucked`; the way
  out is never folded),
  `LearnerBoardRow`, `BottomSheet look="learner"` (a tap outside closes on `click`, never
  `pointerdown`, or the tap lands on the answer behind it), and `ConfirmDialog
  emphasis="cancel"` for "Leave?" (staying is the bright button). `useTapGuard`
  stops a double tap from answering or skipping. A screen that must not be
  interrupted declares `useActivity(...)`; race invites and timetable reminders
  wait for it.
- Leaving a paper exam offers "Leave for now"; its clock keeps running and the
  cover offers to carry on. Only "End the exam with no score" or switching to
  practice ends it.
- "Make a week for me" on an empty timetable saves nothing until "Use this week".
- Words use `--lhx-indigo-text`, never `--lhx-indigo2` (a fill with no Night
  value): `test:learner-contrast`.
- **The learner look is white cards on grey and ONE theme colour (2026-12-24,
  one orange; since 2026-12-28 teal, or the learner's own theme).** Page
  `#e6eaf0` (owner's "deeper grey", light look only), white cards with a 1px grey edge
  (`--lhx-shadow` is that edge, not a drop shadow; never add a border beside
  it), no gradients, solid top and tab bars. The `--lhx-indigo*` tokens are now
  a neutral slate: the names stayed because hundreds of rules read them. The
  theme colour means "tap here" (`--lhx-action`), "picked" (`--lhx-sel-line` /
  `--lhx-sel-fill` / `--lhx-sel-ink`) or the streak. Green is done, correct,
  progress and a switch that is on; red is wrong; amber is waiting. Only a
  thing that floats (sheet, dialog, toast, menu) casts `--lhx-shadow-float`.
  Kept on purpose: the Continue card and tab pill in the theme colour, one soft
  colour per subject on the Games and Notes hubs (English is teal), paper
  covers, the Background and Theme colour options, the ruled note page.
- **Less crowded (2026-12-24, the pass after the colours).** What the learner
  came for is on the first phone screen (360x740): `test-games-hub-layout`
  holds a whole game row there, and the hub's level and stickers sit BELOW the
  games. Each thing is said once. A group shows one main button and at most
  two others; the rest is folded, never removed. A list is ONE card with a
  hairline between rows, not a card per row (`.lhx-topic-list`, the Notes and
  Papers lists); no box inside a card. Rules, "how to play", older history and
  rarely used choices sit behind the one fold, `<details class="lhx-more">`
  (`learnerTheme.css`; `.lhx-more-v` is the value it holds): do not write
  another disclosure style. Titles are 800, helper and meta text 600. The
  amber "clock keeps running" rule, Childline 116, prices, what stays free and
  guardian approval wording stay in view, never behind a fold.
- On a signed-in device `main.jsx` starts downloading the learner menu and Home
  before the session is restored (`test:home-first-paint`).

Tests: `test:learner-calendar` (the reported date is asserted directly — every
day of the 2026 Term 2→3 break resolves as a holiday), `test:learner-home`,
`test:learner-only-routes`, `test:import-boundaries`, plus
`LearnerSchoolCalendarPage.spec.jsx` and the chip arms in
`LearnerHomePage.spec.jsx` / `LearnerProfilePage.spec.jsx`. Those two specs
FREEZE THE CLOCK rather than mocking the calendar, and the distinction is the
point: the bug was the real calendar not being consulted, so a stub agreeing
with the expectation proves nothing.

### Public pages and joining: rules (2026-12-24)

- **Links to join carry the way back.** Use `joinLink('/register' | '/login', path)`
  (`src/utils/returnTo.js`), never a bare address. `SignupPlanReturn` opens the
  wanted page once after joining, the chosen plan first. A new reason for sending
  someone to sign in needs its line in `features/auth/lib/signInReason.js`.
- **A Google account with no profile has not joined.** `hasNotJoinedYet`
  (`AuthContext`) asks the server, and `/register` asks for the role and the age.
  Never give such an account a learner profile by itself.
- **A visitor's practice is on their phone only** (`papers/quiz/lib/deviceRuns.js`).
  `takeVisitorWork` (`shared/utils/visitorWork.js`) moves it only to an account made
  after it, within 24 hours. An older account is asked first: phones are shared.
- **A buyer needs an account first** (`MakeAccountFirst` in `UpgradeModal`). The server
  refuses a learner plan for a teacher: `planReceiverProblem`, `test:payment-receiver`.
- Public pages use `PublicHeader` and `PublicFooter`; legal pages use `LegalLayout`. In
  the learner shell a visitor sees tabs from `resolveLearnerTabs({ visitor: true })`.
- A visitor cannot read the notes list: add a new Grade 7 subject to `gradeNotes.js`.
- **Child-safety reports have one rule**, `isChildSafetyReport`
  (`learnerSafetyCore.js`): the urgent email, the admin bell and Echo all use it.
- **Consent links: a GET decides nothing**, because email apps open links by
  themselves. "Remove the account" is a question page; only its POST decides.
- "Paper not found" shows only when the paper list was read and lacks the paper
  (`paperGone.js`). A refused or partial read is a failed load.
- **Saved pages** (`scripts/prerender*.mjs`): live data is refused except on `/status`
  and `/papers`, and a page that still loads reCAPTCHA fails the build. Each paper
  gets a page; its words come from `shared/utils/paperPageWords.js`, as in the app.
- **A new staff feature folder** not named `admin…` or `teacher…` goes in
  `STAFF_SCREENS` (`swStaffFiles.mjs`), or every phone downloads it. In `App.jsx`, a
  staff part drawn on every page ends its import with `.catch(leftOut)`.
- **The cookie box waits for the second page (owner, 26 Dec 2026).** On the website
  `CookieConsentBanner` never shows on the first page of a visit, nor on sign-in,
  payment, quiz and game screens; the rules and the page list are
  `src/utils/cookieBoxCore.js` (`test:cookie-box`). A new screen of that kind goes on
  its list. The Android app keeps its own timing.
- Share pictures: `sharePictureFor` (`shared/utils/sharePicture.js`), 1200x630.
- Site map dates of legal pages come from the page's own `lastUpdated`; run
  `npm run sitemap` after changing one. A `noindex` page stays out of the map.

### The parent portal is being retired in stages (2026-10)

**4a (this stage) removes only the ways IN**: a learner can no longer make a
family code (`FamilyCodePanel allowNewCode={false}`) or a share link
(`ParentShareManager` is gone from Profile, Settings and the account page). It
deliberately leaves the existing parent app (`/family/*`) and every server
function alone, because a guardian still has to be able to answer a deletion
request and manage consent on links that already exist, and a code already out
in the world can still be redeemed — the pending link it leaves is answered only
in `FamilyCodePanel`. Do not delete the panel, `GuardianLinkPanel` or the
`/family` routes until the production `parentLinks` count is known (4b/4c).
Share links already issued keep working until they expire.

**4b-1 removed the family app's SCREENS (2026-10).** With production at zero or
near-zero parent accounts and active `parentLinks`, the `/family/*` routes,
`ParentShell`, all 17 parent pages and their components are deleted, and
`/family/*` renders `FamilyClosed`. **A page, not a redirect home** — the first
version redirected to `/`, which loops for a signed-in parent account:
`RootRedirect` resolves `/` by role and `getRoleLandingPath` sends a parent to
`/family`. `features/parentPortal` now holds only what
learners and no-login guardians still use: `GuardianUnlock` +
`GuardianCheckout` (the pay link), `GuardianLinkPanel`, `FamilyCodePanel`,
`ParentProgressView` (`/parent/:token`, old share links) and their services.
**Deliberately NOT yet removed (4b-2):** the parent callables and digests in
`functions/` (`parentApp/`, `familyPortal.js`, `weeklyParentDigest.js`), the
`parent` role in `navigation.js` / `PortalRouteGuard` / `learnerPortalDenial`
(a stray parent account lands on `/family`, which shows `FamilyClosed`), and the
`/family/*` strings in `portalRedirects.js` and `Plans.jsx`. Those touch auth
guards and the consent/deletion flow, so they get their own PR.

**4b-2 removed the server half (2026-10).** Twelve exports are gone from
`functions/index.js`: `listGuardianChildren`, `getGuardianChildDetail`,
`getGuardianChildActivity`, `listGuardianApprovals`, `getGuardianWeeklyReport`,
`setChildGuardianControl`, `declineGuardianApproval`, `inviteCoGuardian`,
`acceptCoGuardianInvite`, `removeCoGuardian`, `setGuardianConsent` and the
`weeklyGuardianReport` cron. `functions/parentApp/` now holds one function,
`resolveGuardianPayLink`, which `/guardian-unlock` needs; the directory kept its
name because `index.js` and the functions manifest address it. **What stayed on
purpose:** `requestGuardianUnlink`, `reportGuardianLink`, `respondToFamilyLink`,
`createFamilyInviteCode`/`revokeFamilyInviteCode`, `withdrawGuardianConsent`,
the deletion flow, `consentGuard` and the pay link — they are learner-side or
consent machinery with no replacement. **Known leftovers for 4c, not bugs:**
(1) `listGuardianChildren` was what swept `guardianLinkClaims` up when a parent
signed in, so a claim left for an address with no account is now never
redeemed; (2) `guardianInvites` (co-guardian invites) and `parentLinks`
documents are untouched data; (3) `weeklyParentDigest` stayed until 2026-10 (now removed, below); (4) the `parent` role is still recognised by `navigation.js` /
`PortalRouteGuard` / `learnerPortalDenial` and a stray parent lands on
`FamilyClosed`; (5) a deletion request awaiting a guardian's answer can no
longer be answered in-app (`respondToDeletionRequest` still exists, its screen
does not) — a child with no approved link is never blocked, but one WITH a link
and an open request would wait for support.

**A guardian can still act, on two small screens (2026-10).** Closing the parent app left two promises with no door: the deletion-request email said "Review the request" and the consent email said "manage … at /family", both of which landed on `FamilyClosed`. `/for-guardians` (children linked to the signed-in account, with *Withdraw my consent*) and `/for-guardians/request/:requestId` (approve / keep / decide later / cancel a scheduled deletion) are those doors. **No new server surface**: they call the callables that already authorise by the caller's uid (`getDeletionRequest`, `respondToDeletionRequest`, `cancelDeletionRequest`, `withdrawGuardianConsent`) and read the guardian's own `parentLinks`, which the existing rule permits. They require sign-in as the account the request was ADDRESSED to — any role, so outside `LearnerOnlyRoute` — and a request that is not theirs reads as "not found", the same answer a stranger gets. "Decide later" says it does not pause the 7-day wait, because it doesn't. `test:guardian-actions` also fails if any URL the server puts in front of a guardian (`deletionFlow`, `guardianLinkDecisions`) matches no `<Route>` or points back into `/family`. The guardian expiry reminder and the child-unlock notification now open the app (`/`) instead of `/family/*`, the Android `GuardianUnlock` branch tells the guardian to use a browser rather than routing to a retired screen, and `getChildProgress` / `redeemFamilyInviteCode` were removed from `functions/` (nothing called them and a parent account can no longer be made). The dead client half is gone too: `ParentShareManager`, the `createProgressShare` / `revokeProgressShare` / `listMyProgressShares` wrappers (only `getProgressShare` remains, for `/parent/:token`), the unused parent-app components in `ParentPrimitives` (only `ListSkeleton` is left) and the unused helpers in `parentAppView` (only `describeFeature`).

**`weeklyParentDigest` was removed (2026-10).** The Sunday cron, its admin-only `triggerWeeklyParentDigest` callable, `ParentDigestTester` on the admin dashboard and the Core module + test are gone. It was removed while some old share links were still live (latest expiry 18 Dec 2026), on the owner's word that no parent relied on it; those parents simply stop receiving the weekly email. `parentDigestEvents` and `progressShares` data and their rules blocks are untouched.

**The `parent` role left the guards (2026-10).** `portalAudience`, the parent
redirect table, the parent denial card and the `isParent` reads in
`PortalRouteGuard` / `LearnerOnlyRoute` are gone: a parent account is an
unrecognised role, so it gets the generic denial card and nothing redirects it.
**Deliberately kept:** `getRoleLandingPath` still sends `role: 'parent'` to
`/family` (the `FamilyClosed` page with its sign-out button), because the
alternative landing is `/dashboard`, where a stray parent would meet a learner
app card. The `isParent` flag, the client-side parent signup role and the `/family/plan`
branch in `Plans.jsx` followed; `ROLES.PARENT` stays as a constant because
stored accounts and the rules still carry the value.

**4c is a script, not a deploy (2026-10).** `npm run cleanup:parent-portal:report`
prints, read-only, the `parentLinks` by consent state, the count of `role:
'parent'` accounts, every `accountDeletionRequests` still `pending_guardian`
(field `state`, learner in `learnerId` — not `status`/`uid`; the test pins the
names against the deletion flow), and `progressShares` live/expired/revoked with
the LATEST live expiry. That last date was when `weeklyParentDigest` would have had nothing
left to send (it has since been removed early, below): shares live 90 days, 4a removed the buttons and 4c made `createProgressShare`
refuse (4a alone left the callable working, so an old client could still mint a
link), so the date is final once that deploys — at the latest early January
2027 — and the report states the exact date from production. `:dry` adds what it would delete and `:live` deletes
it (typed `DELETE`, backups to `backups/removed_parent_portal`): only
`guardianLinkClaims` and `guardianInvites`, the two collections nothing can
finish any more. **`parentLinks`, `users` and `accountDeletionRequests` are
never deleted by it** — links are the consent record `consentGuard` reads.
`test:cleanup-parent-portal`. **The purge only stays purged because its
producers are closed:** `attachOnApproval` no longer leaves a `guardianLinkClaims`
doc when an emailed approval has no parent account (the approval is still
recorded on the learner; only the link to a parent account is skipped), and
`createProgressShare` refuses. `test:parent-portal-retired` pins both.

**Z-Study My timetable (2026-12).** `/study-timetable`
(`features/studyTimetable`) is the learner's own weekly study timetable:
study slots (subject, an optional topic from the curriculum list, start,
30/45/60 minutes, the days it repeats) with a 15-minute break drawn after each,
and busy times (a kind from a FIXED list, start, end, days), so no free text is
stored. One document per learner, `studyTimetables/{uid}`: `uid`, `slots`
(at most 40), `busy` (at most 20), `updatedAt` = server time. Owner-only read
and write, admin read and delete (`validStudyTimetableFields`, emulator +
text tests); account deletion removes it. Rules in
`lib/studyTimetableCore.js` (`test:study-timetable`). Home's Study tools open
it as "My timetable"; the Study Plan stays on My progress and Today's plan.
The page opens scrolled to today's card (Lusaka), once, without moving focus;
Add/Edit opens the form INSIDE the tapped day and moves focus to it; times are
a 24-hour hour + quarter picker (05:00 to 22:45) with −/+ for one step.
**Home's Today's plan lists today's slots** under the three rows ("From your
timetable", `hooks/useTimetableToday` through the feature's front door
`index.js`, one read; a closed phone card drops the heading once no slot is on
now or next) with no tick, not counted in "N of 3 done" or the
minutes: nothing records studying in a slot. **Reminders are in-page only
(2026-12).** `components/SlotReminders.jsx`, mounted once in App.jsx (lazy,
learners with a grade only), checks every 20 s and at a slot's start (a 5-min
window, once per slot per Lusaka day, `dueReminders` / `reminderKey`) plays a
short Web Audio sound and shows a card with Open; a browser Notification only
when the page is in the background, the learner turned "Browser notifications"
on (permission is asked only then) and the browser allows it. The Reminders
switches are device settings (`lib/reminderPrefs.js`, `zs:tt:reminders`, fired
keys `zs:tt:fired`; `test:study-timetable-reminders`). Nothing is sent from the
server, so nothing reminds a learner while ZedExams is closed, and the Android
app announces nothing while it is in the background. Real phone notifications
would need FCM push from a scheduled function reading `studyTimetables`.

**Z-Study Past papers (2026-12).** `/papers` (`PastPapersHub`) is the
Z-Study mockup's "Past papers, shorter path": the papers show on the first
screen, grouped by year (newest first), one row per subject ("3 papers · ECZ
and PRISCA mock") that opens to its papers, each with its source tag and
"50 questions · 90 min" or "Read only, quiz coming soon". Above the list:
Carry on (the paper last opened on this device), one search box, a row
of year chips, a "Papers from" switch (All, ECZ, then each mock publisher) and the
subject chips, with a "Saved" chip for papers bookmarked in the viewer. On a
phone the year chips and the "Papers from" switch sit behind ONE button beside
the search box ("Year, source"; it names what is picked and opens by itself
when the address carries a year or source); a computer keeps them open. My
attempts, the ECZ exam timetable and Quiz by topic are quiet links at the foot.
**`/timetable` and `/timetable/pdf` are open to everyone (2026-12-24)**, in the
sitemap and prerendered. Between the last paper and the next timetable the page
says "The 2027 timetable is not out yet", never a guessed date, and keeps the
finished week behind a button. The list's rules
are in `features/papers/lib/papersListCore.js` (`test:papers-list`). Each
paper row ends in a pill: "Best 68%" (best finished exam attempt), "Question
12" (a practice run or live exam to carry on), "Read only" (no quiz) or "New".
On a phone a year is one card with hairlines between papers, and a paper with
no record carries no pill at all; computer covers still say "Not started".
For a signed-in account the page makes three owner-only, equality-only reads
once (`listMyPaperRecord` in `quiz/services/paperQuizHistory.js`: submitted and
in-progress `paperQuizAttempts`, `practiceProgress`), folded by
`summarizeMyPapers` and labelled by `paperStatus`; a failed read shows "Not started".
A signed-out visitor makes no such read: their pills and Carry on come from this
phone (`quiz/lib/deviceRuns.js`).

**A teacher gets the papers without the quiz (2026-12-26, the owner's word).**
`readsPapersOnly` (`shared/utils/papersOnly.js`; an admin is not one) is the one
answer: the list shows the paper's facts and Open, the paper page drops the quiz
card, timed practice and progress, and `app/guards/PapersOnlyForTeachers.jsx`
sends a teacher from `/papers/:id/quiz`, `/papers/:id/practice` and `/topics` to
the paper or the list. In the quiz's place a teacher (and an admin) gets a
**Marking key** tab on the paper (`components/viewer/MarkingKeyPanel.jsx`, rules
in `lib/markingKeyCore.js`, `test:marking-key`), built from the quiz's own
questions, answers only until `SHOW_KEY_EXPLANATIONS` is turned on (then one
nobody approved is marked "Not checked yet"). Learners, visitors and admins are unchanged; nothing is
deleted. A teacher's menu there is Home and Papers, with no Games (`papersOnly`
in `resolveLearnerTabs`; a guardian keeps it), and `/papers` and everything
under it follow the teacher's WORKSPACE theme, light or dark, instead of the
reading palette they have no control for (`contexts/teacherPapersTheme.js`,
`test:teacher-papers-theme`).

**Cover pictures on the computer cards (2026-12-20).** On a computer, a paper
card shows the top of that paper's own front page in place of its coloured
band, with no year on it (the year heading above says it); the phone list is
unchanged. An admin makes the pictures on `/admin/papers` → "Make cover
pictures" (`adminPastPapers/components/PaperCoverMaker.jsx`, pure rules in
`lib/paperCoverCore.js`, `test:paper-cover-pictures`): page 1 is rendered in
the browser, the top 30% is saved as a JPEG under the admin's
`papers/{uid}/{paperId}/cover/` and the paper gets `coverTop {url, path,
page, madeAtMs}`, which the index carries as `coverUrl` (Storage URLs only).
Those files need sign-in like the paper itself, so a signed-out visitor, a
paper with no picture, or a picture that fails to load keeps the band.

**Past papers leaderboard (2026-12).** `/papers/leaderboard`
(`PapersLeaderboard`, inside LearnerLayout, public with a sign-in panel) is the
Z-Study mockup's weekly board, opened from a card on the Papers list ("You are
6th in Grade 7 this week"). A learner's FIRST on-time exam attempt at a paper
earns 20 points plus 1 per percent; practice, a retake, an expired attempt and
an attempt that started offline (`unverifiedTiming`) earn nothing. The ONE
writer is `submitAttemptHandler`, after marking, calling
`functions/papersLeaderboard/rollup.js` best effort (a failure never loses the
paper): `papersLeaderboards/{grade}/weeks/{weekId}/entries/{uid}` with
`points`, `papers` and `paperIds` (which makes a retried write idempotent).
Who may appear and the printed name reuse the games board's rules
(`resolveBoardEligibility`, `publicLearnerName`): guardian consent, the
privacy setting, staff, the learner's profile grade. Weeks are Lusaka ISO
weeks, so Monday 00:00 starts a new path. Rules: signed-in read, no client
write; deletion through the collection group `entries`. Game points stay on
the games board. Tests: `test:papers-leaderboard`, `test:papers-board`,
`PapersLeaderboard.spec.jsx`, the `papersLeaderboards` arms in the rules
emulator and text suites.

**Z-Study backgrounds (2026-12).** Settings > Background
(`/settings/background`, `learnerSettings/pages/BackgroundPage.jsx`) offers
Plain, School doodles, Maths and Zambia, the mockup's line drawings as SVG data
in `shared/styles/zStudyBackgrounds.css` (fainter white lines in Night). The
learner shell puts `zs-bg zs-bg-<id>` on its `.lhx` root on EVERY learner page
(`backgroundClass` in `shared/utils/learnerBackground.js`,
`test:learner-background`; Mahenga asked for this on 2026-12-20, it used to be
Home only): full strength on Home and the Background screen, and `zs-bg-soft`
everywhere else, which lays a 60% wash of the page colour over the lines
(`--zs-bg-wash`, a plain rgba, not color-mix) so they stay faint behind
questions, notes and games. Cards stay solid on top. A page that paints its
own full-page background still covers it. Text straight on the page
(`.zs-on-page`, `.lhx-set-head`, `.zs-bg-safe`, `.lhx-back-title`) gets the
page colour behind it so no line runs through a word. The choice is saved
on the device (`zs:bg`), not on the account.

**Learner theme colours (2026-12-28).** Teal is the learner side's main colour
(owner's pick, in place of orange). Settings > Theme colour (`/settings/theme`,
`learnerSettings/pages/ThemeColourPage.jsx`) also offers Royal blue, Purple and
Green, on phones too. The colours live once, in
`shared/styles/learnerThemes.css`: `data-learner-theme` on `<html>` picks a
theme (`shared/utils/learnerThemeColour.js`, `test:learner-theme-colour`, set
in `main.jsx` before the first paint; none = Teal) and the `--lt-*` names carry
it in light and Night. Learner CSS reads `--lhx-action` or `--lt-*`, never a
theme's hex. The side menu follows the theme (`--lt-menu-*`, `zs-menu` on the
`.lhx` root, from 1000px). In Green, `--lt-pick*` is slate, so a picked answer
never looks correct. `test:learner-contrast` measures all four themes. Saved on
the device (`zs:theme`), not on the account. It replaced Settings > Menu
colour; the old choice (`zs:menu`) is not read and those learners start on
Teal; `/settings/menu-colour` redirects.

**Learner text size and app zoom (2026-12-30).** Settings > Text size
(`/settings/text-size`, `TextSizePage.jsx`): Normal, Large (1.15) or Largest
(1.3), saved on the device (`zs:text`). `data-learner-text` on `<html>` sets
`--tx` (`shared/styles/learnerTextSize.css`), and the build multiplies every
fixed learner font size by it (`scripts/lib/textScale.mjs`, wired in
`postcss.config.js`, `test:text-scale`). So write a font size as usual; it
grows by itself, and at Normal it is exactly the number you wrote. A `fontSize`
in a component's `style` needs `textPx()`. Give a box that holds words
`min-height`, not `height`. It is on only on learner addresses (`LEARNER_PAGES`
in `shared/utils/learnerTextSize.js`; `app/LearnerTextSize.jsx`), never for
teachers, who have their own. Words in an SVG and the phone tab bar keep their
size. The Aa buttons multiply on top. Two-finger zoom in the Android app is
`android.zoomEnabled` in `capacitor.config.json`.

**Teacher theme colours (2026-12-30).** The teacher side's main colour is teal
on a soft grey page (owner's pick, in place of orange on cream), the same teal
as the learner side; admin wears it too. It is still the theme with the id
`terracotta` (saved on accounts and carried by installed apps, so never rename
it), shown as "Teal"; Night has the teal accent as well. Miombo Green and
Copperbelt keep their own gold and copper. Never write the old orange, or any
accent hex, in a teacher file: use `--zt-accent` (fill), `--zt-on-accent` (words
on it), `--zt-accent-text` (the accent as words or an icon), `--zt-accent-on-dark`
(the same on the sidebar, hero and dock), `--zt-accent-tint` (picked or notice
wash) and `--zt-soft` (quiet grey wash), or `bg-accent`, `text-on-accent`,
`text-accent-text`, `bg-accent-tint`. Amber stays amber: Draft, Late, warnings.
Planning is blue and the Lesson Plans tile purple. A teacher's upgrade window is
coloured by `features/subscription/teacherCheckout.css`. Printed papers did not
change.

**Z-Study My progress (2026-12).** `/progress` (`MyProgressPage`) is the
Z-Study mockup's screen: three tiles (Overall, the same done-of-total figure
Home's subject list states via `overallPercent`; Study streak with Best from
`stats.longestStreak`; Finished this week), My subjects (computer only), My
scores (each ISO week's average quiz or past-paper score for 6 weeks,
`weeklyScoreAverages`; an empty week is a gap, never 0%), This week (Mon–Sun
finished counts, `finishedThisWeek`, and Home's "studied N of 7 days"),
Topics to work on (Practise goes where the Study Plan's would,
`practiceDestination`) and You're strong in (`extractStrongTopics`, 80%+).
The hook's `extras` adds `data.progress` from what it already loads, no extra
reads. My goals (`components/MyGoalsCard.jsx`) leads the main column: see
Z-Study study goals below.
Styles: `features/learnerProgress/zStudyProgress.css`; `test:progress-core`.

**Z-Study Focus room (2026-12).** `/focus` (`features/focusRoom`) is a
study timer of 25, 45 (the default) or 60 minutes with a break after it (5
minutes after 25, else 15), the learner's pick of what they are studying, and
a sound cue at each change: one chime when study starts, two when the break
starts, three when it is time to study again (Bell, Soft chime or Drum, Web
Audio, `lib/focusSounds.js`). Each phase ends paused and waits for Start.
Stopping a running clock (Reset, or switching Study/Break) asks first ("Stop
the timer? The time so far won't count."). **The timer keeps running across
pages, refreshes and a locked phone**: it lives in the device's storage
(`zs:focus:timer:{uid}`, one per account so a shared phone never credits a
session to the wrong learner: end timestamp, mode, length, pick, session id;
`lib/focusTimerStore.js`) and `components/FocusTimerHost.jsx`, mounted once
lazily in `App.jsx` for signed-in users, ticks it, plays the cue, and shows a
small pill (time left, Study/Break, opens `/focus`) on every page but
`/focus`. A phase that ended while the app was closed is settled on the next
open with no sound (`LATE_CUE_MS`) but its words shown. Settling happens in
one place, `settleStoredTimer`, which re-reads storage and acts only if the
stored end time is unchanged, so two screens or tabs count a session once.
**What they are studying** is a short list (what they were last reading, the
topic their quizzes point to, their subjects) plus a search box over that list
and the grade's curriculum topics (`getTopics`); the box only searches, so
nothing typed is saved or sent, and only a picked item is kept. "Now studying"
links to the work (a note, `/study-topic?…`, or `/subjects/:id`). **A
finished study session** counts on the device (`zs:focus:sessions:{uid}`, Lusaka
day), in the learner's study history `studyHistory/{uid}/entries/{sessionId}`
(`{uid, subject, topic, minutes, day, endTime, endedAt}`, where `endTime` is
when the session ended and `endedAt` when the server got it; owner create/read/delete,
never updated, admin read, nobody else; purged on account deletion by the
`entries`/`uid` collection group, whose index is in `firestore.indexes.json`),
and towards the streak and XP (`recordLearning`, kind `focus`). Home's Today's
plan does not read it. The Focus room shows the last 14 days of history with
this week's minutes and a ShareWithParent button (`buildStudyMessage` in
`shared/utils/parentShare.js`: minutes and topics only). There is no teacher
view. Rules in `lib/focusRoomCore.js` (`test:focus-room`); the mockup's "from
today's timetable" choices are not built.

**Z-Study Take a quiz (2026-12).** `/take-quiz`
(`features/papers/takeQuiz/TakeQuizPage.jsx`, inside the learner shell) is
Home's "Take a quiz" tool: pick a subject (its picture), a topic (the
learner's own quiz score beside it from `data.progress.topicScores`, under 60%
marked "Needs work") and 5, 10 or 20 questions (only lengths the topic can
fill), then one question at a time. **The topic list is the grade's published
notes merged with the topic catalog** (`shared/utils/notesTopics.js`,
`test:notes-topics`): one topic per note, the label is the note title with its
section number dropped ("4.3 Ratio" → "Ratio"), the key is `topicKey(label)`,
and "How to Study & Exam Tips" / exam-skills notes are not topics. Catalog
counts join a note topic with the same key; a catalog-only topic stays. A
topic with enough tagged questions (`topicQuizIndex`, the free set holds)
draws those via `pickTopicQuestions`. **A notes topic with none tagged, or too
few free ones, first uses its own published practice quiz** (its title's topic key
matches exactly, at least 5 questions, a Premium quiz only with access) and files
the score under the topic. **With none it is a MIXED run** (`topicRows` → `mixed: true`, never locked):
`mixedQuestionsService.js` draws up to the chosen count from that subject's
published past-paper quizzes for the grade (at most four papers, each paper's
free set unless premium, self-contained MCQs only by `mixedEligible`), and the
screen says "Mixed questions from {subject} past papers. They cover many
topics." over setup and every question, and the result says it is not a score on
the topic. It reads only what the
paper quiz already reads; nothing is tagged or saved to a paper. Questions
show in the paper quiz's `QuestionCard` with raised answers and round A–D
badges. An answer locks at once: Z pops up with what was picked, the right
answer (always green) and the approved explanation only (`resolveCoaching`),
then Next; only forward. Aa (Normal, Large, Largest) and Report this question
(`surface: 'topic_quiz'`) sit above the question. Results: the score, "N to
look at again" with each missed question's right answer, and up to two weak
topics to practise (`weakTopicLinks`). **A finished run is saved through
`saveResult`** (`resultPayload`: `quizType: 'topic_quiz'`, no `quizId`), so it
counts for the streak, XP and week; a topic run files `topicScores
{label: {correct, total}}`, which is what My progress and Study a topic read
as the topic's score, and a mixed run files none. No rules change: `results`
validates only the score fields. Known gap: such a result has no quiz to
reopen, so a results-list link to it may not open one. The mockup's "topic
went up from X% to Y%" is still left out. `/quizzes` renders the same page;
the authored quiz library (`QuizList`) is at `/quizzes/all`, a link at the
foot of step 1, and the quiz runner and results go back to it. **`/quizzes/all`
is in the learner shell with the Z-Study look** (`features/quiz/quizList.css`,
`.lhx .zs-ql`, light and Night) and no longer mounts the legacy Navbar or
`.force-light-theme`. Rules: `takeQuizCore.js` (`test:take-quiz`); styles
`takeQuiz.css` under `.lhx .zs-tq`.

**Z-Study study goals (2026-12).** `/study-topic`
(`features/learnerProgress/pages/StudyTopicPage.jsx`) is Home's "Study a
topic" tool. Without `?subject=&topic=` it is a picker (the grade's subjects
and their topics, notes merged with the catalog as in Take a quiz, each with
the learner's quiz score); with them it shows the topic, its subject and term,
the learner's score, Read notes (the topic's own note at `/notes/:id` when it
has one, else the subject page) and Take a quiz (on that topic), and Set as
goal: a target
of 70, 80 or 90% and a date (in two weeks, the term's mid-term break
`eceMidStart`, its close; past dates left out), then Save goal, Change goal,
Remove goal. Goals live in `studyGoals/{uid}`: `uid`, `goals` (at most 10,
each `{subject, topic, target, by}` with the catalog's slug and key, never a
typed name) and `updatedAt` = server time. Owner-only read and write, admin
read and delete (`validStudyGoalsFields`, emulator + text tests); account
deletion removes it. My progress's My goals card draws each goal as a bar
filling from the topic's quiz score (`topicScore` in
`shared/utils/topicQuizLinks.js`) with a dark line at the target; a goal on a
notes topic the catalog does not list is named from its key and its subject
from the curriculum. Rules:
`lib/studyGoalsCore.js` (`test:study-goals`); styles `studyTopic.css` and
`zStudyProgress.css`.

### A parent hears about results because the learner sends them (2026-10)

There is no parent account to read results from, so the learner sends them:
`ShareWithParent` (`src/shared/components/`) is one button that opens WhatsApp
with a message from `src/shared/utils/parentShare.js` already written; the
learner picks the contact and presses Send. It is a plain `wa.me` link on the
web and the Capacitor share sheet in the app. **No number is stored and the
server sends nothing** — the only data in the message is what the learner is
looking at, and it names a TOPIC, never a question or a child's own words.
It sits on the quiz result (hidden while the result is provisional), the
Daily Quiz result (scored sets only) and My Progress ("this week").
`test:parent-share` + `ShareWithParent.spec.jsx`. Saving a parent's number to
open the chat directly was considered and left out: a full number on a child's
profile is more personal data for one saved tap.

### One gating service — `src/services/entitlements/`

Every lock, quota, chip and unlock sheet reads from here, and nothing else may
decide gating. A new teacher's free taste is a **number of papers in total, not
days**, once per teacher (`STARTER_PAPERS`, its own usage meter `periods/starter`), and the Free
plan makes nothing with AI; both live in `functions/teacherTools/teacherPlans.js`
and its client mirror, so change them there and never write "3-day trial" or
"every month" for Free in a page. The mount-time "Your Premium has ended" interstitial is **gone**
— deleted outright, not delayed or shrunk. The one exception is the owner's:
`PlanEndingPopup` tells somebody whose plan ended, once a day (learners
2026-12-21, teachers 2026-12-23; a teacher's Free starter for 7 days after
its downloads close). It
keeps its own count (`OWN_CADENCE_SURFACES`), so the upsell cooldowns cannot hide
it, and a teacher meets it only on `/teacher`. `UsageLimitPopup` (owner, 2026-12-31)
tells a teacher that their own AI allowance is nearly used: on `/teacher` and in a
studio, once for each limit, never while the AI writes (a new AI screen declares
`useActivity('ai_generating', …)`), over typed work or over another dialog. Nothing else
may open on mount.

Two rules override everything else in this area:

1. **No gate ever interrupts work in progress.** Locks live at boundaries — the
   end of a set, the end of a session, a tapped padlock. Screens declare
   themselves with `useActivity('quiz_active')`; `interruptionBudget.canShow`
   refuses while the stack is non-empty.
2. **Feedback on work already done is never charged for.** Marking, wrong
   answers and weak-topic advice for questions the learner has answered are
   free on every plan, permanently. `AUTO_MARKING` covers papers beyond the
   free set and must never sit in front of a free set's own results.

- **`gates.js`** is the registry — a gate declares its quota, tier, icon and
  copy, and nothing may be locked without an entry. **`planState.js`** is pure:
  grace is DERIVED (`expired && now < expiresAt + 3 days`, everything unlocked),
  `ageBand` fails closed (a learner is `under18` unless `isMinor === false`), and
  **every quota that resets must expose a `resetsAt`** (the in-paper free set never
  resets, so `PaperContinueLock` says what stays free and gives no date) — a lock that cannot say when it lifts
  renders nothing rather than rendering bare.
- **An under-18 learner checks out like everyone else (2026-10).** There is one
  unlock route. On the **web** the learner picks Weekly (K15) or Monthly (K50) —
  the only two rungs `availablePlans()` lists; Day, Term and Exam carry
  `listed: false` and stay in `PLANS` and every historical record — and a
  parent-or-guardian step (`step === 'confirm'` in `UpgradeModal`) comes before
  the payment form: plan, amount, duration, "Ask your parent or guardian to help
  you complete this payment". It is a **prompt to involve an adult, never
  verification that one did** — the verification is the parent approving the
  mobile-money prompt with their PIN on their own phone, which this app never
  sees. The parent types their own number on the learner's device; the network is
  read from the number by `detectOperator` (MTN 096/076, Airtel 097/077, Zamtel
  095/075) and there is **no manual network control** — an unrecognised prefix is
  an error and Pay stays disabled. In the **Android build** every learner,
  minor or not, reaches Google Play's own purchase sheet (`PlayUpgradePanel`),
  which owns the price and any Family Link purchase approval; ZedExams builds no
  approval screen of its own, sends no link, and does not name a payment method.
  `mayShowPrice` is now always true and `resolveUnlockRoute` always returns
  `checkout`; `GuardianAskSheet`, `AskGrownUpPage` and the client
  `requestGuardianUnlock` wrapper are deleted and `/ask-a-grown-up` redirects to
  `/my-subscription`. The `requestGuardianUnlock` callable, `/guardian-unlock` and
  the link-pay functions remain deployed and unused from the app (audit before
  removal). Whether a minor may actually buy is still the server's call
  (`assertMayStartPurchase`). **Play is gated twice, because
  Google's sheet moves the money before any server sees it (2026-10):**
  `PlayUpgradePanel` asks `getUpgradeQuote` (which runs `assertMayStartPurchase`)
  BEFORE opening the sheet and stops a guardian-declined account there, where
  nothing has been charged; and `verifyAndApplyPurchase` runs the same guard on
  the PAYER before any grant, returning `consent_denied` and leaving the
  purchase unacknowledged so Google refunds it after three days (logged as an
  error — that refund is owed). A consent LOOKUP failure is not a refusal: it
  rethrows and the client's retry re-verifies. Pending/expired/migrating minors
  may buy, exactly as on the web.
- **Paying the ask needs no login at all (2026-10).** `/guardian-unlock?t=…`
  is outside every guard: the guardian types their OWN mobile-money number and
  approves the prompt on their phone. The one-time token in the URL is the only
  credential (its sha256 is the `guardianRequests` doc id; the raw token is never
  stored). Three UNAUTHENTICATED callables — `guardianLinkPay`,
  `guardianLinkPayStatus`, `guardianLinkPayOtp`
  (`functions/guardianUnlock/linkPayment.js`, pure rules in
  `linkPaymentCore.js`, `test:guardian-link-pay`) — prove the token and then run
  the EXISTING `initiateLencoPayment` / `getLencoPaymentStatus` /
  `submitLencoOtp` as the CHILD the request names, through a synthetic request
  built in exactly one place. **There is no second implementation of starting a
  charge.** The payment is the child's own, made with a parent's number, so the
  plan and amount come from the stored request (never the caller), the account is
  the child's, and a confirmed charge also records the guardian's approval (the
  next bullet). The client chooses only a phone number and a network. Every
  payment is tagged `guardianRequestId` IN THE SAME TRANSACTION that creates it
  (a server-built `request.trustedPaymentFields`, which a client cannot supply —
  `test:payment-link-tag`), so a webhook can never activate it untagged;
  **`subscriptionActivation` alone settles the request**, after access is
  granted — the wrapper never infers it from the provider's "successful". The
  stored quote is passed as `expectedAmountZMW`, so a plan repriced inside the
  link's seven days is refused rather than overcharged. A token may follow only
  payments started from ITS request (`paymentBelongsToRequest` — otherwise it
  could poll any other payment the child has ever made). Starting
  and OTP are rate-limited per token and per IP and FAIL CLOSED if the limiter is
  down OR DEGRADED (every other limiter here fails open; this one guards a
  message to a stranger's phone). `rateLimit.enforceRateLimit` cannot be used for
  that: it swallows a Firestore failure and reports `{allowed: true}`, so
  `linkPayment.js` walks `checkRateLimit` itself and reads `degraded`. **Inside the Android app the page keeps its old Play-only
  behaviour and names no payment method** — Play Billing is the only method
  allowed there, and `GuardianUnlock.spec` pins that. Trade-off, stated: the
  Android parent's Google Pay route for a child lived in the parent app
  (`/family/plan`) and goes when that app does; an Android parent pays by mobile
  money through the emailed link, which opens in the system browser. The older
  two-step path (register as a parent, confirm a family-code link, pay from
  `/family/plan`) was removed with the parent app.
- **A parent's confirmed payment IS the guardian's approval (2026-10, owner
  decision).** The gate for the quote and the payment is `assertMayStartPurchase`
  (`functions/consentGuard.js`), not the strict `assertLearnerCapability(uid,
  'purchase')`: a PENDING, expired or migrating minor may START a payment —
  requiring approval first is a deadlock, since the payment is what produces it —
  while a declined, unreadable or unclassified account is still refused (a
  lookup failure stays fail-closed). The strict gate remains on
  `resendInvoiceEmail`. Approval is recorded only when Lenco confirms the charge:
  `subscriptionActivation`, post-commit and best-effort, calls
  `guardianConsent/paymentConsent.recordPaymentConsent` for a learner paying for
  their OWN account, writing the same `grantedRecord` the link and family-code
  routes write with `evidence.via: 'payment'`, the payment id, the operator and
  the LAST FOUR digits of the number — never the number itself. The rules are
  pure in `paymentConsentCore.js` (`test:payment-consent`): it only promotes
  pending, expired or no-record accounts, never overrides `denied`, never lifts a
  suspension, and is idempotent. It re-reads the user inside its own transaction,
  so a decline that lands between activation and this step wins. **What it
  proves, and does not:** a charge was approved on SOME mobile-money account, not
  that the holder is the child's parent — a child entering a friend's number
  yields the same record. That is the accepted consequence of the decision, and
  why the evidence is a payment reference rather than a claim of identity. A
  guardian-initiated payment (`beneficiaryUid` set) does not take this route; it
  has its own. `/child-safety` and the Privacy Policy state this, so a change to
  the rule changes them too.
- **The in-paper free set never walls the learner.** The paper quiz
  (`papers/quiz/pages/PaperQuizPage.jsx`) ends the RUN at the free-set boundary
  and goes to the results screen (`QuizResults.jsx`); the offer is an
  inline `PaperContinueLock` that leads the results body (2026-10: directly under the
  score, not below a 30-row review) and states what finishing costs — "you need to
  pay K7 for 24 hours or K15 for a week or K50 for a month" — with Day pass, Weekly and
  Monthly cards that open the checkout on that plan (`context.planId`). The K7 day pass
  is a WEB-ONLY rung (`webOnly` in `src/config/plans.js`; `availablePlans(now, {native})`
  drops it in the Android build, whose learner Play panel sells subscriptions only). Inside the Android build the cards name the
  plan and print no Kwacha figure; Google Play's sheet owns the price. The free score,
  free review and free weak topic stay reachable beneath it, never gated. Practice answers and a finished practice are kept on the device
  (`papers/quiz/lib/deviceRuns.js`), so leaving the results does not lose them; the
  browser writes nothing to Firestore. Papers declare
  `freeSet: { toQuestion, sectionId }` landing on a section boundary.
- **Surfaces live where their consumers can reach them without the checkout.**
  The subscription front door eagerly exports `UpgradeModal`; `PlanChip` and
  `LockedCard` are in `src/shared/components/`, `PaperContinueLock` in
  `features/papers/`, and `UnlockSheetHost` / `GraceRibbon` are lazy route
  mounts in App.jsx. `MomentOfWinModal` opens for free-plan learners through
  `WinUpgradeHost` (2026-12): after a finished quiz or a streak carried on
  (`shared/utils/learnerWins`), once they have left the results and reached a
  learner tab's front page. It gives way to `PlanEndingPopup`. Teachers have no
  trigger site yet.
- Prices are data (`src/config/plans.js`, joined to the checkout catalogue by
  `checkoutPlanId` and guarded by `test:entitlements`); the exam countdown is
  one constant (`src/config/examDates.js` ← `PSLE_2026.startsAt`, mirrored
  server-side and guarded).

Tests: `test:entitlements`, `test:guardian-unlock`, plus the Vitest specs beside
each surface (`ContextualUnlockSheet`, `MomentOfWinModal`, `QuizResults`).

### A past paper's clock is the paper's own (2026-08-20)

The cover of every ECZ paper states what it is — *"There are 50 questions in
this EXPRESSIVE ARTS PAPER. You will be given EXACTLY 60 MINUTES"* — and until
now nothing in the product read that sentence. The quiz offered **90 minutes**,
because `PaperQuizPage` defaulted to 90 when `paper.durationMinutes` was empty,
and it is empty on almost every paper in the archive: the Studio's Duration
field is optional and a batch upload skips it.

**Four surfaces, four different answers, one paper.** The quiz cover said 90,
`paperQuizCore` (the SERVER, which stamps `expiresAtMs`) defaulted to 90 in its
own copy of the rule, the reader's "Est. time" panel guessed one minute per
question (50m), and timed practice fell back to 60 — on a paper printing 60.

**One resolver now, shared with the server.**
`functions/shared/paperQuiz/examSpec.js` (ESM, imported by the browser through
`features/papers/quiz/lib/examSpec.js` and by the Cloud Function with the same
`await import(...)` the marking package uses). The ladder, strongest first:

| Rung | Source | `exact` |
|---|---|---|
| `recorded` | `paper.durationMinutes` — an admin typed it | ✅ |
| `printed` | `paper.printedSpec.durationMinutes` — read off the cover at import | ✅ |
| `official` | the ECZ length for that grade + subject | ❌ |
| `estimated` | from the questions the paper actually holds, by type | ❌ |
| `default` | 90, only when there is nothing to read at all | ❌ |

- **`exact: false` must reach the learner as the word "about".** The cover says
  *"About 75 minutes on the clock"* and labels the stat *"Minutes (about)"*. A
  guess in the same voice as a printed fact is the bug; nicer wording of the
  same guess would be the bug again.
- **`quizzes/{id}.duration` is deliberately NOT a rung.** It is the quiz
  editor's generic length dropdown and it **defaults to 30**, so every
  past-paper quiz an admin has opened and saved carries it. Reading it would
  put a 30-minute clock on a 60-minute paper.
- **`OFFICIAL_PAPER_MINUTES` is a mirror of `PSLE_2026`** (`src/config/
  examTimetable2026.js`), duplicated because a Cloud Function cannot reach
  `src/`, and kept honest by `test:paper-exam-spec-mirror` in both directions.
  It is `exact: false` on purpose: it is *this* year's length and ECZ has
  changed paper lengths between years — the 2026 timetable gives Expressive
  Arts 75 minutes where the 2025 paper prints 60.
- **The estimate rounds UP to five minutes**, and settles the float before
  rounding: fifty questions at 1.2 sum to 60.00000000000001, which quietly
  ceils a clean hour into 65.

**Reading the cover is what makes the top rungs reachable.** The importer's
tool schema now carries `declaredTimeAllowed` (**verbatim** — the minutes are
parsed by the shared `parsePrintedDuration`, never computed by the model) and
`declaredTotalMarks` beside the existing `declaredQuestionCount`, and
`pastPapers/{id}.printedSpec` records `{durationMinutes, statedTime,
questionCount, totalMarks, engineVersion, readAt}`. Two properties matter: the
parser **refuses a number that is not a time** (the count sentence sits three
lines above the time sentence on every ECZ cover), and `persistPrintedSpec`
**never writes `durationMinutes`** — that field is the admin's, and an import
must not silently move a clock a human set.

**For the archive imported before any of this existed**, the Studio's Details
step has *"Read the paper's cover"* — the same callable with
`coverOnly: true`, which runs ONE model call over the first segment, writes only
`printedSpec`, and cannot change a single question. A full re-import would read
the same sentence, but it re-extracts and rewrites every question to get there.
The card shows the verbatim sentence beside the number, so a wrong read is
visible as a wrong read.

Tests: `test:paper-exam-spec`, `test:paper-exam-spec-mirror`,
`test:shared-paper-quiz-neutral`, `test:paper-quiz-server`,
`test:paper-quiz-zero-write`, plus the `durationExact` arms in
`PaperQuizCover.spec.jsx`.

### The past paper quiz question screen uses the game look (2026-12-20)

From the "Past paper quiz new look" mockup Mahenga approved: inside
`.pq-runner` the question sits in a white card (`.pq-qcard`) on the page
colour, with an orange "Q46" badge beside it (numbered like the "Question N
of M" line) and A to D stacked underneath in rounded tiles with square
letters. A reading passage sits in a warm box at the top of the card that
scrolls on its own once long (`min(34vh, 320px)`), so the question stays in
view for all of the passage's questions; maps and pictures are never capped.
`QuestionCard` takes the look only when the runner passes `numberBadge`, so
the results review and Take a quiz keep theirs. Exam and practice behave as
before. `test:paper-quiz-game-look` holds it, as text.

The "Question N of M" line is the page's `h1` and takes the focus on each new
question; a practice answer moves the focus on to Continue. Without that the
tapped answer locks and the focus falls to the top of the page.

### Picture papers are answered ON the page — tick-on-the-paper (2026-12)

ECZ Special Papers ("which one comes next?") are all pictures, and re-drawing
every option in the quiz editor defeats the point of having the scan. A
**tick-page question** keeps the printed page as the question and lays one ring
over each printed option letter; the learner taps a ring.

- **It is an ordinary MCQ with one extra field.** Options are the letters
  (`A`..`D`), `correctAnswer` is the index, and `tickPage {imageUrl, zones[{x,y}],
  zoneSize, page?}` says where to draw the rings (0–1 fractions of the page).
  Because of that the exam strip, `markSubmission`, practice reveal, results rows
  and weak-topic maths needed NO change — only the card that draws the question
  does (`features/papers/quiz/components/TickPageQuestion.jsx`, used by
  `QuestionCard` and the results review). `tickPage` carries no answer, so it is
  safe in the exam payload; `test:tick-page` proves that against the real marker.
- **Rules live once in `src/utils/tickPageCore.js`** (`normalizeTickPage`
  returns null for anything that cannot draw, so a corrupt document falls back to
  the plain option list). **`tickPage` is in `questionWriteSchema` and
  `normalizeQuestionPayload`** — without that, the strict write path would strip
  the rings on the next Quiz Editor autosave (`tickPage.write.spec.js`).
- **Authoring** is Past Paper Studio → Quiz step → "Tick on the paper"
  (`features/adminPastPapers/components/TickPageDialog.jsx`): pick a page, click
  each printed letter in order, choose the correct one, add. The page is uploaded
  once (`papers/{uid}/{paperId}/tick-pages/`) and shared by every question on it.
  New questions are appended after existing ones in printed-number order; the
  Quiz Editor reorders.
- **The Quiz Editor shows the rings and keeps them.** `hydrateQuizSections`
  carries `tickPage` into editor state (it used to drop it, so the card was a
  bare A/B/C/D list) and the save hands it back unchanged. The card draws the
  page with its rings (`features/quizEditor/components/TickPagePreview.jsx`,
  rules in `lib/tickPageEditor.js`, `test:tick-page-editor`); tapping a ring
  sets `correctAnswer`. On such a question the editor locks the type, offers no
  add/remove option, and hides the figure control while the figure is only the
  page repeated for older apps.
- **"Edit rings" on that card moves, adds and removes rings**
  (`lib/tickRingEdits.js`, `test:tick-ring-edits`): drag or arrow keys to move,
  2–6 rings, size, shape, Straighten. Every count change rewrites `options` to
  the ring letters, the answer follows its ring, and the correct ring cannot be
  removed. A drag is written once, on release. The page image itself is still
  chosen only in Past Paper Studio.
- **The paper sits beside the questions in the Quiz Editor (2026-12).** "Show paper" on Edit Quiz (only for a quiz with `linkedPaperId` / `sourcePastPaperId`) opens `components/PaperSidePanel.jsx`: docked on the right from 1280px, full screen below, one page at a time with page and zoom controls. It shares the editor's ONE `paperPageProvider` with "Crop from page" (`getPaperPageProvider` in `EditQuizV2.jsx`), and a crop for a question with no known page opens on the page the panel shows. Rules are pure in `lib/paperPanel.js` (`test:paper-panel`); `questionPaperPage` decides which questions get "Show on paper". The docked width is written twice and must match: the panel's `xl:w-[…]` and `--quiz-paper-panel-w` on the page root, which the action bar, floating buttons and undo bar read to stop short of the panel. A fixed child of the page root needs `margin: 0`, because the root's `space-y-5` gives it a top margin. Nothing about the panel is saved on the quiz; the mark scheme is not shown.
- **`npm run smoke:quiz-editor` drags for real** (`scripts/test-quiz-editor-pointer.mjs`,
  a real Chromium, mouse and a phone-sized touch screen; NOT a `test:*`
  script). It mounts the shipped `TickPagePreview`, the learner's
  `TickPageQuestion` and `ImageCropModal` under the app's stylesheet, drags a
  ring, draws and resizes a crop box, and reads the cropped PNG's pixels back.
  Its first run found three bugs jsdom could not: one finger never drew a crop
  box, a small box's corner handle resized one side only, and **a ring reached
  with Tab jumped off its letter** — `index.css` gave a keyboard-focused
  button `position: relative`, which out-ranked `.absolute`. That rule now sits
  in `:where()` and weighs nothing; keep it there.

### Three AI surfaces, each on a different model

- **Generators (lesson plan, worksheet, flashcards, scheme of work, rubric, notes, homework, assessment, quiz)** — Cloud Functions in `functions/teacherTools/*`. Each tool is a pair of `<tool>Prompt.js` + `<tool>Schema.js` plus a `generate<Tool>.js` runner. They run through `teacherTools/anthropicClient.callClaude` — Sonnet 4.6 by default (`ANTHROPIC_MODEL`), with a fallback rung (`ANTHROPIC_FALLBACK_MODEL`, default `claude-sonnet-5` — the 5.0 release, not the 5.5 generation) so a transient failure still delivers the artifact the teacher spent a quota slot on. **A fallback rung must not be booked above the primary:** `callClaude` reserves budget once, sized for the primary, before the ladder runs, and settling books the answering rung's actual cost without re-checking the cap, so a dearer rung spends past its hold (Opus is booked at 5× a Sonnet in `aiCostTracking`, 15× for the tools that run a `claude-haiku-4-5` primary). `test:anthropic-client` pins the default ladder; a tool with its own cheaper primary still falls back to a dearer rung than it reserved for, which predates this default. The quiz, import and notes helpers go through `aiService.callAnthropic` instead (Sonnet 4.6 by default, no fallback rung). Two-layer caching: Anthropic prompt caching for the system prompt + CBC-context caching via `teacherTools/cbcKnowledge.js`'s `resolveCbcContext()`. Per-user daily caps live in `usageMeter.js` and write to `aiUsage/{uid}_{day}` / `usageMeters/`. Super-admins bypass the meter (see PR #512).
- **Quiz verification (Vex)** — synchronous callable `verifyQuiz` using Anthropic Haiku 4.5, layered on top of deterministic structural checks (empty/duplicate/out-of-range options). Vex is intentionally **not** routed through `agentJobs` because authors expect Grammarly-style instant feedback. Returns `{ verdict, overallScore, scores, summary, blockers[], warnings[] }` directly to the caller — no Firestore writes.
- **Short-answer marking** — OpenAI (GPT) via `checkShortAnswer` callable, in `functions/openaiClient.js`.
- **Image generation** — `generateDiagram` accepts three style selectors (`recraft` line-art / `openai` photoreal / `kie` full-colour) per `ALLOWED_PROVIDERS`, but all of them render on OpenAI's GPT Image models: the Recraft and Kie backends were decommissioned (`RECRAFT_ENABLED=false`; the Kie client + `KIE_API_KEY` secret were removed), so only `OPENAI_API_KEY` is bound. (The Gemini image path, `geminiImageClient.js`, was removed in 2026-12.) Outputs flow through `visualSafety` before landing in Storage + the picture bank. Surfaces: `generateNotePictures`, `generateVisualNotes`, plus admin VisualStudio/PictureBank. **Model ladder (2026-12-01).** OpenAI retired `gpt-image-1` on 2026-10-23 and the live API now answers it with `400 The model 'gpt-image-1' does not exist` — found when that error surfaced in the app. `openaiClient.js` therefore runs a two-rung ladder, `OPENAI_IMAGE_MODEL` (default `gpt-image-2.5-flare`) then `OPENAI_IMAGE_FALLBACK_MODEL` (default `gpt-image-2.5-sunburst`), that moves on ONLY for that "does not exist" answer — never for a policy refusal, a bad key, a rate limit or a timeout — and remembers a dead model for the life of the instance. Flare and Sunburst bill at one token rate; the base `gpt-image-2` is cheaper but is listed to shut down 2027-02-10, so it is not a default. **Every model the client can call needs a row in `IMAGE_PRICE_USD`** (`aiCostTracking.js`): an unpriced model is metered at $0 and silently leaves the monthly budget. The 2.5 figures there are ESTIMATES — OpenAI bills these models by token and publishes no per-image table — so compare them with the OpenAI usage dashboard and replace them. Held by `test:openai-image-client` and the pricing-coverage check in `aiBudgetProviderGates.test.js`. Unconfirmed: the 2.5 model IDs came from OpenAI's docs as summarised by a search tool, not from `GET /v1/models` against the project's own key.
- **Client-side helpers** — Firebase AI Logic / Gemini, exposed through `src/utils/aiLogic.js` (`generateText`, `streamText`, `generateJSON`). Requires App Check enforcement before it's safe to enable on the public origin.

**A retired model is a 404, not a downgrade — `test:retired-models` is what stops one shipping.** Model IDs are plain strings across ~40 files and 39 `*_MODEL` env overrides, so nothing in lint or the type system can tell a live ID from a retired one; the failure surfaces in production as `not_found_error` on the surfaces a user is waiting on (Vex's verify, Qix's review, Bonga's replies, paper explanations). `scripts/test-retired-anthropic-models.mjs` scans every tracked source, config and doc for four things: an exactly-retired ID, any pre-4.x `claude-<digit>…` / `claude-instant…` string (that whole generation is retired or retiring, and a `-latest` alias resolves to a retired snapshot while reading as current), any versioned Claude family ID absent from its `KNOWN_MODELS` set, and any model past its announced retirement date (`SCHEDULED_RETIREMENTS`). **Adding a model means editing that set** — which is the deliberate "is this one still live?" check, and the reason the guard is an allowlist rather than only a deny-list. Prose may name a retired model; a line needing the literal ID opts out with the marker `retired-model-ok`. Anthropic retired Haiku 3.5 and Sonnet 3.7 on 2026-02-19 and this repo was clear of both; it was NOT clear of **Sonnet 4.5, retired 2026-11-30** — it sat in `KNOWN_MODELS` as "legacy, still active" (a hand-edited list cannot notice a date pass) while four defaults and the teacher fallback rung named it, so announced retirements now carry their date in `SCHEDULED_RETIREMENTS`. **When Anthropic announces a deprecation (its notice email, or the model-deprecations page), add the model there that day.** The date logic is unit-tested with fixed dates; the check that reads the real clock runs only with `MODEL_RETIREMENTS_CLOCK=1`, daily from `.github/workflows/model-retirements.yml`, failing on the retirement date and warning 60 days ahead. It is deliberately outside `test:all`: a calendar date must never block a deploy.

**`test:retired-models` knows only the dates a person typed in — the daily `modelExistenceCheck` asks the providers (2026-12).** Anthropic announces retirements by email and on a web page and nothing in this repo reads either, and the guard above covers Claude IDs only: OpenAI retired `gpt-image-1` on 2026-10-23 and every generated picture failed for about six weeks until a person read the error. `functions/monitoring/modelExistenceWatch.js` (`onSchedule`, daily 05:11 Lusaka, declared in index.js like `functionErrorWatch`) looks up every model in `monitoring/modelRegistry.js` PLUS the value of any `*MODEL*` environment variable, with the production keys — so an override that points at a dead model is caught though no file in the tree names it. Five rules it is built around, each pinned by a test: (1) **for Anthropic, `lifecycle` is the verdict and the HTTP status is not** — the Models API keeps a retired model in the catalogue ("the historical record of its retirement") and answers 200 for it, so "200 = exists" would have called Sonnet 4.5 healthy on the day it stopped working; `deprecated` plus `retires_at` is a free countdown, and a 200 with no readable `lifecycle` is INCONCLUSIVE, never OK; (2) OpenAI reports no lifecycle, so only a definitive JSON "not found" is a verdict (an HTML 404 is a wrong URL or a proxy) — **their lookups were NOT verified against the live APIs by the session that wrote this** (the docs hosts were unreachable), and the first run's report is how that gets confirmed; (3) **inconclusive is neither healthy nor missing** — it pages after two daily runs in a row, and a provider whose models ALL come back "not found" at once is read as a broken check, not N dead models; (4) **silence is provable** — a heartbeat is stamped every run (`opsHeartbeatCore.HEARTBEATS`, 30h), an alert that reached no channel (`sendOpsAlert` never throws; it returns `delivered`) is not recorded as sent and fails the run, and the very first run reports in full whether or not anything is wrong; (5) **a run is bounded** — a per-request timeout does not bound a RUN (a provider that holds connections open costs 3 × 15 s + 5 s of backoff a model, so four OpenAI models alone were 200 s against the function's 180 s timeout, and it would have died before it classified, saved state, alerted or stamped its heartbeat), so every run shares ONE probe budget (`PROBE_BUDGET_MS`, 100 s): no attempt starts after it, an attempt's timeout is clipped to the time left, and a lookup that never got its turn is INCONCLUSIVE ("not asked"), never missing and never absent from the result — a test reads `timeoutSeconds` out of index.js and holds the margin. Keys travel in headers only and the exact key values are redacted from everything that is written or sent; an unrecognised `*MODEL*` variable is reported by NAME only, because a value that merely looks like a model ID can be anything pasted into the wrong variable. **Adding a model to the code means adding a row to `modelRegistry.js`**: `test:model-registry-coverage` scans declaration positions (`X_MODEL = env || "id"`, `model: "id"`) and fails in both directions — declared and unregistered, or registered and no longer declared. It builds its ID pattern from `MODEL_ID_BODY` in `modelExistenceCore.js`, the shapes the check itself routes by, not a list of its own: it had its own once, and it omitted `omni-`, so `omni-moderation-latest` — the model that screens a learner's short answer, which fails OPEN if it is retired unless `MODERATION_FAIL_CLOSED=true` — was declared in code, missing from the registry and invisible to the guard. It also excludes `modelRegistry.js` itself: scanned, every registered model is "declared" by its own row and the stale direction can never fire. `aiValidation/operationRegistry.js` is excluded because it is "descriptive, not executive" and can drift from the code. To run it before the next 05:11, force the Cloud Scheduler job Firebase created for `modelExistenceCheck` (named `firebase-schedule-modelExistenceCheck-us-central1`); the latest results are in Firestore `opsMonitorState/modelExistence`. Not covered: ElevenLabs, and the browser's Firebase AI Logic (Gemini) model (`VITE_FIREBASE_AI_MODEL`) — it is reached through Firebase rather than a server key, and since the server `GEMINI_API_KEY` was removed (2026-12) Gemini is not a provider the check asks, so `test:model-registry-coverage` scans `functions/` only. Tests: `test:model-existence-core`, `test:model-probes`, `test:model-existence-watch`, `test:model-registry-coverage`, `test:ops-heartbeat`.

**A model is switched by setting, not by editing call sites — `anthropicRequestPolicy.js` is why that is safe.** Newer models refuse fields older ones accept: Sonnet 5, Opus 4.7+ and every 5-generation model answer a non-default `temperature`/`top_p`/`top_k` with a 400, and nearly every call here sends one (`callClaude` defaults `temperature` to 0.3). Sonnet 5 also runs adaptive thinking when `thinking` is omitted, where 4.x ran thinking-off. `anthropicFetch` — the one path every Messages request takes — shapes each body for its model: sampling is dropped where refused, and Sonnet 5's thinking is pinned `{type: "disabled"}` unless the caller set it. A model the policy does not recognise goes out byte-identical. So moving a surface to Sonnet 5 is `ANTHROPIC_MODEL=claude-sonnet-5` (or the per-tool `*_MODEL`), and rolling back is unsetting it. **Call Anthropic through `anthropicFetch`, never a bare `fetch`** — `test:anthropic-request-policy` fails on a file that sends an `anthropic-version` header without it, because a direct caller would bypass the shaping and 400 on the new model. **The policy is not a licence to move to any newer model.** Its Sonnet pin tests `major === 5`, so `claude-sonnet-5-5` matches too, and Sonnet 5.5 answers `thinking: {type: "disabled"}` with a 400 (it wants `between_tools`); Sonnet 5.5 and Opus 5.5 also reject the forced `tool_choice` that `callClaude`'s tool mode sends. Until the policy and tool mode handle both, the 5.5 generation is deliberately absent from the guard's `KNOWN_MODELS` and from the ladder allowlist in `anthropicClient.test.js`: pointing `ANTHROPIC_MODEL` at it would 400 every request to it, and the teacher ladder would hide that by quietly paying for its fallback rung on every call.

### Live Generation Canvas (teacher studios)

Every teacher generate-studio output panel is `src/components/ui/LiveGenerationCanvas.jsx` — instead of a spinner-then-dump it shows a friendly progress timeline with checkmarks (prep steps → one step per content section → "formatting") and reveals the document **section by section**, then offers Stop / Continue editing / Save to library / Regenerate (whole + per-section). The generators still return the whole document at once (or stream token counts), so the reveal is an honest, client-paced unveiling of the real result, not fabricated streaming. Pure sectioning/timeline logic is `src/components/ui/liveGenerationSections.js` (`buildSections`/`buildTimeline`/`computeTimelineStatus`, tested by `scripts/test-live-generation-sections.mjs` → `npm run test:live-canvas`); the reveal-timing state machine is `src/hooks/useLiveReveal.js`; the generic value renderer is `LiveGenerationSectionValue.jsx`. Wiring a studio = swap `AiGenerationProgress` for `LiveGenerationCanvas`, add a `handedOff` flag (its existing success View + export buttons render once the teacher clicks "Continue editing"), and add a `regenerateSection`/`saveToLibrary` closure. Add a `TOOL_SECTION_CONFIG` entry (order/labels/icons) for a new tool. `variant="embedded"` drops the panel chrome for use inside a modal (see `CreatePaperModal`); the Lesson Plan does **not** use it — `studio/StudioCanvas.jsx` has its own bespoke `LiveLessonPlanPreview` implementing the same watch-it-build idea. On mobile the panel variant opens full-screen once Generate is clicked. It supersedes the older `AiGenerationProgress` tracker for document-output studios. `AiGenerationProgress` intentionally remains on the three generate-and-append flows that have no output panel to reveal (results land in an existing editor, not a document view): the Assessment studio's AI slide-over (`AssessmentSlideOvers.jsx`), admin `CreateQuizV2.jsx`, and `AdminVisualNotesGenerator.jsx` (bespoke `SlideNotesReader` preview) — migrating those is a UX redesign, not a component swap.

### A generator's result survives a refresh because its id is in the URL (2026-12)

The AI generator studios (Homework, Worksheet, Flashcards, Scheme of Work, Notes, SBA Task, and the admin's picture notes at `/admin/lessons/visual/new`, tool `slide_notes`) save their output to `aiGenerations` the moment the model returns, but used to keep that document's id in React state only — a refresh landed the teacher on an empty form with the finished result stranded in My Library. `src/hooks/useGenerationInUrl.js` writes `?gen=<id>` (REPLACE, so Back doesn't walk through it) after a generation and, when a page loads with one, reads it back through `getGeneration` and hands `output` to the studio's `onRestore`. A `gen` that is unreadable, another tool's, not `complete`, or output-less is dropped from the URL so a dead id is not retried on every refresh; ownership is `firestore.rules`' job. **Restore shows the result, not the inputs** — input drafts are the Universal Draft Manager's (`src/hooks/draft/`), which also flushes pending edits on `pagehide` / `visibilitychange` / unmount and is governed by Settings → Advanced → "Autosave drafts" (`teacherPreferences.advanced.autosave`, default ON, read once inside `useDraftManager`). Wire a new generator by calling `rememberGeneration(id)` on success and `forgetGeneration()` when it starts over. **Create Quiz and the classic Lesson Editor** keep one localStorage draft each, written through `useDebouncedDraftWrite` (debounced, plus a synchronous write on `pagehide` / `visibilitychange` / unmount; call its `cancel()` BEFORE deleting a draft or the unmount flush writes it back) and gated by `useAutosavePreference` — the single reader of the switch, which `useDraftManager` uses too. The Lesson Editor's draft used to be written but **never read back**, under a toolbar reading "Auto-saved"; its rules now live in `features/lessons/lib/lessonDraftCore.js` (key carries the uid, 7-day TTL, "untouched" judged on content with the random slide ids stripped, an existing lesson restores only if the draft is newer than the saved copy). Create Quiz persisted `form`/`sections`/`creationMode` but dropped `parts`, which its restore then read. **The New Class form** (`features/register/lib/registerDraftCore.js`; a NEW class only — an existing one's saved document is the source of truth; "work" is class name / grade / stream, never what the editor seeds) and **Visual Studio canvas edits** (`features/visualStudio/lib/visualDraftCore.js`) use the same hook. The canvas keeps ONE draft per user — labels, title, version, instructions, follow-ups plus a whitelisted copy of the visual's metadata — and `VisualStudioPage` offers "You have an unsaved visual — Resume / Discard" on Home, because a refresh drops the Studio back to Home. **No draft is written when the working image is a `blob:` URL or a large inline image** (a cropped photo would blow the localStorage quota; a draft that cannot be restored is worse than none), so editing after "Adjust image" is not protected. A real Save to My Visuals `cancel()`s then deletes the draft. **Notes Studio** (`features/notes/lib/noteDraftCore.js`) uses the same hook for what an admin types in a published note, and does not follow the switch. **The Assessment Paper Studio honours the switch too (2026-12)**: off stops its device draft, its cloud draft AND its library autosave (`shouldAutosaveToLibrary({autosaveEnabled})`), the status chip says autosave is off, and the paper is kept only by Save or a download. Tests: `test:visual-draft`, `test:register-draft`, `VisualStudio.draft.spec.jsx`, `ClassRegisterEditor.draft.spec.jsx`, `useGenerationInUrl.spec.jsx`, `HomeworkStudio.restore.spec.jsx`, `useDraftManager.spec.js`, `useDebouncedDraftWrite.spec.jsx`, `LessonEditor.draft.spec.jsx`, `CreateQuizV2.draft.spec.jsx`, `test:lesson-draft`.

### A studio's "How this works" guide is a list of steps, not a tour (2026-12)

A teacher who opens a studio for the first time used to get a form and nothing
else; the only onboarding was the dashboard's spotlight tour. `StudioGuide`
(`src/shared/components/StudioGuide.jsx` + `studioGuide.css`) is a panel over
the form — bottom sheet on phones, right-hand panel from 768px — with a short
numbered list and up to two actions. `useStudioGuide(studioId, { blocked })`
(`src/shared/hooks/`) owns open/close: it opens by itself ONCE per device per
studio and is recorded as seen **on open, not on close**
(`studioGuideCore.js`, key `zedexams:studio-guide:<studioId>`), so a refresh
cannot bring it back; unreadable storage counts as seen for the same reason.
After that it opens only from the studio header's "How this works" button.

**Two studios are wired: Lesson Plan and Assessment Paper.** Adding
another is a steps file in that studio's `lib/` (see
`lessonPlanStudio/lib/studioGuideContent.js`), the hook, the component and a
header button. Pass `blocked` when the visit is not a blank first look (editing
a saved document, a link carrying its own context).

- **The Assessment Paper Studio's guide never fills anything in.** A paper is
  filed only once the teacher edits it, so its two actions are the studio's own
  entry points ("Create with AI", "Start from a template"), offered on Home
  only: both start a NEW paper, so from inside a paper the guide is the steps
  and nothing else. Two triggers: a "?" button in the top bar (`TopBar`'s
  `onHelp`) from 640px up, and a "How this works" button on Home at every
  width — on a phone the top-bar button cost the paper title a whole line on
  every view (measured at 320px), so it is hidden there. The guide is rendered
  OUTSIDE `.studio-v2` (it was put there when that scope's `button` reset still
  outranked the guide's own button styles; the reset has had no specificity
  since 2026-12, see "one tab row on top" below); the panel sits at z-index 90,
  above the website's phone dock (70), which now shows in this studio too, and
  below the studio's full-screen overlays (95+).

- **"Try an example" is RESOLVED from the syllabus data, never hard-coded**
  (`lessonPlanStudio/lib/lessonExample.js`). Class lists, subject keys and
  topic labels come from the loaded syllabi, and the form's stale-value guards
  silently clear anything that is not on them — a literal "Grade 5 /
  Mathematics / Fractions" would empty itself the day a syllabus was
  re-ingested. It fills BLANKS only (a class or subject the teacher or their
  Teaching Profile set is kept, and a chosen subject with no topics is reported
  rather than swapped), a notice offers "Clear example" (restores the form as
  it stood), and a failed lookup says so and changes nothing.
- **"See a finished lesson plan" is the existing `FormatPreviewModal` sample**:
  no model call, no usage charge. The guide closes when it opens — both
  overlays listen for Escape (and so the Android back button), and stacked they
  would close together.
- **A spec that asserts on "the dialog" must mark the guide seen first**
  (`LessonPlanStudio.spec.jsx` does so in a top-level `beforeEach`), or the
  guide's first-visit opening is a second dialog on screen.

Tests: `test:studio-guide`, `test:lesson-example`, `StudioGuide.spec.jsx`,
`useStudioGuide.spec.jsx`, the guide arm of `LessonPlanStudio.spec.jsx`, and
`AssessmentStudio.guide.spec.jsx`.

### Teacher workspace rules (2026-12-24)

- **A saved document reopens in its own studio and saves over itself.** Lesson
  plan: `/teacher/lesson-plans/<id>/edit`; every other type: `?gen=<id>`
  (`useGenerationInUrl`). `features/teacherLibrary/lib/studioForDocument.js` is
  the one list of types with an Edit button. Lesson plans save through
  `updateGenerationContent` + `usePlanLibrarySave`; the forecast and the record
  of work through `useLibraryDocSave`, which names a new document BEFORE its
  first save (`newGenerationId`) so words typed while a save is on its way reach
  the same document. Code that puts another document on screen there goes
  through `showDocument(id)`. The draft is cleared only when the library holds
  everything typed.
- **SBA sheets and plans are one per class and year** (`sbaSheetCore.js`); a
  waiting change is sent when the page is left (`useLibraryCatchUp.js`), and
  `output.savedAt` stops an older draft replacing a newer copy.
- **Some `aiGenerations` rows are only the server's record of an AI call.**
  `RECORD_ONLY_TOOLS` in `teacherLibraryService.js` keeps them out of every
  teacher list; a new callable that writes one adds its tool there.
- **`lessonPlanLink()`** (`shared/utils`) opens the Lesson Plan Studio filled
  in. Never hand-write that address.
- **Shared lesson plans.** Every saved plan may be copied to the Template Bank.
  What may leave a plan is an ALLOW-LIST in
  `functions/teacherTools/templatePrivacyCore.js`: a new plan field is not
  shared until it is added there. `users/{uid}.shareLessonPlans` (missing = on)
  is the teacher's switch, outside `teacherPreferences` because older clients
  rewrite that map. Old copies are cleaned by `npm run cleanup:shared-plans:dry`,
  then `:live`.
- **One search on every teacher page** (header button or Ctrl+K):
  `openTeacherSearch()`, matching in `teacherSearchCore.js`, words and settings
  pages in `teacherSearchEntries.js` (a new settings page must be added there).
- **`teacherShell` mounts one notification panel**, reminders inside; bells only
  open it. While the phone header is mounted `dashboardV2.css` pads `#root`, so
  app-wide banners sit below it. `--teacher-dock-h` is the dock's height.
  Layers: header 60, dock 70, StudioGuide 90, AI window 95, ResponsiveModal 96,
  payment and contact dialogs 97, ConfirmDialog 100.
- **Pro tags on tools** (`dashboardV2/lib/planLocks.js`) must match what
  `StudioGate` opens. Which tools are open: `entitlements/openTeacherTools.js`.
- **A payment start with no clear answer is never called failed**
  (`PaymentUnclear`). "Check again" sends `checkAgain` + `startedAgoMs`, and
  `initiateLencoPayment` looks for the earlier payment before comparing the
  price or charging (`test:payment-check-again`).
- **Leaving with unsaved changes asks**, for menus, the arrow and the browser's
  Back (`setPopGuard` in `navHistoryCore.js`, installed in `App.jsx` before the
  router). The question must stay answerable while a save waits for the
  internet, and a slow save must not overwrite newer typing. The teacher dock
  follows the learners' `tabNavAction` rule.
- **Display choices apply everywhere.** `public/boot.js` sets the body
  attributes before first paint. Teacher text size is a CSS zoom
  (`--teacher-text-zoom`): a screen that turns a finger position into a place on
  the page must be on the list in `index.css` that undoes it. The colour-blind
  filter goes on `<html>` only, or fixed menus scroll away.
- **Settings offers only what does something** (`settingsPromises.spec.jsx`).
  Letterhead, district, phone and the rest keep their stored values with no
  control. `/settings/curriculum` and `/settings/calendar` redirect to the
  Teaching Profile.
- **`htmlToPdf.js` owns page margins and breaks**; exporters add none. It also
  puts back inline images while html2canvas measures text, or every word prints
  too low.
- **Books & Guides (`/teacher/notes-guides`) and Syllabi keep their place in the address**: opening a
  topic or subject pushes, filters replace. Teacher `/teacher/*` addresses that
  match nothing show `TeacherNotFound` inside the shell.

### Class register, marks and papers: rules (2026-12-24)

- **Attendance percentages count marked days only**, and every place that prints
  one also says how many school days are not marked
  (`src/utils/attendanceMarkingText.js`). Read a term's rule through
  `policyForTerm(termDoc)`, never `termDoc.policy`: a term locked before this
  keeps its old figures. A learner who left with no last day is expected only up
  to the last day they were marked.
- **Which term a class page is on is `register/lib/registerPeriod.js`.** A class
  saved with no term (the normal case) follows the school calendar, and its new
  records are filed under that term. Anything that looks for a class's current
  records uses `registerPeriod` / `newLearnerScope`, never `register.term`.
- **No headteacher reviews a register**: `submitted` reads "Finalised", and only
  an admin can reopen a locked one.
- **A learner with no mark is "not marked", never 0** (`hasAnyMark`,
  `row.sat`). A mark over the maximum stays as typed, is not counted and is not
  saved until corrected. Unsaved marks are kept on the device
  (`register/lib/markDraft.js`) and never offered over a newer one.
- **A saved paper keeps its unsaved edits on the device** (`lib/savedPaperCopy.js`)
  and brings them back on reopening; it asks only when another save came later.
  A new paper takes its own `/edit` address after its first save through
  `history.replaceState`, because a router navigate would remount the studio.
- **True/False is type `tf` with two choices.** Older ones stored as multiple
  choice are read that way (`asTrueFalseQuestion`), for papers only: learner
  quizzes do not pass `paper: true` to `collectQuizIssues`.
- **The marking key has no name line, learner instructions or answer lines.**
  Every Word paper has a footer with the paper code and page number; print has
  the page number top right. The preview draws print's header sizes and one choice
  per line, so change `paperPages.css` and `assessmentToPdf.js` together.
- Sub-parts: `answerLines` 0 or empty means "not set" and prints the usual lines;
  no space is `answerFormat: 'none'`.
- Mark schedules and class timetables reopen at `?gen=<id>` and save over
  themselves. Between terms a schedule uses the term that closed, a timetable the
  next one.
- Studio panels are `StudioSlide`; with `useStudioDialog` only the top window
  answers Escape.

### Admin side: rules (2026-12-24)

- **"Nothing there" is not "could not look".** Offline, Firestore answers from the
  device, maybe with nothing. A one-time read goes through `seenOrThrow`
  (`shared/utils/liveRead.js`), a live list through `settleBlind` (`liveList.js`),
  and the page shows `ContentLoadError` with Try again. A failed count is "not
  known", never 0.
- Shared pieces: `useShowMore` + `ShowMore` for long lists, `LeaveGuard` for unsaved
  work (a button that leaves with `navigate()` must ask by itself), `useListAddress`
  (`features/adminUsers`) for search and filters in the address.
- **Server messages**: show `serverMessage(err) || 'what to do next'`, never
  `err.message`. The build sends `firebase/functions` imports to
  `src/firebase/functionsPlain.js`, which takes off the SDK's "[400]".
- **Menu numbers** (`adminShell/lib/adminBadges.js`) count what waits for a decision:
  quizzes and notes to approve, AI drafts without the agents' own reports, payments
  waiting or of the wrong amount, open payment problems, new reports, suggestions and
  question reports, bank questions, email drafts. An entry is the sum of its tabs. Red
  means child safety. "Needs you today" uses the same counts.
- `ADMIN_SPLAT` in `App.jsx` (unknown admin addresses) must stay a constant, or
  `test:admin-links` would accept every broken link.
- **A published note never saves by itself.** Typing waits on the device; only "Update
  the live note" writes it, after `notes/lib/publishCheck.js`.
- **`answerKnown: false`** marks an imported question whose answer nobody gave; its
  `correctAnswer: 0` is a placeholder. Read it only with `isAnswerMissing` /
  `countUnansweredQuestions` from `utils/quizValidation.js`. Nothing with one may be
  published: a new publish button must check too (`quizPublishCheck.js` for lists). A
  paper can go out alone, quiz later. Older imports carry no mark.
- **Money.** `amountZMW` is the price; `amountReceivedZMW` is what arrived when that
  was different. Free access is a `payments` row with `amountZMW: 0`, `source:
  'admin_grant'`; paid outside the site is `'paid_outside'`.
- **"Mark as refunded"** (`adminRefundPayment`) sends no money. It keeps
  `payments.status`, because an unsettled payment would be activated again, and stores
  a `refund` map only the server may write. Every sum of money adds up `keptZMW`
  (`functions/paymentMoneyCore.js`, `shared/utils/paymentMoney.js`,
  `test:payment-money-mirror`), never the amount fields.
- **Only a super admin may give or take away admin access**, which includes
  suspending, deleting or restoring an admin. `security/superAdminGuardCore.js` and
  the `users` rules hold the same rule: change both. `adminSetUserRole` is the only
  way to change a role, and refuses `isMinor: true`. `deleteMyAccount` refuses admins.
- **Developer switches (`settings/global.featureFlags`) are for super admins only**,
  held in `firestore.rules`, so a save must write only the fields that changed. Every
  settings change is logged by `auditSettingsOnWrite`.
- **The limit that stops the AI** is the number an admin types on `/admin/ai-costs`
  (`settings/aiMonthlyLimit`), read by `aiCostTracking.getBudgetStatus`; without one it
  is the automatic rule in `functions/.env.examsprepzambia`. Only `setAiMonthlyLimit`
  writes it ($10 to $300, whole dollars; over twice the limit now is typed twice;
  logged as `ai.limit_change`). `aiDailyBudgetUsd` and `aiMonthlyBudgetUsd` in Settings
  only show a warning.
- **An admin hears about that limit within five minutes**, at 80% and when it is reached
  (`functions/monitoring/aiLimitAlert.js`, run by `functionErrorWatch`): an email, the
  bell and phone, and a row in "Needs you today" (`aiLimitAlerts/{month}.level`, admins
  only). Once a month for each, and again for a limit raised by a tenth or more. A
  refused call counts as reached, because calls are held at their dearest. Teachers are
  never told about the site's money, only about their own allowance.
- **Gifted papers** (`functions/teacherGifts`, 2027-01-02): "Gift papers" on a teacher's page gives
  extra AI papers for one studio. `usageMeters/{uid}.gifts` is what the server goes by;
  `users/{uid}.teacherGifts` is a copy for the screens and is never trusted. The meter spends one only
  when the plan or the day would stop the teacher, before a K25 credit. A gifted paper is whole on Free
  and opens downloads of its own kind for 7 days. Server code gives one with `giveTeacherGift` (a
  `giftId` gives once); only `adminGiveTeacherGift` is open to a browser, and it is logged as
  `gift.give`. The teacher is told once, by `TeacherGiftPopup`: a
  shaking box that one press opens, and an unopened box comes again. A studio that closes comes out of
  `GIFT_TOOLS` and `GIFT_STUDIOS` (`test:teacher-gifts-mirror`).
- **A deleted syllabus row** is a `syllabusOverrides` record with `deleted: true`;
  `restoreSyllabusRow` brings it back. A row an admin added is gone for good.
- A bar fixed to the bottom starts at `--admin-sidebar-w`. In Night `bg-white` is dark.

### Secondary SBA (Forms 2–3, language subjects) is its own studio over the same output (2026-12)

`/teacher/generate/sba-secondary` serves the ECZ "Assessment Schemes for ECSEOL
2026" for the six language subjects — English, Literature in English, French,
Chinese, Zambian Languages, Literature in Zambian Languages (variants for the
seven Zambian languages). It is deliberately **not** merged into the Grades 5–7
SBA Studio: that one is hard-wired to the 2013 OBC syllabus, three grades and six
subjects, and bending it to Forms, Elements of Construct and the revised Bloom's
Taxonomy would have put a branch on every line. What the two SHARE is the output —
`validateSbaTask`, `tool: 'sba_task'`, `SbaTaskView`, the docx/pdf exporters, the
library type and the `sba_task` quota — so a secondary task is filed and printed
like any other (`sbaTaskToPaper` prints FORM TWO / `F2/…` for a Form).

- **One spec, two readers.** `functions/shared/sbaSecondary/spec.js` (plain ESM,
  `test:sba-secondary-spec`) holds every figure the scheme gives: tasks and marks
  per form, task types per subject and the marking style each carries, EoCs,
  weighting. The studio reads it through `src/config/sbaSecondary.js` (re-export
  only); the callable loads it with `await import(...)` inside the handler and
  runs the same `resolveSecondaryRequest` gate. Add a rule THERE.
- **The scheme's gaps are not invented.** Per-task mark splits and most term
  spreads are suggestions (`termsStated: false`) the teacher edits; its
  contradictions (Literature in Zambian Languages 30%/15 tasks vs 40:60/12 tasks;
  how the Form 3 project counts) are surfaced to the teacher via `discrepancies`.
- **Not grounded on a stored syllabus** (`kbGrounded: false`): the secondary CDC
  syllabi are not in the knowledge base. The inventory contract accepts this only
  through the explicit `curriculumPinnedBy: 'shared-spec'` record flag, which
  holds only while the source calls `resolveSecondaryRequest`.
- **Rubrics are drafts.** The ECZ scoring rubrics live in the separate "SBA
  Guidelines for ECSEOL — Literature and Languages", which is not in the product.
  The studio, the prompt and `markingScheme.notes` all say to confirm against it.
  Zambian-language output needs review by a competent speaker.
- **Not built:** a Form-level year planner and mark tracker (the primary ones are
  Grades 5–7 only; the hub says so).

Tests: `test:sba-secondary-spec`, `test:generate-secondary-sba-task`,
`test:sba-paper`, `test:ai-generator-inventory`, plus `SbaSecondaryStudio.spec.jsx`.

### Blueprint-driven assessment generation

The Assessment Paper Studio plans a paper BEFORE the model writes it, rather than
generating a paper and auditing it afterwards. The plan (`paperBlueprint.js`,
`blueprint.v1`) fixes every slot's topic, sub-topic, syllabus outcome, Bloom level,
difficulty tier, marks and figure requirement, so marks reconcile with the header
by construction and the analysis tools report DRIFT from a stated intent rather
than absence of one.

- **One plan, two callers.** `assessmentPlanning.planPaper()` is the only thing that
  builds a plan. `planAssessment` (callable, no model call, no usage charge) shows
  it to the teacher for confirmation; `generateAssessment` builds the same object to
  constrain the model. A test compares the two — if they could diverge the teacher
  would confirm one paper and get another. The confirmed plan travels back with the
  generate call and is re-checked by `acceptClientBlueprint` (version, marks,
  grade/subject/curriculum/type, and every slot's activity against the band's
  ceiling); anything refused is rebuilt server-side and logged.
- **Plain-language summary.** `src/utils/blueprintSummary.js` is the only place tiers
  and Bloom levels become words; `PaperPlanPanel.jsx` renders them. Its tests fail if
  machine vocabulary reaches the screen.
- **Drift, not discovery.** `src/utils/blueprintDrift.js` compares the saved paper to
  its blueprint. Two vocabularies are folded here: the studio's easy/medium/hard onto
  the four tiers, and `analyze`/`analyse` onto one Bloom key.
- **Structured item contract.** `assessmentToolSchema.js` makes each item's metadata
  `required` in the tool schema instead of requested in prose. Its enums are tested
  against `assessmentSchema.js`'s own vocabularies.
- **Targeted regeneration.** `regenerateAssessmentQuestion` returns ONE question bound
  to its slot (the slot, not the model, owns marks/topic/outcome/level), while the
  question's marks, kind, topic and outcome still match it; otherwise to its own.
  `src/utils/questionRegeneration.js` splices it in with every other question object
  reference-identical — its tests assert `===`, because "byte-identical" is a claim
  about identity. A question can be `locked` (refused outright, survives save/reload)
  and a teacher-authored edit is confirmed before it is replaced.
- **Distractor quality.** `topicMisconceptions/{cbc|obc}_{GRADE}_{subject}_{topic-slug}`
  records the learner misconceptions the generator articulated in earlier papers'
  `distractorRationale`, counted when they recur, and feeds them back into the prompt
  as material to draw on. Server-only in rules, both directions. Descriptive only —
  a topic nothing is known about adds nothing to the prompt.
- **§3.5, twice.** A grade+subject with no approved syllabus is refused at the plan
  step AND in the generator, with one shared message (`assessmentLabels.js`). A read
  FAILURE is never reported as an empty catalogue.

### Nothing is filed until the teacher edits it, and a paper's name identifies it

Two data-integrity rules the Assessment Paper Studio now holds to.

- **"Untouched" is identity, not a content heuristic.** `isUntouchedPaper` +
  `paperSignature` (`assessmentAutosave.js`) compare the live `{form, sections, parts}`
  against the baseline the MACHINE established, and every place the studio fills the
  paper in for the teacher re-arms that baseline: the initial state, the School-Profile
  seeding, "New paper", and the edit-mode hydration of a saved paper. Neither autosave
  — the 800ms device draft nor the 2s library write — may fire while the paper still
  matches it. The old test was "empty starter question AND no title AND no school name",
  which the studio's own School-Profile seeding defeated by writing the teacher's school
  name onto an untouched paper: **loading `/teacher/assessment-papers/new` filed a
  phantom paper holding one blank question, every visit.** Second layer: the gate reads
  `countAuthoredQuestions(sections)` (questions with something in them), never the raw
  `questionCount`, which counts the blank starter slot. No paper doc is created before
  the first real edit — the id is minted by `persistAssessment`, not eagerly on mount.
  Already-filed phantoms: `npm run cleanup:phantom-assessments:dry` (rules in
  `phantomAssessment.js`, dry-run by default, `--live` requires typing DELETE, every
  deleted doc backed up first). It is a one-off, never a scheduled sweep.
- **A paper has TWO titles, and they are different strings on purpose**
  (`assessmentTitle.js`). The DOCUMENT title is the library/Recent-Documents/filename
  name and carries grade + **subject** + type + **term** + year
  ("GRADE 4 INTEGRATED SCIENCE - END OF TERM 2 TEST - 2026"); the printed HEADER title
  omits the subject because `assessmentPaperLayout`'s header block prints it on its own
  line right below. One string used to do both jobs, with no subject and a DEFAULTED
  term, so every Grade 4 end-of-term paper a teacher wrote in a year had one name. The
  term is read from the paper (`readPaperTerm`) — a paper that states none is not given
  one. `mapAssessmentToForm` deliberately does NOT carry a generated title into
  `form.title`, which is what lets an old paper pick up its subject on the next save;
  papers now record `titleSource: 'auto' | 'manual'`. Existing papers:
  `npm run backfill:assessment-titles:dry` — it rewrites only a title
  `isGeneratedAssessmentTitle` recognises (including one stamped with the wrong term)
  and never one a human chose.

### The answer key and the topic order are checked on the finished paper (2026-12)

The generator is ASKED to spread the MCQ key and the topics (`assessmentPromptV10`),
but hand-typed, bank and scanned questions never pass through it, so Paper health
now checks the paper itself and offers a one-tap fix for each
(`PaperPatternsPanel` inside `PaperHealthModal`; findings also fold into the
smart warnings).

- **`lib/answerKeyBalance.js`** (`test:answer-key-balance`) flags a run of more
  than two of one letter and a letter far over (or never at) its share. The fix
  **swaps** the correct option with the one at the target letter — never a
  shuffle — and reads each question against the choice count that actually
  PRINTS for it (`resolveConfiguredChoiceCount`: paper → section → question), so
  a key can never land on a hidden option. It leaves alone, and names: locked
  questions, scanned ones (`sourcePage` — kept as printed), true/false, options
  in number order, an option that points at another ("All of the above",
  "A and B"), and any stem or explanation that names a letter.
- **`lib/topicSpread.js`** (`test:topic-spread`) flags neighbours on one topic.
  The fix re-orders only blocks of consecutive standalone questions sharing a
  Part and a type; passages, page breaks and locked questions are fixed points,
  untagged questions keep their slot, and a block with no repeat is not touched.
- Both land as ONE `setSections`, so Undo takes a fix back in one step.

Two smaller gaps closed beside them: the footer code is editable
(`lib/paperFooter.js`, `test:paper-footer` — saved with `footerCodeSource`, and
only a `'manual'` one returns to the form on reopen), and the paper font
(`layout.bodyFont`, now including Century Gothic as `rounded`) has a control in
Page setup and reaches Word — `assessmentToDocx` used a fixed Times New Roman
whatever the preview and PDF printed.

### Early-years papers print like early-years papers (2026-12)

Baby Class, Nursery and Reception (`levelBandId(grade) === 'early_childhood'`)
used to print exactly like a Grade 7 paper. Four things now differ, and every
one is an `'auto'` that resolves ONLY for that band — so a primary or secondary
paper's output is byte-identical and the visual baselines are untouched.

- **Big, round type and a/b letters.** `src/config/earlyYearsPrint.js`:
  `applyEarlyYearsDefaults` fills an unset `bodySize` (`large`) and `bodyFont`
  (`rounded`, Century Gothic); `resolveOptionLetterCase` letters choices
  `a.`/`b.`. Page setup has Text size (now with `xlarge`, 16pt) and Answer
  letters controls; an explicit choice always wins. Word scales every sized run
  by `bodySizePt / normal` (`withTextScale` in `assessmentToDocx.js`, which
  SERIALISES builds — two overlapping exports would otherwise read each
  other's scale). Two-choice MCQs (A–B) are offered for this band only.
- **Activity figures, not new question types.** Tracing lines/letters,
  number chart, count-the-pictures, picture sums, patterns, draw-in-the-box,
  picture rows (`functions/shared/assessment/earlyYearsDiagramsCore.js`,
  category "Early Years") are catalogue diagrams, so they reach preview, print,
  Word and the export gate with no renderer change. The block picker leads with
  them on an early-years paper (`lib/earlyYearsBlocks.js`).
- **Oral items.** A question can be `oral` with a `teacherScript` (both in
  `questionWriteSchema` + `normalizeQuestionPayload`); it prints no answer
  space and a `teacherCheck` line ("Can do / Not yet") — a block kind all three
  renderers handle (`test:paper-renderers-sync`).
- **Teacher's script.** `teacherScriptCore.js` + `teacherScriptDocx.js` export
  what to read aloud plus a class tick-sheet; offered when a paper is early
  years or has an oral item.

- **The generator writes them too.** An early-childhood paper's prompt gets
  `assessmentShapes.earlyYearsDirective()` beside the band rules: the nine
  figure keys (`EARLY_YEARS_SHAPES`, kept OUT of `SHAPE_LIBRARY` so every other
  paper's prompt is unchanged) and the oral contract (`oral` +
  `teacherScript`, both in the tool schema and kept by `assessmentSchema` only
  when set). `aiPaperToSections` turns an `early_*` stem figure into the
  studio's figure question with no ruled lines — it relies on the `early_`
  prefix, which `test:assessment-shapes` pins. `regenerateAssessmentQuestion`
  carries both (see below).

**What a real Reception paper showed (2026-12-06), and what now stops it.**
The title read "GRADE ECE_R" — `buildPaperTitle` glued GRADE onto the stored
curriculum code; `paperMetadata.paperLevelHeading` now prints the level's name
(RECEPTION, NURSERY, FORM 1) and keeps GRADE only for a number (the server's
`renderModel`/`exportFilename` mirror it). The preview clipped the bottom
question of two pages because it drew library figures in the dashed
placeholder box and option pictures in fixed 140px cells, both taller than
the print renderer the page count is MEASURED from; the preview now uses
print's `.q-diagram` sizing (`.sv-paper-figure`) and four equal option columns.
`cleanCoverInstructions` drops Name/Date/Total-marks blanks wherever they sit in
generated cover instructions. `paperFigureMentions.js` warns (never blocks) when
a stem talks about a picture it does not have, or asks an early-years child to
write words. The early-years prompt now states those rules, the
pattern-box wording and section titles that fit every question. Tracing,
colouring and sorting are `mapped`, not `unsupported`, so the Create window no
longer calls them "basic … still being built". Rewriting one question on an
early-years paper (`regenerateAssessmentQuestion`) carries the same directive
and a schema with `visual`/`oral`/`teacherScript`, and the client merge carries
those fields (and clears them when the rewrite has none).

Tracing text is dashed OUTLINE text (`fill="none"` + `stroke-dasharray`), not
a single-stroke tracing font. Checked 2026-12-06 in Chrome and LibreOffice's
vector SVG path, both drawn correctly; Microsoft Word itself has not been
checked (the PNG fallback covers a Word that cannot draw it). The YBShadowTracer
and Sassoon fonts are not used. Tests: `test:early-years-diagrams`,
`test:early-years-print`, `test:early-years-blocks`, `test:teacher-script`,
`test:paper-renderers-sync`, `test:assessment-shapes`, `test:ai-paper-blocks`,
plus `EarlyYearsBlocks.spec.jsx`.

### "Make a copy" copies the pictures too (2026-12)

`duplicateAssessment` (callable, `functions/assessmentCopy/`, pure rules in
`duplicateAssessmentCore.js`, `test:duplicate-assessment`) copies a paper the
caller owns. It runs on the server because a copy must OWN its Storage
objects: the `onAssessmentQuestion*` cleanup triggers delete a removed
question's blobs and spare only those a SIBLING in the same paper still shows,
so a copy sharing the original's files would lose its pictures when the
original was deleted. Every QUESTION image in our bucket is copied to
`assessment-images/{uid}/copies/{newId}/…` with a fresh download token. Images
on the paper document itself — passage pictures and the school logo — stay
SHARED: nothing ever deletes those, so sharing cannot blank either paper, while
a copied passage picture would be orphaned when the copy was deleted. Blobs
first, questions next, the paper document LAST; on any failure no new copy is
started, the ones already running are waited for, and everything written is
removed, leaving the original untouched. A teacher-named title gains " (copy)"; a generated one
stays `auto` so a copy retargeted to another term renames itself, and the
library marks it with a Copy chip (`copiedFrom`). Owner-only: someone else's
paper reads as not found.

**The orphan audit counts all of these as live** (`scripts/lib/liveImageRefs.mjs`,
`test:live-image-refs`). `audit-storage.mjs --orphans --delete` used to keep a
short field list of its own that missed stacked figures (`images[].url`),
passage pictures on paper/quiz documents and question-bank rows, so after the
7-day cutoff it would have deleted live pictures. It now takes question fields
from the triggers' own collector and also scans `assessments`, `quizzes` and
`questionBank`.

### Question-bank rows own their pictures (2026-12)

A bank row used to keep the image URL of the paper question it was captured
from, so deleting that question — or the author's account (`onUserDeleted`
sweeps `assessment-images/{uid}/`) — deleted the bank row's picture, a Master
Bank row's for every teacher; and a bank question inserted into a second paper
shared it too, so deleting it there took it from the bank and the first paper.
Now `questionBankImagesOnWrite` (`functions/questionBankImages/`, africa-south1,
pure rules in `bankImageOwnershipCore.js`, `test:bank-image-ownership`) copies
every picture a row shows into `question-bank-images/{bankId}/{attemptId}/` and
swaps the URLs inside the row's `data`, in a transaction so a concurrent edit is
kept. It reuses `duplicateAssessment`'s `copyBlobs`. **Each attempt copies into
its own folder** because Firestore may deliver one write twice: two runs on one
path would each think they owned the file, and the loser would delete the
picture the winner had just pointed the row at. It runs with `retry: true` and
gives up (logged) after a day — a failure must not be acknowledged, since until
the row owns its pictures, deleting the source question still blanks them. Four
rules hold it together:

- **Nothing deletes that prefix on the request path.** The paper/quiz cleanup
  triggers filter through `deletablePaths`, the prefix is not in
  `USER_KEYED_PREFIXES`, and a deleted bank row leaves its files — a paper
  question inserted from it may still show them. The orphan audit
  (`audit-storage.mjs`) scans the prefix and is what reclaims the unused ones —
  reading a bank row's pictures out of its JSON `data` (`bankRowPaths`), or every
  bank-only picture would look orphaned.
- **The rewrite is not re-reviewed.** Qix reviews any write to a pending row,
  so `shouldReviewQuestion(after, before, id)` skips a write
  `isImageOwnershipRewrite` proves only moved pictures. **The `imagesOwnedAt`
  stamp is not the proof** — an owner may write any key on their own row, so a
  teacher could stamp an edit and slip a new picture past review. The proof is
  the change itself, position by position: every changed picture went from a
  path the row did not own into `question-bank-images/{thisRowId}/`, a folder
  only the server writes, and nothing else changed. Anything it cannot prove is
  reviewed — a second review costs money, a skipped one leaves an edit unchecked.
- **Rows saved before this need the backfill**:
  `npm run backfill:bank-images:dry`, then `:live` (typed `OWN`). It runs the
  trigger's own function. A row whose original file is already gone keeps its
  broken URL and is counted.
- **Not covered:** a row captured and its source question deleted within the
  seconds before the trigger copies — the copy finds nothing and the URL stays
  broken.

### The Assessment Paper Studio's chrome: one tab row on top, nothing on the bottom (2026-12)

The studio had three view switches that each named the views differently (a
segmented "Builder / Preview / Key / Spec" row in the builder, a chip row the
preview and the spec table each drew again, and a floating bottom dock), and it
hid the website's own phone dock to make room for its own. It now has one.

- **`StudioTabs` (Build · Preview · Marking key · Spec table · Bank) is drawn
  ONCE, by the page**, above whichever view is showing — never by a view. Home
  has no tabs (no paper is open); it offers the bank as a button instead. The
  document bar's Back steps out one level: from a NEW paper to the studio's
  Home (the dock's old Home button), and from Home or a saved paper to the
  papers list.
  `StudioTopStack` wraps the document bar and the tabs in ONE sticky box and
  publishes its measured height as `--sv-top-stack-h` on the `.studio-v2` root,
  which the builder's toolbar pins itself under. One box rather than two sticky
  bars because the document bar's height is not a constant on a phone (a long
  title wraps). A new view must not draw view chips of its own.
- **Nothing of the studio's sits on the bottom edge**, so it is no longer an
  "immersive" route: `immersiveStudioRoutes.js` matches no path and the phone
  dock (Home · Register · Library · Assessments · Calendar) stays. Add is a
  button in the builder toolbar; AI stays under Tools. The phone header slides
  away on scroll-down and returns on scroll-up, so `MobileHeader` publishes
  `data-teacher-mobile-header` (`shown`/`hidden`) and `--teacher-mobile-header-h`
  on `<html>`, and the stack pins at `--sv-stack-top`: below the header while it
  shows, at 0 once it has gone. Do not pin a studio bar at a bare `top: 0`.
- **"N to write" is not "N to fix"** (`lib/paperProgress.js`). The chip used to
  count every blocking issue, so a template of fifteen blank questions opened
  on "95 to fix". A question with nothing in it (`isQuestionBlank`) is one
  question to WRITE; only issues on started questions, and paper-level ones,
  are to FIX. **Wording only: it gates nothing.** Save and every export still
  read `computePaperHealth` and the export-readiness gate, where a blank
  question blocks exactly as before.
- **A paper grows by "Add another question"** under the last block
  (`lib/nextQuestion.js`): the same shape as the question before it, in the
  same section; after a structured type (diagram, matching, word bank) the
  block picker opens instead. It appends even on the untouched starter paper,
  where `insertSectionAfter` would REPLACE the lone blank.
- **The `<button>` reset is `:where(.studio-v2 button)`, with no specificity.**
  As `.studio-v2 button` it outranked every single-class rule, so the shared
  `ActionMenu` and `ConfirmDialog`, the preview's zoom buttons and every
  utility-classed button (the Question Bank's, the bank nudge's) rendered as
  bare text inside the studio. A shared component now keeps its own styles
  there; do not re-add an element-level reset under `.studio-v2`.
- **A preview sheet is the page; `.sv-paper` inside it is not a second one.**
  `paperPages.css` hands the `.sv-paper` box (720px cap, 56/64px padding, its
  own shadow and 13.5px type) back to the mm-sized sheet, which already carries
  the document's margins and typography. The breaks are measured from the
  PRINT renderer, so a narrower, smaller-typed body filled each sheet
  differently from the paper it claimed to show.
- Smaller: `.sv-row-2` (Page setup) finally has a rule, so its pairs sit side by
  side; the block picker is small tiles, two per row at every width (the hint is
  the tooltip and stays in the markup for screen readers); the option "+ img"
  menu is left-aligned so it opens into the screen; the save badge's time is on
  a 24-hour clock; delete dialogs point at the Undo button, not Ctrl+Z.

Tests: `test:assessment-studio-chrome` (the CSS, as text — jsdom applies no
cascade), `test:immersive-routes`, `test:paper-progress`, `test:next-question`,
`StudioTabs.spec.jsx`, `AssessmentBuilderView.spec.jsx`, and the tabs arm of
`AssessmentStudio.spec.jsx`.

### Paper header designs: the current header is not one of them (2026-12)

A teacher can choose how the top of page 1 looks: the header the studio has
always drawn ("Current · Grey band"), or design **A · Classic lines**,
**B · Badge on the left** or **D · Bold subject** (C was dropped before the
build; the letters are the ones the designs were agreed under). Everything lives
in `src/utils/paperHeaderDesign.js`, which is pure and import-free.

- **`current` is not a design.** A paper that never chose one carries NO
  `design` key on its `header` / `learnerFields` blocks, so `PaperHeaderBlock`,
  `renderHeader` and `headerParagraphs` take the path they always took and the
  visual gate's baselines hold. `resolveHeaderDesign` returning `null` is that
  promise; the print window adds the design stylesheet only for a paper that
  chose a design, so the default document is byte-identical. Do not "tidy" the
  current header into the design system.
- **The current header's grey band prints (2026-12-20, owner's ask).** Print /
  Save as PDF fills `.banner-top` in `assessmentToPdf.js` with a flat `#ececec`,
  and the studio's own `@media print` keeps `.sv-paper-banner` the same grey
  instead of swapping it for a white masthead (#1283's June look choice). Flat,
  not the preview's textured marble, so it is light on ink; the body's
  `print-color-adjust: exact` makes the browser print it with "Background
  graphics" off. The band's padding is taken back from the subject's top margin
  and the code row's gap, so the printed header is as tall as before (vr-005
  must stay one page). Word draws the same band as one borderless table cell
  shaded `ECECEC` (`headerParagraphs`) — a cell, because LibreOffice leaves
  white gaps between shaded paragraphs. `#ececec` is declared as a fill in
  `monochrome.test.js`. Designs A, B, D and the covers still have no fills.
  The visual baselines were re-recorded for the band in #3244, a sweep after
  #3236 merged: only page 1 of each fixture changed, nothing else.
- **One description, two HTML renderers.** A design is a small tree of
  `{tag, cls, text, style, attrs, children}` nodes (`buildHeaderDesignTree`,
  `buildLearnerFieldsDesignTree`). The print window writes it with
  `headerTreeToHtml`; `PaperBlocks.jsx` walks the same tree into elements; both
  style it with the ONE string `HEADER_DESIGN_CSS` (in points — a preview sheet
  is real millimetres, scaled). The preview emits that string in a `<style>`
  beside the block, so it is NOT in `assessmentStudio.css`. Word cannot read
  either, so `assessmentToDocx.js` lays the same block fields out itself
  (`designedHeaderParagraphs`, `designedLearnerFields`). A new design is a tree,
  its rules in that string, and a Word branch — three places, all tested.
- **The name line belongs to the design.** B prints Name / Class / Date / Marks
  as one boxed row; D rules the lines and moves the marks into a box beside the
  title. So `buildPaperHeadBlocks` (split out of `buildPaperLayout`, which calls
  it) stamps the design on the `learnerFields` block as well and gives D's
  header its `marksBox`. WHICH fields show and what they are called is still
  `resolveLearnerFields` — a design only changes how they are drawn. With every
  field off a design draws nothing; it must not fall back to the standard rows
  (`designDrawsLearnerFields`).
- **Saved as one map, `headerStyle: {design, titleAlign, accent, showBadge}`**,
  beside `layout` on the assessment document; the studio form keeps the four as
  flat fields (`headerStyleFromForm` / `headerFormFields`). `firestore.rules`
  does not list assessment fields, so no rule changed. `mapAssessmentToForm`
  always sets the four, so a paper saved before designs existed opens on the
  current header rather than inheriting the last open paper's design.
  `showBadge: false` leaves the badge off the header in every design, the
  current one included, without deleting `schoolLogoUrl`.
- **The accent colours LINES only.** Text is always `#111` and no design fills
  a background, so a design prints the same on a black-and-white printer;
  `test:paper-header-design` holds the stylesheet to that and every accent to a
  7:1 contrast on white.
- **The test line and the subject are not editable in "Edit header".** They are
  `buildPaperTitle` and the paper's subject — the same values the library name,
  the spec table and the answer sheet read (§9, "one value, not four
  derivations"). The chooser shows them and points at the paper details.
- **The chooser** is `components/HeaderDesignSlide.jsx`, opened from the paper
  details form ("Change first page"). It edits a DRAFT of nine form fields
  and returns them in one `onApply`; closing it any other way changes nothing.
  Its thumbnails are the real header blocks drawn by `PaperBlock` on a scaled
  sheet, not pictures. Its own styles are `styles/headerDesign.css`. The badge
  comes from School details (`schoolLogoUrl`); the slide does not upload one,
  because that uploader lives in `features/teacherSettings` and a new
  cross-feature import is debt `test:import-boundaries` counts.

Tests: `test:paper-header-design`, the header-design arms of
`test:assessment-layout`, `test:assessment-pdf` and `test:assessment-docx`,
`PaperBlocks.spec.jsx`, `HeaderDesignSlide.spec.jsx` and
`AssessmentBlocks.spec.jsx`.

### Cover pages: one `cover` block, and the page break is its own (2026-12)

A paper's first page is its header (above) or a **cover page**: the school, the
test, the name lines and the instructions on a sheet of their own, with the
questions starting on page 2. Five covers, A to E, in
`src/utils/paperCoverDesign.js` (pure; imports only `paperHeaderDesign.js`).

- **Opt-in, and never on the marking key.** Saved as
  `firstPage: {kind: 'header' | 'cover', cover}` beside `headerStyle`; a paper
  with none is "header" and lays out exactly as before. `resolveCoverDesign`
  returns `null` in `scheme` mode whatever the paper asked for.
- **One block replaces three.** A paper with a cover gets ONE `cover` block
  where `header`, `learnerFields` and `instructions` would have been
  (`buildPaperCoverBlock`, built last and put first so it can read the sections
  and the question count off the blocks behind it — `paperCoverFacts`). Anything
  that looked for the `header` block must now fall back to the cover:
  `assessmentAnswerSheet.js` does, and `paperRenderersSync.test.js` lays the
  sync paper out both ways because no single paper emits every kind any more.
- **The same tree-and-one-stylesheet rule as the header designs**
  (`buildCoverTree`, `COVER_DESIGN_CSS`, drawn by `PaperCoverBlock` and by the
  print window's `case 'cover'`). Word has its own layout (`renderCover`), which
  ends in a `PageBreak` and does not push the instructions to the foot of the
  sheet.
- **The page break belongs to the cover.** Its root carries
  `break-after: page` — which the printer AND the pagination measurement read —
  so there is no separate `pagebreak` block to forget. It gets a `min-height`
  from the layout tokens (content height less 6mm) so it fills its sheet; never
  a `height`, and never `break-inside: avoid`, because a cover with long
  instructions must spill onto a second sheet rather than jump off the first and
  leave page 1 blank. `test:paper-cover-design` holds both.
- **Instructions are the paper's own General instructions, one per line**,
  numbered by the cover (a number or bullet the teacher typed is dropped). They
  are split BEFORE whitespace is collapsed (`instructionTextWithLines`). A cover
  with no instructions prints no instructions box. The only fixed wording is a
  "do not turn this page" line on covers A and E.
- **Cover E borrows a layout, nothing else.** It follows the shape of a national
  examination's front page; it must never print a council's name, crest,
  copyright line, paper code, serial number or barcode, and the test pins that.
- The line colour and the badge switch are the header's (`headerStyle.accent`,
  `showBadge`) and apply to covers too; the title position does not.
- **The chooser is the same slide** (`HeaderDesignSlide`, now "First page"): a
  "Header only / Cover page" switch, then the designs for that kind. Switching
  back to "Header only" keeps the remembered cover.

Tests: `test:paper-cover-design`, the cover arms of `test:assessment-layout`,
`test:assessment-pdf`, `test:assessment-docx`, `test:assessment-answer-sheet`
and `test:paper-renderers-sync`, `PaperBlocks.spec.jsx`,
`HeaderDesignSlide.spec.jsx` and `AssessmentBlocks.spec.jsx`.

### A picked picture is cropped before it is added (2026-12)

A picture a teacher picks from their phone gallery or computer for a
question, an answer option or a passage/map opens in
`components/PictureCropModal.jsx` first, and only "Use picture" sends it on to
the upload handler that took the raw file before (`onUploadImage`,
`onUploadOptionImage`, `onUploadPassageImage`). Cancel uploads nothing.

- **The three file inputs are the only entry.** QuestionBlock holds one
  `cropTarget` (`{file, option}`; `option` null for the question's picture) and
  wraps the `onUploadOptionImage` it hands McqOptions, so the answer editors
  stay stateless; PassageBlock holds its own. The camera, the picture bank,
  shapes and "Crop / resize / rotate" on a picture already in
  (`shared/components/ImageEditorModal`) are separate routes and unchanged.
- **The whole picture passes through untouched.** The box opens on the whole
  picture; using it as it is hands on the ORIGINAL File (no second JPEG pass).
  A real crop is a white-backed JPEG (0.9) no larger than 1600px on its long
  side — the upload path then shrinks it again as it does every picture.
- **Free or Square.** A square is square in the picture's pixels, so the
  geometry takes the picture's aspect; it is pure in `lib/pictureCrop.js`
  (`test:picture-crop`). The quiz editor's `cropGeometry.js` is a different
  feature's free-only crop and is not imported here.
- **Portalled into `<body>` inside its own `.studio-v2` wrapper**
  (`.sv-crop-root`, `styles/pictureCrop.css`) so the studio tokens and Night
  apply and no transformed ancestor can trap the fixed overlay. React still
  bubbles a portal's events up the component tree, so the overlay stops clicks:
  an option row marks itself correct on click.
- A picture the browser cannot draw (a HEIC on a desktop browser) offers
  "Add as it is".

Tests: `test:picture-crop`, `PictureCropModal.spec.jsx`,
`AssessmentQuestionBlock.crop.spec.jsx`.

### The Question Bank is a view of the Assessment Paper Studio, not a page

There is no `/teacher/question-bank` page any more (2026-08). A bank you could
search but not insert from made teachers copy questions out of it by hand, so it
moved to where papers are built: a **view inside the studio** (`?view=bank`, the
"Bank" tab of the studio's view tabs, and a "Question bank" button on its Home)
and a **drawer/bottom sheet** over the builder.
The old route is a redirect that carries its whole query string across, and
`bankFiltersFromParams`/`bankFiltersToParams` (`questionBankDeepLink.js`,
`test:question-bank-deep-link`) make "the filters were preserved" checkable
rather than claimed. The dashboard tile, sidebar entry, workspace tile and
all-tools card are gone.

- **One bank UI, two frames.** `QuestionBankBrowser.jsx` renders both — same
  search, same filters, same cards, same actions. `QuestionBankPanel` is the
  drawer shell (context-seeded from the paper's grade/subject/topic);
  `QuestionBankView` is the full-page frame. Before this there were two
  components, one with the full filter set and no way to insert and one that
  could insert but offered four filters. Filtering is entirely client-side over
  ONE cached fetch (`applyBankBrowserFilters` in `questionBankPanel.js`), so a
  keystroke costs no Firestore read and both surfaces share the cache entry.
- **Use never inserts silently (§2).** `questionBankPlacement.buildPlacementPlan`
  derives each section's type FROM ITS QUESTIONS (empty and mixed accept
  anything; True/False is its own family and is never folded into MCQ) and
  returns every insertion point numbered by the number the question would take —
  **including the incompatible ones**, disabled and carrying their reason, so a
  teacher looking for Q8 learns why rather than wondering where it went. No
  compatible section at all → the picker says so and offers to add one, which
  creates the Part and inserts in one action (an empty Part is not yet a
  position). Nothing is ever converted to fit. `test:question-bank-placement`.
- **Copy-on-insert (§3).** `buildInsertedQuestion` deep-clones and stamps
  `sourceQuestionId` / `sourceBank` / `insertedAt` / `sourceVersion` (plus the
  legacy `sourceBankId`), strips in-paper identity so a stale `localId` cannot
  collide in the number map, and arrives unlocked/unedited. Use creates ZERO
  bank documents; the only bank write is the atomic `usageCount` increment.
  Provenance enables a future "update from bank" and implies nothing automatic —
  nothing reads it back. **Editing a Master-Bank question forks it** into the
  teacher's own bank first; the shared record is never written to.
- **The insert is a subcollection add, not an array rewrite.** Questions live in
  `assessments/{id}/questions/{qid}`, one doc each. `test:bank-insert-writes`
  scans for the shape — `arrayUnion`, a written `questions:` field, or any
  Firestore call inside `insertBankCopyAt` — because a behaviour test cannot
  tell "inserted one question" from "overwrote the other twenty-nine with one",
  which is the historical zero-question wipe. The guard proves it can fail.

### The words a paper is allowed to use (§4.1)

`src/config/paperTerminology.js` is the single declaration of the Zambian
classroom vocabulary a paper may print — numerator/denominator/lowest terms,
dividend/divisor/quotient/remainder, place value, "Show your working" — so a
generator prompt, a validation message and a printed instruction all draw the
same word for the same idea. Three rules make it more than a word list:

- **Graded by level, twice.** Keyed to the band's existing `instructionFormality`
  (`spoken` → `examination`), so the ladder is declared once in
  `assessmentBands.js`. Both the instruction verbs AND the vocabulary topics are
  graded: a Nursery paper gets "Work out"/"Share equally" and is never told what
  a denominator is, because offering a term to the model is how it reaches the
  page. A Form 4 paper gets "Express your answer in its lowest terms".
- **The curriculum picks its own word.** CBC teaches `regroup`, OBC's materials
  say `borrow`; neither is hard-coded. `normalizeCurriculum` accepts every
  spelling already in the repo (`cbc`/`obc`/`previous`/`2023`/`2013`) so no
  caller needs to know which its neighbour uses.
- **Our machinery is never printed.** `FORBIDDEN_ON_PAPER` (MathML, LaTeX, SVG,
  raster fallback, render node, model output, validation schema, question
  payload) is both a prompt instruction and a post-render check — being told not
  to do something isn't the same as not having done it. Checked against the
  RENDERED `.docx`, not source, because every one of those words appears
  legitimately in the exporters' own identifiers; `test:paper-golden` also proves
  the check catches a real leak, so it can't be decoration.

`functions/` gets the DATA as generated JSON (`npm run sync:paper-terminology`,
staleness + directive-parity guarded by `test:paper-terminology-mirror`); the
directive builder lives server-side, following `buildBandDirective`.
`generateAssessment` renders it at call time, so correcting a word is a config
edit rather than a prompt-version bump.

### Four renderers, one paper — and formulas without JavaScript

`assessmentPaperLayout.buildPaperLayout()` returns typed, rendering-agnostic
blocks that the in-studio preview, the PDF print window and the DOCX export all
walk, so the three cannot drift. Two things about that pipeline are easy to get
wrong:

- **The preview and the exports render maths differently, on purpose.** The
  preview draws KaTeX live (with `mhchem`, so `\ce{}` works). The print window
  and Word run no JavaScript, so `safeRender.flattenMathNodes` replaces every math
  node before those two ever see the paper. Whatever it leaves behind IS the
  formula on the printed page — it emits text plus real `<sub>`/`<sup>` elements,
  which the print window draws natively and `assessmentToDocx`'s walker turns into
  Word superscript/subscript runs (a fraction's two numbers are raised and lowered
  runs at 80% size).
- **`src/utils/paperContentModel.js` is the only parser of paper rich text.** The
  blocks were already shared, but the CONTENT inside a block travelled as an HTML
  string that each renderer parsed back — `assessmentToDocx` carried a full DOM
  walker of its own. The layout now parses once (`textNodes` / `optionsNodes` on
  each block) and the exporters MAP typed nodes. Node vocabulary: `paragraph`,
  `verticalArithmetic`; inline `text` (with bold/italic/underline/strike/sup/sub
  marks), `fraction`, `numberBase`, `break`. `contentToHtml` round-trips (its
  output re-parses to the same model) and `contentToPlainText` feeds search/alt
  text. A test in `paperContentModel.test.js` fails if `assessmentToDocx.js`
  starts reading `tagName`/`classList`/`data-*` again. Each structured maths node
  is recognised through ONE exported selector + attribute reader
  (`FRACTION_SELECTOR`/`readFractionAttrs` in `MathFraction.js`, and the twins in
  `NumberBase.js` / `VerticalArithmetic.js`), shared by the editor, the print
  hydrator in `safeRender.js` and the content model — they disagreed until
  2026-07, when a fraction stored in the `data-math-fraction` spelling reached
  Word as the bare characters "12". Pinned by `paperContentModel.spec.js`.
  **`textHtml` stays generated by `richTextToPaperHtml`, not by the model**, and
  that is now a measured decision rather than a deferral: the model's vocabulary
  has no lists, headings, blockquotes or code, so serialising it back to print
  HTML would strip bullets and numbering from every printed paper. A test records
  each unsupported construct. Closing §4.1's other half means extending the model
  first, which changes the printed page and wants the print CSS reviewed with it.
- **`src/utils/latexToUnicode.js` is the only LaTeX→text converter.** It parses
  (brace-aware `\frac`/`\sqrt`, mhchem's coefficient-vs-subscript rule) rather
  than pattern-matching; the regex version it replaced silently dropped the bar of
  any fraction with a braced numerator and had no `\ce{}` handling at all.
  `latexToReadableText` in `quizRichText.js` now delegates to it.
- **Word gets real equations for stacked maths (§4.2).** `flattenMathNodes` keeps
  the source LaTeX on the element as `data-tex`; the content model carries it as a
  `math` node alongside the already-flattened printable fallback; and
  `assessmentToDocx` builds genuine OMML (`<m:oMath>`/`<m:f>`/`<m:rad>`/`<m:sSup>`)
  via `latexToMathTree`. Only two-dimensional constructs qualify —
  `needsEquation()` keeps chemistry and inline powers as ordinary runs with real
  sub/superscript, because Word renders those perfectly and a teacher can still
  edit them as text. Any construct the tree does not model, or that throws while
  building, falls back to the linear text form: never a silently dropped formula.
- **Library diagrams reach Word as VECTOR (§4.2).** The catalog shapes are drawn
  as SVG and the preview and print window both use them as SVG; Word was the one
  renderer getting a flattened bitmap, so the only figure on the paper that is
  vector all the way down was the one printing with resampled edges.
  `svgImageRun` embeds an SVG part with the high-DPI PNG as `docx`'s required
  `fallback` — Word 2016+/LibreOffice draw the vector, older builds draw the
  raster we already produced, so the worst case IS the status quo. **Pass the SVG
  as BYTES**: `docx` treats a string `data` as base64 and throws on markup, which
  the fallback would swallow. The labelled-photo composite deliberately stays
  raster — its SVG inlines the photo as a data URI, which is where Word's SVG
  support is least dependable.
- **The band's minimum figure size is enforced, not just declared (§4.2).**
  Phase 2 gave every band a `minFigureSizeMm` (45mm at Early Childhood → 30mm at
  senior secondary) and only the generator PROMPT read it. `src/utils/figureSizing.js`
  now makes it a floor the teacher's width preset cannot go under, resolved per
  document from `seedBandForLevel` (published defaults — an export must not block
  on a config read). The page always wins over the floor; a figure the column
  cannot fit reports the shortfall via `figureSizeWarning` rather than
  overflowing. Everything is in CSS pixels because that is what BOTH consumers
  take — the rasteriser and `docx`'s ImageRun (9525 EMU/px). Using points there
  under-applies the floor by a third.
- **`src/utils/figureLabelLayout.js` decides where a figure's labels sit** — the
  preview, the print window and the Word overlay all call `resolveFigureLabels`,
  so a label separated in one is separated in all three. It de-collides labels
  that would print on top of each other, and anchors each leader line on the
  pill's EDGE facing the part rather than its centre (the line used to run out
  from under the label and strike through the text). The rule that makes moving
  a label safe: a label with no leader names the part it SITS ON, so one the
  resolver had to move grows a leader back to where it was authored — otherwise
  de-collision silently relabels the diagram. Positions come back normalised
  0–1, resolved against a nominal A4-column figure box, because each renderer
  draws its own pill size but they must all agree on placement.
  `resolveAnswerKeyLabels` builds §4.3's twin figure from the same source: the
  learner gets numbered markers, the marking key gets those same markers plus
  the part names in green. Correspondence is the point, so the markers are
  resolved exactly as the learner's copy resolves them and then passed to the
  names as immovable `anchors` — a name can never shove a number off its part.
  Every renderer gates this on `block.showAnswer`, and each has a test that the
  learner copy carries no answer text.
- **`src/utils/monochrome.js` + `test:monochrome` keep the paper printable in
  black and white.** Most Zambian schools print monochrome and photocopy the
  master, so luminance — not just colour — decides whether a learner can read
  the sheet. The test SCANS the three renderers for every hex they print in and
  checks each against a declared role (`text` 4.5:1, `largeText`/`line` 3:1,
  `background` checked from the other side). An **undeclared** colour fails the
  test, so adding one means saying what it is for and CI answers whether it
  survives the printer — a hand-kept list would have drifted immediately. This
  caught `#ccc` borders printing at 1.6:1 (invisible once photocopied) and
  `#999` rules at 2.85:1; all rules are now the one declared `#888888`.
  Its companion **`src/utils/figureContrast.js` checks the ink we DON'T choose** —
  the pixels of a generated or uploaded figure. The failure it looks for is
  narrow on purpose: not "is this colourful" (a colourful figure whose colours
  differ in lightness prints fine) but two prominent regions that differ in HUE
  and not in luminance — a red artery beside a blue vein — which the printer
  merges into one grey. The Word export samples each figure on a 64px canvas and
  the studio warns the teacher before they run forty copies; the figure is still
  embedded, so this is advisory. Verdicts are `ok` / `colour_dependent` / `flat`
  / **`unknown`** — a sampling failure is never reported as a pass.
- **`src/utils/paperGolden.test.js`** (`test:paper-golden`) renders reference
  papers all the way to a real `.docx`, unzips it and asserts against
  `word/document.xml`. It is the net for "looks right in Preview, breaks in Word",
  and also pins that a learner copy never carries the marking explanation and that
  the download is a ZIP/WordprocessingML file rather than an MHTML blob.
- **Keep-together** (`KEEP_WITH_NEXT` in `assessmentToDocx.js`) is applied only to
  headings, question stems and figures. `keepNext` on every paragraph chains the
  paper into one unbreakable block and Word pushes it to a fresh page.

NOTE: `quizRichText.js` also carries a SECOND, CDN-loaded KaTeX (jsdelivr, no
mhchem) used by the quiz editor's `QuizRichText.jsx` — not by the assessment
paper path. It is a runtime external dependency and a known gap.

### One copy of the export rules — `functions/shared/assessment`

The rules that decide whether a paper may leave the building live in ONE package
that the React app and the Cloud Functions export callable both import — not two
implementations kept in step by code review (#1977). Read
[`functions/shared/README.md`](functions/shared/README.md) before touching it.

- **Why it sits under `functions/` and not at the repo root.** `firebase.json`
  sets the functions `source` to `functions`, and the CLI uploads only that
  directory. A root package would exist on a developer's machine and be absent at
  runtime; the usual fix — sync it in at deploy — buys the worst failure
  available here, a stale copy with the server enforcing yesterday's rules while
  the studio enforces today's, silently. `src/` reaches it by relative path.
- **The files in `src/utils/` with these names are re-export shims and nothing
  else** — `unresolvedFigures.js`, `assessmentExportGate.js`,
  `comprehensionGrouping.js`, `fillBlanks.js`, `questionType.js`. Each carries one
  instruction: **DO NOT ADD A RULE HERE.** `test:shim-guard` fails if one grows a
  function body, a branch, or a constant with a rule in it — that is the quiet way
  the fork comes back (someone opens the file the studio imports, adds a condition
  where the bug appeared, and the server never sees it).
- **If a change decides whether a paper may be downloaded, printed or exported**
  — a new completeness check, a new blocking classification, a change to the words
  a teacher reads, a new figure requirement — it goes in this directory. Not in
  `src/utils/`, not in `functions/assessmentExports/`, not in a component. There
  is **one** diagram catalogue (`diagramCatalogCore.js`) and it is here; do not
  add a second one for the server.
- **The import contract.** These modules must not import React, DOM APIs
  (`document`/`window`/`canvas`/`DOMParser`), Firebase client or admin SDKs,
  `docx`, KaTeX, any browser exporter, or anything from `src/`.
  `test:shared-assessment-neutral` fails the build if they do. Cloud Functions is
  CommonJS and this package is ESM, so the server reaches it with `await
  import(...)` **inside the async handler** — never a top-level `require`.
- **Identity comes from the adapter, never from the question.**
  `assessmentValidationCore` is handed `{ question, identity, number }` and never
  looks for `localId` itself, because the two callers know different things (live
  studio: editor-minted `localId`; saved paper: the Firestore doc id or its
  printed position). `number` is always display order, so a stored question with
  no `localId` still yields *"Question 3 is not finished"* rather than a blocked
  paper whose message names nothing.
- **What deliberately stays out:** editor-only concerns in
  `src/utils/quizValidation.js` — the pre-publish checklist summary, "image still
  uploading" flags (live state a saved paper cannot have), and Part membership (an
  authoring construct). `collectQuizIssues` calls into the package for everything
  that blocks an export.

**The server gate is not advisory.** `functions/assessmentExports/exportReadiness.js`
runs the same modules on every export request and reads **nothing** the client
asserts — not `ready`, not `allowUnresolvedFigures`, not a precomputed verdict.
Before #1977 the only content check on the server was "has at least one question",
while every other rule lived in the browser; the studio's own library autosave
files incomplete papers to Firestore regardless of error count, so papers failing
those rules demonstrably exist to be exported. Tests: `test:shared-rules`,
`test:shim-guard`, `test:shared-assessment-validation`,
`test:shared-assessment-neutral`, `test:server-export-readiness`,
`test:export-blocking`, `test:export-gate`, `test:unresolved-figures`.

### The page count is measured, not estimated (Print/PDF only)

`Math.ceil((questionCount + totalMarks * 0.4) / 8)`, printed to teachers as
"Est. 3 pages · A4", was arithmetic on the question count — blind to a diagram, a
passage, a table, a teacher's page break, or twenty ruled answer lines. It is gone
(#1978). The replacement measures.

- **`paperPaginationMeasure.js`** (browser-only) renders `buildPrintableHtml` —
  *the same function the print window is handed*, same stylesheet, same `@page`
  rule, same flattened maths — into an iframe sized to the A4 **content box**, and
  reads back real block heights. Two non-negotiables: the iframe is
  `visibility: hidden` and off-screen, **never `display: none`** (a display:none
  subtree has no layout, every height reads zero, and that paginates to one page
  and looks like a working answer); and fonts must be ready before anything is
  read, or the measurement is taken against fallback metrics and is wrong by a
  line here and there — the kind of wrong that moves a page boundary without ever
  looking broken.
- **`paperPaginationCore.js`** (pure, no DOM) flows those measured heights into
  real A4 page boxes under the stylesheet's declared fragmentation rules. There is
  no browser API that reports where the engine fragmented a document, so the flow
  is simulated from the same inputs the engine uses.
- **Hard scope boundary: this is the BROWSER print/PDF page count and must never
  be presented as the Word one.** Word paginates with its own engine, font metrics
  and widow/orphan rules. `.docx` exports carry no page count from this module,
  and `printPdfReadiness` is consulted by the Print and PDF routes only — the Word
  route reads the base readiness and nothing else. There is a test for that,
  because it is exactly the kind of thing a later refactor tidies into one gate.
- **`printableModel.js` — one object, fingerprinted AND measured.** The hook used
  to fingerprint passages/parts/pagebreaks while handing the measurement only the
  assessment and questions, so editing a passage marked the count stale and then
  re-measured a document without the edit — a "fresh" answer identical to the
  stale one. Now one canonical object is both fingerprinted and rendered, and
  `assertMeasurable` refuses a caller that measures something else. Identity is a
  hash of the whole model, not a summary of lengths and counts: "IIII" and "WWWW"
  are the same length and half a line apart.
- **`usePaperPagination.js`** runs idle → measuring → ready, going **stale** on
  edit rather than keeping the old number on screen (a count for a different
  document is indistinguishable from a current one). The in-flight token is
  cleared when the paper *changes*, not when the next measurement *starts* —
  otherwise a measurement already in flight for the old paper resolves during the
  debounce window and writes itself back as confidently `ready`.
- **`printPdfReadiness.js`** is a second, stricter layer over
  `buildAssessmentExportReadiness`. The base gate answers "is this paper
  finished"; this answers "does it come out of a browser correctly" — a blank
  trailing sheet, a question split across a page turn, a diagram printing away
  from its stem, a table clipped at the right edge. **"Not yet measured" blocks
  rather than allows** (a paper whose layout is unverified is one we know nothing
  about; letting it through because no problem was *reported* is treating a failed
  check as a pass), and clears itself within about a second.
- **`paperHealth.js`** folds the studio's now-four quality surfaces into one
  verdict the `PaperHealthModal` renders and the Save/Export buttons key off:
  `blocked` (a correctness blocker — no route out of the studio) ▸ `print-blocked`
  (the paper is correct, the browser layout is not — #1982 made printability its
  own classification precisely because it blocks the browser routes and not Word)
  ▸ `attention` ▸ `ready`.

Tests: `test:paper-pagination`, `test:printable-model`, `test:print-pdf-readiness`,
`test:paper-health`, `test:export-readiness`, plus `usePaperPagination.spec.jsx` /
`paperPaginationMeasure.spec.jsx` / `PaperHealthModal.spec.jsx` under Vitest.
Background: [`docs/architecture/pagination.md`](docs/architecture/pagination.md).

### The visual gate's baselines are recorded by CI, never by hand (§4.6)

`scripts/visual/` renders the fixture papers through Chromium and LibreOffice and
compares them to committed baselines under `tests/visual/baselines/`. Three
things about operating it:

- **Never record a baseline locally.** `baselineIdentity` keys each one to the
  renderer versions and font digest that drew it, and `assertComparableEnvironment`
  rejects a baseline recorded anywhere else — so a hand-committed one is dead
  weight CI will never match. Both writers are `workflow_dispatch`-only and both
  open a draft PR: `visual-baseline-bootstrap.yml` records baselines that do not
  exist, `visual-baseline-update.yml` replaces one that does (naming its fixture,
  its family and why). The refusal to overwrite from a bootstrap is a rule in
  `gateCore.planBaselineBootstrap`, not a convention.
- **The gate reports red until the baselines exist**, and that is correct rather
  than broken — `runVisualGate.mjs` never creates a baseline from a comparison
  run, so it cannot approve its own first render.
- **`workflow_dispatch` only resolves on the default branch**, so neither writer
  can be dispatched from a feature branch. A PR that adds or changes fixtures
  merges first (red), then the bootstrap runs from `main`.

**Exactly one check from this workflow is required on `main`: `Visual regression
gate`** (2026-07-27, #1979 — it was non-required while the baselines were being
recorded). The other two jobs must NOT be required, and the reason is the whole
design:

- **A path filter cannot be a required check.** `visual-regression.yml` used to
  be `paths:`-filtered, so it never started on an unrelated PR — and a check that
  never runs is *missing*, not passed, so branch protection would hold every
  README typo open forever. The classification therefore moved INSIDE the
  workflow: it starts on every PR, decides whether printed output can be
  affected, and reports one check either way. The expensive render still only
  runs when it can matter.
- **`scripts/visual/printAffectingPaths.js`** owns "can this file change a
  printed paper". It errs WIDE on purpose — a false positive costs eight minutes
  of CI, a false negative ships a changed paper behind a green gate — and it is
  an optimisation, never a guarantee (an indirect dependency can always be
  missed, which is what `force` on the manual dispatch is for).
- **`scripts/visual/gateVerdict.js`** owns the pass/fail verdict, as a tested
  module rather than an `if:` expression, because every way this can be wrong is
  quiet. It passes only when the scope job resolved AND either the render
  succeeded or it was skipped *because the scope proved printed output cannot be
  affected*. A skip for any other reason — cancelled run, failed dependency, an
  edited `if:` — is absence of evidence, and absence of evidence fails. The gate
  job runs `if: always()` so it always reports under a stable name.

Tests: `test:visual-paths` (`printAffectingPaths`), `test:visual-verdict`
(`gateVerdict`), `test:visual-gate` — the scope job runs them before its own
classification is trusted. See [`docs/visual-regression-gate.md`](docs/visual-regression-gate.md).

### AI request locking + idempotency (rollout in progress)

The shared service that stops one intentional AI generation from becoming two provider calls, two saved documents, or two usage charges (double-click, rapid tap, rerender, refresh, timeout retry, or a second tab). Two layers:

- **Frontend lock** — `src/hooks/useAiOperationLock.js` (pure decision logic in `aiOperationLockCore.js`). A synchronous `useRef` claims a module-level lock keyed by an operation-specific `lockKey` (e.g. `assessment-studio:create-paper:generate-full`) *before* any `await`, so a second click in the same tick is refused — React `status` state alone updates too late to catch this. It also mints a `crypto.randomUUID()` idempotency key per logical request, persisted in `sessionStorage` so a page refresh mid-request reuses the SAME key (never mint a fresh one just because the client timed out) while a genuinely different request (changed inputs → different fingerprint) gets a fresh one. Cross-tab awareness is advisory only (`BroadcastChannel`), never load-bearing.
- **Backend service** — `functions/aiOperations.js` (pure decision logic in `aiOperationsCore.js`), modelled on `subscriptionActivation.js`'s status-guarded transaction and the `paymentLocks/{uid}` lock-doc pattern in `paymentInitiationCore.js`. `reserveAiOperation()` atomically `tx.create()`s `aiOperations/{idempotencyKey}` (userId server-derived, never client-supplied); a duplicate reservation resumes a `completed` result, refuses to restart a `processing` one, retries a `failed`+`retryable` one with backoff, and rejects the same key reused with a different input fingerprint (`IDEMPOTENCY_KEY_REUSED_WITH_DIFFERENT_INPUT`). `completeAiOperation`/`failAiOperation` settle the record; usage (`usageMeter.assertAndIncrement`/`refundGeneration`) is called at most once per key because those early-return paths short-circuit before it's ever reached.

**Rollout status** (2026-12-01). The authoritative count is `npm run test:ai-generator-inventory`, which fails if this section drifts from the source — read its output, not this paragraph. **14 of 30 generators are migrated, none partial, 16 unmigrated.**

- **Migrated** means the reservation is unconditional, so a request with no idempotency key is *refused*, and the result document is `aiGenerations/{idempotencyKey}`: `studioLessonPlan` (the Lesson Plan Studio's own callable), `reviseLessonSection`, `generateAssessment`, `regenerateAssessmentQuestion`, `generateSbaTask`, `generateSecondarySbaTask`, `generateWorksheet`, `generateHomework`, `generateRubric`, `generateSchemeOfWork`, `generateNotes`, `generateFlashcards`, `reviseQuestion`, `suggestAnswer`. The older "partial" state — a reservation guarded by `isValidIdempotencyKey`, so a keyless request silently took the unprotected path — no longer exists, and the inventory test fails if it comes back.
- **Unmigrated (16)**, by tier — these sit behind the pre-existing `status === 'generating'` button-disable guard alone, so a double-click or a second tab can still buy two generations: (1) the legacy `generateLessonPlan` callable and `generateLessonActivities`; (2) `generateQuiz`, `paperQuiz/explanationFns`; (3) `generateSlideNotes`, `noteInsights`, `noteSmart`, `studentAgents`; (4) the imports and OCR — `pastPaperImport`, `scannedQuizImport`, `noteImport`, `classList/extractClassList`; (5) the images — `generateDiagram`, `generateNotePictures`, `autoLabelDiagram`; (6) `suggestQuizAnswers`.
- **Out of scope for the contract:** 6 agents and 11 helpers (the inventory classifies each; they are not generators a user triggers).

Do not call a generator migrated because it *has* a reservation — a guarantee that disappears when the client omits a key is not a migration, which is exactly the "partial" state the contract now refuses.

Tests prove duplicate-provider-call/duplicate-write/duplicate-charge prevention on the keyed path (`generateAssessment.test.js`, `aiOperations.test.js`, `aiOperationsCore.test.js`, `CreatePaperModal.spec.jsx`, `HomeworkStudio.spec.jsx`, `useAiOperationLock.spec.jsx`).

The unmigrated set above is the documented next phase. Wiring one is mechanical: frontend, swap the raw callable call for `useAiOperationLock`'s `run()` wrapping it (see `CreatePaperModal.jsx` or `WorksheetGenerator.jsx`); backend, call `reserveAiOperation` before the provider call and `completeAiOperation`/`failAiOperation` after (see `generateAssessment.js`), and switch the result doc to `.doc(idempotencyKey)`.

### The AI agents (the internal "AI company")

Nine agents: Qix, Vex, Vigil, Marshal, Till, Echo, Bonga, Posta, Ledger. Roster: `src/config/agents.js`, mirrored by `features/companyHQ/lib/companyOrg.js` (`CompanyHQ.spec.jsx` holds them equal) and [`ORG.md`](./ORG.md).

**The draft-writing line was removed in 2026-12 on the owner's word**, with every agent that was off or whose report nobody read: Aria, Cala, Reva, Pubo, Gate, Quill, Compass, Dawn, Mendi, Rex and Anchor. Nothing writes, approves or publishes a lesson plan through `agentJobs` any more; `agentJobs` holds only the reports agents file about their own runs, and no client may create one. `runners/anchor.js` stays because Posta calls `runAnchor` to find quiet learners. Old jobs stay readable, and a draft still `awaiting_approval` can be opened and closed at `/admin/agents/jobs/:id`, never published. Marshal ignores a pause left on a removed agent (`REMOVED_AGENTS`).

An admin pauses an agent on `/admin/agents/:id`, which writes `agentControl/{agentId}.paused`; every scheduled agent reads it first (`isAgentPaused`). Nothing pauses an agent by itself. `opsHeartbeatCheck` (hourly) sends one ops alert when Vigil, Till, Marshal, Echo or Posta has had no successful run in its window (`HEARTBEATS` in `functions/opsHeartbeatCore.js`); a paused agent is not reported. A new scheduled agent needs a row there.

**Central Question Bank + Qix.** Whenever a teacher creates or imports a question, it lands in the `questionBank/{id}` collection with `reviewStatus: 'pending_review'`, and the `questionReviewOnWrite` trigger (**Qix**, `functions/agents/questionReview.js`, region `africa-south1`) reviews it in the background — the teacher never waits. **A question is banked once (2026-12-30).** Publishing a quiz or saving a paper sends all its questions, which filled the review page with copies. `captureQuestionsToBank` now sends only what the owner's bank does not hold (`captureKey`, checked with counts, so nothing is downloaded), and names the quiz or paper question it came from (`sourceRef`). On arrival `settleRepeat` (rules in `functions/agents/questionRepeatCore.js`, `test:question-repeat`) puts an exact repeat away as `merged`, and an EDITED question updates its own row, which is reviewed again, so a corrected answer replaces the wrong one instead of waiting as a possible duplicate. Pictures are compared by the upload they came from, and a question with pictures never goes to the words-only test. Qix then runs deterministic dedup (`questionDedupCore.js` exact/near-text + `questionEmbeddingCore.js` semantic via `openaiEmbeddings.js`) against sibling questions; an exact/near hit short-circuits with **no model call** and links to the original. Otherwise it runs an Anthropic Haiku review (tool-forced structured output) scoring quality + curriculum/grade fit and recommends approve / needs_admin / reject — fail-closed to `needs_admin` on any error, so nothing reaches the **Master Bank** without a clean pass. Verdicts surface in `/admin/question-review` (`QuestionReviewQueue.jsx`). Circuit breaker: `agentControl/qix.paused`. Qix does **not** write to `agentJobs` (per-question volume would drown the feed). Opt-in auto-approve of clean passes into the Master Bank is gated per the review UI. **With the switch on, the waiting list clears itself (2026-12-29):** `questionReviewSweep` (`functions/agents/questionSweep.js`, rules in `questionSweepCore.js`, `test:question-sweep`) runs every 30 minutes. Free steps first: it shares what was not rejected and scores 70+ on answer and accuracy, and merges a question only when its words, choices, answer AND the contents of its pictures (Storage hash) match one in the shared bank; the trigger's duplicate test compares words only, so every "Which one comes next?" picture question looks alike to it. What is left is read by Haiku (beside its lookalike), and a doubted answer goes to a stronger model that is not shown the marked one. Anything not confirmed becomes `private_saved` with `autoReview.reason`, never shared and never deleted; "Questions the checker did not share" on the page lists them. It makes at most 120 AI checks a day and none once half the month's AI ceiling is used (`LIMITS`). Its state is `agentControl/qix.sweep`. The trigger no longer auto-approves an answer the checker doubts. The "Pictures" box there (`PicturesPanel.jsx` → callable `openBankPictures`, `functions/questionBankImages/openPictures.js`, `test:open-bank-pictures`) opens the picture copies made from 6 to 30 December 2026: `copyBlobs` put the download token one level too deep in `File.copy` (its `metadata` option is the custom metadata itself), so every bank copy, and every "Make a copy" paper's, answered 401. It counts first and changes only the file's label. **A question keeps what it shares (2026-12-30).** A map, picture or passage above a group of questions sits on the paper (`passages[]`), so the bank lost it. `withSharedParts` (`src/utils/bankSharedPart.js`) now puts it on each question as `passage`: an object, or `null` for "known to have none". A row with NO `passage` key is an older one that may have lost it: `knowsShared` (`questionSweepCore.js`) keeps it out of every comparison (Copies, the sweep, arrivals), and the sweep leaves it for a person. The same box finds the lost part in the owner's papers (`sharedPartsCore.js`: rows saved in the same moment came from one paper; anything uncertain is left alone; `test:bank-shared-parts`), counts first, and can be undone. "Use" in the studio puts such a question in as a passage block (`insertBankSection`). The "Copies" box there (`CopiesPanel.jsx` → callable `tidyQuestionBank`, rules in `functions/questionBankTidy/tidyCore.js`, `test:question-bank-tidy`) clears copies already waiting: it counts first, keeps one of each (a shared one always wins and is never put away as a copy), marks the rest `merged`, and keeps `tidy.was` on each row so the last clean-up can be undone. The same question with two answers marked is never merged by itself; a person chooses the right answer. The "Topics" box (`TopicsPanel.jsx` → callable `questionBankTopics`, rules in `functions/questionBankTopics/`, `test:question-bank-topics`) suggests a syllabus topic for every question with none: Grade 7 and the grades it tests from the old syllabus, Forms from the new one, Grades 1 to 6 from both, the Special Papers by the kind of question (`topicCues.js`). With the topic comes the grade it is TAUGHT in, in each syllabus (`topicGrade: {old: 'G7', new: 'G6'}`, `topicGradeCore.js`, cues in `gradeCues.js`; shown by `src/utils/topicGrade.js`): a Grade 7 paper also asks Grade 4 to 6 work. It is `''` where the question does not settle it, the question's own `grade` never changes, and a person can pick it. A topic's other names in the later grades go in `SAME_IN_NEW` / `SAME_IN_OLD`: a name only Grade 3 uses ("Drawing and Colouring") once gave 47 Grade 5 and 6 questions Grade 3. It uses no AI; Claude is asked only about what is left, only when an admin presses the button, and may only copy a topic from the list. Only what a person saves is written, never over a topic that is there, and the last filing can be undone. **A marked answer can be corrected there.** "Change the answer" is under every question on the page (`BankQuestion.jsx`, `AnswerEditor.jsx`), and the "Answers" box (`AnswersPanel.jsx`) finds the wrong ones; both use the callable `questionBankAnswers` (rules in `functions/questionBankAnswers/answerCore.js`, `test:question-bank-answers`). The check is BLIND: Claude works a question out without being told which choice is marked, a stronger model works it out again (also untold) before anyone is bothered, and only disagreements are shown. **It may correct an answer by itself** when the admin starts a run with "Correct the wrong ones for me" ticked, and only when BOTH readers, neither told the marked answer, chose the same other one at 85 or more (`bothSay`, `correctionOf`): never one a person settled, one with no answer marked, or one whose old marking guide it cannot replace. Everything else waits for a person, one press each. Such a change carries `answerCheck.fixed` (not `settled`: no person decided it) and the run's name in `answerBatch`; "Undo all" puts a whole run back. Nothing starts a run but an admin's press. The dialog says the most it can cost before it starts, and it stops at the month's AI ceiling. A question that lacks its picture, or has no `passage` key, is left out and counted, never judged. A change reaches every copy in the bank (not another teacher's private row), corrects the marking guide only when the person agrees, keeps who and what in `answerLog`, and can be undone. An answer a person settled (`answerCheck.settled`) is not doubted again, and `withCorrection` (`questionRepeatCore.js`) keeps it when the quiz sends its old one again. A quiz or paper holds its OWN copy of the question, so its answer is NOT changed; the page says so. "Clear the waiting list" (`clearReviewQueue`, `adminQuestionBank/lib/clearQueueCore.js`) is shown only while the sweep is off, paused or late. A question with no chosen answer is never auto-approved. A missing topic no longer lowers a score: Qix puts one in `aiReview.suggestedTopic`, and only a person files the question under it.

The **scheduled agents** run on schedules in `functions/agents/cron.js` (each writes an `agentJobs` rollup the `/admin/agents` dashboard surfaces — all are read-only/draft-only; the one agent that messages users directly is **Bonga**, the WhatsApp reply agent described below):

| Agent | Schedule | Job |
|-------|----------|-----|
| **Vigil** (`hourlyMonitor`, runner `monitor.js`) | hourly | checks pages/Firebase/images/quizzes + today's daily quiz per live grade (builds a missing one so no learner pays the self-heal, and escalates a THIN bank — the one thing self-healing cannot fix); on failure asks Haiku for fixes, emails + files a GitHub bug issue |
| **Marshal** (`hourlyAgentSupervisor`, runner `marshal.js`) | hourly | the watchdog-of-watchdogs: confirms every scheduled agent that writes a predictable rollup actually ran in its window, surfaces stuck jobs / tripped breakers / recent failures into a single company-health verdict for the `/admin/company` HQ (files an `awaiting_approval` job when something's wrong). Deterministic, no LLM |
| **Till** (`hourlyRevenueReconcile`) | hourly | re-queries Lenco for stale "pending" payments; finishes what a dropped webhook missed via the idempotent activation path |
| **Echo** (`supportTriage`) | every 2h | classifies + prioritises new feedback + public `contactMessages`, drafts replies (Haiku) — never sends. Skips child-safety reports (`isChildSafetyReport`): those are for a person |
| **Posta** (`emailAgentDailyDraft`, admin callable `manageEmailDrafts`, page `/admin/email-drafts`) | daily 08:00 | drafts welcome emails (signed up in the last 7d) and come-back reminders (learners quiet for 14–45d, found by `runAnchor`; teachers 14–45d after sign-up) into `emailDrafts`. **Nothing sends until an admin approves** — unless an admin has turned on `agentControl/emailAgent.autoSend` (Auto; default Manual). Under-18 learners (and learners with no `isMinor` flag) are never sent a welcome/reminder themselves: it goes to the parent, worded for a parent, at `guardian.contact` when the consent channel was email, else an active `parentLinks.parentEmail`; skipped when consent is `denied` or `guardian.emailOptOut` (set by the parent's own Stop link). Draft field `sendTo` is `parent`/`self`. Re-checks opt-outs and the recipient at send time (`recipient-changed` if the address moved); every email carries a one-click unsubscribe (`/api/email/unsubscribe` → `apiEmailUnsubscribe`). Deterministic templates, no LLM. **Personalised from the person's own ZedExams activity** (`functions/emailAgent/activityCore.js`, pure): learners — an unfinished published note (`noteProgress` + `lessons/{id}.title`), else a weak topic (`learnerTopicStats`, ≥4 seen and ≥40% wrong), else a streak (`learnerStats.longestStreak` ≥3); teachers — what they made with the AI tools (`aiGenerations` by `ownerUid`) and whether they keep a class register, giving one next step (a test for their plan, a plan for their test, the register, their library). One fitting next step per email, links only to zedexams.com; with no useful activity, or if the read fails, it drafts the general email. The draft stores `activity` (the hook) and `basedOn` (plain lines shown to the admin as "Why this email" on the draft card). **Write email** on the same page lets an admin write their own email (kind `custom`) to one learner/teacher or a group (all teachers, all learners, learners of one grade): saved as a pending draft, never sent by Auto, same re-checks (a `custom` email to an under-18 learner still goes to the child's own address and only with `guardian.consentStatus === 'granted'`) and unsubscribe; a group email is one draft sent 100 people per Approve press (`partial` until done; `emailDeliveries/{draftId}_{uid}` stops anyone getting it twice). **Holiday greetings** (kind `holiday`, `functions/emailAgent/holidays.js`, pure): three days before each Zambian public holiday, one group draft for all teachers and one for all learners (`holiday_{key}_{year}_{group}`, so never twice). Dates come from rules, not a typed list; the Easter weekend and Heroes' + Unity Day share one greeting each. Never sent by Auto, same checks as a `custom` group email, and once the holiday's last day has passed Approve refuses it (`holiday-over`) and the next run closes it |
| **Payment problem watch** (`paymentIncidentWatch`, admin callable `manageOpsIncidents`, page `/admin/payment-problems`) | every 15 min | reads the last 2h of Lenco `payments`; when failures whose reason does NOT look like the payer's (insufficient funds, wrong PIN, cancelled… — `functions/incidents/paymentIncidentCore.js`) reach 3 across 2+ people, or 6 failures across 3+ people with not one success, it opens ONE problem in `opsIncidents/{id}` (people under `/affected/{uid}`) and sends one `sendOpsAlert`; later failures join the open problem with no new alert. An admin presses "It's fixed" → the problem closes (`opsMonitorState/paymentIncidents.ignoreBeforeMs` stops the same failures reopening it) and Posta drafts one `incident` email per person (`incident_{incidentId}_{uid}`, so never two), to the parent for an under-18 learner, skipping anyone who has paid since. **`incident`, `paymentfixed` and `custom` drafts are never sent by Auto** (`emailAgentCore.NEVER_AUTO_KINDS`, enforced in `sendDraft`): each waits for Approve. "Not a real problem" closes it with no emails. Cloud Function errors are still `functionErrorWatch`'s job (it cannot tell who was hit, so it emails no learners). Kill switch `agentControl/paymentIncidentWatch.paused`. Tests: `test:payment-incident-core`, `test:payment-incidents` |

**Vex** is a synchronous callable from the quiz editor; **Qix** (see above) runs off its own `questionBank` trigger rather than `agentJobs`. **Ledger** (release notes) runs on a GitHub Actions **daily cron** (22:00 Africa/Lusaka) and **calls no model** — it assembles the changelog from commit subjects, so the workflow holds no Anthropic secret. Two things were fixed in 2026-08: it had been a silent no-op for months (`git log --merges` selects nothing on a squash-merged trunk, so it exited before its API call), and once fixed to walk `--first-parent` the model turned out not to be earning its keep — only 39% of commits carry a conventional prefix and 15 of those 21 were Dependabot, while the unprefixed 61% are already well-formed sentences, so it was paraphrasing good prose into different good prose. It now buckets what has a prefix, prints the rest VERBATIM under `Changed`, and collapses Dependabot to one line; the draft PR reports how many entries were classified versus merely listed. Invoke the `release-notes` subagent on a drafted section when a release actually wants polish. Rules + rendering are pure and tested in `scripts/agents/releaseNotesCore.mjs` (`test:release-notes`). There is no AI code reviewer or AI bug fixer; do not add a per-PR action that bills the Anthropic API without a cost decision. **Security Review** (`security-review.yml`, Anthropic's `claude-code-security-review` action) went opt-in in 2026-08: apply the **`security-review`** label to a PR to run it, or `workflow_dispatch` to re-run one; remove and re-apply the label to re-scan after a fix. Nothing else starts it, so an unlabelled PR costs nothing. `test:security-review-trigger` fails if an automatic trigger comes back or if the label in the workflow drifts from the one documented here.

**THE REPOSITORY IS PUBLIC AGAIN (since 2026-08-19).** It was private for one
day (2026-08-18 → 2026-08-19). Three consequences, and the reason the flip back
happened:

- **Actions minutes are FREE again.** Private billing is what forced the flip
  back: one CI run billed ~36 minutes across its ten jobs, so at the historical
  cadence (~30 runs/day) the 2,000-minute free allowance was exhausted inside
  two days, and every job account-wide then died in under 10 seconds against a
  $0 spending limit. On a public repository minutes are unmetered, so adding a
  job is a wall-clock decision again rather than a spend decision. **The Vitest
  sharding introduced while private (#2503) stays** — it is a straight
  wall-clock win at zero cost now, not a workaround.
- **Standard runners are 4-vCPU/16 GB again** (private drops to 2-vCPU/7 GB).
  That single change is what doubled CI: the Vitest job, the one that saturates
  every core, went 5m16s → ~13m40s and back. See `ci.yml`'s Vitest timeout
  comment — that job's wall time tracks the runner's core count and nothing
  else.
- **GitHub secret scanning and push protection are ON again.** They are free
  only on public repositories. `test:secret-hygiene` in CI is no longer the only
  backstop between a pasted key and `main` — but it is still the one that runs
  at commit time in spirit, so do not weaken it.

**`GITHUB_TOKEN` scopes: keep declaring them.** Every
`/repos/{owner}/{repo}/actions/...` endpoint is anonymously readable on a public
repository, so a job calling one is answered whatever its `permissions:` block
says. Privately the same call is 403 — which took production Hosting down for
two commits on the day of the private flip (`deploy-hosting.yml`'s "Wait for
Deploy Firebase run" step declared only `contents: read`, and being gated on
`firebase_changes.required` it failed only on pushes that also touched
`firestore.rules` / `firestore.indexes.json` / `functions/`, so runs #2160 and
#2161 looked like a new bug rather than a config gap of long standing).
`test:workflow-api-permissions` still fails the build if a workflow calls the
Actions REST API without granting `actions`, and it should: **an unstated
permission is not a grant, it is only unenforced while the repo is public.**
Going private again must not be able to break deploys a second time.

**Vulnerability scanning is automatic again.** `codeql.yml` (+
`.github/codeql/codeql-config.yml`, `test:codeql-scope`) was deleted when the
repo went private, because code scanning needs GitHub Advanced Security there
and the workflow failed to *start* on every PR — a permanently red check that
examines nothing is worse than no check. It is **restored** now that it is free
again. It is NOT a required check and must not become one: code scanning reports
against the whole repository, so a pre-existing alert unrelated to a PR would
block that PR. Read the Security tab; do not gate on it.

So the security surface is:

- **CodeQL** (`codeql.yml`) — automatic taint analysis on every PR to `main`,
  plus a Monday baseline refresh. Findings land in the Security tab.
- **`security-review` label** — Anthropic's reviewer (`security-review.yml`),
  opt-in per PR, complementary to CodeQL: it reads one diff and can reason about
  authorization semantics ("this callable never checks the caller's role") that
  taint analysis cannot. **Label anything touching auth, Firestore rules,
  payments, user input, or a new external surface.** Note it is triggered by
  `pull_request`, so a **fork** PR gets no secrets and the job cannot run — that
  is correct (it fails closed rather than leaking the key), but it means a
  contributor's PR is never AI-reviewed.
- **Deterministic CI** — `test:secret-hygiene`, `test:rules-text`,
  `test:storage-rules-text`, and the Firestore/Storage rules emulator jobs.
- **GitHub secret scanning + push protection** — free again, blocking a
  credential at push time.

**Public-repo hazard to keep in mind: fork PRs and issue triggers.** No workflow
uses `pull_request_target`, `issue_comment` or `issues`. **Keep it that way**: any new workflow
that runs on `issue_comment`, `issues`, or `pull_request_target` is reachable by
anyone on the internet and must carry an equivalent guard before it touches a
secret or gets `contents: write`.

The full agent roster (including departments + invocation modes) is the single source of truth in `src/config/agents.js`; keep it and [`ORG.md`](./ORG.md) in sync when you add one.

**Bonga** (`apiWhatsAppWebhook`, runner `functions/agents/runners/bonga.js`) is the one agent that talks to people directly. **It is OFF until an admin turns it on (`agentControl/bonga.enabled === true` and not `paused`; missing or unreadable means off), and then it serves parents and teachers only (owner, 2026-12-24).** While it is off nothing is answered or stored, except that the child-safety check still runs on every message. When it is on, it ASKS who is writing and the person answers with a number (1 parent, 2 teacher, 3 learner); `bongaAudience.js` reads the answer. Do not go back to working it out from free text: two versions did, and both let children through. An adult counts only from an answer to that question whose every word is known, or a whole "I am a parent" sentence ("Good morning teacher" is a greeting). It lasts one chat (20 quiet minutes end it, two hours at most) because phones are shared, and a message that might be a child's makes it ask again. A learner gets one fixed message with the site and Childline 116, and stays a learner for a day. The answer is saved in a transaction BEFORE anything is sent, and read again before each AI call and each reply; if it cannot be saved nobody is answered and Meta gets a 503. After a child-safety message the helper keeps quiet and forgets a parent's answer. Neither a learner's nor a stranger's words or name are kept. The switch is on `/admin/agents/bonga` (`startsOff` in `src/config/agents.js`). The Privacy, Child Safety and learner Help pages say that a person answers on WhatsApp, so change them BEFORE turning it on. The webhook's two Meta secrets are stored and bound (2026-12-27); it still refuses anything unsigned (docs/architecture.md). It's an `onRequest` webhook Meta calls on every inbound WhatsApp message. **Child safety comes first**: `handleUnsafeWhatsApp` (`functions/learnerSafety/childSafetyReport.js`, `test:whatsapp-safety`) checks every message and caption before the on/off switch, the API key and the model; a match gets the fixed Childline 116 reply and one urgent `child_safety` row in `contactMessages`, and its words never reach the model, the logs or `whatsappConversations`. **Ready answers come next and use no AI (owner, 2026-12-27)**: `functions/agents/runners/bongaAnswers.js` holds the menu (letters A to G, because 1 to 3 answer "who is writing?") and what a parent or a teacher is told about joining, prices, paying, a payment that has not opened, past papers and signing in. Prices and limits are read from `functions/plans.js` and `teacherPlans.js`; when the site changes, change the other sentences there too (`test:whatsapp-answers`). P, or asking for a person, files the next message in the Reports inbox (`functions/agents/bongaHandover.js`). When the number is also used by the WhatsApp Business app on a phone, a reply typed there keeps the helper out of that chat for 12 hours (`smb_message_echoes`). WhatsApp may leave out a sender's phone number, so a sender is a number OR a WhatsApp user id (`senderOf`). **The AI is a second switch, `agentControl/bonga.aiReplies === true`, off by default and with no button**; without it no words are kept in `whatsappConversations`. **Every question from a parent or teacher and its answer is a row in `whatsappChats`** (`functions/agents/whatsappChatLog.js`), read by admins at `/admin/whatsapp-chats` and deleted after 30 days by `tmpDownloadReaper`; /privacy states the 30 days, so change them together. It never holds a learner's or a stranger's words, and a number that turns out to be a learner's has that sitting removed. With it, a message no ready answer covers is classified (question / support / sales), Claude Haiku drafts a reply (`functions/agents/runners/bonga.js` is the pure, unit-testable brain; the model + Firestore I/O live in the webhook), and the webhook **auto-sends** the reply inside WhatsApp's 24-hour customer-service window via `metaWhatsApp.sendWhatsAppText`. Safety rails: the `X-Hub-Signature-256` HMAC is validated against `META_WHATSAPP_APP_SECRET` (fail-closed once set), replies dedupe per Meta message id, and the system prompt forbids fabricating account/payment state. Conversations + reply status log to `whatsappConversations/{phone}`. New secrets: `META_WHATSAPP_VERIFY_TOKEN` (GET handshake) + `META_WHATSAPP_APP_SECRET` (payload HMAC), alongside the existing `META_WHATSAPP_TOKEN` / `META_WHATSAPP_PHONE_NUMBER_ID`. The pure webhook helpers (handshake match, signature check, payload parse) live in `functions/metaWhatsAppCore.js` so they test under plain `node` with no firebase-functions dep (the `*Core.js` split). Meta's webhook URL is `https://zedexams.com/api/whatsapp/webhook`. Its number is 0973 384 005 (`HELPER_WHATSAPP_NUMBER`): the main WhatsApp number in `PublicFooter` and on teacher Help & Support (owner, 2026-12-27). Learner pages, child safety, parent approval, account deletion, legal pages and payment trouble keep 0977 740 465, which a person reads.

### Ops alerts — email always, Slack opt-in (and the deploy trap behind it)

`functions/opsAlert.js`'s `sendOpsAlert` emails **`OPS_ALERT_EMAILS`** and, since #1983,
can also POST `{text}` to an incoming webhook (Slack / Discord / Mattermost /
generic). The two channels are independent, so an unbound webhook only ever costs
the chat copy — email keeps delivering. `sendOpsAlert` reads the URL from

**Recipients are `OPS_ALERT_EMAILS`, NOT `ADMIN_EMAILS` (#1993).** The two used to
be one variable, and that variable does double duty: `resolveInitialUserRole`
makes every address in `ADMIN_EMAILS` an account that is *born an administrator*.
So the only way to get an alert delivered was to widen an authorization allowlist
— one that lives in a committed file. `functions/opsAlertRecipients.js` owns the
precedence (`OPS_ALERT_EMAILS` → `ADMIN_EMAILS` → the SMTP sender; the middle step
is back-compat, since *reading* a list grants nothing). When you wire up a new
alert, address it to `OPS_ALERT_EMAILS`. `ADMIN_EMAILS` ships **unset**; populating
it is an authorization decision, and `scripts/grant-superadmin.mjs` — which
promotes an account that already exists — is almost always what you actually want.
Admin bootstrap additionally requires a **verified** address
(`functions/security/adminBootstrapCore.js`, `test:admin-bootstrap`): an
allowlisted address with no account behind it used to be registerable by anyone,
who could then convert the minted claim into an authoritative `users.role` through
`bootstrapUserProfile` — that callable is exempt from `assertVerifiedAuth` by
design and writes with the admin SDK, so neither the verification guard nor the
`firestore.rules` create-rule pin stood in the way. See AUTH-L6 in
[`docs/architecture/10-authentication-and-roles.md`](docs/architecture/10-authentication-and-roles.md).

`sendOpsAlert` reads the URL from
`process.env.OPS_ALERT_WEBHOOK_URL`, and Cloud Functions only puts it there for a
secret **bound** to the function, which is what `functions/opsAlertSecrets.js`
decides.

The binding is **unconditional**, and the reason it can't be conditional is worth
knowing before you gate any other secret: **`firebase deploy` decides which
secrets to bind by analysing the source in a subprocess handed only
`FIREBASE_CONFIG` + `GCLOUD_PROJECT`** (firebase-tools `prepare.js` →
`discoverBuild`). `functions/.env.<project>` is loaded on a *different* path, for
the deployed runtime's environment only. A `process.env` flag read at module load
is therefore always undefined at deploy time — #1983 gated the bind on
`OPS_ALERT_WEBHOOK_BOUND` and nothing was ever bound, silently: an *unreferenced*
secret is never validated, so the deploy passed, and email kept delivering, so
alerts kept arriving. Fixed in #1991; `opsAlertSecrets.test.js` now fails on any
`process.env` read in that module.

The trade the flag was avoiding is real and now a stated consequence instead:
**a `defineSecret()` bound to a function whose secret has no value in Secret
Manager makes `firebase deploy` HARD-FAIL ("no value for the secret: X") and
blocks EVERY functions deploy** — the trap documented for `RECRAFT_API_KEY` in
`index.js` and worked around for the inbound WhatsApp secrets in
`metaWhatsApp.js`. So `OPS_ALERT_WEBHOOK_URL` must exist (stored 2026-07-27,
version 1, a Slack incoming webhook for `#zedexams-ops`); retiring the chat
channel means deleting the `list.push(...)` in `opsAlertSecrets.js` and
redeploying *before* destroying the secret. Every function whose
`secrets` calls `opsAlertSecrets(...)` carries it (grep for it; there is no
second list to keep). Since 2026-12-24 that includes `auditSettingsOnWrite` and
`apiWhatsAppWebhook`.

**Sentry does NOT observe Cloud Functions, and is not going to (#2230).**
`Sentry.init` lives only in `src/utils/sentry.js`; nothing under `functions/`
references it. That gap was found the expensive way: `apiTrackVisit` burned 80
ERRORs in a 2h window — 100% of the server-side error volume — while Sentry
reported **zero** across the same window. So *"Sentry is clean, therefore the
backend is healthy"* is an unsupported inference; Sentry is frontend telemetry
and cannot see a Cloud Function failing.

**Nor does Sentry see an Android native crash or an ANR** — same shape of gap,
different edge. Sentry runs inside the Capacitor WebView, so it observes
JavaScript; a crash in the native wrapper/plugin layer, or an ANR where the
platform kills the process, never reaches a JS handler. **Firebase Crashlytics**
covers those on the Android build (added 2026-08-16, wiring and the reason the
Gradle plugin is applied conditionally are in
[`docs/ANDROID-RELEASE.md`](docs/ANDROID-RELEASE.md)). Note that **no required
check compiles the Android project** — the node CI jobs have no Android SDK — so
a change under `android/` is verified by dispatching `android-debug-apk.yml`,
not by a green PR.

The decision is that server-side errors reach ops through **Cloud Logging, not
Sentry**, watched by **`functionErrorWatch`** (`functions/monitoring/`, every 5
minutes over a 7-minute window, #2235). It is a monitoring function rather than
one of the `agents/` fleet, so it has no roster entry — see
`docs/architecture/13-cloud-functions-register.md`. Memory kills alert on a
SINGLE occurrence (a function over its limit is dead, not degraded); everything
else alerts on a sustained rate grouped by function, with a per-function
cooldown and a one-shot RECOVERED notice. Wiring
Sentry into `functions/` would not have caught this incident: an OOM kill is a
platform action, not a thrown error — the container is terminated, so no
`beforeSend` or `uncaughtException` handler ever runs. The same is true of a
hard timeout kill and of a 503 from an instance that never finished starting,
which between them were the whole outage. Only the platform's own log stream
sees those. (Secondary, and specific to this repo: every v2 instance already
loads all of `functions/index.js` at ~148 MiB RSS before serving a request, and
an always-on APM agent across 193 exports raises exactly the startup cost that
caused the bug.) If a future change wants per-exception backend tracing on top
of this, that is an addition to `functionErrorWatch`, not a replacement for it.

The rule it is built around, worth keeping if it is ever rewritten: **a query
failure is never reported as "no errors."** An unreadable log window alerts that
monitoring is BLIND and reports health UNKNOWN, because a tool that cannot see a
failure reporting silence is the bug, not the fix. A blind run also leaves the
state document untouched, so a failed read cannot reset every streak and
cooldown. **But a transient read failure is not blindness (2026-10).** A 5xx/429 or
dropped connection is retried inside the run (1s, 4s) and pages only after
three consecutive blind runs (~15 min), with a 60-minute cooldown; the next
successful run reads back to the last one that could see (capped at 60 min),
so the skipped window is still checked. A 401/403/400/404 or any UNCLASSIFIED
failure still pages on the first run. The reason is summarised to one line
(an HTML error page used to be pasted in whole). Rules:
`decideBlindAlert` / `querySinceMs` in `functionErrorWatchCore.js`.

**Proving it end-to-end:** `sendTestFunctionErrorAlert` (admin drill, wired into
the `/admin` OpsAlertTester panel) injects a synthetic memory kill and runs the
REAL watch, so a pass proves classifier → thresholds → channel → secret
bindings, not merely that the mailer works. `firedThroughRealPath: true` is the
field that says the whole path fired.

A second watcher (Sift, `hourlyServerErrorWatch`) was built for the same issue in
parallel and retired the day it landed — do not re-add one. Two watchers on the
same log stream page twice for one incident.

**Proving it rings:** `/admin` → Developer tools → **Test the ops alarm**
(`sendTestOpsAlert` + `OpsAlertTester.jsx`) fires one real `info` alert down both
channels and reports each separately, naming the reason a silent channel was
silent. Three verdicts — `both` / `one` (delivered, but the redundancy is gone) /
`none`. Throttled to one per admin per 5 minutes. It is what caught #1991 on its
first press. Tests: `test:ops-alert`, `test:ops-alert-secrets`,
`test:ops-alert-test`, `OpsAlertTester.spec.jsx`.

### firestore.rules is deployed without its comments (2026-12-14)

Firebase refuses a ruleset over **262,144 bytes**, and `firestore.rules` is
mostly explanation (about 155 KB of full-line `//` comments). On 2026-12-14 it
reached 264,025 bytes (#3037): the deploy failed at the rules check and Hosting,
which waits on it, did not ship. `deploy-firebase.yml` now runs
`scripts/deploy/stripFirestoreRulesComments.mjs` on its own checkout before
deploying Firestore, dropping only lines that START with `//` (rules strings
never span lines, so those are always comments; inline comments stay). The
repository keeps every comment. `test:firestore-rules-size` fails a pull
request once the stripped file passes 230,000 bytes, and checks the workflow
still strips. A hand deploy of `firestore:rules` from a workstation would send
the full file and be refused; deploy rules through CI.

### A cross-service read in a rules predicate cannot be validated by the emulator

**Any rules change that adds a `firestore.get` / `firestore.exists` to a SHARED
predicate cannot be proved safe by the emulator, and needs a post-deploy
production check.** The emulator runs Firestore locally, in-process, so a
cross-service read always resolves there. A green `Tests (Storage rules
emulator)` job says the rule is *logically* correct and says nothing at all
about whether the lookup resolves in production — which is the only way this
class of change fails.

That is not hypothetical. #2258 wired a `notBeingDeleted()` account-deletion
gate into `storage.rules`' `isVerified()`, which every path in that file runs
through, putting an unconditional cross-service `firestore.exists()` on 100% of
Storage rule evaluations. It stopped resolving, every arm collapsed closed, and
**uploads were down across the entire product for five days** — including on
paths that require no role at all. Both rules emulator jobs were green
throughout. #2399 took it off `isVerified()`; the follow-up removed the function
outright and replaced the guarantee with cleanup off the request path
(`functions/account/accountPurgeResweeper.js` — see below).

Three things now catch it:

- **A Cloud Monitoring alert, "Storage security rules erroring (Zedexams)"**,
  which fires within the hour. This is the backstop that would have turned five
  days into one, and it is the reason a post-deploy check is a check rather than
  a vigil.
- **`test:storage-rules-text`** pins `isVerified()`'s exact shape — `isAuthed()
  && (tokenEmailVerified() || inVerificationGrace())` — and fails on the
  tombstone lookup returning in any form. Text, not behaviour, precisely because
  the emulator cannot see this.
- **The short-circuit is the pattern to copy.** `inVerificationGrace()` DOES make
  a cross-service read and is fine, because it sits behind a `||` that a verified
  user never reaches. A term appended with `&&` executes on every request. If a
  new predicate genuinely needs cross-service state, put it behind a
  short-circuit that the common path skips — or move it off the request path
  entirely, which is usually the better answer.

**And a rules gate is often the wrong tool regardless of cost.** It can only
refuse a NEW write. The deletion gate above did nothing about objects already
written between the purge enumerating the bucket and the gate taking effect,
which was most of the leak it was written to stop. Cleanup after the fact covers
both ends of the window and cannot take the product down.

### Deleting an account: the Storage re-sweep

`revokeRefreshTokens` + `deleteUser` stop a session being RENEWED; neither
invalidates an ID token already minted, and those live **60 minutes**. So for up
to an hour after an account is destroyed, a tab still holding one can upload —
landing after the auth-delete cascade (`storageCleanup/onUserDeleted.js`) already
walked the bucket.

`openPurgeJob` therefore stamps every tombstone with `resweepAfter = now + 75
minutes` (60 min token + 15 min slack) and `resweepDone: false`, and the
`accountPurgeResweep` cron (every 15 min) re-enumerates that uid's Storage
prefixes and deletes whatever landed. Three things worth knowing:

- **`USER_KEYED_PREFIXES` (`functions/storageCleanup/helpers.js`) is the ONE
  list.** Three sweeps read it — the auth-delete cascade, the orphan reaper, and
  this re-sweep. Add a prefix there and all three cover it; a second list
  somewhere would leave one of them silently behind.
- **The re-sweep requires `phase === "irreversible"`**, and that guard is
  load-bearing rather than tidy. A tombstone can carry `resweepDone: false` and
  describe an account that was never deleted — a cancelled deletion, or one that
  crashed before the point of no return — both of which leave the user **signed
  in**. Without the marker the re-sweep would delete a live teacher's papers,
  images and invoices.
- **It is a separate function from `accountPurgeSweep`**, which retries failed
  *Firestore* purges daily on a `status == "pending"` query. This one queries
  `resweepDone == false` every 15 minutes and the jobs it wants are almost all
  `done`. Merging them would mean running the heavy purge retry 96× a day.

### Hosting + Functions wiring

`firebase.json` rewrites `/api/*` straight to specific `onRequest` Cloud Functions in `us-central1`. This is how SSE endpoints (lesson plan stream, worksheet stream) avoid CORS — the browser hits same-origin `/api/...`, Hosting proxies to the function. New API endpoints need both the function export in `functions/index.js` AND a rewrite entry here.

### Firestore offline + multi-tab

`firebase/config.js` enables `enableMultiTabIndexedDbPersistence` so the app survives offline and shares cache across tabs. Failures (Safari < 15, private mode, quota) are non-fatal — code paths must still handle a fresh-fetch round-trip. Firestore writes queue while offline and replay on reconnect.

### The SDK deletes a working session at boot, and we refuse it (2026-08-19)

On every cold start Firebase Auth re-verifies the persisted user before it will
hand it back, and `reloadAndSetCurrentUserOrClear` keeps the session for
**exactly one** error — `auth/network-request-failed`, which is raised only when
the `fetch` itself rejects. Every other outcome deletes
`firebase:authUser:*` from IndexedDB before `onAuthStateChanged` has fired once:
a 429 (`TOO_MANY_ATTEMPTS_TRY_LATER`, and the limit is **per project**), a 5xx,
a 403 from App Check or an API-key restriction, a 200 whose `users` array is
empty (`auth/internal-error`), or any server string the SDK has no mapping for.

None of those is a statement about the credential, all are transient, and
because the rate limit is project-wide they hit admins, teachers and learners in
the same window. That is the reported bug: reload signs you out, and a session
left alone drops on its own when the next refresh lands badly.

**The app's own policy never got to run.** `hooks/authInitRetryPolicy.js` argues
carefully that network failures, rate limits and timeouts must keep the stored
user — and the SDK had already destroyed it, so the failure arrived as an
ordinary `user === null`, indistinguishable from a real sign-out.

Note what #2480 (the `visibilitychange` persistence patch,
`authPersistenceLifecycle.js`) did and did not fix. PYTHON-K's stack is
`_openDb` throwing **inside `removeCurrentUser`** — the SDK had *already* decided
to clear. That patch stopped the crash during the removal; it turned a wedged
loader into a clean logout. The decision to clear is this section.

- **`firebase/authBootVerdict.js`** (pure, `test:auth-boot-verdict`) classifies
  the one exchange that decides it — `securetoken/v1/token` and
  `identitytoolkit/v1/accounts:lookup` — as `ok` / `terminal` /
  `infrastructural`. Only a recognised server verdict on the credential
  (`TOKEN_EXPIRED`, `USER_DISABLED`, `USER_NOT_FOUND`, …) is terminal;
  **unknown is not dead**, the same rule the retry ladder already states.
- **`firebase/authSessionGuard.js`** (`test:auth-session-guard`) is the
  mechanism: a fetch observer that classifies those responses (on a `clone()`,
  never the body the SDK needs), and a `_remove` guard on both persistence
  classes that no-ops a deletion of the persisted-user key when the verdict was
  not terminal. **Installed before `getAuth()`** in `firebase/config.js` — that
  order is load-bearing, since `getAuth()` starts the initialisation being
  guarded.
- **Both live only in the boot window** — module load to the first
  `onAuthStateChanged`. After it, ordinary sign-outs, another tab signing out
  and account deletion clear storage exactly as before, and `window.fetch` is
  the browser's own function again. `disarmAuthSessionGuard()` returns the
  outcome **and clears it**: a `preserved` flag left standing would still read
  true when the user later taps "Log out", and the provider would answer a
  deliberate sign-out by reloading them back in.
- **Refusing the removal does not put the user back** — the SDK's in-memory
  `currentUser` is already null. It keeps the session on disk so `AuthContext`
  can re-drive initialisation once (`SESSION_RESCUE_RELOAD_MS`, behind the same
  one-shot `auth:initRecoveryAttempted` flag the wedge recovery uses), holding
  the branded restoration screen rather than flashing /login. If the condition
  outlives that, the user signs in — which is today's behaviour. **The worst
  case is the status quo**, and that property is deliberate.
- Telemetry is its own event: `Auth boot check failed — stored session rescued`
  at `warning` with `auth.session_rescued`, so it never merges into PYTHON-N
  ("Auth initialisation never completed"), which is a different failure.

**The cause turned out to be our own App Check deferral, and two things now
answer it.** App Check enforcement is ON for Firebase Authentication, and
`scheduleAppCheckInit` put init on `requestIdleCallback` — so the boot check
`getAuth()` starts went out with **no `X-Firebase-AppCheck` header at all** and
earned `401 "Firebase App Check token is invalid."`. That 401 is not a verdict
on the credential, but the SDK reads it as one. Every reload is a cold load, so
every reload signed the user out.

- **A device holding a session does not defer App Check init.** `config.js`
  runs it synchronously when `hasAuthSessionHint()` is true. That works because
  `getAuth()` is synchronous but its initialisation resumes in microtasks, which
  cannot run until the module body finishes — and `initAppCheck()`'s **web path
  reaches `initializeAppCheck(app, …)` before its first `await`**, so the
  provider is registered before the boot request's headers are built. Adding an
  `await` above that call re-opens the bug silently. A signed-out visitor still
  defers: they make no verification request, so there is nothing to protect and
  no reason to put reCAPTCHA on their LCP path. The native path *does* await a
  dynamic import, which is why the second defence below is not optional.
- **`attestationDegraded()` counts MISSING attestation, not just a placeholder**
  (`setAttestationExpected` / `setAttestationArmed`). Before init there is no
  token, and an enforced backend answers that with the same 401 it gives a
  placeholder — so reporting "not degraded" there read a pre-init 401 as a dead
  session. Gated on a provider having been *expected* (a reCAPTCHA key shipped,
  or this is the native build) so a build with none configured is unaffected and
  its terminal auth errors still end a session. Both readers
  (`authRecoveryPolicy.shouldExpireSession`, `AuthContext`) use it only to AVOID
  ending a session, so widening it can only fail safe.
- **The observer AWAITS its classification** before handing the response back.
  It read the body on a `clone()` fire-and-forget, which raced the SDK's own
  error path to `_remove`; `shouldPreserveStoredSession` refuses a rescue on a
  null verdict, so losing that race deleted the session with no console line, no
  `preserved` flag and no telemetry. The cost is one JSON parse of a small body,
  on two URLs, during the boot window only.

**A slow connection does not hold the first screen (2026-12-27).** Nothing
renders for a signed-in person until the boot check ends, and on a phone that was
up to five downloads in a row (Google's pop-up helper, the attestation token
twice, the token refresh, the account lookup).

- **The boot limit** (`BOOT_CHECK_LIMIT_MS`, `authSessionGuard.js`): past it the
  check is rejected as a failed request, so the SDK keeps the stored user as it
  does offline. A 429, 5xx or attestation 401 inside it is treated the same way,
  which replaces the rescue reload for those. `limitAttestationWait(auth)` puts
  the App Check wait under it. Hinted devices only.
- **`AuthContext` finishes the check** (`confirmSession`: attest, then
  `user.reload()`, on `SESSION_CONFIRM_DELAYS_MS`). A rejected account is signed
  out then. Until it is confirmed, a refused profile read keeps the profile on
  screen and retries (`PROFILE_RETRY_DELAYS_MS`).
- **`mfaUnknown`**: Firebase does not save enrolled two-step factors on the device,
  so until `confirmSession` succeeds "none" means not known. The admin guard and the
  setup page wait on it (`CheckingSignIn`); never read `mfaEnrolled === false` alone.
- **The pop-up helper loads where a pop-up can open**, not at start-up
  (`authPopupHelper.js`). A new screen that calls `signInWithPopup` or
  `reauthenticateWithPopup` must call `useGooglePopupReady` or
  `warmAuthAttestation`, or a phone may block its pop-up.
- `authSlowBoot.spec.js` runs the real SDK both ways, and fails if an SDK upgrade
  renames what this patches.

### Passkey (WebAuthn) sign-in — REMOVED 2026-08-17

The passkey feature was removed in full on owner instruction: the login button, the Passkeys section in all three role security panels, the client service (`src/services/passkeyService.js` + `passkeyRegionCore.js`), the eleven callables (seven `us-central1` + four `africa-south1` twins), `functions/passkeys/`, the `@simplewebauthn/*` packages, the admin feature-flag toggle, and `docs/PASSKEYS.md`. Google + email/password sign-in are untouched. Three deliberate leftovers: (1) the four Firestore collections (`passkeyCredentials`, `webauthnChallenges`, `passkeyUserHandles`, `passkeyAuditLog`) keep their **deny-all match blocks** in `firestore.rules` so legacy data written while the feature was live stays server-only — do not open or delete those blocks while data remains; (2) `accountDeletion.js` still purges those collections so legacy credentials leave with their account; (3) the out-of-band GCP TTL policy on `webauthnChallenges.expiresAt` can be deleted at any time (challenges lived 5 minutes). Re-adding passkeys is a new design decision, not a revert.

### Service worker

VitePWA `generateSW` with `registerType: 'autoUpdate'` — the new SW activates + claims clients automatically. The already-rendered page crosses over at two safe moments (never a hard reload mid-operation): `public/sw-reload-clients.js` posts `SW_RELOAD_REQUEST` on activation → `usePwaUpdate` shows `<UpdatePrompt />`'s "Refresh now" toast; AND `<UpdatePrompt />` auto-applies the update on the user's next in-app navigation (`src/hooks/pwaAutoReload.js` — a route teardown point; imports/long ops don't navigate so they're never interrupted). A screen with nothing to lose (`src/utils/nothingToLose.js`; today only the card in `LearnerOnlyRoute`) takes it at once: a phone opens on its saved copy, so a teacher could sit on a card the live site no longer shows. Never mark a screen where somebody can type or choose something. `vite.config.js` has a post-build `firebaseMessagingSwConfig` plugin that substitutes `__FIREBASE_*__` tokens in `dist/firebase-messaging-sw.js` because the SW context can't read `import.meta.env`. On Capacitor the SW is not registered.

**A file from an old build is a 404, never the app page (2026-12-28).** `firebase.json` sends a missing `/assets/**` to a file that does not exist, before the `**` rule. It used to get `app.html` with a 200, which Safari words as "not a valid JavaScript MIME type", so an iPad on an old copy showed "We hit a snag" instead of reloading. A new wording goes in `isChunkLoadError` (`src/utils/swRecovery.js`). An `ErrorBoundary` with a `resetKey` holds a whole page: after any crash it asks for a new version and loads it. Never give a `resetKey` to a boundary around part of a page.

**The worker answers app pages with `/app.html`, never `/index.html`** (the deployed `index.html` is the prerendered home page), and never answers an address a Cloud Function serves: a new `firebase.json` function rewrite must be on the list in `scripts/lib/swNavigateFallback.mjs` (`test:sw-navigate-fallback` reads `firebase.json`). It stores only readable copies of Storage pictures (`scripts/lib/swStorageCache.mjs`). Tapped web pushes reach an open tab through `src/app/NotificationLinkListener.jsx`. `build.target` is `scripts/lib/jsBuildTarget.mjs`, the same floor as the CSS.

**The install saves what a visitor or learner can open, not the whole app (2026-12-24).** `scripts/lib/swStaffFiles.mjs` works it out from the build graph and leaves out files only teachers and admins reach; those are saved on first use (`app-assets`), and `public/sw-reload-clients.js` uses `dist/app-files.json` to keep the pages a person has used across an update. A visitor who asked to save data is not given the worker (`src/utils/swFirstInstall.js`). `test:sw-staff-files`.

**A page change must not rename the other pages' files (2026-12).** The worker downloads every renamed file it keeps again, one at a time. Code the entry shares with lazy pages sits in its own `app-shared` chunk (`scripts/lib/sharedAppChunk.mjs`, `codeSplitting` in `vite.config.js`; the npm packages group has the higher priority, or `app-shared` swallows Firebase and Sentry), apart from `App.jsx`, which names every page's hashed file. While it sat in the entry chunk, every deploy renamed ~340 files (~1.9 MB gzipped), even an admin-only one. `check:bundle-edges` fails if any chunk imports the entry; `test:shared-app-chunk` covers the rule.

**Recovery never deletes what a learner saved.** `src/utils/swRecovery.js`
(mirrored in `public/boot.js`) keeps `SAVED_CONTENT_CACHES` (note pictures, note
readings, offline papers) and clears the app copy only when our own site answers.
A new cache holding saved files goes in both lists. No stylesheet may `@import`
from another site: when that host cannot be reached the whole file fails and the
page with it, so fonts load with a `<link>` (`features/notes/lib/notesFonts.js`).
Both are held by `test:sw-recovery`.

### App Check

Web uses reCAPTCHA Enterprise (via `ReCaptchaEnterpriseProvider`, silent unless score is low; migrated from reCAPTCHA v3). Android uses Play Integrity via `@capacitor-firebase/app-check`, looked up at runtime through `Capacitor.Plugins.FirebaseAppCheck` rather than `await import(...)` so the web build stays package-agnostic. Without `VITE_FIREBASE_APPCHECK_RECAPTCHA_KEY` (the reCAPTCHA Enterprise App Check key, distinct from the Android action-scoring key) the web init silently no-ops — fine for lint-only builds, dangerous for a real deploy.

**Init is deferred off the cold-start path for a signed-out visitor ONLY.** A device carrying the `auth:hasSession` hint initialises synchronously at module load, because App Check is enforced on Auth and the SDK's boot check would otherwise go out unattested and sign the user out — see "The SDK deletes a working session at boot" above before making that deferral unconditional again.

### Android app: rules (2026-12-24)

- **The app keeps the papers and quiz pictures it downloads** (`shared/utils/appFileStore.js`,
  `test:app-file-store`): it has no service worker, so each open went back to the network.
  60 MB, 200 files, 30 days, oldest out first; not "Save offline". Show an uploaded learner
  picture with `<KeptImage>`, and get a paper file through `features/papers/lib/paperFiles.js`.
- **Never `fetch()` a `blob:` address.** The live site's Content-Security-Policy refuses it and
  the error reads as "no internet"; the app and `npm run dev` send no such header, so it only
  breaks on the website. Read a file on the device with `deviceFile(url)`
  (`shared/utils/deviceFile.js`).
- **No one downloads a past paper from the paper pages**, teachers and admins included (owner,
  2026-12-29: "No one should be able to download it"): no Print, no new tab with the file, no save
  menu, and the pages stay out of the browser's own print (`.zx-paper-pages`). Save offline stays,
  because it keeps the paper inside ZedExams. The admin Past Paper Studio still opens the files.
- **A slow Play Integrity check** gives the JS SDK a stand-in token that Auth and Storage refuse.
  `swapInRealToken` (`firebase/config.js`) replaces it the moment the real one lands, and
  `ensureAuthAttestation` judges the token the JS SDK holds, not the plugin's.
- **Taps from outside the page** (push, reminder, widget) go through `inAppLink` /
  `tapIsFor` (`src/shared/utils/appLink.js`; Java twins `StudyReminderScheduler.isSafeLink`,
  `StudyWidgets.safeRoute`). A push carries `data.uid` and a reminder its owner, so a tap
  meant for another account on a shared phone opens nothing. The page then opens only
  through `openFromTap` (`shared/utils/outsideTap.js`), which asks first in the middle of a
  quiz, an exam or unsaved work; a tapped web push goes the same way.
- **An older installed app meets newer site code and servers.** Check a new native method
  with `nativePlugin` before calling it, and keep the old field beside a new one.
- What the phone allows: `src/hooks/usePushStatus.js` and
  `services/notifications/phoneNotifications.js`. Channels: `zx_push_v1` (server pushes, the
  manifest names it; the server does not yet, older installs lack it), `zx_focus_v1`, and
  the study reminders' own. The Focus alarm is set only by `useFocusAlarm`.
- The study widget's last snapshot is on the device; between visits to Home change it
  with `patchStudyWidget`. In a plugin read ms with `call.getData().optLong`.
- **Clock and phone buttons**: `.lhx-page` leaves the top room through `--lhx-safe-top`;
  app-wide strips go inside `.app-notices` (z-index 46; a full-screen page sits at 47); a
  window on the bottom edge puts `sheet-safe` on its panel. All 0 on the website
  (`test:app-insets`). Every window needs `role="dialog"`, `aria-modal="true"` and Escape
  (`useStudioDialog` in `src/shared/hooks`), or the phone's Back skips it (`test:overlay-back`).
- **Nothing in the app opens a new tab or a print window.** Printing goes through
  `src/utils/printDocument.js` (the site prints, the app saves a PDF, `printLabel()` names the
  button), files through `src/utils/saveBlob.js`; `test:pdf-export-window` holds it.
- **Payment words**: a file under `src/` that names Lenco, mobile money, a network or a
  Kwacha price hides it with `isNativePlatform()` and is on the ALLOWED list of
  `scripts/test-play-steering-copy.mjs`. Read Google Play errors only with
  `playBillingErrors.js`; only USER_CANCELED means not charged. While a plan runs the app
  sells nothing. Deleting an account does not cancel a Google Play plan.
- **Exam answers given offline** are settled by `papers/quiz/services/deviceExam.js`
  (`lib/deviceExamCore.js`) before anything starts on that paper, at app open and on `online`;
  the hand-in carries the answers. When only the phone's saved clock error says time is
  over, it asks the server first. `recordLearning` waits in `utils/learningOutbox.js`.
- In the app `firebase/config.js` uses the single-tab cache; the website the multi-tab one.
- A declined account is signed out with its profile emptied: read `accountBlocked` from
  `useAuth()`. A page about paying says only what is true where it is read: Google Play in
  the app, mobile money on the website.
- **Oldest browser is Chrome 80** in `cssBuildTarget.mjs`, `public/boot.js`,
  `capacitor.config.json` and `public/app-cannot-start.html` (`test:boot-watchdog`). Missing
  functions come from `utils/browserStandIns.js`.
- `scripts/lib/leftOutOfApp.mjs` lists what the app leaves out: take the Zedphonics pictures
  off it when Zedphonics opens to learners.
- **Note pictures**: every png/jpg in `public/notes` needs its small `.webp` copy
  (`python3 scripts/make-small-note-pictures.py`, `test:note-small-pictures`); a changed picture
  gets a new name. Every `calclab` and `viewslab` card names still blocks in `replaces`.
- `src/app/LastPage.jsx` reopens a page under 30 minutes old only after a tap on the app's icon.
- After a Play release update `android/last-play-release.json`, the version name in
  `build.gradle` and "Latest build" in admin settings. `androidMinBuild` (0 = nobody) shows
  the must-update page (drawn on `document.body`, above everything), never to an admin. `android-pr-build.yml` must not become a required check.
- **Opening** (owner, 24 and 30 Dec 2026): the animation plays on every start. It has its sound
  and plays to its end only on the first open after installing (flag in `MainActivity`, asked
  through `window.ZedOpening`). Every
  other start leaves when `src/app/firstPageDrawn.js` sees a drawn page, so a new full-page
  loader needs `aria-busy="true"` from its first frame. The logo moves by `transform` and
  `opacity` alone: anything else stands still while the phone reads the app's code. The app's
  copy of `index.html` has the page's stylesheets after the opening screen (`openingFirst`,
  `test:app-left-out`); the opening screen must therefore need none of them.
- **Festive launcher icons** (owner, 29 Dec 2026; `test:android-festive-icons`): dates in
  `FestiveSeasons.java`, switching in `FestiveIcon.java`, never while the app is on screen. The
  screen is `AppActivity`; `.MainActivity` in the manifest is the everyday icon's alias. Code that
  opens the app uses `AppActivity.class`, and no `<activity-alias>` is ever removed.
- **A newly installed app opens light** whatever the phone is set to (owner, 29 Dec 2026), until
  somebody picks dark or System in Settings: `boot.js` marks an app whose storage is empty
  (`examprep:appStartsLight`). The website, and an app already in use, still follow the device.
- **`/` for a signed-out person in the app is `AppWelcome`**, never the website's home page: no
  prices, fits 320x568; a tablet and a phone held sideways have a layout of their own. Blop stands
  where there is room, on an upright phone from 700px tall (owner, 30 Dec 2026; `smoke:app-welcome`). A Sign out button calls `choseToSignOut()` before `logout()` and goes
  to `signInPage()` (`shared/utils/signedOutPage.js`).
- **Learners are asked once for notifications**, after two Lusaka days of study and never
  while guardian approval is missing (`learnerHome/lib/askAlertsCore.js`, `test:ask-alerts`). Its
  lines must stay true to what `functions/` sends. Blop asks it from the sheet's top edge
  (`BottomSheet`'s `topper`; `smoke:reminder-sheet` measures it at every size). A pop-up that is due calls
  `holdPopupTurn(name)` (`shared/utils/popupsWaiting.js`) so the question lets it go first.
- **zedexams.com links open in the app only for the paths listed in `AndroidManifest.xml`**
  (`src/app/SiteLinkListener.jsx`, `test:app-links`); sign-in, email, guardian and selling pages
  stay in the browser. Never add a file, rewrite or redirect for
  `/.well-known/assetlinks.json`: Firebase Hosting makes it. To open our own page in the browser
  from the app use `openInBrowser`.
- **A production release goes to 20% of people first**, crashes are looked at after a day,
  then everyone (`docs/ANDROID-RELEASE.md`, `test:play-rollout`).
- `AuthContext` fetches a new token when the account is confirmed but the token is not,
  or the server refuses the learner for an hour.

### Capacitor wrapper caveats

- Google sign-in popups don't work in Android WebView — use `signInWithRedirect` or `@capacitor-firebase/authentication`.
- Web reCAPTCHA App Check provider doesn't work in WebView; the Play Integrity provider must be configured before enforcement is turned on for Firebase AI Logic / Functions.
- `src/main.jsx` skips `registerSW()` on native — the bundled `capacitor://` origin makes the SW dead weight and `file://` blocks it.
- **A file under `public/` exists in the app only from the next Play release.** The app serves its own copy of `dist/` from `https://localhost`, so a note picture committed after the installed build is a broken image there (2026-12: every Grade 7 picture added after 1.5.7). Note pictures go through `features/notes/components/NoteImage.jsx`, which tries the bundled `/notes/<file>` and falls back to `SITE_ORIGIN`; the Grade-7 import stores them as `https://zedexams.com/notes/<file>` so older app builds still load them (`lib/noteImageCore.js`, `test:note-image-core`). Use `NoteImage` for any new note `<img>`. **An old app also carries an old notes import**: up to 1.6.0 it put its own old notes back when an admin opened it, so `firestore.rules` accepts a write to `settings/notesSeedSync` only with `writtenAt: serverTimestamp()` (or when it only adds to `deletedSeedKeys`). Keep the stamp on every write in `seedAutoSync.js`. Recorded readings work the same way (2026-12): the import writes each shipped reading onto its note as `reading` with site addresses (`noteReadings.webReadingFor`), `readingForNote(note, {native, origin})` plays the app's own copy when its bundle lists that reading and the site copy otherwise, and `firebase.json` sends `Access-Control-Allow-Origin: *` on `/notes/audio/**` so the app can fetch the word timings. A new reading still needs the auto-import to run (an admin opening the site); it reaches only app builds that have the reading player.

### `color-mix()` is never the only thing painting a surface (2026-08-21)

`color-mix()` landed in Chrome/WebView **111**. `minSdkVersion` is 24 and the
budget Android handsets this product is FOR often sit below that, so the
function is genuinely absent on real devices — and there is no polyfill,
because this is CSS parsing, not a missing API. The reported symptom was the
teacher bottom dock rendering as **white icons on a white page** and the mobile
nav drawer opening as floating white text over the dashboard.

**Two different failure modes, and the second is why this is a build step.** A
normal property (`background: color-mix(…)`) is invalid at parse time, so the
declaration is dropped and the surface goes transparent. A **custom property**
(`--sidebar-teal: color-mix(…)`) is NOT dropped — custom properties accept any
token stream — so the unusable value is stored and poisons every consumer: the
drawer's `linear-gradient(…, var(--sidebar-teal))` went invalid at
computed-value time even though it never mentions `color-mix()` itself. One
poisoned token takes out surfaces nowhere near it.

`scripts/lib/colorMixFallback.mjs` is a PostCSS plugin (wired **last** in
`postcss.config.js`, after Tailwind) that gives every `color-mix()` a fallback:
the **dominant operand**, since the result is always nearer the heavier side —
`var(--zt-sidebar-bg) 88%, #000` → `var(--zt-sidebar-bg)`. When the colour is
the MINOR side of a `transparent` mix the fallback is `transparent`, which is
already what such a declaration resolves to on an old engine, so the plugin can
only turn a dropped declaration into a working one, never the reverse. Static
mixes are computed exactly. Custom properties are inverted instead of prefixed
— the definition becomes the fallback and the real value moves behind
`@supports (color: color-mix(…))` — because a preceding declaration would just
be overwritten in the token stream.

**Write `color-mix()` freely in CSS; never in a JSX `style` object.** PostCSS
cannot see an inline style, so an inline mix has no fallback at all — React
assigns one value and an engine that cannot parse it drops it. Put the
declaration in a stylesheet (this is why `.tdv2-topbar` exists rather than an
inline style on TeacherTopBar). `test:color-mix-fallback` fails on a new inline
use, on a token left defined only as a mix, and if the plugin is unwired.

### Media queries ship in the old `max-width:` form (2026-12-15)

Same handsets as the `color-mix()` note above, different door. With no
`build.cssTarget`, Vite 8's Lightning CSS minifier rewrites every
`@media (max-width: 860px)` into range syntax (`@media (width<=860px)`), which
only parses from Chrome/WebView 104 — older engines read it as `not all`, so
every breakpoint (the mobile `max-width` overrides and Tailwind's `sm:`/`lg:`)
silently stops applying. Reported as the landing page's "Your Grade 7 week"
preview keeping its desktop two-column grid on a 360px Android phone.
`vite.config.js` sets `cssTarget` from `scripts/lib/cssBuildTarget.mjs`
(`chrome80`, `safari13`); keep Chrome below 104 and Safari below 16.4.
`test:css-build-target` fails if the target is unwired or raised, or if the
minified `src/index.css` contains a range query. Write breakpoints however you
like in source; the build fixes the form.

### Schemas

Quiz/attempt/result Zod schemas live in `src/shared/schemas/` (moved there from `src/schemas/` on 2026-08-16 — the root directory is gone). There's also a parallel server-side schema at `scripts/test-quiz-attempt-schemas.mjs` for the migration tooling. The teacher-tool generators each have their own JSON schema in `functions/teacherTools/<tool>Schema.js` — they describe the LLM output shape, not Firestore docs.

### "Report a mistake" on quiz questions

Every quiz screen (past-paper `QuizRunner` for papers and topic quizzes, `QuizRunnerV2` at `/quiz/:quizId`, `DailyQuizPage`) shows a small **Report** button on the question (`src/features/questionReports`, exported as `ReportMistakeButton`). It renders nothing without a signed-in uid or a resolvable question path, and imports the Firestore service only when the learner presses Send. The learner picks a reason and can add a note; the report is a direct client write, no callable: `questionReports/{uid}__{questionPath with / as |}` (create-only, so one per learner per question) in the **same batch** as a +1 on `questionReportQuota/{uid}` (`{day, count}`, max 20 a day, count only ever goes up). `firestore.rules` checks both with `getAfter`; every value it checks is mirrored in `src/shared/utils/questionReportCore.js` and pinned by `test:question-report-core`, and the emulator suite covers both collections. Admins triage at `/admin/question-reports` (Inbox → Question reports tab, `src/features/adminFeedback/pages/QuestionReports.jsx`): one card per question with the learners' snapshot, their notes, the live question with its answer key, an Edit question link for `quizzes/…` questions that opens the Quiz Editor at that question (`?question=<id>`), and Mark fixed / Dismiss / Reopen (status-only updates). Account deletion purges both collections. Android picks the button up with the next app update.

## Conventions worth knowing

- **ESLint config is in `eslint.config.js`** (flat config). The file is heavily commented with the rationale for each rule. `no-unused-vars` exempts `caughtErrors` (lots of intentional `catch (err) {}`), `no-empty` allows empty catches, `eqeqeq` is `'smart'`. Tests + Cloud Functions get Node globals and `no-unused-vars` off. **`no-undef` is ON for `functions/`** (2026-09): it was off, and three live callables shipped a `ReferenceError` past a green CI — including the Lenco payment-status poll — because an identifier imported inside one handler was used in another.
- **Pre-commit hook** (`.husky/pre-commit`) only runs `scripts/check-file-integrity.mjs` against staged files — it does **not** run lint-staged or ESLint. The history of stash/restore cycles corrupting Windows-filesystem working trees is in the hook comments; don't switch it back without reading that. Run `npm run lint` manually before pushing if you care about CI-clean output.
- **lint-staged config exists in package.json** but is only invoked by lint-staged-aware tooling, not by the pre-commit hook.
- **Two test suites, split by filename.** (1) The original suite: every `*.test.js` / `test-*.mjs` file is a plain ES-module script invoked with `node` directly — throw on assertion failure, and add a `test:*` npm script whose command starts with `node`. **Do not edit `test:all` by hand** — it's `node scripts/run-all-tests.mjs`, which auto-discovers and runs every `test:*` script that is a `node` command (Vitest + emulator scripts are skipped because they aren't `node`). Adding the `test:*` key is enough; the runner picks it up. (This replaced the old single-line `&&`-chain that every test-adding PR appended to, which made any two such PRs collide on that one line.) This is still the right tool for pure logic, schemas, parsers, and Cloud Functions helpers. (2) Vitest (added for frontend coverage): files named `*.spec.{js,jsx}` run under `npm run test:unit` in jsdom — use these for React component/hook/behaviour tests via `@testing-library/react`. `npm run test:coverage` reports v8 line coverage of `src/` into `./coverage`. The two never collide: Vitest only collects `*.spec.*`, the node scripts are all `*.test.*`. Config is `vitest.config.js`; shared setup (jest-dom matchers + auto-cleanup) is `src/test/setup.js`.
- **Backend code uses firebase-admin's MODULAR imports, never the namespace API** (migrated 2026-09, #2666 → #2668 → #2670, then the v14 bump). firebase-admin 14 deletes `admin.firestore()` / `admin.auth()` / `admin.storage()` / `admin.messaging()`, the statics on them (`admin.firestore.FieldValue`, `.Timestamp`, `.FieldPath`) and `admin.apps`; on 14 those are `undefined is not a function` at RUNTIME, which neither lint nor most tests would see. Write `const {getFirestore, FieldValue} = require("firebase-admin/firestore")` (and `firebase-admin/auth`, `/storage`, `/messaging`, `/app-check`, `/app` for `initializeApp`/`getApps`). **Every file in `functions/` is now on the modular API** and `test:firebase-admin-modular` is a plain ban (its `LEGACY` list is empty). The handler builders `index.js` wires through `batch2HandlerDeps` / `batch3HandlerDeps` (`paymentHandlers`, `messagingHandlers`, `agentOpsHandlers`, `httpSurfaceHandlers`, `visualAiHandlers`) receive `getFirestore` / `FieldValue` / `Timestamp` / `getAuth` / `getStorage` by injection — never an `admin` namespace — so a test injects `getFirestore: () => fakeDb`. A test that fakes the SDK in the legacy `{firestore: fn, …}` shape serves the modular paths from the same fake via `functions/testFixtures/modularAdminStub.js`, which resolves at CALL time and hands out `FieldValue`-style statics as forwarding proxies, because production code destructures them at load while tests swap fakes per case. `functions/` is on **firebase-admin 14** (stage 4); the unused `firebase-functions-test` devDependency was removed for it, since its peer range stops at admin 13 — do not re-add it without checking that range. v14 also stops exporting `firebase-admin/package.json`, so nothing may `require` it for a version string. The repo-root `firebase-admin` (used by the `scripts/` operations and migration scripts) is a separate install, and it is on **14** too (2026-09). Scripts load the SDK through `scripts/lib/adminSdk.mjs` — `const admin = await loadAdminSdk()`, then `admin.getFirestore()`, `admin.FieldValue`, `admin.getApps()`, `admin.getAuth()`, `admin.getStorage()` — a lazy import of the four modular entry points, so dry runs and fixture modes still load nothing. `test:firebase-admin-modular` scans `scripts/` as well and also bans `admin.default.firestore()`, `admin.apps` and `admin.credential` there. Those scripts are run by hand against production and no CI job executes them, so the guard is the only thing between a namespace call and a script failing mid-run.
- **A scheduled function declares `maxInstances`; so do the admin-only callables** (2026-09). Every function here runs on 1 vCPU and, uncapped, may scale to 100 instances — so each can claim up to 100 vCPUs of the project's Cloud Run CPU quota in its region, and that quota is what failed functions deploys #811, #813 and #815 (`Quota exceeded for total allowable CPU per project per region`). A cron runs once per tick and one instance serves 80 concurrent requests, so all `onSchedule` functions are `maxInstances: 1`; the admin tools in `ADMIN_CAPPED` are `2` (including one built by a factory in `agents/platformHealth.js` — `function createX() { return onCall(` — which the guard did not see until deploy #852 failed on an uncapped one). `test:function-instance-caps` fails on an `onSchedule` without a cap (inline, via a named options constant, or via a spread) and on an admin cap that disappears. User-facing callables, webhooks and Firestore triggers are deliberately left at the default — capping a hot path turns a traffic spike into refused requests. The real headroom is a quota increase in the GCP console (Cloud Run Admin API → "Total CPU allocation" in us-central1); the caps only stop idle surfaces from counting against it.
- **Router is fully lazy.** Adding a new route in `App.jsx` means `lazy(() => import('...'))` + a `<Suspense fallback={<PageLoader />}>` if it's a new top-level branch. Don't import page components eagerly.
- **Learner "back" has one set of rules — `src/shared/utils/navHistoryCore.js`** (2026-12). An on-screen "‹" never pushes its destination: use `useGoUp('/parent')` (pops when the parent is the page behind, otherwise REPLACES with it) or `useGoBack('/fallback')` from `src/shared/hooks/useGoBack.js`. A pushed arrow is how Notes → a note → "‹" → Android back landed back inside the note. The bottom tabs do not pile up in history (`tabNavAction`: Home → tab pushes once, tab → tab replaces, tab → Home pops), so back from any tab goes Home and then out. Tapping the tab already showing scrolls to the top and adds no history (with a query on the URL it replaces the entry with the tab's plain screen instead). `ScrollToTop` opens a NEW page at the top and RESTORES the position on back. All of it reads the router's own `history.state.idx`; `learnerBack.spec.jsx` runs the real `BrowserRouter` and fails if a router upgrade stops writing it. **The Android back button is offered to `src/shared/utils/backHandlerCore.js` before history moves** (`nativeShell.js` calls `handleBackPress()`): an overlay handler first, then an open pop-up menu, then the topmost `[aria-modal="true"]` dialog — sent a synthetic Escape, so a new dialog needs `aria-modal="true"` and an Escape handler and no other wiring — then a page handler (`useBackHandler(active, fn)`), then history. `QuizRunnerV2` asks "Leave this quiz?" and the paper quiz opens its exit sheet in an exam; a pop-up Escape cannot close registers `{ overlay: true }` (the exit sheet: back means Stay). A dialog that ignores Escape is skipped on the next press so back is never dead. **A page opened with nothing behind it (a notification, a cold start) no longer closes the app on the first press.** `src/app/NativeBackFallback.jsx` is a page handler registered at app start, so it is asked last; with no history (`idx === 0`) it follows `noHistoryBackAction`: go to the page's declared parent, else "Press back again to exit" and leave only on a second press within two seconds. The parent is whatever the page's arrow names — `useGoUp` / `useGoBack` publish it through `declarePageParent` while mounted, and `LearnerBottomNav` declares Home for the other tab roots — so there is no second table of parents; a page with no arrow gets the exit prompt. It calls `exitApp()` itself rather than declining, because the WebView can hold history from an earlier document that the shell would step back into. `NativeBackFallback` is for the Android app; on the website the browser's own Back is only stopped where a page asks for it (see "Learner buttons and Back"). Timed paper practice ("Leave this practice run?") and the Daily Quiz ("Leave today’s quiz?") ask too. An open pop-up MENU is closed first of all after overlays: the registry finds it by its trigger carrying both `aria-haspopup` and `aria-expanded="true"` and sends the same Escape, so a new menu needs those two attributes and an Escape handler (`aria-expanded` alone is an accordion and is left alone). Not covered: a pop-up whose trigger has neither attribute. Tests: `test:nav-history-core`, `test:back-handler-core`, `test:scroll-to-top`, `learnerBack.spec.jsx`, `backHandler.spec.jsx`, `NativeBackFallback.spec.jsx`.
- **`<NavLink>` / `Navigate` use `getRoleLandingPath`** (`src/utils/navigation.js`) to send each role to the right landing page after auth.
- **The saved reading theme applies on every route, public pages included** (the old `PUBLIC_THEME_PATHS` pin was removed 2026-08 — it reset Midnight readers to the light brand default on /login, /papers, /pricing, …). Only the two internal review previews stay pinned (`isBrandPinnedPath` in `App.jsx`). Public/marketing surfaces must therefore stay Midnight-capable; `npm run contrast:routes` gates the key routes at WCAG AA in both dark themes.
- **A light reading palette VETOES the workspace dark seed — and a dark one imposes nothing.** The two palette systems are bridged one way: `html[data-theme='night'] body` in `index.css` restates every reading token in dark, and that selector beats `body.theme-<id>`, so whatever `data-theme` says wins. Both used to seed themselves from `prefers-color-scheme` independently, which meant that on any browser with neither key written and a dark OS (a second browser, Incognito, a fresh profile) the workspace attribute came up `night` for **learners too** — and a learner's only theme control writes the READING theme, so the Night toggle flipped the body class while the bridge kept overriding it: the page stayed dark with the toggle reading "day". **The rule is deliberately not symmetric, and #2524 → #2535 is why.** The first fix made an unchosen workspace theme *follow* the reading palette in both directions; that shipped, and because `<ReadingThemeSync>` syncs the reading palette to the ACCOUNT, anyone whose profile had ever recorded Midnight got a dark workspace on every browser whatever their OS said — teachers included. So `readingThemeCore.seededWorkspaceDarkness` can only ever turn a dark seed OFF: a light reading palette forces the workspace seed light; a dark one leaves the OS to decide exactly as it always did. A reading palette is a statement about the page a learner reads on, not a request to repaint the teacher workspace. `teacherThemeStore.syncSeededTeacherTheme` applies it on every reading-theme change and no-ops the moment a workspace theme is actually chosen — a teacher who picked Night keeps Night, which is what the bridge is for. The seed is never written to `localStorage`, so it keeps following rather than freezing. `boot.js` mirrors the same expression pre-paint. Tests: `test:reading-theme-core`, `test:teacher-theme-mirror`, `themeSeedLink.spec.jsx`.
- **Teachers have no learner notes, quizzes of those notes or Grade 7 Teacher's Guides (2026-12-26, owner's choice).** `/teacher/notes-guides` is called Books & Guides: ZedExams' own books open there (next bullet), and until an admin opens them a teacher reads only that books and guides are coming soon. **That page is the same for an admin** (2026-12-27), so an admin sees what teachers see; do not put admin-only content back on it. Nothing was deleted: an admin reads the guides at `/admin/lessons/guides` (`AdminLessonGuides.jsx`, a tab of Notes Studio). **The guides are not in this repository (2027-01-01, the owner: it is public, and the site shipped them as files anyone could download).** They are in the private bucket, `teacher-guides/<noteKey>.json`, shut by `storage.rules`; the page asks `GET /api/teacher/books?guide=<noteKey>` (`features/notes/guides/guideApi.js`), which answers admins only. `guideIndex.js` `GUIDE_KEYS` lists which notes have one. `npm run guides:upload` (`scripts/upload-teacher-guides.mjs`, a dry run without `--live`) checks every guide against its note and practice quiz and writes them; never put a guide, or a sentence of one, back in the code or a test, which use `guides/fixtures/madeUpGuide.js`, and `guides/TeacherQuizTools.jsx` (quiz PDFs, answer key, preview) is kept but drawn nowhere. The address and file keep the old name so links work. `HIDDEN_NOTE_GRADES` (`config/curriculum.js`, Grade 4) are listed on neither side, and `LearnerNoteRead` shows them as not found to everyone but an admin; the `lessons` rule itself is unchanged.
- **ZedExams' own books (`features/teacherBooks`, `functions/teacherBooks`, 2026-12).** Teachers read a book on the screen under `/teacher/notes-guides/:bookId` (units), `/read?page=N` and `/find`; a book is not downloaded or printed, a workbook is (below). Free, starter and trial teachers read the first `freeUnits` units, Pro and Max the whole book, admins everything. Rules that must hold:
  - **This repository is public: no page, picture, lesson name or sentence of a book goes into it**, tests and pull requests included. Tests use a made-up book.
  - **The lock is on the server.** `GET /api/teacher/books` (`teacherBooksHandler.js`, rules in `teacherBooksCore.js`) is the only way to a page: it refuses locked pages and leaves their headings and search words out of its answers. `storage.rules` shuts `teacher-books/` to every client. Never hand out a Storage link, and keep the answers `no-store`. What the screen hides is only a drawing of that answer.
  - **The page asks the Johannesburg copy first, by its own address** (the owner, 2027-01-01: books were slow). `utils/booksDoor.js` calls `apiTeacherBooksAfrica`, beside Firestore and the bucket, and falls back to `/api/teacher/books` (`us-central1`) when it cannot be reached. **Never point the Hosting rewrite at `africa-south1`**: Hosting refuses it and every deploy after it fails (#3548). `TeacherLayout` calls `wakeBooks()`, because a server nobody has used sleeps and takes seconds to start; there is no `minInstances`, which costs money every month. Both functions stay: installed Android apps call the old address.
  - **The files are in the bucket, not in a deploy**: `teacher-books/<folder>/` holds `book.json`, `text.json`, `cover.webp`, `pages/0001.webp`… and `units/01.webp`…. A new edition is a NEW folder and a one-line change of `folder` in `BOOKS`; never overwrite an old one, or a teacher mid-book gets pages of both.
  - **Teachers see books only when Admin → Settings → Developer → "Books open to teachers" (`featureFlags.booksForTeachers`) is on.** Admins see them as soon as the files are there.
  - **A workbook is a book with `kind: 'workbook'`** (rules in `functions/teacherBooks/workbooksCore.js`), under the book it `goesWith` or, for early childhood, a book of its own with its `className` (Nursery One, Nursery Two, Reception) before the title. Its folder also holds `answers/0001.webp`… (the same pages with the answers) and `print/a4-1.pdf`, `a4-1-cover.pdf`, `a4-answers.pdf`…. **Who reads and who prints is one table, `WORKBOOK_RULES`**: change it there and nowhere else; the screens draw what the server says. **A3 (folds to A4) and A4 (folds to A5) are two editions with different pages**, so a file is always named by size AND number, nothing downloads before the size is chosen (`?print=` on the workbook's page), and the reader names the size it shows (`edition`). **It opens on its front cover with the answers off**, wherever the teacher was before: the cover is `cover.webp`, page 0 of the reader (`WORKBOOK_COVER`), so the numbers printed on the pages stay the reader's numbers. A file is saved with `saveFileHere`, never `saveBlob`, whose phone route puts it behind a Storage link.
  - **A set of worksheets is a workbook whose `book.json` has `worksheets`**: loose A4 sheets under topics (its units), no cover, no answers, no size to choose. Its entry stands right after the workbook of its class in `BOOKS`, and the shelf keeps that order. It has one file, `print/a4-1.pdf`; `worksheets` says where the pages are in it, so the browser (`lib/pickPages.js`) can add a new list of pages at its end and save only the ticked sheets. Remake `worksheets` whenever the PDF is remade. Who prints them is `WORKSHEET_RULES`, today the workbooks' rules.
  - **A teacher whose plan opens the whole book may save whole units on the device to read without data** (the owner, 2027-01-01). `services/savedUnits.js` keeps the pages in Cache Storage (`zx-teacher-books-saved-v1`, in `SAVED_CONTENT_CACHES`) under the reader's uid, and the rules are `lib/savedUnitsCore.js` (`test:teacher-books-saved`): a saved unit is read only while the server said "whole" at most `CONFIRM_DAYS` ago and the plan's end on the account has not passed; otherwise it is deleted. Opening the book with a connection confirms it again or deletes it, another account opening its books on the phone deletes the last one's, and `logout` deletes all (`utils/teacherBookCopies.js`). Books only, never a workbook or its answers. The server answers stay `no-store`: saving is the teacher's own act, not the browser's cache.
  - `lib/pageTurner.js` owns the sheets' size and `is-*` classes, React everything else. Every turn must end by itself (lost finger, skipped animation): `npm run smoke:books` tries that in a real browser.
- **A learner note shown in the teacher workspace follows the WORKSPACE theme (2026-12).** The `.lhx` Night palette is keyed on `body.theme-midnight` (the account's reading theme) as well as `html[data-theme='night']`, so a teacher with a Midnight reading theme and a light workspace saw a black note inside a white card on the guides page (now `/admin/lessons/guides`). Every `.lhx` Night selector in `learnerTheme.css` and `reader.css` now ends `.lhx:where(:not(.lhx-day))` (zero added specificity); `BlocksPreview tone="day"` adds `lhx-day`, and the page passes it only while the workspace theme is not Night. A new `.lhx` Night rule in those two files must carry the same suffix, or it will repaint that preview. `BlocksPreview paper="lines"` (or `"squares"`) puts the note on the reader's own ruled sheet (`.lhx-note-body.rp-page-lines`) — text blocks must stay DIRECT children of it, since `reader.css` rules each one through `>`. The page's Page picker (Plain / Lines / Squares) is the learner reader's own device setting (`useReadingPrefs`, default Lines) and sets the guide and a held note; the Teacher's Guide's paper is `TeacherGuideView paper` → `.tng-guide[data-paper]` in `teacherGuides.css`, where each `p`/`li`/`h2`/`h3` in a card rules itself.
- **The live circuit card (`circuitlab`, 2026-12).** `features/notes/reader/CircuitLab.jsx` draws a cell, a switch and one load (`bulb | heater | fan | bell`); the learner taps the switch, dots travel from + round to − (the direction the Grade 7 notes teach) and the load works. `asks: [{ q, want: on | off, yes }]` wait until the switch is that way. Like `calclab` and `handson` it names in `replaces` the still blocks an older app shows in its place, and `test:grade7-seed` fails a card with none. A new reader block type must be added in five places: `ReaderBlock.jsx`, `readerCore.js` (two lists), `studySchema.js`, `studyBlocks.js` and `ReaderBlockFields.jsx`. Grade 7 Technology Studies notes 4.x to 7.x open from their topic rows because each title ends with the row's own name; `test:grade7-seed` checks that too.
- **The colour card and the music card (`colourlab`, `musiclab`, 2026-12).** Written for the Grade 7 Expressive Arts notes. `ColourLab.jsx` (logic in `colourCore.js`) has `mode: wheel | mix | tone`; `MusicLab.jsx` (logic in `musicCore.js`, sound in `musicSound.js`) has `mode: keys | staff | tune | rhythm` and draws its own notation. Sound starts only on a tap and follows the quiz sound switch (`zedexams_sfx_muted`). Both name `replaces` blocks like `circuitlab`. Two places beyond the five above also list block types: `lib/publishCheck.js` (settings that are not words) and `functions/notesIndexHelpers.js` (its own copy of the lists; needs a functions deploy). The subject label is `Expressive Art`, so the seed files these notes under that name.
- **Held Teacher's Guides are listed as topics learners don't have (2026-12).** A guide in `features/notes/guides/guideIndex.js` `HELD_KEYS` goes with a bundle note that is not in the reader format, so the import skips the note and no learner can open it. `/admin/lessons/guides` still lists it for that grade, built from `guides/data/heldNotes.json` (a generated copy of those notes; the 1.4 MB bundle is too big for the page), lazy-loaded only when `gradeHasHeldGuides(grade)`. Such a topic carries `learnerReady: false` and id `held:<seedKey>`; that page finds a guide with `guideKeyForTopic` and asks the server for it with `loadGuide` (`guideApi.js`). Only an admin sees that list; such a topic says learners can't open the note, has a Note tab with the first version, and the page never opens on one by default. After editing a held note in the bundle or changing `HELD_KEYS`, run `npm run sync:held-guide-notes`; `test:teacher-guides` and `guideCore.spec.js` fail until the copy matches. `heldNotes.json` is a copy of learner notes from the bundle, not of guides.
- **CBC topic + grade lists are in `src/config/curriculum.js`** for the client. The server-side authoritative KB is `functions/teacherTools/cbcKnowledge.js` / `cbcTopics.js`. They have to stay in sync.
- **Two curricula, and a picker must not mix them.** CBC and the 2013 ("previous"/OBC) syllabus are both live. Topic options are scoped strictly by curriculum AND grade (`src/components/teacher/syllabusTopicOptions.js` + `src/utils/syllabus2013Topics.js`, #1974) — a leak shows a teacher topics from a syllabus they aren't teaching. The two frameworks also *name their levels differently*, so grade labels come from `src/components/teacher/frameworkLevelLabels.js` (#1976) rather than being formatted at each call site. `normalizeCurriculum` accepts every spelling already in the repo (`cbc`/`obc`/`previous`/`2023`/`2013`) so no caller needs to know which its neighbour uses.
- **Don't accrete one-off report docs.** Audit reports, debug runbooks, feasibility writeups, and launch/polish plans rot fast — by 2026-05 most root `*.md` reports were ~90% stale (cleaned up in #702). So: (1) don't commit a standalone report/plan `*.md` to the repo root unless asked — put findings in the conversation or the PR description; (2) any status/plan/audit doc that *is* committed gets a `> Snapshot as of YYYY-MM-DD — verify before acting` header from the start; (3) `BUG_REPORT.md` is the single curated "what's broken now" doc — prune resolved items there rather than spawning new snapshots; (4) when a branch merges, remove its worktree (`git worktree remove`) — merged worktrees linger and pile up.

## Repo notes

- Two identical remotes. `gh pr ...` needs `-R Mwelwa-cyber/Zedexams`. `gh api` uses URL paths.
- `main` is branch-protected and `enforce_admins` is on. Use `gh pr merge --auto` rather than blocking on checks. **Nine required checks** as of 2026-07-27 — eight jobs in [`ci.yml`](.github/workflows/ci.yml) (`Lint`, `Tests (importer + sanitize + schema)`, `Tests (Vitest unit + coverage)`, `Tests (Firestore rules emulator)`, `Tests (Storage rules emulator)`, `Tests (Functions coverage)`, `Build + mobile smoke`, `Dependency audit (prod deps)`) plus `Visual regression gate` from [`visual-regression.yml`](.github/workflows/visual-regression.yml). `Tests (Payment lifecycle emulator)` runs but is deliberately not required.
  - **A required job must report on EVERY pull request.** None of the nine may grow a `paths:` filter, a job-level `if:`, or `continue-on-error` — a job that is filtered out is not "passed", it is *missing*, and branch protection then holds every unrelated PR open forever waiting for a result that never arrives. This is why the visual gate requires `Visual regression gate` (the `always()` router that reports on every PR) and **not** `Visual regression (Chromium + LibreOffice)`, which legitimately skips when nothing print-affecting changed. Adding a `paths:` filter to a required job is the single easiest way to wedge the whole repo.
  - A print-affecting PR now waits on the full Chromium + LibreOffice render (up to ~30 min) before it can merge. That is the intended cost of the §4.6 gate.
  - Bot-authored PRs land in `action_required` until someone clicks "Approve and run workflows"; with nine required checks that state blocks everything rather than most things.
- The dev server needs `.env` from the project owner. CI builds use repo secrets (`deploy-hosting.yml:60-83`).
- Today's date and the user's email are surfaced in the session header. Don't hard-code either into code or tests.
